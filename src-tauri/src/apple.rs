use std::time::Duration;

use reqwest::Client;
use serde_json::Value;

use crate::models::{GenreCategory, MediaCard};

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/// Fetch top songs from Apple Music public RSS feed (fast, unauthenticated).
pub async fn fetch_top_songs(client: &Client, storefront: &str, limit: usize) -> Vec<(String, String, Option<String>)> {
    let url = format!(
        "https://rss.applemarketingtools.com/api/v2/{}/music/most-played/{}/songs.json",
        storefront.to_lowercase(),
        limit.min(50)
    );
    let Ok(res) = client
        .get(&url)
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(6))
        .send()
        .await
    else {
        return vec![];
    };
    let Ok(json) = res.json::<Value>().await else {
        return vec![];
    };
    json["feed"]["results"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let title = item["name"].as_str()?.trim().to_string();
                    let artist = item["artistName"].as_str()?.trim().to_string();
                    let art = item["artworkUrl100"]
                        .as_str()
                        .map(|u| u.replace("100x100bb", "600x600bb"));
                    Some((title, artist, art))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Fetch latest top albums from Apple Music public RSS feed.
pub async fn fetch_top_albums(client: &Client, storefront: &str, limit: usize) -> Vec<MediaCard> {
    let url = format!(
        "https://rss.applemarketingtools.com/api/v2/{}/music/most-played/{}/albums.json",
        storefront.to_lowercase(),
        limit.min(30)
    );
    let Ok(res) = client
        .get(&url)
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(6))
        .send()
        .await
    else {
        return vec![];
    };
    let Ok(json) = res.json::<Value>().await else {
        return vec![];
    };
    json["feed"]["results"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item["id"].as_str()?.to_string();
                    let title = item["name"].as_str()?.trim().to_string();
                    let artist = item["artistName"].as_str().unwrap_or("").trim().to_string();
                    let art = item["artworkUrl100"]
                        .as_str()
                        .map(|u| u.replace("100x100bb", "600x600bb"));
                    Some(MediaCard {
                        kind: "album".to_string(),
                        id,
                        title,
                        subtitle: artist,
                        thumb: art,
                        source: "apple".to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Look up an artist's crisp HD square/portrait artwork via iTunes Search API.
pub async fn lookup_artist_art(client: &Client, artist_name: &str) -> Option<String> {
    let res = client
        .get("https://itunes.apple.com/search")
        .query(&[
            ("term", artist_name),
            ("entity", "album"),
            ("limit", "3"),
        ])
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(5))
        .send()
        .await
        .ok()?;
    let json: Value = res.json().await.ok()?;
    json["results"]
        .as_array()?
        .first()
        .and_then(|v| v["artworkUrl100"].as_str())
        .map(|u| u.replace("100x100bb", "1200x1200bb"))
}

pub fn default_genres() -> Vec<GenreCategory> {
    vec![
        GenreCategory { id: "pop".into(), title: "Pop".into(), query: "top pop hits 2026".into(), color: "#c11b2e".into() },
        GenreCategory { id: "hiphop".into(), title: "Hip-Hop".into(), query: "hip hop rap hits".into(), color: "#e06c2e".into() },
        GenreCategory { id: "bollywood".into(), title: "Bollywood".into(), query: "latest bollywood hits".into(), color: "#d6336c".into() },
        GenreCategory { id: "punjabi".into(), title: "Punjabi".into(), query: "trending punjabi songs".into(), color: "#b08922".into() },
        GenreCategory { id: "electronic".into(), title: "Electronic".into(), query: "electronic dance hits".into(), color: "#2b6cb0".into() },
        GenreCategory { id: "rnb".into(), title: "R&B / Soul".into(), query: "r&b soul chill hits".into(), color: "#6b46c1".into() },
        GenreCategory { id: "indie".into(), title: "Indie".into(), query: "indie alternative essentials".into(), color: "#2f855a".into() },
        GenreCategory { id: "rock".into(), title: "Rock".into(), query: "modern rock essentials".into(), color: "#4a5568".into() },
        GenreCategory { id: "chill".into(), title: "Chill".into(), query: "late night chill vibes".into(), color: "#2c7a7b".into() },
        GenreCategory { id: "workout".into(), title: "Workout".into(), query: "gym workout energy".into(), color: "#c53030".into() },
        GenreCategory { id: "focus".into(), title: "Focus".into(), query: "deep focus lofi beats".into(), color: "#3b5bdb".into() },
        GenreCategory { id: "kpop".into(), title: "K-Pop".into(), query: "kpop top hits".into(), color: "#9c36b5".into() },
    ]
}
