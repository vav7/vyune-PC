use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::Result;
use rusqlite::{params, Connection};

use crate::models::Track;

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub struct CacheDb {
    conn: Mutex<Connection>,
}

impl CacheDb {
    pub fn open() -> Result<Self> {
        let base = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("VYUNE");
        std::fs::create_dir_all(&base)?;
        let db_path = base.join("vyune.db");
        // Development playback probes must leave library history and favorites untouched.
        let conn = if cfg!(debug_assertions) && std::env::var_os("VYUNE_EPHEMERAL_DB").is_some() {
            Connection::open_in_memory()?
        } else {
            Connection::open(db_path)?
        };

        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA temp_store = MEMORY;
             CREATE TABLE IF NOT EXISTS kv_cache (
                 key TEXT PRIMARY KEY,
                 value TEXT NOT NULL,
                 expires_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS favorites (
                 id TEXT PRIMARY KEY,
                 payload TEXT NOT NULL,
                 added_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS history (
                 id TEXT PRIMARY KEY,
                 payload TEXT NOT NULL,
                 played_at INTEGER NOT NULL
             );
             DELETE FROM kv_cache WHERE key LIKE 'search%' AND length(value) < 100;",
        )?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn get_cached(&self, key: &str) -> Option<String> {
        let conn = self.conn.lock().ok()?;
        let now = now_secs();
        conn.query_row(
            "SELECT value FROM kv_cache WHERE key = ?1 AND expires_at > ?2",
            params![key, now],
            |row| row.get(0),
        )
        .ok()
    }

    pub fn set_cached(&self, key: &str, value: &str, ttl_secs: i64) {
        if let Ok(conn) = self.conn.lock() {
            let expires = now_secs() + ttl_secs;
            let _ = conn.execute(
                "INSERT INTO kv_cache (key, value, expires_at) VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at",
                params![key, value, expires],
            );
        }
    }

    pub fn list_favorites(&self) -> Vec<Track> {
        let Ok(conn) = self.conn.lock() else {
            return vec![];
        };
        let Ok(mut stmt) = conn.prepare("SELECT payload FROM favorites ORDER BY added_at DESC") else {
            return vec![];
        };
        stmt.query_map([], |row| row.get::<_, String>(0))
            .ok()
            .map(|rows| {
                rows.filter_map(|r| r.ok())
                    .filter_map(|s| serde_json::from_str::<Track>(&s).ok())
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn toggle_favorite(&self, track: &Track) -> bool {
        let Ok(conn) = self.conn.lock() else {
            return false;
        };
        let exists: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM favorites WHERE id = ?1)",
                params![track.id],
                |row| row.get(0),
            )
            .unwrap_or(false);

        if exists {
            let _ = conn.execute("DELETE FROM favorites WHERE id = ?1", params![track.id]);
            false
        } else {
            if let Ok(json) = serde_json::to_string(track) {
                let _ = conn.execute(
                    "INSERT OR REPLACE INTO favorites (id, payload, added_at) VALUES (?1, ?2, ?3)",
                    params![track.id, json, now_secs()],
                );
            }
            true
        }
    }

    pub fn record_history(&self, track: &Track) {
        if let (Ok(conn), Ok(json)) = (self.conn.lock(), serde_json::to_string(track)) {
            let _ = conn.execute(
                "INSERT OR REPLACE INTO history (id, payload, played_at) VALUES (?1, ?2, ?3)",
                params![track.id, json, now_secs()],
            );
            // Keep history lean (latest 100 tracks)
            let _ = conn.execute(
                "DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY played_at DESC LIMIT 100)",
                [],
            );
        }
    }

    pub fn list_history(&self, limit: usize) -> Vec<Track> {
        let Ok(conn) = self.conn.lock() else {
            return vec![];
        };
        let Ok(mut stmt) = conn.prepare("SELECT payload FROM history ORDER BY played_at DESC LIMIT ?1") else {
            return vec![];
        };
        stmt.query_map(params![limit as i64], |row| row.get::<_, String>(0))
            .ok()
            .map(|rows| {
                rows.filter_map(|r| r.ok())
                    .filter_map(|s| serde_json::from_str::<Track>(&s).ok())
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn cache_stats(&self) -> (u64, u64) {
        let entries: u64 = self
            .conn
            .lock()
            .ok()
            .and_then(|c| c.query_row("SELECT COUNT(*) FROM kv_cache", [], |r| r.get(0)).ok())
            .unwrap_or(0);
        let db_path = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("VYUNE")
            .join("vyune.db");
        let bytes = std::fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);
        (entries, bytes)
    }

    pub fn clear_cache(&self) -> u64 {
        let Ok(conn) = self.conn.lock() else {
            return 0;
        };
        let removed = conn.execute("DELETE FROM kv_cache", []).unwrap_or(0) as u64;
        let _ = conn.execute_batch("VACUUM;");
        removed
    }

    pub fn clear_history(&self) -> u64 {
        let Ok(conn) = self.conn.lock() else {
            return 0;
        };
        conn.execute("DELETE FROM history", []).unwrap_or(0) as u64
    }
}
