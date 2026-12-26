mod apple;
mod audio;
mod cache;
mod innertube;
mod lyrics;
mod matcher;
mod models;
mod saavn;

use std::sync::Arc;
use std::time::Duration;

use reqwest::Client;
use tauri::{Manager, State};

use crate::audio::AudioEngine;
use crate::cache::CacheDb;
use crate::models::{
    AlbumDetail, ArtistDetail, GenreCategory, HomeFeed, LyricsPayload, MediaCard, PlaybackState,
    PlaylistDetail, SearchResults, Shelf, Track,
};

struct AppState {
    http: Client,
    db: Arc<CacheDb>,
    audio: AudioEngine,
}

#[tauri::command]
async fn get_home_feed(state: State<'_, AppState>) -> Result<HomeFeed, String> {
    const CACHE_KEY: &str = "home_feed_v2";
    if let Some(cached) = state.db.get_cached(CACHE_KEY) {
        if let Ok(feed) = serde_json::from_str::<HomeFeed>(&cached) {
            return Ok(feed);
        }
    }

    let c = &state.http;
    // Direct YouTube Music global charts + Apple Music albums + YTM curated playlists in parallel!
    let (global_pl, hits_pl, apple_albums, global_playlists, chill_playlists, india_playlists) = tokio::join!(
        innertube::get_playlist_detail(c, "PLDIoUOhQQPlWc-Kd6TCjTRIl0Z6fSQV0X"),
        innertube::get_playlist_detail(c, "PLO7-VO1D0_6MlO4UxJWFBUq3U-7zoIBf7"),
        apple::fetch_top_albums(c, "us", 14),
        innertube::search_playlists(c, "Top Global Hits", 12),
        innertube::search_playlists(c, "Late Night Chill", 12),
        innertube::search_playlists(c, "Trending Bollywood Hits", 12),
    );

    let mut global_tracks = global_pl
        .map(|p| p.tracks)
        .filter(|t| !t.is_empty())
        .or_else(|| hits_pl.map(|p| p.tracks))
        .unwrap_or_default();
    global_tracks.truncate(20);

    // Fallback to YTM search if chart playlists returned empty
    if global_tracks.len() < 6 {
        global_tracks = innertube::search_songs(c, "global top hits 2026", 16).await;
    }

    let new_releases: Vec<MediaCard> = if !apple_albums.is_empty() {
        apple_albums
    } else {
        innertube::search_albums(c, "new releases 2026", 14).await
    };

    let mut shelves = Vec::new();
    if !global_playlists.is_empty() {
        shelves.push(Shelf {
            title: "Global Essentials".to_string(),
            detail: Some("Curated directly from YouTube Music".to_string()),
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
        new_releases,
        shelves,
    };

    if let Ok(json) = serde_json::to_string(&feed) {
        if !feed.global_tracks.is_empty() {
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

    let key = format!("search_v2:{}", q.to_lowercase());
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
    if let Ok(json) = serde_json::to_string(&res) {
        state.db.set_cached(&key, &json, 1200);
    }
    Ok(res)
}

#[tauri::command]
async fn get_suggestions(state: State<'_, AppState>, query: String) -> Result<Vec<String>, String> {
    let q = query.trim().to_string();
    if q.is_empty() {
        return Ok(vec![]);
    }
    let key = format!("sug_v2:{}", q.to_lowercase());
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(list) = serde_json::from_str::<Vec<String>>(&cached) {
            return Ok(list);
        }
    }
    let list = innertube::search_suggestions(&state.http, &q).await;
    if !list.is_empty() {
        if let Ok(json) = serde_json::to_string(&list) {
            state.db.set_cached(&key, &json, 1800);
        }
    }
    Ok(list)
}

#[tauri::command]
async fn get_album(
    state: State<'_, AppState>,
    id: String,
    title: Option<String>,
    subtitle: Option<String>,
) -> Result<AlbumDetail, String> {
    let key = format!("album_v2:{id}");
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(a) = serde_json::from_str::<AlbumDetail>(&cached) {
            return Ok(a);
        }
    }

    let c = &state.http;
    let detail = if id.starts_with("MPREb_") || id.starts_with("OLAK5uy_") {
        innertube::get_album_detail(c, &id).await
    } else if let Some(sd) = saavn::get_album_detail(c, &id).await.filter(|d| !d.tracks.is_empty()) {
        Some(sd)
    } else {
        // Resolve Apple Music RSS album cards straight on YouTube Music
        let q = format!("{} {}", title.unwrap_or_default(), subtitle.unwrap_or_default())
            .trim()
            .to_string();
        let found = innertube::search_albums(c, &q, 1).await;
        if let Some(first) = found.first() {
            innertube::get_album_detail(c, &first.id).await
        } else {
            None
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
    let key = format!("playlist_v2:{id}");
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(p) = serde_json::from_str::<PlaylistDetail>(&cached) {
            return Ok(p);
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

    if let Ok(json) = serde_json::to_string(&detail) {
        state.db.set_cached(&key, &json, 1800);
    }
    Ok(detail)
}

#[tauri::command]
async fn get_artist(
    state: State<'_, AppState>,
    id: String,
    name: Option<String>,
) -> Result<ArtistDetail, String> {
    let key = format!("artist_v2:{id}:{}", name.as_deref().unwrap_or(""));
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(a) = serde_json::from_str::<ArtistDetail>(&cached) {
            return Ok(a);
        }
    }

    let c = &state.http;
    let mut detail = if id.starts_with("UC") {
        innertube::get_artist_detail(c, &id).await
    } else if !id.is_empty() && id != "search" {
        match saavn::get_artist_detail(c, &id).await {
            Some(sd) => Some(sd),
            None => {
                // Fallback to YTM search by name
                let q = name.unwrap_or_else(|| id.clone());
                let hits = innertube::search_artists(c, &q, 1).await;
                if let Some(first) = hits.first() {
                    innertube::get_artist_detail(c, &first.id).await
                } else {
                    None
                }
            }
        }
    } else if let Some(n) = name.filter(|s| !s.trim().is_empty()) {
        let hits = innertube::search_artists(c, &n, 1).await;
        if let Some(first) = hits.first() {
            innertube::get_artist_detail(c, &first.id).await
        } else {
            None
        }
    } else {
        None
    }
    .ok_or_else(|| "Artist not found".to_string())?;

    // Upgrade banner with Apple Music HD wide photography
    let (apple_banner, apple_thumb) = apple::lookup_artist_art(c, &detail.name).await;
    if let Some(b) = apple_banner {
        detail.banner = Some(b);
    }
    if detail.thumb.is_none() {
        detail.thumb = apple_thumb;
    }

    if let Ok(json) = serde_json::to_string(&detail) {
        state.db.set_cached(&key, &json, 3600);
    }
    Ok(detail)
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
) -> Result<Option<LyricsPayload>, String> {
    let key = format!("lyrics:{}:{}", title.to_lowercase(), artist.to_lowercase());
    if let Some(cached) = state.db.get_cached(&key) {
        if let Ok(payload) = serde_json::from_str::<LyricsPayload>(&cached) {
            return Ok(Some(payload));
        }
    }

    let found = lyrics::fetch_lyrics(&state.http, &title, &artist, duration).await;
    if let Some(ref payload) = found {
        if let Ok(json) = serde_json::to_string(payload) {
            state.db.set_cached(&key, &json, 7 * 86_400);
        }
    }
    Ok(found)
}

#[tauri::command]
async fn play_track(state: State<'_, AppState>, track: Track) -> Result<(), String> {
    let mut resolved = track.clone();
    let mut user_agent: Option<String> = None;
    let mut content_length: Option<u64> = None;

    // 1. Direct YouTube Music InnerTube `IOS` client stream (exact recording, zero deciphering!)
    if resolved.stream_url.is_none() && resolved.source == "yt" {
        if let Some(yt_stream) = innertube::resolve_audio_stream(&state.http, &resolved.id).await {
            resolved.stream_url = Some(yt_stream.url);
            resolved.bitrate_kbps = Some(yt_stream.bitrate_kbps);
            if resolved.duration == 0 && yt_stream.duration_sec > 0 {
                resolved.duration = yt_stream.duration_sec;
            }
            user_agent = Some(yt_stream.user_agent);
            content_length = yt_stream.content_length;
        }
    }

    // 2. JioSaavn 320 kbps direct stream (for Saavn tracks or as fallback if InnerTube fails)
    if resolved.stream_url.is_none() {
        if resolved.source == "saavn" {
            if let Some(full) = saavn::get_song_details(&state.http, &resolved.id).await {
                resolved.stream_url = full.stream_url;
                resolved.bitrate_kbps = full.bitrate_kbps;
                if resolved.duration == 0 {
                    resolved.duration = full.duration;
                }
            }
        }
        if resolved.stream_url.is_none() {
            let artist = resolved.artists.join(" ");
            if let Some(matched) =
                saavn::find_best_match(&state.http, &resolved.title, &artist, resolved.duration)
                    .await
            {
                resolved.stream_url = matched.stream_url;
                resolved.bitrate_kbps = matched.bitrate_kbps;
                if resolved.duration == 0 {
                    resolved.duration = matched.duration;
                }
            }
        }
    }

    let url = resolved
        .stream_url
        .clone()
        .ok_or_else(|| "No playable stream found for this track".to_string())?;

    let mut history_entry = resolved.clone();
    if history_entry.source == "yt" {
        // Signed googlevideo.com URLs expire; resolve fresh when replayed from history
        history_entry.stream_url = None;
    }
    state.db.record_history(&history_entry);
    state.audio.load_and_play(
        resolved.id,
        url,
        user_agent,
        content_length,
        resolved.duration as f64,
    );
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
    state.audio.stop();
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http = Client::builder()
        .pool_max_idle_per_host(12)
        .connect_timeout(Duration::from_secs(6))
        .build()
        .expect("failed to build reqwest client");

    let db = Arc::new(CacheDb::open().expect("failed to open SQLite cache db"));

    tauri::Builder::default()
        .setup(move |app| {
            let audio = AudioEngine::new(app.handle().clone(), http.clone());
            app.manage(AppState {
                http,
                db,
                audio,
            });

            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let _ = window_vibrancy::apply_mica(&window, Some(true))
                        .or_else(|_| window_vibrancy::apply_acrylic(&window, Some((10, 10, 12, 200))));
                }
                #[cfg(target_os = "macos")]
                {
                    let _ = window_vibrancy::apply_vibrancy(
                        &window,
                        window_vibrancy::NSVisualEffectMaterial::HudWindow,
                        None,
                        None,
                    );
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_home_feed,
            search_all,
            get_suggestions,
            get_album,
            get_playlist,
            get_artist,
            get_genres,
            get_lyrics,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running VYUNE");
}
