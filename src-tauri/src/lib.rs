mod apple;
mod audio;
mod cache;
mod innertube;
mod lyrics;
mod matcher;
mod models;
mod saavn;
mod web_service;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use reqwest::Client;
use tauri::{Manager, State};

use crate::audio::AudioEngine;
use crate::cache::CacheDb;
use crate::models::{
    AlbumDetail, ArtistDetail, GenreCategory, HomeFeed, LyricsPayload, PlaybackState,
    PlaylistDetail, RichSuggestions, SearchResults, Shelf, Track,
};

#[derive(Clone)]
struct CachedStream {
    url: String,
    user_agent: Option<String>,
    content_length: Option<u64>,
    bitrate_kbps: u32,
    duration_sec: u64,
    cached_at: Instant,
}

struct AppState {
    http: Client,
    db: Arc<CacheDb>,
    audio: AudioEngine,
    stream_cache: Arc<Mutex<HashMap<(String, String), CachedStream>>>,
    play_revision: Mutex<u64>,
}

async fn resolve_fastest_stream(state: &AppState, track: &Track) -> Option<CachedStream> {
    // A refreshed URL takes precedence over an older prefetch for the same recording.
    let key = (track.source.clone(), track.id.clone());
    let winner = if let Some(url) = &track.stream_url {
        CachedStream {
            url: url.clone(),
            user_agent: None,
            content_length: None,
            bitrate_kbps: track.bitrate_kbps.unwrap_or(320),
            duration_sec: track.duration,
            cached_at: Instant::now(),
        }
    } else {
        if let Ok(map) = state.stream_cache.lock() {
            if let Some(hit) = map.get(&key) {
                if hit.cached_at.elapsed() < Duration::from_secs(45 * 60) {
                    return Some(hit.clone());
                }
            }
        }
        resolve_catalog_stream(state, track).await?
    };

    if let Ok(mut map) = state.stream_cache.lock() {
        if map.len() >= 256 {
            map.clear();
        }
        map.insert(key, winner.clone());
    }
    Some(winner)
}

async fn resolve_catalog_stream(state: &AppState, track: &Track) -> Option<CachedStream> {
    // Keep the exact recording ahead of metadata matches.
    if track.source == "yt" {
        if let Some(s) = innertube::resolve_audio_stream(&state.http, &track.id).await {
            Some(CachedStream {
                url: s.url,
                user_agent: Some(s.user_agent),
                content_length: s.content_length,
                bitrate_kbps: s.bitrate_kbps,
                duration_sec: s.duration_sec,
                cached_at: Instant::now(),
            })
        } else {
            let artist = track.artists.join(" ");
            saavn::find_best_match(&state.http, &track.title, &artist, track.duration)
                .await
                .and_then(|matched| {
                    matched.stream_url.map(|url| CachedStream {
                        url,
                        user_agent: None,
                        content_length: None,
                        bitrate_kbps: matched.bitrate_kbps.unwrap_or(320),
                        duration_sec: matched.duration,
                        cached_at: Instant::now(),
                    })
                })
        }
    } else {
        saavn::get_song_details(&state.http, &track.id)
            .await
            .and_then(|matched| {
                matched.stream_url.map(|url| CachedStream {
                    url,
                    user_agent: None,
                    content_length: None,
                    bitrate_kbps: matched.bitrate_kbps.unwrap_or(320),
                    duration_sec: matched.duration,
                    cached_at: Instant::now(),
                })
            })
    }
}

