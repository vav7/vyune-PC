use std::collections::HashSet;
use std::time::Duration;

use base64::Engine;
use cipher::{generic_array::GenericArray, BlockDecrypt, KeyInit};
use des::Des;
use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use serde_json::Value;

use crate::matcher::{clean_title, score_candidate};
use crate::models::{AlbumDetail, ArtistDetail, MediaCard, PlaylistDetail, Track};

const SAAVN_API: &str = "https://www.jiosaavn.com/api.php";
const DES_KEY: &[u8; 8] = b"38346591";
const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

static STREAM_QUALITY_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"_(12|48|96|160|320)\.(mp4|aac|mp3)([?#]|$)").expect("valid regex"));

pub fn html_unescape(s: &str) -> String {
    s.replace("&quot;", "\"")
        .replace("&amp;", "&")
        .replace("&#039;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .trim()
        .to_string()
}

pub fn upscale_image(url: Option<&str>) -> Option<String> {
    let raw = url?.trim();
    if raw.is_empty() {
        return None;
    }
    let https = if let Some(rest) = raw.strip_prefix("http://") {
        format!("https://{rest}")
    } else {
        raw.to_string()
    };
    Some(
        https
            .replace("-50x50.", "-500x500.")
            .replace("-150x150.", "-500x500.")
            .replace("_50x50.", "-500x500.")
            .replace("_150x150.", "-500x500."),
    )
}

/// Pure-Rust DES-ECB decryption for JioSaavn `encrypted_media_url`.
pub fn decrypt_media_url(encrypted: &str) -> Option<String> {
    let mut bytes = base64::engine::general_purpose::STANDARD
        .decode(encrypted.trim())
        .ok()?;
    let cipher = Des::new_from_slice(DES_KEY).ok()?;
    for chunk in bytes.chunks_exact_mut(8) {
        cipher.decrypt_block(GenericArray::from_mut_slice(chunk));
    }
    // Strip PKCS5/zero padding safely
    while let Some(&last) = bytes.last() {
        if last <= 0x1f {
            bytes.pop();
        } else {
            break;
        }
    }
    let s = String::from_utf8(bytes).ok()?.trim().to_string();
    if s.starts_with("http") {
        Some(s)
    } else {
        None
    }
}

fn upgrade_stream_url(decrypted: &str, has_320: bool) -> (String, u32) {
    let target_kbps = if has_320 { 320 } else { 160 };
    if let Some(m) = STREAM_QUALITY_RE.find(decrypted) {
        if let Some(caps) = STREAM_QUALITY_RE.captures(decrypted) {
            let ext = caps.get(2).map(|x| x.as_str()).unwrap_or("mp4");
            let delim = caps.get(3).map(|x| x.as_str()).unwrap_or("");
            let upgraded = format!(
                "{}_{}.{}{}{}",
                &decrypted[..m.start()],
                target_kbps,
                ext,
                delim,
                &decrypted[m.end()..]
            );
            return (upgraded, target_kbps);
        }
    }
    (decrypted.to_string(), 96)
}

fn parse_u64(v: &Value) -> u64 {
    if let Some(n) = v.as_u64() {
        return n;
    }
    if let Some(s) = v.as_str() {
        return s.parse::<u64>().unwrap_or(0);
    }
    0
}

fn parse_artists(item: &Value) -> Vec<String> {
    let mi = &item["more_info"];
    if let Some(arr) = mi["artistMap"]["primary_artists"].as_array() {
        let names: Vec<String> = arr
            .iter()
            .filter_map(|a| a["name"].as_str())
            .map(html_unescape)
            .filter(|n| !n.is_empty())
            .collect();
        if !names.is_empty() {
            return names;
        }
    }
    for key in ["primary_artists", "singers", "music"] {
        if let Some(s) = mi[key].as_str() {
            let names: Vec<String> = s
                .split(',')
                .map(|p| html_unescape(p))
                .filter(|n| !n.is_empty())
                .collect();
            if !names.is_empty() {
                return names;
            }
        }
    }
    if let Some(sub) = item["subtitle"].as_str() {
        if let Some(first) = sub.split(" - ").next() {
            let names: Vec<String> = first
                .split(',')
                .map(|p| html_unescape(p))
                .filter(|n| !n.is_empty())
                .collect();
            if !names.is_empty() {
                return names;
            }
        }
    }
    vec![]
}

pub fn map_track(item: &Value) -> Option<Track> {
    let id = item["id"].as_str()?.trim();
    if id.is_empty() {
        return None;
    }
    let raw_title = item["title"]
        .as_str()
        .or_else(|| item["name"].as_str())
        .unwrap_or("");
    let title = html_unescape(raw_title);
    if title.is_empty() {
        return None;
    }

    let mi = &item["more_info"];
    let artists = parse_artists(item);
    let album = mi["album"]
        .as_str()
        .or_else(|| item["album"].as_str())
        .or_else(|| item["album"]["name"].as_str())
        .map(html_unescape)
        .filter(|s| !s.is_empty());
    let album_id = mi["album_id"]
        .as_str()
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty());

    let duration = parse_u64(&mi["duration"]).max(parse_u64(&item["duration"]));
    let play_count = parse_u64(&item["play_count"]).max(parse_u64(&mi["play_count"]));
    let explicit = item["explicit_content"].as_str() == Some("1")
        || item["explicit_content"].as_u64() == Some(1)
        || mi["explicit_content"].as_str() == Some("1");
    let year = item["year"]
        .as_str()
        .and_then(|s| s.parse::<u32>().ok())
        .or_else(|| item["year"].as_u64().map(|n| n as u32));

    let has_320 = mi["320kbps"].as_str() == Some("true")
        || mi["320kbps"].as_bool() == Some(true)
        || mi["320kbps"].as_u64() == Some(1);

    let (stream_url, bitrate_kbps) = mi["encrypted_media_url"]
        .as_str()
        .and_then(decrypt_media_url)
        .map(|u| {
            let (upgraded, kbps) = upgrade_stream_url(&u, has_320);
            (Some(upgraded), Some(kbps))
        })
        .unwrap_or((None, None));

    Some(Track {
        id: id.to_string(),
        source: "saavn".to_string(),
        title,
        artists,
        artist_ids: vec![],
        album,
        album_id,
        duration,
        thumb: upscale_image(item["image"].as_str()),
        explicit,
        year,
        play_count,
        stream_url,
        bitrate_kbps,
        is_video: false,
    })
}

