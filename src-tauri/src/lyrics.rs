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
        .header(
            "User-Agent",
            "VYUNE-Desktop/0.1 (https://github.com/vav7/Vyune)",
        )
        .timeout(Duration::from_secs(6))
        .send()
        .await;
    if let Ok(response) = res.and_then(reqwest::Response::error_for_status) {
        if let Ok(json) = response.json::<Value>().await {
            if let Some(sheet) = lrclib_sheet(&json) {
                return Some(sheet);
            }
        }
    }

    // Fuzzy search fallback on LRCLIB
    let query = format!("{} {}", title, artist).trim().to_string();
    let sres = client
        .get("https://lrclib.net/api/search")
        .query(&[("q", query)])
        .header(
            "User-Agent",
            "VYUNE-Desktop/0.1 (https://github.com/vav7/Vyune)",
        )
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !sres.status().is_success() {
        return None;
    }
    let arr: Vec<Value> = sres.json().await.ok()?;
    arr.iter()
        .filter_map(|item| {
            let delta = duration_error(duration, item["duration"].as_f64()?)?;
            let sheet = lrclib_sheet(item)?;
            Some(((!sheet.synced, delta), sheet))
        })
        .min_by_key(|(rank, _)| *rank)
        .map(|(_, sheet)| sheet)
}

fn duration_error(expected: u64, actual: f64) -> Option<u64> {
    if expected == 0 || actual == 0.0 {
        return Some(0);
    }
    let error = expected.abs_diff(actual.round() as u64);
    (error <= 8).then_some(error)
}

fn lrclib_sheet(item: &Value) -> Option<LyricsPayload> {
    let lines = item["syncedLyrics"]
        .as_str()
        .map(parse_lrc)
        .unwrap_or_default();
    let plain = item["plainLyrics"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .map(str::to_owned);
    let synced = lines.iter().any(|line| !line.text.is_empty());
    if !synced && plain.is_none() {
        return None;
    }
    Some(LyricsPayload {
        source: "lrclib".into(),
        synced,
        lines,
        plain,
        ttml: None,
    })
}

pub async fn fetch_netease(
    client: &Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<LyricsPayload> {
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
    let song_id = sjson["result"]["songs"]
        .as_array()?
        .iter()
        .filter_map(|item| {
            let delta = duration_error(duration, item["duration"].as_f64()? / 1000.0)?;
            Some((delta, item["id"].as_u64()?))
        })
        .min_by_key(|(delta, _)| *delta)?
        .1;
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
    if !lines.iter().any(|line| !line.text.is_empty()) {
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
    // Return the first synced match without waiting for an unrelated provider timeout.
    let primary = fetch_lrclib(client, title, artist, duration);
    let backup = fetch_netease(client, title, artist, duration);
    tokio::pin!(primary, backup);
    tokio::select! {
        biased;
        first = &mut primary => choose_result(first, backup).await,
        first = &mut backup => choose_result(first, primary).await,
    }
}

async fn choose_result(
    first: Option<LyricsPayload>,
    pending: impl std::future::Future<Output = Option<LyricsPayload>>,
) -> Option<LyricsPayload> {
    if first.as_ref().is_some_and(|sheet| sheet.synced) {
        return first;
    }
    pending
        .await
        .filter(|sheet| sheet.synced || first.is_none())
        .or(first)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn skip_blank_timestamps_and_preserve_plain_fallback() {
        let mut data = json!({"syncedLyrics":"[00:01.00]   "});
        assert!(lrclib_sheet(&data).is_none());
        data["plainLyrics"] = Value::from("fixture");
        assert!(!lrclib_sheet(&data).unwrap().synced);
        assert!(duration_error(180, 330.).is_none());
    }
    #[tokio::test]
    async fn first_synced_match_does_not_wait_for_a_stalled_source() {
        let sheet = lrclib_sheet(&json!({"syncedLyrics":"[00:01.00]fixture"}));
        let fast = choose_result(sheet, std::future::pending());
        assert!(
            tokio::time::timeout(Duration::from_secs(1), fast)
                .await
                .unwrap()
                .unwrap()
                .synced
        );
    }
}
