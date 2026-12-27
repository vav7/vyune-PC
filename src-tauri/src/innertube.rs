use std::time::{Duration, Instant};

use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use serde_json::{json, Value};
use tokio::sync::RwLock;

use crate::models::{AlbumDetail, ArtistDetail, MediaCard, PlaylistDetail, RichSuggestions, Track};

const YTM_BASE: &str = "https://music.youtube.com/youtubei/v1";
const YT_PLAYER_URL: &str = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
const CLIENT_NAME: &str = "WEB_REMIX";
const CLIENT_VERSION: &str = "1.20250115.01.00";
const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub const VISIONOS_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const VISIONOS_VERSION: &str = "1.02";
const VISIONOS_CLIENT_ID: &str = "101";

static VISITOR_DATA_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#""VISITOR_DATA":"([^"]+)""#).expect("valid regex"));

static VISITOR_CACHE: Lazy<RwLock<Option<(String, Instant)>>> = Lazy::new(|| RwLock::new(None));

/// Seed cached `visitorData` from SQLite so startup skips the cold HTML fetch.
pub async fn seed_visitor_data(vd: String) {
    let mut g = VISITOR_CACHE.write().await;
    *g = Some((vd, Instant::now()));
}

/// Fetch and cache YouTube Music `visitorData` (valid for hours; required for progressive streams).
pub async fn get_visitor_data(client: &Client) -> Option<String> {
    {
        let g = VISITOR_CACHE.read().await;
        if let Some((ref vd, ts)) = *g {
            if ts.elapsed() < Duration::from_secs(2 * 3600) {
                return Some(vd.clone());
            }
        }
    }

    let html = match client
        .get("https://music.youtube.com/")
        .header("User-Agent", UA)
        .header("Accept-Language", "en-US,en;q=0.9")
        .timeout(Duration::from_secs(10))
        .send()
        .await
    {
        Ok(r) => match r.text().await {
            Ok(t) => t,
            Err(e) => {
                eprintln!("[innertube] visitorData body err: {e}");
                return None;
            }
        },
        Err(e) => {
            eprintln!("[innertube] visitorData send err: {e}");
            return None;
        }
    };

    let Some(vd) = VISITOR_DATA_RE
        .captures(&html)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
    else {
        eprintln!(
            "[innertube] visitorData regex miss (html len={})",
            html.len()
        );
        return None;
    };

    let mut g = VISITOR_CACHE.write().await;
    *g = Some((vd.clone(), Instant::now()));
    Some(vd)
}

#[derive(Debug, Clone)]
pub struct ResolvedStream {
    pub url: String,
    pub user_agent: String,
    pub bitrate_kbps: u32,
    pub duration_sec: u64,
    pub content_length: Option<u64>,
}

fn is_original_xtags(xtags: &str) -> bool {
    use base64::Engine;
    const PAIR: &[u8] = b"\x05acont\x12\x08original";
    base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(xtags.trim_end_matches('='))
        .is_ok_and(|b| b.windows(PAIR.len()).any(|w| w == PAIR))
}

fn pick_audio_format<'a>(formats: &'a [Value], itag: u64) -> Option<&'a Value> {
    let same = || formats.iter().filter(|f| f["itag"].as_u64() == Some(itag));
    same()
        .find(|f| f["xtags"].as_str().is_some_and(is_original_xtags))
        .or_else(|| same().find(|f| f["audioTrack"]["audioIsDefault"] == true))
        .or_else(|| same().next())
}

/// Resolve a direct, full-file playable AAC/MP4 audio URL via the current visionOS 1.02 profile.
/// Uses `xtags` to prefer the original-language audio track and returns exact `contentLength`.
pub async fn resolve_audio_stream(client: &Client, video_id: &str) -> Option<ResolvedStream> {
    let vd = get_visitor_data(client).await?;

    let body = json!({
        "context": {
            "client": {
                "clientName": "VISIONOS",
                "clientVersion": VISIONOS_VERSION,
                "deviceMake": "Apple",
                "deviceModel": "RealityDevice17,1",
                "userAgent": VISIONOS_UA,
                "osName": "visionOS",
                "osVersion": "26.5.23O471",
                "hl": "en",
                "gl": "US",
                "visitorData": vd
            }
        },
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true
    });

    let res = match client
        .post(YT_PLAYER_URL)
        .header("User-Agent", VISIONOS_UA)
        .header("X-YouTube-Client-Name", VISIONOS_CLIENT_ID)
        .header("X-YouTube-Client-Version", VISIONOS_VERSION)
        .header("X-Goog-Visitor-Id", &vd)
        .header("Origin", "https://www.youtube.com")
        .json(&body)
        .timeout(Duration::from_secs(10))
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            eprintln!("[innertube] player send err for {video_id}: {e}");
            return None;
        }
    };

    if !res.status().is_success() {
        eprintln!("[innertube] player HTTP {} for {video_id}", res.status());
        return None;
    }
    let val = res.json::<Value>().await.ok()?;
    let status = val["playabilityStatus"]["status"].as_str().unwrap_or("");
    if status != "OK" {
        let reason = val["playabilityStatus"]["reason"].as_str().unwrap_or("");
        eprintln!("[innertube] player refused {video_id}: {status} — {reason}");
        return None;
    }

    let duration_sec = val["videoDetails"]["lengthSeconds"]
        .as_str()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);

    let formats = val["streamingData"]["adaptiveFormats"].as_array()?;
    // Prefer AAC-LC (itag 140), fallback HE-AAC (itag 139) — both decode natively in Symphonia
    let best = [140u64, 139u64]
        .iter()
        .find_map(|itag| pick_audio_format(formats, *itag))
        .filter(|f| f["url"].as_str().is_some())?;

    let url = best["url"].as_str()?.to_string();
    let bitrate_kbps = best["averageBitrate"]
        .as_u64()
        .or_else(|| best["bitrate"].as_u64())
        .unwrap_or(128_000) as u32
        / 1000;
    let content_length = best["contentLength"]
        .as_str()
        .and_then(|s| s.parse::<u64>().ok())
        .or_else(|| best["contentLength"].as_u64());

    Some(ResolvedStream {
        url,
        user_agent: VISIONOS_UA.to_string(),
        bitrate_kbps,
        duration_sec,
        content_length,
    })
}

