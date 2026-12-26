use reqwest::{Client, Url};
use serde_json::Value;
use std::time::Duration;

fn service_url(origin: &str, path: &str) -> Result<Url, String> {
    let mut url = Url::parse(origin).map_err(|_| "Invalid service address")?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if (url.scheme() != "https" && !(url.scheme() == "http" && local))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !matches!(url.path(), "/" | "/api/lyrics")
    {
        return Err("Use HTTPS or a local service address".into());
    }
    url.set_path(path);
    Ok(url)
}

async fn metadata(
    url: Url,
    query: &[(&str, String)],
    seconds: u64,
    limit: usize,
) -> Result<Value, String> {
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(seconds))
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client
        .get(url)
        .query(query)
        .send()
        .await
        .map_err(|e| e.without_url().to_string())?;
    if !response.status().is_success() {
        return Err(format!("Service returned {}", response.status()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| e.without_url().to_string())?
    {
        if bytes.len() + chunk.len() > limit {
            return Err("Metadata response too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_web_lyrics(
    origin: String,
    title: String,
    artist: String,
    album: String,
    duration: u64,
    video_id: Option<String>,
    provider: Option<String>,
) -> Result<Value, String> {
    let url = service_url(&origin, "/api/lyrics")?;
    metadata(
        url,
        &[
            ("title", title),
            ("artist", artist),
            ("album", album),
            ("duration", duration.to_string()),
            ("videoId", video_id.unwrap_or_default()),
            ("source", provider.unwrap_or_default()),
        ],
        12,
        2_500_000,
    )
    .await
}

#[tauri::command]
pub async fn get_album_motion(
    origin: String,
    title: String,
    artist: String,
    album: String,
) -> Result<Option<String>, String> {
    let url = service_url(&origin, "/api/apple/motion")?;
    let result = metadata(
        url,
        &[("title", title), ("artist", artist), ("album", album)],
        8,
        500_000,
    )
    .await?;
    Ok(result["url"].as_str().map(str::to_string))
}
