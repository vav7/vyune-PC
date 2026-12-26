use std::time::Duration;

use reqwest::Client;
use serde_json::{json, Value};

const YTM_BASE: &str = "https://music.youtube.com/youtubei/v1";
const CLIENT_NAME: &str = "WEB_REMIX";
const CLIENT_VERSION: &str = "1.20250115.01.00";
const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

/// Fast direct YouTube Music InnerTube search suggestions (zero server, zero JS wrapper).
pub async fn search_suggestions(client: &Client, query: &str) -> Vec<String> {
    let q = query.trim();
    if q.is_empty() {
        return vec![];
    }
    let body = json!({
        "context": ytm_context(),
        "input": q
    });
    let Ok(res) = client
        .post(format!("{YTM_BASE}/music/get_search_suggestions?prettyPrint=false"))
        .header("User-Agent", UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body)
        .timeout(Duration::from_secs(4))
        .send()
        .await
    else {
        return vec![];
    };
    let Ok(val) = res.json::<Value>().await else {
        return vec![];
    };

    let mut out = Vec::new();
    if let Some(sections) = val["contents"].as_array() {
        for sec in sections {
            if let Some(items) = sec["searchSuggestionsSectionRenderer"]["contents"].as_array() {
                for item in items {
                    let runs = &item["searchSuggestionRenderer"]["suggestion"]["runs"];
                    if let Some(arr) = runs.as_array() {
                        let text: String = arr
                            .iter()
                            .filter_map(|r| r["text"].as_str())
                            .collect();
                        if !text.is_empty() && !out.contains(&text) {
                            out.push(text);
                        }
                    }
                    if out.len() >= 8 {
                        return out;
                    }
                }
            }
        }
    }
    out
}

/// Fetch YouTube Music InnerTube playlist/radio items as `(title, artist)` pairs
/// so we can match them against 320 kbps JioSaavn studio masters directly.
pub async fn fetch_playlist_titles(
    client: &Client,
    playlist_id: &str,
    limit: usize,
) -> Vec<(String, String)> {
    let browse_id = if playlist_id.starts_with("VL") {
        playlist_id.to_string()
    } else {
        format!("VL{playlist_id}")
    };
    let body = json!({
        "context": ytm_context(),
        "browseId": browse_id
    });
    let Ok(res) = client
        .post(format!("{YTM_BASE}/browse?prettyPrint=false"))
        .header("User-Agent", UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body)
        .timeout(Duration::from_secs(8))
        .send()
        .await
    else {
        return vec![];
    };
    let Ok(val) = res.json::<Value>().await else {
        return vec![];
    };

    let mut pairs = Vec::new();
    collect_playlist_items(&val, &mut pairs, limit);
    pairs
}

fn collect_playlist_items(node: &Value, out: &mut Vec<(String, String)>, limit: usize) {
    if out.len() >= limit {
        return;
    }
    if let Some(r) = node.get("musicResponsiveListItemRenderer") {
        if let Some(cols) = r["flexColumns"].as_array() {
            let title = cols
                .first()
                .and_then(|c| c["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"].as_array())
                .map(|runs| runs.iter().filter_map(|x| x["text"].as_str()).collect::<String>())
                .unwrap_or_default();
            let artist = cols
                .get(1)
                .and_then(|c| c["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"].as_array())
                .and_then(|runs| runs.first())
                .and_then(|x| x["text"].as_str())
                .unwrap_or("")
                .to_string();
            if !title.is_empty() && !artist.is_empty() {
                out.push((title, artist));
            }
        }
        return;
    }
    match node {
        Value::Object(map) => {
            for v in map.values() {
                collect_playlist_items(v, out, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        Value::Array(arr) => {
            for v in arr {
                collect_playlist_items(v, out, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        _ => {}
    }
}