#[tauri::command]
async fn get_home_feed(state: State<'_, AppState>) -> Result<HomeFeed, String> {
    const CACHE_KEY: &str = "home_feed_v4";
    if let Some(cached) = state.db.get_cached(CACHE_KEY) {
        if let Ok(feed) = serde_json::from_str::<HomeFeed>(&cached) {
            return Ok(feed);
        }
    }

    let c = &state.http;
    // 100% pure InnerTube parallel load — skips slow 3.6s Apple RSS so Home opens fast!
    let (global_pl, new_albums, global_playlists, chill_playlists, india_playlists) = tokio::join!(
        innertube::get_playlist_detail(c, "PLDIoUOhQQPlWc-Kd6TCjTRIl0Z6fSQV0X"),
        innertube::search_albums(c, "new releases 2026", 14),
        innertube::search_featured_playlists(c, "Top Global Hits", 12),
        innertube::search_featured_playlists(c, "Late Night Chill", 12),
        innertube::search_featured_playlists(c, "Trending Bollywood Hits", 12),
    );

    let mut global_tracks = global_pl.map(|p| p.tracks).unwrap_or_default();
    global_tracks.truncate(20);

    if global_tracks.len() < 6 {
        global_tracks = innertube::search_songs(c, "global top hits 2026", 16).await;
    }

    let mut shelves = Vec::new();
    if !global_playlists.is_empty() {
        shelves.push(Shelf {
            title: "Global Essentials".to_string(),
            detail: Some("Curated playlists from YouTube Music".to_string()),
            items: global_playlists,
        });
    }
    if !chill_playlists.is_empty() {
        shelves.push(Shelf {
            title: "Late Night & Chill".to_string(),
            detail: Some("Ambient moods for headphones".to_string()),
            items: chill_playlists,
        });
    }
    if !india_playlists.is_empty() {
        shelves.push(Shelf {
            title: "Trending in India".to_string(),
            detail: Some("Bollywood, Punjabi & Indie favorites".to_string()),
            items: india_playlists,
        });
    }

    let feed = HomeFeed {
        global_tracks,
        new_releases: new_albums,
        shelves,
    };

    if let Ok(json) = serde_json::to_string(&feed) {
        if !feed.global_tracks.is_empty()
            && !feed.new_releases.is_empty()
            && feed.shelves.len() == 3
        {
            state.db.set_cached(CACHE_KEY, &json, 1800);
        }
    }

    Ok(feed)
}

#[tauri::command]
async fn search_all(state: State<'_, AppState>, query: String) -> Result<SearchResults, String> {
    let q = query.trim().to_string();
    if q.is_empty() {
        return Ok(SearchResults {
            tracks: vec![],
            albums: vec![],
            playlists: vec![],
            artists: vec![],
        });
    }

    // Reject poisoned empty cache entries written by earlier versions
    let key = format!("search_v4:{}", q.to_lowercase());
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(res) = serde_json::from_str::<SearchResults>(&cached) {
            return Ok(res);
        }
    }

    let c = &state.http;
    // All 4 YouTube Music InnerTube filtered searches concurrently!
    let (tracks, artists, albums, playlists) = tokio::join!(
        innertube::search_songs(c, &q, 20),
        innertube::search_artists(c, &q, 10),
        innertube::search_albums(c, &q, 12),
        innertube::search_playlists(c, &q, 12),
    );

    let res = SearchResults {
        tracks,
        albums,
        playlists,
        artists,
    };
    // NEVER cache empty search results from transient network timeouts!
    if !res.tracks.is_empty()
        || !res.albums.is_empty()
        || !res.playlists.is_empty()
        || !res.artists.is_empty()
    {
        if let Ok(json) = serde_json::to_string(&res) {
            state.db.set_cached(&key, &json, 1200);
        }
    }
    Ok(res)
}

/// Helper that checks SQLite for persisted `visitorData` first (skips 5.9s cold fetch!).
async fn ensure_visitor_data(db: &CacheDb, http: &Client) {
    const VD_KEY: &str = "yt_visitor_data_v1";
    if let Some(cached) = db.get_cached(VD_KEY) {
        innertube::seed_visitor_data(cached).await;
        return;
    }
    if let Some(fresh) = innertube::get_visitor_data(http).await {
        db.set_cached(VD_KEY, &fresh, 20 * 3600);
    }
}

#[tauri::command]
async fn get_suggestions(
    state: State<'_, AppState>,
    query: String,
) -> Result<RichSuggestions, String> {
    let q = query.trim().to_string();
    if q.is_empty() {
        return Ok(RichSuggestions {
            queries: vec![],
            tracks: vec![],
            cards: vec![],
        });
    }
    let key = format!("rsug_v1:{}", q.to_lowercase());
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(payload) = serde_json::from_str::<RichSuggestions>(&cached) {
            return Ok(payload);
        }
    }
    let payload = innertube::search_rich_suggestions(&state.http, &q).await;
    if !payload.queries.is_empty() || !payload.tracks.is_empty() || !payload.cards.is_empty() {
        if let Ok(json) = serde_json::to_string(&payload) {
            state.db.set_cached(&key, &json, 1800);
        }
    }
    Ok(payload)
}