// Verified YouTube Music InnerTube filter params
pub const FILTER_SONGS: &str = "EgWKAQIIAWoMEAMQBBAJEAoQBRAA";
pub const FILTER_ARTISTS: &str = "EgWKAQIgAWoMEAMQBBAJEAoQBRAA";
pub const FILTER_ALBUMS: &str = "EgWKAQIYAWoMEAMQBBAJEAoQBRAA";
pub const FILTER_PLAYLISTS: &str = "Eg-KAQwIABAAGAAgACgBMABqChAEEAMQCRAFEAo%3D";

fn ytm_context() -> Value {
    json!({
        "client": {
            "clientName": CLIENT_NAME,
            "clientVersion": CLIENT_VERSION,
            "hl": "en",
            "gl": "US"
        }
    })
}

async fn post_ytm(client: &Client, path: &str, body: Value, timeout_secs: u64) -> Option<Value> {
    let res = client
        .post(format!("{YTM_BASE}/{path}?prettyPrint=false"))
        .header("User-Agent", UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body)
        .timeout(Duration::from_secs(timeout_secs))
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    res.json::<Value>().await.ok()
}

fn runs_text(v: &Value) -> String {
    v["runs"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|r| r["text"].as_str())
                .collect::<String>()
        })
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn hi_res_art(url: &str, px: u32) -> String {
    if url.contains("googleusercontent.com") || url.contains("ggpht.com") {
        let base = url
            .split('=')
            .next()
            .unwrap_or(url)
            .split('?')
            .next()
            .unwrap_or(url);
        return format!("{base}=w{px}-h{px}-l90-rj");
    }
    url.to_string()
}