fn map_card(item: &Value, kind: &str) -> Option<MediaCard> {
    let id = item["id"].as_str()?.trim();
    if id.is_empty() {
        return None;
    }
    let title = html_unescape(item["title"].as_str().or_else(|| item["name"].as_str())?);
    if title.is_empty() {
        return None;
    }
    let subtitle = item["subtitle"]
        .as_str()
        .or_else(|| item["more_info"]["artistMap"]["primary_artists"][0]["name"].as_str())
        .or_else(|| item["description"].as_str())
        .map(html_unescape)
        .unwrap_or_else(|| kind.to_string());

    Some(MediaCard {
        kind: kind.to_string(),
        id: id.to_string(),
        title,
        subtitle,
        thumb: upscale_image(item["image"].as_str()),
        source: "saavn".to_string(),
    })
}

async fn api_get(client: &Client, params: &[(&str, &str)]) -> Option<Value> {
    let mut query: Vec<(&str, &str)> = vec![
        ("_format", "json"),
        ("_marker", "0"),
        ("api_version", "4"),
        ("ctx", "web6dot0"),
    ];
    query.extend_from_slice(params);

    let res = client
        .get(SAAVN_API)
        .query(&query)
        .header("User-Agent", UA)
        .header("Accept", "application/json")
        .header("Accept-Language", "en-US,en;q=0.9")
        .header("Cookie", "explicit_content=1")
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    res.json::<Value>().await.ok()
}