#[tauri::command]
async fn get_radio(state: State<'_, AppState>, video_id: String) -> Result<Vec<Track>, String> {
    let key = format!("radio_v1:{video_id}");
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(tracks) = serde_json::from_str::<Vec<Track>>(&cached) {
            return Ok(tracks);
        }
    }
    let tracks = innertube::get_radio_tracks(&state.http, &video_id, 25).await;
    if !tracks.is_empty() {
        if let Ok(json) = serde_json::to_string(&tracks) {
            state.db.set_cached(&key, &json, 3600);
        }
    }
    Ok(tracks)
}

#[tauri::command]
async fn get_album(
    state: State<'_, AppState>,
    id: String,
    title: Option<String>,
    subtitle: Option<String>,
) -> Result<AlbumDetail, String> {
    let key = format!(
        "album_v3:{id}:{}:{}",
        title.as_deref().unwrap_or(""),
        subtitle.as_deref().unwrap_or("")
    );
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(a) = serde_json::from_str::<AlbumDetail>(&cached) {
            return Ok(a);
        }
    }

    let c = &state.http;
    let detail = if id.starts_with("MPREb_") || id.starts_with("OLAK5uy_") {
        innertube::get_album_detail(c, &id).await
    } else if let Some(sd) = (if id == "search" {
        None
    } else {
        saavn::get_album_detail(c, &id).await
    })
    .filter(|d| !d.tracks.is_empty())
    {
        Some(sd)
    } else {
        // Resolve Apple Music RSS album cards straight on YouTube Music
        let q = format!(
            "{} {}",
            title.as_deref().unwrap_or(""),
            subtitle.as_deref().unwrap_or("")
        )
        .trim()
        .to_string();
        let found = innertube::search_albums(c, &q, 8).await;
        let mut matches = found.iter().filter(|card| {
            let Some(name) = title.as_deref().filter(|s| !s.trim().is_empty()) else {
                return false;
            };
            if !card.title.trim().eq_ignore_ascii_case(name.trim()) {
                return false;
            }
            let credit = subtitle.as_deref().unwrap_or("").trim();
            if credit.is_empty() {
                return true;
            }
            card.subtitle
                .split(['•', '·'])
                .any(|part| part.trim().eq_ignore_ascii_case(credit))
        });
        match (matches.next(), matches.next()) {
            (Some(card), None) => innertube::get_album_detail(c, &card.id).await,
            _ => None,
        }
    }
    .ok_or_else(|| "Album not found".to_string())?;

    if let Ok(json) = serde_json::to_string(&detail) {
        state.db.set_cached(&key, &json, 3600);
    }
    Ok(detail)
}

#[tauri::command]
async fn get_playlist(
    state: State<'_, AppState>,
    id: String,
    source: Option<String>,
) -> Result<PlaylistDetail, String> {
    let key = format!("playlist_v3:{}:{id}", source.as_deref().unwrap_or(""));
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(p) = serde_json::from_str::<PlaylistDetail>(&cached) {
            if !p.tracks.is_empty() {
                return Ok(p);
            }
        }
    }

    let c = &state.http;
    let is_yt = source.as_deref() == Some("yt")
        || id.starts_with("VL")
        || id.starts_with("PL")
        || id.starts_with("RD");

    let detail = if is_yt {
        innertube::get_playlist_detail(c, &id).await
    } else {
        saavn::get_playlist_detail(c, &id).await
    }
    .ok_or_else(|| "Playlist not found".to_string())?;

    if detail.tracks.is_empty() {
        return Err("No playlist tracks available. Try again.".into());
    }
    if let Ok(json) = serde_json::to_string(&detail) {
        state.db.set_cached(&key, &json, 1800);
    }
    Ok(detail)
}

