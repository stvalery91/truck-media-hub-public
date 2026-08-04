use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub file: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: f64,
    pub year: Option<u32>,
    pub cover: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: String,
    pub name: String,
    pub path: String,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaLibrary {
    pub version: u32,
    pub last_scan: String,
    pub music_path: String,
    pub playlists: Vec<Playlist>,
    pub track_count: usize,
}

impl MediaLibrary {
    pub fn empty(music_path: impl Into<String>) -> Self {
        Self {
            version: 1,
            last_scan: String::new(),
            music_path: music_path.into(),
            playlists: Vec::new(),
            track_count: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub music_path: String,
    pub theme: String,
    pub volume: f64,
    pub shuffle: bool,
    pub repeat_mode: String,
    pub last_playlist_id: Option<String>,
    pub last_track_id: Option<String>,
    pub last_position: f64,
    /// Funbit REST endpoint
    #[serde(default = "default_funbit_url")]
    pub funbit_url: String,
    /// Poll interval for telemetry (ms)
    #[serde(default = "default_telemetry_poll_ms")]
    pub telemetry_poll_ms: u64,
    /// auto | funbit | shm
    #[serde(default = "default_telemetry_source")]
    pub telemetry_source: String,
    /// Hide OS window chrome (better for Prism capture)
    #[serde(default)]
    pub frameless: bool,
    #[serde(default = "default_window_width")]
    pub window_width: f64,
    #[serde(default = "default_window_height")]
    pub window_height: f64,
    /// Optional restored position (logical pixels)
    #[serde(default)]
    pub window_x: Option<f64>,
    #[serde(default)]
    pub window_y: Option<f64>,
    /// Global hotkey to cycle Idle→Home→Media→… (e.g. "Numpad0")
    #[serde(default = "default_global_cycle_hotkey")]
    pub global_cycle_hotkey: String,
    /// Global hotkey for OFF / wake (e.g. "NumpadEnter")
    #[serde(default = "default_global_off_hotkey")]
    pub global_off_hotkey: String,
    /// Global hotkey to cycle media playlists (e.g. "NumpadDecimal")
    #[serde(default = "default_global_playlist_hotkey")]
    pub global_playlist_hotkey: String,
    /// Path to ETS2/ATS live_streams.sii (absolute or relative to app root)
    #[serde(default = "default_radio_streams_path")]
    pub radio_streams_path: String,
    /// UI locale: en | ru | zh | es | tr (empty = detect on client)
    #[serde(default)]
    pub locale: String,
}

fn default_radio_streams_path() -> String {
    "live_streams.sii".into()
}

fn default_funbit_url() -> String {
    // Prefer 127.0.0.1 — on Windows `localhost` may resolve to IPv6 ::1
    // while Funbit often listens only on IPv4.
    "http://127.0.0.1:25555/api/ets2/telemetry".into()
}

fn default_telemetry_poll_ms() -> u64 {
    200
}

fn default_telemetry_source() -> String {
    "auto".into()
}

fn default_window_width() -> f64 {
    1920.0
}

fn default_window_height() -> f64 {
    1080.0
}

fn default_global_cycle_hotkey() -> String {
    "Numpad0".into()
}

fn default_global_off_hotkey() -> String {
    "NumpadEnter".into()
}

fn default_global_playlist_hotkey() -> String {
    "NumpadDecimal".into()
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            music_path: "music".into(),
            theme: "dark".into(),
            volume: 0.7,
            shuffle: false,
            repeat_mode: "off".into(),
            last_playlist_id: None,
            last_track_id: None,
            last_position: 0.0,
            funbit_url: default_funbit_url(),
            telemetry_poll_ms: default_telemetry_poll_ms(),
            telemetry_source: default_telemetry_source(),
            frameless: false,
            window_width: default_window_width(),
            window_height: default_window_height(),
            window_x: None,
            window_y: None,
            global_cycle_hotkey: default_global_cycle_hotkey(),
            global_off_hotkey: default_global_off_hotkey(),
            global_playlist_hotkey: default_global_playlist_hotkey(),
            radio_streams_path: default_radio_streams_path(),
            locale: String::new(),
        }
    }
}

/// Settings form payload (does not wipe player position fields).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsUpdate {
    pub music_path: Option<String>,
    pub radio_streams_path: Option<String>,
    pub funbit_url: Option<String>,
    pub telemetry_poll_ms: Option<u64>,
    pub telemetry_source: Option<String>,
    pub frameless: Option<bool>,
    pub theme: Option<String>,
    pub window_width: Option<f64>,
    pub window_height: Option<f64>,
    pub global_cycle_hotkey: Option<String>,
    pub global_off_hotkey: Option<String>,
    pub global_playlist_hotkey: Option<String>,
    pub locale: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerPersist {
    pub volume: f64,
    pub shuffle: bool,
    pub repeat_mode: String,
    pub playlist_id: Option<String>,
    pub track_id: Option<String>,
    pub position: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowGeometry {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