pub async fn search_tracks(client: &Client, query: &str, limit: usize) -> Vec<Track> {
    let q = query.trim();
    if q.is_empty() {
        return vec![];
    }
    let limit_s = limit.min(40).to_string();
    let Some(json) = api_get(
        client,
        &[
            ("__call", "search.getResults"),
            ("p", "1"),
            ("n", &limit_s),
            ("q", q),
        ],
    )
    .await
    else {
        return vec![];
    };

    let mut tracks: Vec<Track> = json["results"]
        .as_array()
        .map(|arr| arr.iter().filter_map(map_track).collect())
        .unwrap_or_default();

    // Prefer explicit versions when deduplicating identical songs
    tracks.sort_by_key(|t| std::cmp::Reverse(t.explicit));

    let mut seen = HashSet::new();
    let mut out = Vec::with_capacity(tracks.len());
    for t in tracks {
        let primary = t.artists.first().map(|s| clean_title(s)).unwrap_or_default();
        let key = format!("{}|{}|{}", clean_title(&t.title), primary, t.explicit);
        if seen.insert(key) {
            out.push(t);
        }
    }
    out
}

#[allow(dead_code)]
pub async fn search_albums(client: &Client, query: &str, limit: usize) -> Vec<MediaCard> {
    let limit_s = limit.min(24).to_string();
    let Some(json) = api_get(
        client,
        &[
            ("__call", "search.getAlbumResults"),
            ("p", "1"),
            ("n", &limit_s),
            ("q", query),
        ],
    )
    .await
    else {
        return vec![];
    };
    json["results"]
        .as_array()
        .map(|arr| arr.iter().filter_map(|v| map_card(v, "album")).collect())
        .unwrap_or_default()
}

#[allow(dead_code)]
pub async fn search_playlists(client: &Client, query: &str, limit: usize) -> Vec<MediaCard> {
    let limit_s = limit.min(24).to_string();
    let Some(json) = api_get(
        client,
        &[
            ("__call", "search.getPlaylistResults"),
            ("p", "1"),
            ("n", &limit_s),
            ("q", query),
        ],
    )
    .await
    else {
        return vec![];
    };
    json["results"]
        .as_array()
        .map(|arr| arr.iter().filter_map(|v| map_card(v, "playlist")).collect())
        .unwrap_or_default()
}

#[allow(dead_code)]
pub async fn search_artists(client: &Client, query: &str, limit: usize) -> Vec<MediaCard> {
    let limit_s = limit.min(24).to_string();
    let Some(json) = api_get(
        client,
        &[
            ("__call", "search.getArtistResults"),
            ("p", "1"),
            ("n", &limit_s),
            ("q", query),
        ],
    )
    .await
    else {
        return vec![];
    };
    json["results"]
        .as_array()
        .map(|arr| arr.iter().filter_map(|v| map_card(v, "artist")).collect())
        .unwrap_or_default()
}

pub async fn get_song_details(client: &Client, id: &str) -> Option<Track> {
    let json = api_get(
        client,
        &[("__call", "song.getDetails"), ("pids", id)],
    )
    .await?;
    let raw = json["songs"]
        .as_array()
        .and_then(|a| a.first())
        .or_else(|| json.get(id))
        .or_else(|| json.as_object().and_then(|m| m.values().next()))?;
    map_track(raw)
}