fn pick_thumb(node: &Value, px: u32) -> Option<String> {
    let list = node["thumbnail"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
        .as_array()
        .or_else(|| {
            node["thumbnailRenderer"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
                .as_array()
        })
        .or_else(|| node["thumbnail"]["thumbnails"].as_array())?;
    let best = list
        .iter()
        .max_by_key(|t| t["width"].as_u64().unwrap_or(0))?;
    let raw = best["url"].as_str()?;
    Some(hi_res_art(raw, px))
}

fn pick_banner(node: &Value) -> Option<String> {
    let list = node["thumbnail"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"].as_array()?;
    let best = list
        .iter()
        .max_by_key(|t| t["width"].as_u64().unwrap_or(0) * t["height"].as_u64().unwrap_or(0))?;
    let raw = best["url"].as_str()?;
    let w = best["width"].as_u64().unwrap_or(0);
    let h = best["height"].as_u64().unwrap_or(0);
    if raw.contains("googleusercontent.com") || raw.contains("ggpht.com") {
        let base = raw
            .split('=')
            .next()
            .unwrap_or(raw)
            .split('?')
            .next()
            .unwrap_or(raw);
        if w > 0 && h > 0 && (w as f64 / h as f64) >= 1.3 {
            let target_h = (1920.0 / (w as f64 / h as f64)).round() as u32;
            return Some(format!("{base}=w1920-h{target_h}-l90-rj"));
        }
        return Some(format!("{base}=w1200-h1200-l90-rj"));
    }
    Some(raw.to_string())
}

fn parse_duration_text(s: &str) -> u64 {
    let parts: Vec<u64> = s
        .trim()
        .split(':')
        .filter_map(|p| p.trim().parse::<u64>().ok())
        .collect();
    match parts.len() {
        2 => parts[0] * 60 + parts[1],
        3 => parts[0] * 3600 + parts[1] * 60 + parts[2],
        _ => 0,
    }
}

fn is_separator(s: &str) -> bool {
    let t = s.trim();
    t.is_empty() || t == "•" || t == "·" || t == "," || t == "&" || t == "feat." || t == "ft."
}

fn is_meta_word(s: &str) -> bool {
    let l = s.trim().to_lowercase();
    matches!(
        l.as_str(),
        "song" | "video" | "album" | "single" | "ep" | "playlist" | "artist" | "episode"
    ) || l.contains("view")
        || l.contains("play")
        || l.contains("listener")
        || l.contains("audience")
        || l.contains("subscriber")
        || (l.len() == 4 && l.chars().all(|c| c.is_ascii_digit()))
}

fn is_explicit_item(item: &Value) -> bool {
    if let Some(badges) = item["badges"].as_array() {
        return badges.iter().any(|b| {
            b["musicInlineBadgeRenderer"]["icon"]["iconType"].as_str()
                == Some("MUSIC_EXPLICIT_BADGE")
        });
    }
    false
}

fn parse_track_item(
    item: &Value,
    fallback_album: Option<&str>,
    fallback_album_id: Option<&str>,
    fallback_thumb: Option<&str>,
) -> Option<Track> {
    let cols = item["flexColumns"].as_array()?;
    let title_runs = &cols.first()?["musicResponsiveListItemFlexColumnRenderer"]["text"];
    let title = runs_text(title_runs);
    if title.is_empty() {
        return None;
    }

    let video_id = item["playlistItemData"]["videoId"]
        .as_str()
        .or_else(|| {
            title_runs["runs"].as_array()?.first()?["navigationEndpoint"]["watchEndpoint"]
                ["videoId"]
                .as_str()
        })
        .or_else(|| {
            item["overlay"]["musicItemThumbnailOverlayRenderer"]["content"]
                ["musicPlayButtonRenderer"]["playNavigationEndpoint"]["watchEndpoint"]["videoId"]
                .as_str()
        })?
        .to_string();

    let mut artists = Vec::new();
    let mut artist_ids = Vec::new();
    let mut album: Option<String> = fallback_album.map(|s| s.to_string());
    let mut album_id: Option<String> = fallback_album_id.map(|s| s.to_string());
    let mut duration: u64 = 0;

    for col in cols.iter().skip(1) {
        if let Some(runs) =
            col["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"].as_array()
        {
            for r in runs {
                let text = r["text"].as_str().unwrap_or("").trim();
                if is_separator(text) {
                    continue;
                }
                let browse = r["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str();
                if let Some(bid) = browse {
                    if bid.starts_with("UC") {
                        if !artists.iter().any(|a: &String| a == text) {
                            artists.push(text.to_string());
                            artist_ids.push(bid.to_string());
                        }
                        continue;
                    }
                    if bid.starts_with("MPREb_") || bid.starts_with("OLAK5uy_") {
                        album = Some(text.to_string());
                        album_id = Some(bid.to_string());
                        continue;
                    }
                }
                if text.contains(':') && text.chars().all(|c| c.is_ascii_digit() || c == ':') {
                    duration = parse_duration_text(text);
                } else if !is_meta_word(text) && artists.is_empty() && browse.is_none() {
                    artists.push(text.to_string());
                    artist_ids.push(String::new());
                }
            }
        }
    }

    if duration == 0 {
        if let Some(fixed) = item["fixedColumns"].as_array() {
            for fc in fixed {
                let txt = runs_text(&fc["musicResponsiveListItemFixedColumnRenderer"]["text"]);
                let d = parse_duration_text(&txt);
                if d > 0 {
                    duration = d;
                    break;
                }
            }
        }
    }

    let thumb = pick_thumb(item, 226).or_else(|| fallback_thumb.map(|s| s.to_string()));

    Some(Track {
        id: video_id,
        source: "yt".to_string(),
        title,
        artists,
        artist_ids,
        album,
        album_id,
        duration,
        thumb,
        explicit: is_explicit_item(item),
        year: None,
        play_count: 0,
        stream_url: None,
        bitrate_kbps: Some(320),
        is_video: false,
    })
}

fn parse_card_from_list_item(item: &Value, kind: &str) -> Option<MediaCard> {
    let cols = item["flexColumns"].as_array()?;
    let bid = item["navigationEndpoint"]["browseEndpoint"]["browseId"]
        .as_str()
        .or_else(|| {
            cols.first()?["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"]
                .as_array()?
                .first()?["navigationEndpoint"]["browseEndpoint"]["browseId"]
                .as_str()
        })?;
    if (kind == "playlist"
        && !(bid.starts_with("VL") || bid.starts_with("PL") || bid.starts_with("RD")))
        || (kind == "artist" && !bid.starts_with("UC"))
        || (kind == "album" && !(bid.starts_with("MPREb_") || bid.starts_with("OLAK5uy_")))
    {
        return None;
    }
    let title = runs_text(&cols.first()?["musicResponsiveListItemFlexColumnRenderer"]["text"]);
    if title.is_empty() {
        return None;
    }
    let subtitle = cols
        .get(1)
        .map(|c| runs_text(&c["musicResponsiveListItemFlexColumnRenderer"]["text"]))
        .unwrap_or_else(|| kind.to_string());

    Some(MediaCard {
        kind: kind.to_string(),
        id: bid.to_string(),
        title,
        subtitle,
        thumb: pick_thumb(item, 360),
        source: "yt".to_string(),
    })
}

fn parse_card_from_two_row(item: &Value, fallback_kind: &str) -> Option<MediaCard> {
    let title_runs = &item["title"];
    let title = runs_text(title_runs);
    if title.is_empty() {
        return None;
    }
    let bid = item["navigationEndpoint"]["browseEndpoint"]["browseId"]
        .as_str()
        .or_else(|| {
            title_runs["runs"].as_array()?.first()?["navigationEndpoint"]["browseEndpoint"]
                ["browseId"]
                .as_str()
        })?;
    let kind = if bid.starts_with("UC") {
        "artist"
    } else if bid.starts_with("MPREb_") || bid.starts_with("OLAK5uy_") {
        "album"
    } else if bid.starts_with("VL") || bid.starts_with("PL") || bid.starts_with("RD") {
        "playlist"
    } else {
        fallback_kind
    };
    let subtitle = runs_text(&item["subtitle"]);

    Some(MediaCard {
        kind: kind.to_string(),
        id: bid.to_string(),
        title,
        subtitle,
        thumb: pick_thumb(item, 360),
        source: "yt".to_string(),
    })
}

fn search_results<'a>(node: &'a Value, out: &mut Vec<&'a Value>, depth: usize) {
    if depth > 24 || out.len() >= 160 {
        return;
    }
    if node.get("musicResponsiveListItemRenderer").is_some()
        || node.get("musicTwoRowItemRenderer").is_some()
    {
        out.push(node);
        return;
    }
    match node {
        Value::Array(items) => {
            for item in items {
                search_results(item, out, depth + 1);
            }
        }
        Value::Object(items) => {
            for (_, item) in items {
                search_results(item, out, depth + 1);
            }
        }
        _ => {}
    }
}
fn search_items(val: &Value) -> Option<Vec<&Value>> {
    let mut out = Vec::new();
    search_results(&val["contents"], &mut out, 0);
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}
/// Fast direct YouTube Music InnerTube rich search suggestions:
/// returns BOTH text autocomplete queries AND instant playable songs/artists/albums in ONE call!
pub async fn search_rich_suggestions(client: &Client, query: &str) -> RichSuggestions {
    let q = query.trim();
    if q.is_empty() {
        return RichSuggestions {
            queries: vec![],
            tracks: vec![],
            cards: vec![],
        };
    }
    let body = json!({
        "context": ytm_context(),
        "input": q
    });
    let Some(val) = post_ytm(client, "music/get_search_suggestions", body, 6).await else {
        return RichSuggestions {
            queries: vec![],
            tracks: vec![],
            cards: vec![],
        };
    };

    let mut queries = Vec::new();
    let mut tracks = Vec::new();
    let mut cards = Vec::new();

    if let Some(sections) = val["contents"].as_array() {
        for sec in sections {
            if let Some(items) = sec["searchSuggestionsSectionRenderer"]["contents"].as_array() {
                for item in items {
                    if let Some(sr) = item.get("searchSuggestionRenderer") {
                        let text = runs_text(&sr["suggestion"]);
                        if !text.is_empty() && !queries.contains(&text) && queries.len() < 6 {
                            queries.push(text);
                        }
                        continue;
                    }
                    if let Some(mr) = item.get("musicResponsiveListItemRenderer") {
                        // Distinguish playable songs (have videoId) from artist/album/playlist cards (have browseId)
                        if mr["playlistItemData"]["videoId"].as_str().is_some() {
                            if let Some(t) = parse_track_item(mr, None, None, None) {
                                tracks.push(t);
                            }
                        } else if let Some(bid) =
                            mr["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str()
                        {
                            let kind = if bid.starts_with("UC") {
                                "artist"
                            } else if bid.starts_with("MPREb_") || bid.starts_with("OLAK5uy_") {
                                "album"
                            } else {
                                "playlist"
                            };
                            if let Some(c) = parse_card_from_list_item(mr, kind) {
                                cards.push(c);
                            }
                        }
                    }
                }
            }
        }
    }

    RichSuggestions {
        queries,
        tracks,
        cards,
    }
}

/// YouTube Music Up-Next / Radio recommendations (`/youtubei/v1/next`, `RDAMVM{videoId}`).
pub async fn get_radio_tracks(client: &Client, video_id: &str, limit: usize) -> Vec<Track> {
    let body = json!({
        "context": ytm_context(),
        "videoId": video_id,
        "playlistId": format!("RDAMVM{video_id}"),
        "isAudioOnly": true
    });
    let Some(val) = post_ytm(client, "next", body, 8).await else {
        return vec![];
    };

    let mut out = Vec::new();
    let contents = &val["contents"]["singleColumnMusicWatchNextResultsRenderer"]["tabbedRenderer"]
        ["watchNextTabbedResultsRenderer"]["tabs"][0]["tabRenderer"]["content"]
        ["musicQueueRenderer"]["content"]["playlistPanelRenderer"]["contents"];
    if let Some(arr) = contents.as_array() {
        for item in arr {
            let p = &item["playlistPanelVideoRenderer"];
            if p.is_null() {
                continue;
            }
            let Some(vid) = p["videoId"].as_str() else {
                continue;
            };
            if vid == video_id {
                continue;
            }
            let title = runs_text(&p["title"]);
            if title.is_empty() {
                continue;
            }

            let mut artists = Vec::new();
            let mut artist_ids = Vec::new();
            let mut album: Option<String> = None;
            let mut album_id: Option<String> = None;

            if let Some(runs) = p["longBylineText"]["runs"].as_array() {
                for r in runs {
                    let txt = r["text"].as_str().unwrap_or("").trim();
                    if is_separator(txt) || is_meta_word(txt) {
                        continue;
                    }
                    if let Some(bid) =
                        r["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str()
                    {
                        if bid.starts_with("UC") {
                            artists.push(txt.to_string());
                            artist_ids.push(bid.to_string());
                            continue;
                        }
                        if bid.starts_with("MPREb_") || bid.starts_with("OLAK5uy_") {
                            album = Some(txt.to_string());
                            album_id = Some(bid.to_string());
                            continue;
                        }
                    }
                    if artists.is_empty() && !txt.is_empty() {
                        artists.push(txt.to_string());
                        artist_ids.push(String::new());
                    }
                }
            }

            let duration = parse_duration_text(&runs_text(&p["lengthText"]));
            let thumb = p["thumbnail"]["thumbnails"]
                .as_array()
                .and_then(|t| t.iter().max_by_key(|x| x["width"].as_u64().unwrap_or(0)))
                .and_then(|x| x["url"].as_str())
                .map(|u| hi_res_art(u, 226));

            out.push(Track {
                id: vid.to_string(),
                source: "yt".to_string(),
                title,
                artists,
                artist_ids,
                album,
                album_id,
                duration,
                thumb,
                explicit: false,
                year: None,
                play_count: 0,
                stream_url: None,
                bitrate_kbps: Some(128),
                is_video: false,
            });
            if out.len() >= limit {
                break;
            }
        }
    }
    out
}

pub async fn search_songs(client: &Client, query: &str, limit: usize) -> Vec<Track> {
    let body = json!({
        "context": ytm_context(),
        "query": query.trim(),
        "params": FILTER_SONGS
    });
    let Some(val) = post_ytm(client, "search", body, 7).await else {
        return vec![];
    };
    let Some(items) = search_items(&val) else {
        return vec![];
    };
    items
        .iter()
        .filter_map(|it| parse_track_item(&it["musicResponsiveListItemRenderer"], None, None, None))
        .take(limit)
        .collect()
}

pub async fn search_artists(client: &Client, query: &str, limit: usize) -> Vec<MediaCard> {
    let body = json!({
        "context": ytm_context(),
        "query": query.trim(),
        "params": FILTER_ARTISTS
    });
    let Some(val) = post_ytm(client, "search", body, 7).await else {
        return vec![];
    };
    let Some(items) = search_items(&val) else {
        return vec![];
    };
    items
        .iter()
        .filter_map(|it| {
            parse_card_from_list_item(&it["musicResponsiveListItemRenderer"], "artist")
                .or_else(|| parse_card_from_two_row(&it["musicTwoRowItemRenderer"], "artist"))
        })
        .filter(|card| card.kind == "artist")
        .take(limit)
        .collect()
}

pub async fn search_albums(client: &Client, query: &str, limit: usize) -> Vec<MediaCard> {
    let body = json!({
        "context": ytm_context(),
        "query": query.trim(),
        "params": FILTER_ALBUMS
    });
    let Some(val) = post_ytm(client, "search", body, 7).await else {
        return vec![];
    };
    let Some(items) = search_items(&val) else {
        return vec![];
    };
    items
        .iter()
        .filter_map(|it| {
            parse_card_from_list_item(&it["musicResponsiveListItemRenderer"], "album")
                .or_else(|| parse_card_from_two_row(&it["musicTwoRowItemRenderer"], "album"))
        })
        .filter(|card| card.kind == "album")
        .take(limit)
        .collect()
}

pub async fn search_playlists(client: &Client, query: &str, limit: usize) -> Vec<MediaCard> {
    search_playlist_cards(client, query, limit, FILTER_PLAYLISTS).await
}
pub async fn search_featured_playlists(
    client: &Client,
    query: &str,
    limit: usize,
) -> Vec<MediaCard> {
    search_playlist_cards(client, query, limit, "EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D").await
}
async fn search_playlist_cards(
    client: &Client,
    query: &str,
    limit: usize,
    filter: &str,
) -> Vec<MediaCard> {
    let body = json!({
        "context": ytm_context(),
        "query": query.trim(),
        "params": filter
    });
    let Some(val) = post_ytm(client, "search", body, 7).await else {
        return vec![];
    };
    let Some(items) = search_items(&val) else {
        return vec![];
    };
    items
        .iter()
        .filter_map(|it| {
            parse_card_from_list_item(&it["musicResponsiveListItemRenderer"], "playlist")
                .or_else(|| parse_card_from_two_row(&it["musicTwoRowItemRenderer"], "playlist"))
        })
        .filter(|c| {
            c.kind == "playlist"
                && (c.id.starts_with("VL") || c.id.starts_with("PL") || c.id.starts_with("RD"))
        })
        .take(limit)
        .collect()
}

/// Full YouTube Music Artist page (`UC...` browseId).
pub async fn get_artist_detail(client: &Client, browse_id: &str) -> Option<ArtistDetail> {
    let body = json!({
        "context": ytm_context(),
        "browseId": browse_id
    });
    let val = post_ytm(client, "browse", body, 9).await?;
    let mut hdr = &val["header"]["musicImmersiveHeaderRenderer"];
    if hdr.is_null() {
        hdr = &val["header"]["musicVisualHeaderRenderer"];
    }
    if hdr.is_null() {
        hdr = &val["header"]["musicHeaderRenderer"];
    }
    if hdr.is_null() {
        hdr = &val["contents"]["twoColumnBrowseResultsRenderer"]["tabs"][0]["tabRenderer"]
            ["content"]["sectionListRenderer"]["contents"][0]["musicResponsiveHeaderRenderer"];
    }
    let name = runs_text(&hdr["title"]);
    if name.is_empty() {
        return None;
    }

    let followers = runs_text(&hdr["monthlyListenerCount"])
        .is_empty()
        .then(|| {
            let subs = runs_text(
                &hdr["subscriptionButton"]["subscribeButtonRenderer"]["subscriberCountText"],
            );
            if subs.is_empty() {
                None
            } else {
                Some(format!("{subs} subscribers"))
            }
        })
        .flatten()
        .or_else(|| {
            let ml = runs_text(&hdr["monthlyListenerCount"]);
            if ml.is_empty() {
                None
            } else {
                Some(ml)
            }
        });

    let mut description = {
        let d = runs_text(&hdr["description"]);
        if d.is_empty() {
            None
        } else {
            Some(d)
        }
    };

    let banner = pick_banner(hdr);
    let thumb = pick_thumb(hdr, 544);

    let mut top_tracks = Vec::new();
    let mut albums = Vec::new();
    let mut singles = Vec::new();
    let mut related_artists = Vec::new();

    if let Some(sections) = val["contents"]["singleColumnBrowseResultsRenderer"]["tabs"][0]
        ["tabRenderer"]["content"]["sectionListRenderer"]["contents"]
        .as_array()
        .or_else(|| {
            val["contents"]["twoColumnBrowseResultsRenderer"]["secondaryContents"]
                ["sectionListRenderer"]["contents"]
                .as_array()
        })
    {
        for sec in sections {
            if let Some(bio) = sec.get("musicDescriptionShelfRenderer") {
                let d = runs_text(&bio["description"]);
                if !d.is_empty()
                    && description
                        .as_ref()
                        .map(|old| old.len() < d.len())
                        .unwrap_or(true)
                {
                    description = Some(d);
                }
            }
            if let Some(ms) = sec.get("musicShelfRenderer") {
                if let Some(items) = ms["contents"].as_array() {
                    for it in items {
                        if let Some(mut t) = parse_track_item(
                            &it["musicResponsiveListItemRenderer"],
                            None,
                            None,
                            None,
                        ) {
                            if t.artists.is_empty() {
                                t.artists.push(name.clone());
                                t.artist_ids.push(browse_id.to_string());
                            }
                            top_tracks.push(t);
                        }
                    }
                }
                // Check if "Show all" top songs playlist exists for >5 tracks
                if top_tracks.len() <= 5 {
                    if let Some(all_id) =
                        ms["bottomEndpoint"]["browseEndpoint"]["browseId"].as_str()
                    {
                        let params = ms["bottomEndpoint"]["browseEndpoint"]["params"].as_str();
                        if let Some(more) =
                            fetch_playlist_tracks_internal(client, all_id, params, 15).await
                        {
                            if more.len() > top_tracks.len() {
                                top_tracks = more
                                    .into_iter()
                                    .map(|mut t| {
                                        if t.artists.is_empty() {
                                            t.artists.push(name.clone());
                                            t.artist_ids.push(browse_id.to_string());
                                        }
                                        t
                                    })
                                    .collect();
                            }
                        }
                    }
                }
            }
            if let Some(mcs) = sec.get("musicCarouselShelfRenderer") {
                let heading =
                    runs_text(&mcs["header"]["musicCarouselShelfBasicHeaderRenderer"]["title"])
                        .to_lowercase();
                if let Some(items) = mcs["contents"].as_array() {
                    for it in items {
                        let two_row = &it["musicTwoRowItemRenderer"];
                        if heading.contains("album") {
                            if let Some(c) = parse_card_from_two_row(two_row, "album") {
                                albums.push(c);
                            }
                        } else if heading.contains("single") || heading.contains("ep") {
                            if let Some(c) = parse_card_from_two_row(two_row, "album") {
                                singles.push(c);
                            }
                        } else if heading.contains("fans might also like")
                            || heading.contains("related")
                        {
                            if let Some(c) = parse_card_from_two_row(two_row, "artist") {
                                related_artists.push(c);
                            }
                        }
                    }
                }
            }
        }
    }

    Some(ArtistDetail {
        id: browse_id.to_string(),
        source: "yt".to_string(),
        name,
        banner,
        logo: None,
        thumb,
        followers,
        description,
        top_tracks,
        albums,
        singles,
        related_artists,
    })
}

/// Full YouTube Music Album page (`MPREb_...` / `OLAK5uy_...`).
pub async fn get_album_detail(client: &Client, browse_id: &str) -> Option<AlbumDetail> {
    let body = json!({
        "context": ytm_context(),
        "browseId": browse_id
    });
    let val = post_ytm(client, "browse", body, 9).await?;

    let two_col = &val["contents"]["twoColumnBrowseResultsRenderer"];
    let rh = &two_col["tabs"][0]["tabRenderer"]["content"]["sectionListRenderer"]["contents"][0]
        ["musicResponsiveHeaderRenderer"];
    let title = runs_text(&rh["title"]);
    if title.is_empty() {
        return None;
    }
    let subtitle = runs_text(&rh["subtitle"]);
    let strapline = &rh["straplineTextOne"];
    let artist = runs_text(strapline);
    let artist_id = strapline["runs"].as_array().and_then(|arr| {
        arr.iter().find_map(|r| {
            let bid = r["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str()?;
            bid.starts_with("UC").then(|| bid.to_string())
        })
    });
    let thumb = pick_thumb(rh, 1080);

    let year = subtitle
        .split('•')
        .filter_map(|p| p.trim().parse::<u32>().ok())
        .find(|&n| (1900..=2100).contains(&n));

    let mut tracks = Vec::new();
    if let Some(secs) = two_col["secondaryContents"]["sectionListRenderer"]["contents"].as_array() {
        for sec in secs {
            if let Some(items) = sec["musicShelfRenderer"]["contents"].as_array() {
                for it in items {
                    if let Some(mut t) = parse_track_item(
                        &it["musicResponsiveListItemRenderer"],
                        Some(&title),
                        Some(browse_id),
                        thumb.as_deref(),
                    ) {
                        if t.artists.is_empty() && !artist.is_empty() {
                            t.artists.push(artist.clone());
                            t.artist_ids.push(artist_id.clone().unwrap_or_default());
                        }
                        tracks.push(t);
                    }
                }
            }
        }
    }

    Some(AlbumDetail {
        id: browse_id.to_string(),
        source: "yt".to_string(),
        title,
        subtitle,
        artist,
        artist_id,
        year,
        thumb,
        tracks,
    })
}

async fn fetch_playlist_tracks_internal(
    client: &Client,
    playlist_id: &str,
    params: Option<&str>,
    limit: usize,
) -> Option<Vec<Track>> {
    let browse_id = if playlist_id.starts_with("VL") || playlist_id.starts_with("OLAK5uy_") {
        playlist_id.to_string()
    } else {
        format!("VL{playlist_id}")
    };
    let mut body = json!({
        "context": ytm_context(),
        "browseId": browse_id
    });
    if let Some(p) = params {
        body["params"] = json!(p);
    }
    let val = post_ytm(client, "browse", body, 9).await?;

    let mut tracks = Vec::new();
    let secondary = &val["contents"]["twoColumnBrowseResultsRenderer"]["secondaryContents"]
        ["sectionListRenderer"]["contents"];
    if let Some(secs) = secondary.as_array() {
        for sec in secs {
            if let Some(items) = sec["musicPlaylistShelfRenderer"]["contents"]
                .as_array()
                .or_else(|| sec["musicShelfRenderer"]["contents"].as_array())
            {
                for it in items {
                    if let Some(t) =
                        parse_track_item(&it["musicResponsiveListItemRenderer"], None, None, None)
                    {
                        tracks.push(t);
                        if tracks.len() >= limit {
                            return Some(tracks);
                        }
                    }
                }
            }
        }
    }
    if tracks.is_empty() {
        collect_fallback_tracks(&val, &mut tracks, limit);
    }
    if tracks.is_empty() {
        None
    } else {
        Some(tracks)
    }
}

fn collect_fallback_tracks(node: &Value, out: &mut Vec<Track>, limit: usize) {
    if out.len() >= limit {
        return;
    }
    if let Some(r) = node.get("musicResponsiveListItemRenderer") {
        if let Some(t) = parse_track_item(r, None, None, None) {
            out.push(t);
        }
        return;
    }
    match node {
        Value::Object(map) => {
            for v in map.values() {
                collect_fallback_tracks(v, out, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        Value::Array(arr) => {
            for v in arr {
                collect_fallback_tracks(v, out, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        _ => {}
    }
}

/// Full YouTube Music Playlist page (`VL...` / `PL...` / `RDCLAK...`).
// Read only the playlist shelf. Empty playlists may contain recommendations.
fn playlist_tracks(page: &Value) -> Vec<Track> {
    let content = &page["contents"];
    let sections = [
        &content["twoColumnBrowseResultsRenderer"]["secondaryContents"]["sectionListRenderer"]
            ["contents"],
        &content["singleColumnBrowseResultsRenderer"]["tabs"][0]["tabRenderer"]["content"]
            ["sectionListRenderer"]["contents"],
        &content["sectionListRenderer"]["contents"],
    ];
    for renderer in ["musicPlaylistShelfRenderer", "musicShelfRenderer"] {
        for group in sections {
            for section in group.as_array().into_iter().flatten() {
                let shelf = &section[renderer];
                if renderer == "musicShelfRenderer" && !runs_text(&shelf["title"]).is_empty() {
                    continue;
                }
                if let Some(items) = shelf["contents"].as_array() {
                    return items
                        .iter()
                        .filter_map(|item| {
                            parse_track_item(
                                &item["musicResponsiveListItemRenderer"],
                                None,
                                None,
                                None,
                            )
                        })
                        .take(80)
                        .collect();
                }
            }
        }
    }
    Vec::new()
}

pub async fn get_playlist_detail(client: &Client, playlist_id: &str) -> Option<PlaylistDetail> {
    let browse_id = if playlist_id.starts_with("VL") {
        playlist_id.to_string()
    } else {
        format!("VL{playlist_id}")
    };
    let body = json!({
        "context": ytm_context(),
        "browseId": browse_id
    });
    let val = post_ytm(client, "browse", body, 9).await?;

    let mut rh = &val["contents"]["twoColumnBrowseResultsRenderer"]["tabs"][0]["tabRenderer"]
        ["content"]["sectionListRenderer"]["contents"][0]["musicResponsiveHeaderRenderer"];
    if rh.is_null() {
        rh = &val["header"]["musicDetailHeaderRenderer"];
    }
    if rh.is_null() {
        rh = &val["header"]["musicEditablePlaylistDetailHeaderRenderer"]["header"]
            ["musicDetailHeaderRenderer"];
    }
    let title = {
        let t = runs_text(&rh["title"]);
        if t.is_empty() {
            let alt = runs_text(
                &val["header"]["musicEditablePlaylistDetailHeaderRenderer"]["header"]
                    ["musicDetailHeaderRenderer"]["title"],
            );
            if alt.is_empty() {
                "Playlist".to_string()
            } else {
                alt
            }
        } else {
            t
        }
    };
    let subtitle = {
        let s = runs_text(&rh["subtitle"]);
        if s.is_empty() {
            runs_text(&rh["straplineTextOne"])
        } else {
            s
        }
    };
    let thumb = pick_thumb(rh, 1080);

    let tracks = playlist_tracks(&val);
    let final_thumb = thumb.or_else(|| tracks.first().and_then(|t| t.thumb.clone()));
    Some(PlaylistDetail {
        id: playlist_id.to_string(),
        source: "yt".to_string(),
        title,
        subtitle,
        thumb: final_thumb,
        tracks,
    })
}

// Fetch catalogue metadata independently of the artist hero. Never resolve audio.
pub async fn get_artist_releases(
    client: &Client,
    artist_id: &str,
    singles: bool,
) -> (Vec<MediaCard>, bool) {
    if !artist_id.starts_with("UC") {
        return (Vec::new(), false);
    }
    let mut body = json!({
        "context": ytm_context(),
        "browseId": format!("MPAD{artist_id}"),
        "params": if singles { "ggMIegYIAhoCAQI=" } else { "ggMIegYIARoCAQI=" }
    });
    let mut rows = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut tokens = std::collections::HashSet::new();
    for _ in 0..7 {
        let Some(data) = post_ytm(client, "browse", body, 4).await else {
            return (rows, true);
        };
        let mut continuation = None;
        collect_release_cards(&data, &mut rows, &mut seen, &mut continuation);
        if rows.len() > 200 {
            rows.truncate(200);
            return (rows, true);
        }
        let Some(token) = continuation else {
            return (rows, false);
        };
        if !tokens.insert(token.clone()) || rows.len() >= 200 {
            return (rows, true);
        }
        body = json!({"context":ytm_context(),"continuation":token});
    }
    (rows, true)
}
fn collect_release_cards(
    node: &Value,
    out: &mut Vec<MediaCard>,
    seen: &mut std::collections::HashSet<String>,
    continuation: &mut Option<String>,
) {
    if out.len() > 200 {
        return;
    }
    if let Some(item) = node.get("musicTwoRowItemRenderer") {
        if let Some(card) = parse_card_from_two_row(item, "album") {
            if card.kind == "album" && seen.insert(card.id.clone()) {
                out.push(card);
            }
        }
        return;
    }
    if let Some(item) = node.get("continuationItemRenderer") {
        if let Some(token) = item["continuationEndpoint"]["continuationCommand"]["token"]
            .as_str()
            .or_else(|| item["continuationEndpoint"]["browseEndpoint"]["continuation"].as_str())
        {
            *continuation = Some(token.to_string());
        }
        return;
    }
    match node {
        Value::Array(items) => {
            for item in items {
                collect_release_cards(item, out, seen, continuation);
            }
        }
        Value::Object(items) => {
            for item in items.values() {
                collect_release_cards(item, out, seen, continuation);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod catalogue_parity_tests {
    use super::*;
    #[test]
    fn playlist_card_uses_title_run_endpoint() {
        let item = json!({"flexColumns":[{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":"Demo playlist","navigationEndpoint":{"browseEndpoint":{"browseId":"VL-demo"}}}]}}}]});
        let card = parse_card_from_list_item(&item, "playlist").unwrap();
        assert_eq!(card.id, "VL-demo");
        assert_eq!(card.title, "Demo playlist");
    }
    #[test]
    fn search_finds_cards_outside_first_shelf() {
        let val = json!({"contents":{"sections":[{"musicShelfRenderer":{"contents":[]}},{"musicShelfRenderer":{"contents":[{"musicResponsiveListItemRenderer":{"flexColumns":[]}}]}}]}});
        assert_eq!(search_items(&val).unwrap().len(), 1);
    }

    #[test]
    fn empty_playlist_does_not_import_recommendations() {
        let song = json!({"musicResponsiveListItemRenderer":{"playlistItemData":{"videoId":"fixture"},"flexColumns":[{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":"Demo"}]}}}]}});
        let mut page = json!({"contents":{"sectionListRenderer":{"contents":[
            {"musicPlaylistShelfRenderer":{"contents":[]}},
            {"musicShelfRenderer":{"contents":[song.clone()]}}
        ]}}});
        assert!(playlist_tracks(&page).is_empty());
        page["contents"]["sectionListRenderer"]["contents"][0]["musicPlaylistShelfRenderer"]
            ["contents"] = json!([song]);
        assert_eq!(playlist_tracks(&page).len(), 1);
    }
}

/// Read public profile links from the exact channel's About metadata.
pub async fn artist_profile_links(client: &Client, id: &str) -> Option<Vec<String>> {
    if id.len() != 24
        || !id.starts_with("UC")
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return None;
    }
    let mut res = client
        .get(format!("https://www.youtube.com/channel/{id}/about"))
        .header("User-Agent", UA)
        .header("Accept-Language", "en-US,en;q=0.9")
        .timeout(Duration::from_secs(5))
        .send()
        .await
        .ok()?;
    if !res.status().is_success() || res.url().host_str() != Some("www.youtube.com") {
        return None;
    }
    let mut body = Vec::new();
    while let Some(chunk) = res.chunk().await.ok()? {
        if body.len() + chunk.len() > 2_500_000 {
            return None;
        }
        body.extend_from_slice(&chunk);
    }
    let html = std::str::from_utf8(&body).ok()?;
    let marker = html.find("var ytInitialData =")?;
    let raw = html[marker + "var ytInitialData =".len()..].trim_start();
    let data = serde_json::Deserializer::from_str(raw)
        .into_iter::<Value>()
        .next()?
        .ok()?;
    Some(extract_profile_links(&data))
}

fn profile_url(raw: &str) -> Option<String> {
    let mut url = reqwest::Url::parse(raw).ok()?;
    if url.host_str() == Some("www.youtube.com") && url.path() == "/redirect" {
        let target = url
            .query_pairs()
            .find(|(key, _)| key == "q")?
            .1
            .into_owned();
        url = reqwest::Url::parse(&target).ok()?;
    }
    let host = url.host_str()?.trim_start_matches("www.");
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() == "/"
        || !matches!(
            host,
            "instagram.com"
                | "facebook.com"
                | "x.com"
                | "twitter.com"
                | "tiktok.com"
                | "youtube.com"
        )
    {
        return None;
    }
    if matches!(host, "youtube.com")
        && !url.path().starts_with("/@")
        && !url.path().starts_with("/channel/")
    {
        return None;
    }
    url.set_fragment(None);
    Some(url.to_string())
}
fn extract_profile_links(data: &Value) -> Vec<String> {
    fn walk(node: &Value, about: bool, depth: usize, found: &mut Vec<String>) {
        if depth > 35 || found.len() >= 12 {
            return;
        }
        match node {
            Value::Object(map) => {
                for (key, value) in map {
                    let about = about
                        || matches!(
                            key.as_str(),
                            "channelAboutFullMetadataRenderer"
                                | "aboutChannelViewModel"
                                | "channelExternalLinkViewModel"
                        );
                    if about && key == "urlEndpoint" {
                        if let Some(url) = value["url"].as_str().and_then(profile_url) {
                            if !found.contains(&url) {
                                found.push(url);
                            }
                        }
                    }
                    walk(value, about, depth + 1, found);
                }
            }
            Value::Array(items) => {
                for item in items {
                    walk(item, about, depth + 1, found);
                }
            }
            _ => {}
        }
    }
    let mut found = Vec::new();
    walk(data, false, 0, &mut found);
    found
}
#[cfg(test)]
mod profile_link_tests {
    use super::*;
    #[test]
    fn links_are_scoped_to_about_and_unwrapped_without_following() {
        let data = json!({"unrelated":{"urlEndpoint":{"url":"https://instagram.com/unrelated"}},
        "aboutChannelViewModel":{"links":[
            {"urlEndpoint":{"url":"https://www.youtube.com/redirect?q=https%3A%2F%2Finstagram.com%2Fdemo"}},
            {"urlEndpoint":{"url":"https://instagram.com.evil.invalid/demo"}},
            {"urlEndpoint":{"url":"https://x.com/demo"}}
        ]}});
        assert_eq!(
            extract_profile_links(&data),
            vec!["https://instagram.com/demo", "https://x.com/demo"]
        );
    }
}