#[tauri::command]
async fn get_artist_socials(state: State<'_, AppState>, id: String) -> Result<Vec<String>, String> {
    let key = format!("artist_socials_v1:{id}");
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(links) = serde_json::from_str::<Vec<String>>(&cached) {
            return Ok(links);
        }
    }
    let links = innertube::artist_profile_links(&state.http, &id)
        .await
        .ok_or_else(|| "Artist profile links unavailable".to_string())?;
    if let Ok(json) = serde_json::to_string(&links) {
        state.db.set_cached(&key, &json, 3600);
    }
    Ok(links)
}

#[tauri::command]
async fn get_artist(
    state: State<'_, AppState>,
    id: String,
    name: Option<String>,
) -> Result<ArtistDetail, String> {
    let key = format!("artist_v4:{id}:{}", name.as_deref().unwrap_or(""));
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(a) = serde_json::from_str::<ArtistDetail>(&cached) {
            return Ok(a);
        }
    }

    let c = &state.http;
    let detail = if id.starts_with("UC") {
        innertube::get_artist_detail(c, &id).await
    } else {
        let direct = if !id.is_empty() && id != "search" {
            saavn::get_artist_detail(c, &id).await
        } else {
            None
        };
        if direct.is_some() {
            direct
        } else if let Some(n) = name.clone().filter(|s| !s.trim().is_empty()) {
            let hits = innertube::search_artists(c, &n, 10).await;
            let exact: Vec<_> = hits
                .iter()
                .filter(|a| a.title.trim().eq_ignore_ascii_case(n.trim()))
                .collect();
            // Preserve intentional capitalization when artists differ only by case.
            let mut matching_case = exact.iter().filter(|a| a.title.trim() == n.trim());
            let candidate = if exact.len() == 1 {
                Some(exact[0])
            } else {
                matching_case.next().copied().filter(|_| matching_case.next().is_none())
            };
            match candidate {
                Some(artist) => innertube::get_artist_detail(c, &artist.id).await,
                None => None,
            }
        } else {
            None
        }
    }
    .ok_or_else(|| "Artist not found".to_string())?;

    // Artist banner & photo come directly from InnerTube (verified 1500x625 widescreen!).
    // Only fall back to Apple if InnerTube didn't provide a banner at all.
    let mut detail = detail;
    if detail.banner.is_none() && detail.thumb.is_none() {
        let (apple_banner, apple_thumb) = apple::lookup_artist_art(c, &detail.name).await;
        detail.banner = apple_banner;
        detail.thumb = apple_thumb;
    }

    if let Ok(json) = serde_json::to_string(&detail) {
        state.db.set_cached(&key, &json, 3600);
    }
    Ok(detail)
}

#[tauri::command]
async fn get_album_motion(
    state: State<'_, AppState>,
    title: String,
    artist: String,
    album: String,
) -> Result<Option<String>, String> {
    let name = if album.trim().is_empty() { &title } else { &album };
    let key = format!("album_motion_v1:{artist}:{name}");
    if let Some(url) = state.db.get_cached(&key) {
        return Ok(Some(url));
    }
    let url = apple::album_motion(&state.http, &artist, name, album.trim().is_empty()).await;
    if let Some(value) = &url {
        state.db.set_cached(&key, value, 86_400);
    }
    Ok(url)
}

#[tauri::command]
async fn get_artist_motion(
    state: State<'_, AppState>,
    name: String,
    song: Option<String>,
) -> Result<Option<serde_json::Value>, String> {
    let key = format!(
        "artist_motion_v2:{}:{}",
        name.to_lowercase(),
        song.as_deref().unwrap_or("")
    );
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(&cached) {
            return Ok(Some(value));
        }
    }
    let result = apple::artist_motion_metadata(&state.http, &name, song.as_deref()).await;
    if let Some(ref value) = result {
        state.db.set_cached(&key, &value.to_string(), 86400);
    }
    Ok(result)
}