pub async fn find_best_match(
    client: &Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<Track> {
    let q = format!("{} {}", title, artist).trim().to_string();
    let candidates = search_tracks(client, &q, 10).await;
    candidates
        .into_iter()
        .filter(|t| t.stream_url.is_some())
        .map(|t| {
            let s = score_candidate(&t, title, artist, duration);
            (s, t)
        })
        .filter(|(s, _)| *s >= 90)
        .max_by_key(|(s, _)| *s)
        .map(|(_, t)| t)
}

pub async fn get_album_detail(client: &Client, id: &str) -> Option<AlbumDetail> {
    let json = api_get(
        client,
        &[("__call", "content.getAlbumDetails"), ("albumid", id)],
    )
    .await?;
    let title = html_unescape(json["title"].as_str().unwrap_or("Album"));
    let tracks: Vec<Track> = json["list"]
        .as_array()
        .map(|arr| arr.iter().filter_map(map_track).collect())
        .unwrap_or_default();
    let artist = json["subtitle"]
        .as_str()
        .map(html_unescape)
        .filter(|s| !s.is_empty())
        .or_else(|| tracks.first().and_then(|t| t.artists.first().cloned()))
        .unwrap_or_default();
    let year = json["year"]
        .as_str()
        .and_then(|s| s.parse::<u32>().ok())
        .or_else(|| json["year"].as_u64().map(|n| n as u32));

    Some(AlbumDetail {
        id: id.to_string(),
        source: "saavn".to_string(),
        title,
        subtitle: artist.clone(),
        artist,
        artist_id: None,
        year,
        thumb: upscale_image(json["image"].as_str()),
        tracks,
    })
}

pub async fn get_playlist_detail(client: &Client, id: &str) -> Option<PlaylistDetail> {
    let json = api_get(
        client,
        &[
            ("__call", "playlist.getDetails"),
            ("listid", id),
            ("n", "80"),
            ("p", "1"),
        ],
    )
    .await?;
    let title = html_unescape(json["title"].as_str().unwrap_or("Playlist"));
    let subtitle = json["subtitle"]
        .as_str()
        .or_else(|| json["header_desc"].as_str())
        .map(html_unescape)
        .unwrap_or_default();
    let tracks: Vec<Track> = json["list"]
        .as_array()
        .map(|arr| arr.iter().filter_map(map_track).collect())
        .unwrap_or_default();

    Some(PlaylistDetail {
        id: id.to_string(),
        source: "saavn".to_string(),
        title,
        subtitle,
        thumb: upscale_image(json["image"].as_str()),
        tracks,
    })
}

pub async fn get_artist_detail(client: &Client, id: &str) -> Option<ArtistDetail> {
    let json = api_get(
        client,
        &[
            ("__call", "artist.getArtistPageDetails"),
            ("artistId", id),
            ("n_song", "20"),
            ("n_album", "16"),
            ("category", ""),
            ("sort_order", "desc"),
            ("type", ""),
        ],
    )
    .await?;
    let name = html_unescape(json["name"].as_str().unwrap_or("Artist"));
    let followers = json["follower_count"].as_str().map(|s| s.to_string());
    let top_tracks: Vec<Track> = json["topSongs"]
        .as_array()
        .map(|arr| arr.iter().filter_map(map_track).collect())
        .unwrap_or_default();
    let albums: Vec<MediaCard> = json["topAlbums"]
        .as_array()
        .map(|arr| arr.iter().filter_map(|v| map_card(v, "album")).collect())
        .unwrap_or_default();

    Some(ArtistDetail {
        id: id.to_string(),
        source: "saavn".to_string(),
        name,
        banner: None, // Upgraded by Apple Music HD banner lookup!
        logo: None,
        thumb: upscale_image(json["image"].as_str()),
        followers,
        description: None,
        top_tracks,
        albums,
        singles: vec![],
        related_artists: vec![],
    })
}

/// Fast direct JioSaavn launchpad data (top charts, new releases, featured playlists).
#[allow(dead_code)]
pub async fn get_launch_data(client: &Client) -> Option<Value> {
    api_get(
        client,
        &[
            ("__call", "webapi.getLaunchData"),
            ("includeMetaTags", "1"),
        ],
    )
    .await
}
