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
    let source = provider.unwrap_or_default();
    let query = [
        ("title", title),
        ("artist", artist),
        ("album", album),
        ("duration", duration.to_string()),
        ("videoId", video_id.unwrap_or_default()),
        ("source", source.clone()),
    ];
    use tauri::Manager;
    let state = app.state::<crate::AppState>();
    let key = cache_key(&origin, &query);
    if let Some(raw) = state.db.get_cached(&key) {
        if let Ok(mut hit) = serde_json::from_str::<Value>(&raw) {
            if hit.is_object() {
                hit["cached"] = true.into();
                return Ok(hit);
            }
        }
    }
    let mut result = if origin.is_empty() {
        local_lookup(&app, &query).await?
    } else {
        metadata(service_url(&origin, "/api/lyrics")?, &query, 15, 2_500_000).await?
    };
    if !result.is_object() {
        return Err("Invalid lyrics response".into());
    }
    result["cached"] = false.into();
    if reusable_sheet(&result, &source) {
        let raw = result.to_string();
        // Give provisional line matches another chance to acquire word timing.
        let ttl = if result["upgrading"] == true && result["primary"]["isWordSynced"] != true {
            180
        } else {
            7 * 86_400
        };
        state.db.set_cached(&key, &raw, ttl);
        // An automatic match is also valid for an explicit request to the winning source.
        if source.is_empty() {
            if let Some(id) = result["primary"]["providerId"].as_str() {
                let mut named = query;
                if let Some((_, item)) = named.iter_mut().find(|(key, _)| *key == "source") {
                    *item = id.to_owned();
                }
                state
                    .db
                    .set_cached(&cache_key(&origin, &named), &raw, ttl);
            }
        }
    }
    Ok(result)
}

fn cache_key(origin: &str, query: &[(&str, String)]) -> String {
    format!("lyrics_engine_v1:{}", serde_json::json!([origin, query]))
}

fn reusable_sheet(value: &Value, source: &str) -> bool {
    let sheet = &value["primary"];
    let matches = source.is_empty() || sheet["providerId"].as_str() == Some(source);
    matches
        && sheet["source"].is_string()
        && sheet["lines"].as_array().is_some_and(|lines| {
            lines
                .iter()
                .filter(|line| {
                    line["text"].as_array().is_some_and(|tokens| {
                        tokens
                            .iter()
                            .any(|t| t["text"].as_str().is_some_and(|s| !s.trim().is_empty()))
                    })
                })
                .take(3)
                .count()
                == 3
        })
}

fn local_engine(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    [app.path().app_local_data_dir(), app.path().resource_dir()]
        .into_iter()
        .flatten()
        .map(|dir| dir.join("lyrics-engine.exe"))
        .find(|file| file.is_file())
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

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_reuse_nonempty_sheets_for_the_correct_source() {
        let row = serde_json::json!({"text": [{"text":"fixture"}]});
        let mut result = serde_json::json!({"primary": {"source":"AMLL", "providerId":"amll","lines":[row,row,row]}});
        assert!(reusable_sheet(&result, ""));
        assert!(reusable_sheet(&result, "amll"));
        assert!(!reusable_sheet(&result, "yt"));
        result["primary"]["lines"] = serde_json::json!([row, row, {"text":[]}]);
        assert!(!reusable_sheet(&result, ""));
        assert!(!reusable_sheet(&Value::Null, ""));
    }
}
