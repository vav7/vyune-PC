use std::time::Duration;

use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use serde_json::Value;

use crate::models::{LyricLine, LyricsPayload};

static LRC_TIME_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]").expect("valid regex"));

pub fn parse_lrc(raw: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    for line in raw.lines() {
        let mut text_start = 0;
        let mut times = Vec::new();
        for cap in LRC_TIME_RE.captures_iter(line) {
            let Some(m) = cap.get(0) else { continue };
            let mins = cap[1].parse::<u64>().unwrap_or(0);
            let secs = cap[2].parse::<u64>().unwrap_or(0);
            let frac_s = cap.get(3).map(|x| x.as_str()).unwrap_or("0");
            let ms = match frac_s.len() {
                1 => frac_s.parse::<u64>().unwrap_or(0) * 100,
                2 => frac_s.parse::<u64>().unwrap_or(0) * 10,
                _ => frac_s[..3.min(frac_s.len())].parse::<u64>().unwrap_or(0),
            };
            times.push(mins * 60_000 + secs * 1000 + ms);
            text_start = m.end();
        }
        if times.is_empty() {
            continue;
        }
        let text = line[text_start..].trim().to_string();
        for time_ms in times {
            lines.push(LyricLine {
                time_ms,
                text: text.clone(),
            });
        }
    }
    lines.sort_by_key(|l| l.time_ms);
    lines
}

pub async fn fetch_lrclib(
    client: &Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<LyricsPayload> {
    let mut params = vec![
        ("track_name", title.to_string()),
        ("artist_name", artist.to_string()),
    ];
    if duration > 0 {
        params.push(("duration", duration.to_string()));
    }

    let res = client
        .get("https://lrclib.net/api/get")
        .query(&params)
        .header("User-Agent", "VYUNE-Desktop/0.1 (https://github.com/vav7/Vyune)")
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;

    if res.status().is_success() {
        let json: Value = res.json().await.ok()?;
        if let Some(synced) = json["syncedLyrics"].as_str().filter(|s| !s.trim().is_empty()) {
            let lines = parse_lrc(synced);
            if !lines.is_empty() {
                return Some(LyricsPayload {
                    source: "lrclib".to_string(),
                    synced: true,
                    lines,
                    plain: json["plainLyrics"].as_str().map(|s| s.to_string()),
                    ttml: None,
                });
            }
        }
        if let Some(plain) = json["plainLyrics"].as_str().filter(|s| !s.trim().is_empty()) {
            return Some(LyricsPayload {
                source: "lrclib".to_string(),
                synced: false,
                lines: vec![],
                plain: Some(plain.to_string()),
                ttml: None,
            });
        }
    }

    // Fuzzy search fallback on LRCLIB
    let query = format!("{} {}", title, artist).trim().to_string();
    let sres = client
        .get("https://lrclib.net/api/search")
        .query(&[("q", query)])
        .header("User-Agent", "VYUNE-Desktop/0.1 (https://github.com/vav7/Vyune)")
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !sres.status().is_success() {
        return None;
    }
    let arr: Vec<Value> = sres.json().await.ok()?;
    let best = arr
        .iter()
        .filter(|item| item["syncedLyrics"].as_str().is_some())
        .min_by_key(|item| {
            let d = item["duration"].as_f64().unwrap_or(0.0) as u64;
            if duration == 0 || d == 0 {
                0
            } else {
                d.abs_diff(duration)
            }
        })
        .or_else(|| arr.first())?;

    if let Some(synced) = best["syncedLyrics"].as_str().filter(|s| !s.trim().is_empty()) {
        let lines = parse_lrc(synced);
        if !lines.is_empty() {
            return Some(LyricsPayload {
                source: "lrclib".to_string(),
                synced: true,
                lines,
                plain: best["plainLyrics"].as_str().map(|s| s.to_string()),
                ttml: None,
            });
        }
    }
    best["plainLyrics"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .map(|plain| LyricsPayload {
            source: "lrclib".to_string(),
            synced: false,
            lines: vec![],
            plain: Some(plain.to_string()),
            ttml: None,
        })
}

pub async fn fetch_netease(client: &Client, title: &str, artist: &str) -> Option<LyricsPayload> {
    let q = format!("{} {}", title, artist).trim().to_string();
    let search_res = client
        .get("https://music.xianqiao.wang/neteaseapiv2/search")
        .query(&[("keywords", q.as_str()), ("limit", "5"), ("type", "1")])
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !search_res.status().is_success() {
        return None;
    }
    let sjson: Value = search_res.json().await.ok()?;
    let song_id = sjson["result"]["songs"][0]["id"].as_u64()?;
    let lyric_res = client
        .get("https://music.xianqiao.wang/neteaseapiv2/lyric")
        .query(&[("id", song_id.to_string())])
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !lyric_res.status().is_success() {
        return None;
    }
    let ljson: Value = lyric_res.json().await.ok()?;
    let lrc = ljson["lrc"]["lyric"].as_str()?;
    let lines = parse_lrc(lrc);
    if lines.is_empty() {
        return None;
    }
    Some(LyricsPayload {
        source: "netease".to_string(),
        synced: true,
        lines,
        plain: None,
        ttml: None,
    })
}

/// Concurrently fetches synced lyrics from LRCLIB (primary) and NetEase (backup).
pub async fn fetch_lyrics(
    client: &Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<LyricsPayload> {
    let (lrc_res, ne_res) = tokio::join!(
        fetch_lrclib(client, title, artist, duration),
        fetch_netease(client, title, artist)
    );
    if let Some(ref l) = lrc_res {
        if l.synced {
            return lrc_res;
        }
    }
    if let Some(ref n) = ne_res {
        if n.synced {
            return ne_res;
        }
    }
    lrc_res.or(ne_res)
}
