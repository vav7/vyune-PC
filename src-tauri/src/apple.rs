use std::time::Duration;

use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use serde_json::Value;

use crate::models::GenreCategory;

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

static OG_IMAGE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"property="og:image"\s+content="([^"]+)""#).expect("valid regex"));

/// Fallback artist artwork lookup when InnerTube returns no banner/thumbnail.
pub async fn lookup_artist_art(
    client: &Client,
    artist_name: &str,
) -> (Option<String>, Option<String>) {
    let res = client
        .get("https://itunes.apple.com/search")
        .query(&[
            ("term", artist_name),
            ("entity", "musicArtist"),
            ("limit", "3"),
        ])
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(4))
        .send()
        .await;

    let mut artist_url: Option<String> = None;
    if let Ok(r) = res {
        if let Ok(json) = r.json::<Value>().await {
            let needle = artist_name.trim().to_lowercase();
            if let Some(arr) = json["results"].as_array() {
                let mut exact = arr.iter().filter(|v| {
                    v["artistName"]
                        .as_str()
                        .is_some_and(|name| name.trim().to_lowercase() == needle)
                });
                let chosen = exact.next();
                if exact.next().is_some() {
                    return (None, None);
                }
                artist_url = chosen
                    .and_then(|v| v["artistLinkUrl"].as_str())
                    .map(|s| s.to_string());
            }
        }
    }

    if let Some(url) = artist_url
        .and_then(|s| reqwest::Url::parse(&s).ok())
        .filter(|u| u.scheme() == "https" && u.host_str() == Some("music.apple.com"))
    {
        if let Ok(page) = client
            .get(url)
            .header("User-Agent", UA)
            .timeout(Duration::from_secs(4))
            .send()
            .await
        {
            if let Ok(html) = page.text().await {
                if let Some(cap) = OG_IMAGE_RE.captures(&html) {
                    if let Some(m) = cap.get(1) {
                        let raw = m.as_str();
                        let banner = raw
                            .replace("1200x630cw.png", "1920x1080bb.jpg")
                            .replace("1200x630", "1920x1080");
                        let thumb = raw
                            .replace("1200x630cw.png", "600x600bb.jpg")
                            .replace("1200x630", "600x600");
                        return (Some(banner), Some(thumb));
                    }
                }
            }
        }
    }

    (None, None)
}

pub fn default_genres() -> Vec<GenreCategory> {
    vec![
        GenreCategory {
            id: "pop".into(),
            title: "Pop".into(),
            query: "top pop hits 2026".into(),
            color: "#c11b2e".into(),
        },
        GenreCategory {
            id: "hiphop".into(),
            title: "Hip-Hop".into(),
            query: "hip hop rap hits".into(),
            color: "#e06c2e".into(),
        },
        GenreCategory {
            id: "bollywood".into(),
            title: "Bollywood".into(),
            query: "latest bollywood hits".into(),
            color: "#d6336c".into(),
        },
        GenreCategory {
            id: "punjabi".into(),
            title: "Punjabi".into(),
            query: "trending punjabi songs".into(),
            color: "#b08922".into(),
        },
        GenreCategory {
            id: "electronic".into(),
            title: "Electronic".into(),
            query: "electronic dance hits".into(),
            color: "#2b6cb0".into(),
        },
        GenreCategory {
            id: "rnb".into(),
            title: "R&B / Soul".into(),
            query: "r&b soul chill hits".into(),
            color: "#6b46c1".into(),
        },
        GenreCategory {
            id: "indie".into(),
            title: "Indie".into(),
            query: "indie alternative essentials".into(),
            color: "#2f855a".into(),
        },
        GenreCategory {
            id: "rock".into(),
            title: "Rock".into(),
            query: "modern rock essentials".into(),
            color: "#4a5568".into(),
        },
        GenreCategory {
            id: "chill".into(),
            title: "Chill".into(),
            query: "late night chill vibes".into(),
            color: "#2c7a7b".into(),
        },
        GenreCategory {
            id: "workout".into(),
            title: "Workout".into(),
            query: "gym workout energy".into(),
            color: "#c53030".into(),
        },
        GenreCategory {
            id: "focus".into(),
            title: "Focus".into(),
            query: "deep focus lofi beats".into(),
            color: "#3b5bdb".into(),
        },
        GenreCategory {
            id: "kpop".into(),
            title: "K-Pop".into(),
            query: "kpop top hits".into(),
            color: "#9c36b5".into(),
        },
    ]
}

// Read Apple artist-page artwork metadata only. Exact-name match avoids showing
// another artist's video. Do not retrieve streams here.
pub async fn artist_motion_metadata(
    client: &Client,
    artist_name: &str,
    song: Option<&str>,
) -> Option<Value> {
    let result: Value = client
        .get("https://itunes.apple.com/search")
        .query(&[
            ("term", artist_name),
            ("entity", "musicArtist"),
            ("limit", "10"),
        ])
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(4))
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()?;
    let normal = |s: &str| {
        s.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect::<String>()
    };
    let matches: Vec<&Value> = result["results"]
        .as_array()?
        .iter()
        .filter(|row| {
            row["artistName"]
                .as_str()
                .map(|name| normal(name) == normal(artist_name))
                .unwrap_or(false)
        })
        .collect();
    if matches.is_empty() || normal(artist_name).is_empty() {
        return None;
    }
    let artist = if matches.len() == 1 {
        matches[0]
    } else {
        // Disambiguate same-name artists using a known track (metadata only).
        let song = song?;
        let query = format!("{artist_name} {song}");
        let tracks: Value = client
            .get("https://itunes.apple.com/search")
            .query(&[
                ("term", query.as_str()),
                ("entity", "song"),
                ("limit", "15"),
            ])
            .header("User-Agent", UA)
            .timeout(Duration::from_secs(4))
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?
            .json()
            .await
            .ok()?;
        let ids: std::collections::HashSet<u64> = tracks["results"]
            .as_array()?
            .iter()
            .filter(|r| {
                r["artistName"]
                    .as_str()
                    .map(|n| normal(n) == normal(artist_name))
                    .unwrap_or(false)
                    && r["trackName"]
                        .as_str()
                        .map(|n| normal(n) == normal(song))
                        .unwrap_or(false)
            })
            .filter_map(|r| r["artistId"].as_u64())
            .collect();
        if ids.len() != 1 {
            return None;
        }
        *matches.iter().find(|r| {
            r["artistId"]
                .as_u64()
                .map(|id| ids.contains(&id))
                .unwrap_or(false)
        })?
    };
    let url = reqwest::Url::parse(artist["artistLinkUrl"].as_str()?).ok()?;
    if url.scheme() != "https" || url.host_str() != Some("music.apple.com") {
        return None;
    }
    let mut response = client
        .get(url)
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len() + chunk.len() > 8_000_000 {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    let html = String::from_utf8(bytes).ok()?;
    parse_artist_motion_page(&html)
}
fn serialized_page(html: &str) -> Option<Value> {
    let marker = html.find("id=\"serialized-server-data\"")?;
    let begin = marker + html[marker..].find('>')? + 1;
    let end = begin + html[begin..].find("</script>")?;
    serde_json::from_str(&html[begin..end]).ok()
}

fn parse_artist_motion_page(html: &str) -> Option<Value> {
    let json = serialized_page(html)?;
    let header = find_artist_header(&json, 0)?;
    let wide = &header["wideVideoArtwork"]["dictionary"];
    let square = &header["videoArtwork"]["dictionary"];
    let clip = wide["motionArtistFullscreen16x9"]
        .as_object()
        .or_else(|| wide["motionArtistWide16x9"].as_object())
        .or_else(|| square["motionArtistSquare1x1"].as_object());
    // Apple uses a separate mvod hostname for editorial artist artwork.
    // Only return metadata of explicitly declared artist artwork; the UI
    // independently requires an explicitly silent video-only rendition.
    let video = clip
        .and_then(|c| c.get("video"))
        .and_then(Value::as_str)
        .filter(|v| {
            reqwest::Url::parse(v)
                .ok()
                .map(|u| {
                    let host = u.host_str().unwrap_or("");
                    u.scheme() == "https"
                        && u.username().is_empty()
                        && u.password().is_none()
                        && (host.ends_with(".mzstatic.com")
                            || (host == "mvod.itunes.apple.com"
                                && u.path().starts_with("/itunes-assets/HLSMusic")))
                        && u.path().ends_with(".m3u8")
                })
                .unwrap_or(false)
        });
    let frame = clip.and_then(|c| c.get("previewFrame")).and_then(|f| {
        let width = f["width"].as_u64().unwrap_or(1600).max(1);
        let height = f["height"].as_u64().unwrap_or(900);
        let h = (1920u64.saturating_mul(height) / width).max(1);
        f["url"].as_str().map(|s| {
            s.replace("{w}", "1920")
                .replace("{h}", &h.to_string())
                .replace("{f}", "jpg")
                .replace("{c}", "bb")
        })
    });
    let logo = &header["artistLogo"]["dictionary"];
    let logo_url = logo["url"].as_str().map(|s| {
        let width = logo["width"].as_u64().unwrap_or(800).max(1);
        let height = logo["height"].as_u64().unwrap_or(240);
        s.replace("{w}", "800")
            .replace(
                "{h}",
                &(800u64.saturating_mul(height) / width).max(1).to_string(),
            )
            .replace("{f}", "png")
            .replace("{c}", "bb")
    });
    if video.is_none() && frame.is_none() && logo_url.is_none() {
        return None;
    }
    Some(serde_json::json!({"motion":video,"preview":frame,"logo":logo_url}))
}
fn find_artist_header(node: &Value, depth: usize) -> Option<&Value> {
    if depth > 40 {
        return None;
    }
    if node.get("title").is_some()
        && node.get("circleArtwork").is_some()
        && ["artistLogo", "wideVideoArtwork", "videoArtwork"]
            .iter()
            .any(|key| node[*key].is_object())
    {
        return Some(node);
    }
    match node {
        Value::Array(items) => items.iter().find_map(|v| find_artist_header(v, depth + 1)),
        Value::Object(items) => items
            .values()
            .find_map(|v| find_artist_header(v, depth + 1)),
        _ => None,
    }
}

#[cfg(test)]
mod motion_tests {
    use super::*;
    #[test]
    fn logo_without_motion_is_preserved() {
        let html = r#"<script id="serialized-server-data">[{"title":"Demo","circleArtwork":{},"artistLogo":{"dictionary":{"url":"https://is1-ssl.mzstatic.com/image/{w}x{h}{c}.{f}","width":800,"height":200}},"wideVideoArtwork":null}]</script>"#;
        let data = parse_artist_motion_page(html).unwrap();
        assert!(data["motion"].is_null());
        assert!(data["logo"].as_str().unwrap().contains("800x200bb.png"));
    }
}

fn square_motion(node: &Value) -> Option<&str> {
    if let Some(url) = node
        .pointer("/videoArtwork/dictionary/motionDetailSquare/video")
        .and_then(Value::as_str)
    {
        return Some(url);
    }
    match node {
        Value::Object(map) => map.values().find_map(square_motion),
        Value::Array(items) => items.iter().find_map(square_motion),
        _ => None,
    }
}

pub async fn album_motion(
    client: &Client,
    artist: &str,
    name: &str,
    by_song: bool,
) -> Option<String> {
    let key = |s: &str| {
        s.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect::<String>()
    };
    let artist_key = key(artist);
    let name_key = key(name);
    if artist_key.is_empty() || name_key.is_empty() {
        return None;
    }
    let term = format!("{artist} {name}");
    let result: Value = client
        .get("https://itunes.apple.com/search")
        .query(&[
            ("term", term.as_str()),
            ("entity", if by_song { "song" } else { "album" }),
            ("limit", "10"),
        ])
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()?;
    let field = if by_song {
        "trackName"
    } else {
        "collectionName"
    };
    let row = result["results"].as_array()?.iter().find(|row| {
        row[field].as_str().is_some_and(|s| key(s) == name_key)
            && row["artistName"].as_str().is_some_and(|s| {
                s.split([',', '&']).any(|a| key(a) == artist_key) || key(s) == artist_key
            })
    })?;
    let id = row["collectionId"].as_u64()?;
    let html = client
        .get(format!("https://music.apple.com/us/album/{id}"))
        .header("User-Agent", UA)
        .timeout(Duration::from_secs(7))
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .text()
        .await
        .ok()?;
    let page = serialized_page(&html)?;
    square_motion(&page).map(str::to_owned)
}