#[tauri::command]
async fn get_artist_shelf(
    state: State<'_, AppState>,
    id: String,
    params: Option<String>,
) -> Result<Vec<models::MediaCard>, String> {
    if id.is_empty() || id.len() > 256 || params.as_deref().unwrap_or_default().len() > 4096 {
        return Err("Invalid shelf".into());
    }
    innertube::artist::expand(&state.http, &id, params.as_deref()).await
}

#[tauri::command]
async fn get_artist_discography(
    state: State<'_, AppState>,
    id: String,
) -> Result<serde_json::Value, String> {
    if !id.starts_with("UC") {
        return Err("Artist catalogue unavailable".into());
    }
    let key = format!("artist_discography_v1:{id}");
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(value) = serde_json::from_str(&cached) {
            return Ok(value);
        }
    }
    let ((albums, a_partial), (singles, s_partial)) = tokio::join!(
        innertube::get_artist_releases(&state.http, &id, false),
        innertube::get_artist_releases(&state.http, &id, true),
    );
    let partial = a_partial || s_partial;
    let result = serde_json::json!({"albums":albums,"singles":singles,"partial":partial});
    if !partial {
        state.db.set_cached(&key, &result.to_string(), 3600);
    }
    Ok(result)
}

#[tauri::command]
fn get_genres() -> Vec<GenreCategory> {
    apple::default_genres()
}

#[tauri::command]
async fn get_lyrics(
    state: State<'_, AppState>,
    title: String,
    artist: String,
    duration: u64,
    provider: Option<String>,
) -> Result<Option<LyricsPayload>, String> {
    let provider = provider.as_deref().unwrap_or("");
    let key = format!(
        "lyrics_v3:{provider}:{}:{}:{duration}",
        title.to_lowercase(),
        artist.to_lowercase()
    );
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(payload) = serde_json::from_str::<LyricsPayload>(&cached) {
            return Ok(Some(payload));
        }
    }

    let found = match provider {
        "" => lyrics::fetch_lyrics(&state.http, &title, &artist, duration).await,
        "lrclib" => lyrics::fetch_lrclib(&state.http, &title, &artist, duration).await,
        "netease" => lyrics::fetch_netease(&state.http, &title, &artist, duration).await,
        _ => return Err("Unknown native lyrics provider".into()),
    };
    if let Some(ref payload) = found {
        if let Ok(json) = serde_json::to_string(payload) {
            state.db.set_cached(&key, &json, 7 * 86_400);
        }
    }
    Ok(found)
}

#[tauri::command]
async fn prefetch_track(state: State<'_, AppState>, track: Track) -> Result<(), String> {
    let _ = resolve_fastest_stream(&state, &track).await;
    Ok(())
}

#[tauri::command]
async fn play_track(state: State<'_, AppState>, track: Track) -> Result<(), String> {
    // A request is current only until the next user intent, regardless of
    // how long media preparation takes. This is a control boundary, not a
    // change to any provider's access mechanism.
    let revision = {
        let mut rev = state
            .play_revision
            .lock()
            .map_err(|_| "Playback state unavailable")?;
        *rev = rev.wrapping_add(1);
        *rev
    };
    // A manual retry should not replay a failed URL from the queue or cache.
    let previous = state.audio.get_state();
    let retry = previous.status == "error"
        && previous.track_id.as_deref() == Some(track.id.as_str())
        && matches!(track.source.as_str(), "yt" | "saavn");
    state.audio.stop();
    let result = if retry {
        if let Ok(mut cache) = state.stream_cache.lock() {
            cache.remove(&(track.source.clone(), track.id.clone()));
        }
        resolve_catalog_stream(&state, &track).await
    } else {
        resolve_fastest_stream(&state, &track).await
    };
    let rev = state
        .play_revision
        .lock()
        .map_err(|_| "Playback state unavailable")?;
    if *rev != revision {
        return Ok(());
    }
    let stream = result.ok_or_else(|| "No playable stream found".to_string())?;

    let duration = if track.duration == 0 && stream.duration_sec > 0 {
        stream.duration_sec
    } else {
        track.duration
    };

    // Start native audio immediately before writing history to SQLite
    state.audio.load_and_play(
        track.id.clone(),
        stream.url,
        stream.user_agent,
        stream.content_length,
        duration as f64,
    );

    drop(rev);
    let mut history_entry = track;
    history_entry.bitrate_kbps = Some(stream.bitrate_kbps);
    history_entry.duration = duration;
    history_entry.stream_url = None;
    state.db.record_history(&history_entry);
    Ok(())
}

