use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub source: String, // "yt" | "saavn" | "local"
    pub title: String,
    pub artists: Vec<String>,
    #[serde(default)]
    pub artist_ids: Vec<String>,
    pub album: Option<String>,
    pub album_id: Option<String>,
    pub duration: u64, // seconds
    pub thumb: Option<String>,
    pub explicit: bool,
    pub year: Option<u32>,
    pub play_count: u64,
    pub stream_url: Option<String>,
    pub bitrate_kbps: Option<u32>,
    pub is_video: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaCard {
    pub kind: String, // "album" | "playlist" | "artist"
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub thumb: Option<String>,
    pub source: String, // "yt" | "saavn" | "apple"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shelf {
    pub title: String,
    pub detail: Option<String>,
    pub items: Vec<MediaCard>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeFeed {
    pub global_tracks: Vec<Track>,
    pub new_releases: Vec<MediaCard>,
    pub shelves: Vec<Shelf>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResults {
    pub tracks: Vec<Track>,
    pub albums: Vec<MediaCard>,
    pub playlists: Vec<MediaCard>,
    pub artists: Vec<MediaCard>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumDetail {
    pub id: String,
    pub source: String,
    pub title: String,
    pub subtitle: String,
    pub artist: String,
    #[serde(default)]
    pub artist_id: Option<String>,
    pub year: Option<u32>,
    pub thumb: Option<String>,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDetail {
    pub id: String,
    pub source: String,
    pub title: String,
    pub subtitle: String,
    pub thumb: Option<String>,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistShelf {
    pub title: String,
    pub items: Vec<MediaCard>,
    pub browse_id: Option<String>,
    pub params: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistDetail {
    pub id: String,
    pub source: String,
    pub name: String,
    pub banner: Option<String>,
    #[serde(default)]
    pub logo: Option<String>,
    pub thumb: Option<String>,
    pub followers: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    pub top_tracks: Vec<Track>,
    pub albums: Vec<MediaCard>,
    #[serde(default)]
    pub singles: Vec<MediaCard>,
    #[serde(default)]
    pub related_artists: Vec<MediaCard>,
    #[serde(default)]
    pub shelves: Vec<ArtistShelf>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub time_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsPayload {
    pub source: String,
    pub synced: bool,
    pub lines: Vec<LyricLine>,
    pub plain: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ttml: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub track_id: Option<String>,
    pub status: String, // "idle" | "loading" | "playing" | "paused" | "ended" | "error"
    pub position_sec: f64,
    pub duration_sec: f64,
    pub volume: f32,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenreCategory {
    pub id: String,
    pub title: String,
    pub query: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RichSuggestions {
    pub queries: Vec<String>,
    pub tracks: Vec<Track>,
    pub cards: Vec<MediaCard>,
}
