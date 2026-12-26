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
    app: tauri::AppHandle,
    origin: String,
    title: String,
    artist: String,
    album: String,
    duration: u64,
    video_id: Option<String>,
    provider: Option<String>,
) -> Result<Value, String> {
    let query = [
        ("title", title),
        ("artist", artist),
        ("album", album),
        ("duration", duration.to_string()),
        ("videoId", video_id.unwrap_or_default()),
        ("source", provider.unwrap_or_default()),
    ];
    if origin.is_empty() {
        return local_lookup(&app, &query).await;
    }
    metadata(service_url(&origin, "/api/lyrics")?, &query, 15, 2_500_000).await
}

fn local_engine(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    let file = app
        .path()
        .app_local_data_dir()
        .ok()?
        .join("lyrics-engine.exe");
    file.is_file().then_some(file)
}

#[tauri::command]
pub fn has_local_lyrics(app: tauri::AppHandle) -> bool {
    local_engine(&app).is_some()
}

async fn local_lookup(app: &tauri::AppHandle, query: &[(&str, String)]) -> Result<Value, String> {
    use std::process::Stdio;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let file = local_engine(app).ok_or("Local lyrics engine unavailable")?;
    let mut command = tokio::process::Command::new(file);
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    let input = serde_json::to_vec(
        &query
            .iter()
            .cloned()
            .collect::<std::collections::HashMap<_, _>>(),
    )
    .map_err(|e| e.to_string())?;
    let run = async {
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| e.to_string())?;
        let mut stdin = child.stdin.take().ok_or("Missing lyrics input")?;
        stdin.write_all(&input).await.map_err(|e| e.to_string())?;
        drop(stdin);
        let mut bytes = Vec::new();
        child
            .stdout
            .take()
            .ok_or("Missing lyrics response")?
            .take(2_500_001)
            .read_to_end(&mut bytes)
            .await
            .map_err(|e| e.to_string())?;
        if bytes.len() > 2_500_000 || !child.wait().await.map_err(|e| e.to_string())?.success() {
            return Err("Local lyrics lookup failed".into());
        }
        let output = std::str::from_utf8(&bytes).map_err(|e| e.to_string())?;
        let (_, json) = output
            .rsplit_once("\nVYUNE_RESULT=")
            .ok_or("Invalid lyrics response")?;
        serde_json::from_str(json).map_err(|e| e.to_string())
    };
    tokio::time::timeout(Duration::from_secs(16), run)
        .await
        .map_err(|_| "Lyrics lookup timed out")?
}