#[tauri::command]
fn audio_pause(state: State<'_, AppState>) {
    state.audio.pause();
}

#[tauri::command]
fn audio_resume(state: State<'_, AppState>) {
    state.audio.resume();
}

#[tauri::command]
fn audio_seek(state: State<'_, AppState>, seconds: f64) {
    state.audio.seek(seconds);
}

#[tauri::command]
fn audio_stop(state: State<'_, AppState>) {
    if let Ok(mut rev) = state.play_revision.lock() {
        *rev = rev.wrapping_add(1);
        state.audio.stop();
    }
}

#[tauri::command]
fn audio_set_volume(state: State<'_, AppState>, volume: f32) {
    state.audio.set_volume(volume);
}

#[tauri::command]
fn audio_get_state(state: State<'_, AppState>) -> PlaybackState {
    state.audio.get_state()
}

#[tauri::command]
fn list_favorites(state: State<'_, AppState>) -> Vec<Track> {
    state.db.list_favorites()
}

#[tauri::command]
fn toggle_favorite(state: State<'_, AppState>, track: Track) -> bool {
    state.db.toggle_favorite(&track)
}

#[tauri::command]
fn list_history(state: State<'_, AppState>, limit: Option<usize>) -> Vec<Track> {
    state.db.list_history(limit.unwrap_or(24))
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct CacheStats {
    entries: u64,
    db_bytes: u64,
    stream_entries: u64,
}

#[tauri::command]
fn get_cache_stats(state: State<'_, AppState>) -> CacheStats {
    let (entries, db_bytes) = state.db.cache_stats();
    let stream_entries = state
        .stream_cache
        .lock()
        .map(|m| m.len() as u64)
        .unwrap_or(0);
    CacheStats {
        entries,
        db_bytes,
        stream_entries,
    }
}

#[tauri::command]
fn clear_cache(state: State<'_, AppState>) -> u64 {
    if let Ok(mut map) = state.stream_cache.lock() {
        map.clear();
    }
    state.db.clear_cache()
}

#[tauri::command]
fn clear_history(state: State<'_, AppState>) -> u64 {
    state.db.clear_history()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http = Client::builder()
        .pool_max_idle_per_host(16)
        .pool_idle_timeout(Duration::from_secs(90))
        .tcp_keepalive(Duration::from_secs(30))
        .tcp_nodelay(true)
        .connect_timeout(Duration::from_secs(5))
        .build()
        .expect("failed to build reqwest client");

    let db = Arc::new(CacheDb::open().expect("failed to open SQLite cache db"));

    tauri::Builder::default()
        .setup(move |app| {
            // Pre-warm InnerTube visitorData from SQLite (0 ms!) or fetch once & persist for 20h
            let warm_http = http.clone();
            let warm_db = Arc::clone(&db);
            tauri::async_runtime::spawn(async move {
                ensure_visitor_data(&warm_db, &warm_http).await;
            });

            let audio = AudioEngine::new(app.handle().clone(), http.clone());
            app.manage(AppState {
                http,
                db,
                audio,
                stream_cache: Arc::new(Mutex::new(HashMap::new())),
                play_revision: Mutex::new(0),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_home_feed,
            search_all,
            get_suggestions,
            get_radio,
            get_album,
            get_playlist,
            get_artist,
            get_artist_socials,
            get_artist_discography,
            get_artist_shelf,
            get_artist_motion,
            get_genres,
            get_lyrics,
            web_service::get_web_lyrics,
            web_service::has_local_lyrics,
            get_album_motion,
            prefetch_track,
            play_track,
            audio_pause,
            audio_resume,
            audio_seek,
            audio_stop,
            audio_set_volume,
            audio_get_state,
            list_favorites,
            toggle_favorite,
            list_history,
            get_cache_stats,
            clear_cache,
            clear_history,
        ])
        .run(tauri::generate_context!())
        .expect("error while running VYUNE");
}
