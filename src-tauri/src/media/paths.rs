use std::fs;
use std::path::{Path, PathBuf};

use crate::media::models::{AppConfig, MediaLibrary};

/// Project / portable root: next to the executable, or CWD in dev.
pub fn app_root() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            // `tauri dev` puts exe under src-tauri/target/debug — walk up to repo root if needed.
            let debug_marker = parent.join("truck-media-hub.exe");
            let _ = debug_marker;
            let as_str = parent.to_string_lossy().replace('\\', "/");
            if as_str.contains("/src-tauri/target/") || as_str.contains("\\src-tauri\\target\\") {
                // target/debug or target/release → repo root
                if let Some(repo) = parent
                    .parent() // debug|release
                    .and_then(|p| p.parent()) // target
                    .and_then(|p| p.parent()) // src-tauri
                    .and_then(|p| p.parent())
                // repo
                {
                    return repo.to_path_buf();
                }
            }
            // Portable release: prefer exe dir, but if music/ lives one level up (bundle), keep exe dir.
            return parent.to_path_buf();
        }
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

pub fn config_path() -> PathBuf {
    app_root().join("config.json")
}

pub fn media_db_path() -> PathBuf {
    app_root().join("media_db.json")
}

pub fn covers_dir() -> PathBuf {
    app_root().join("cache").join("covers")
}

pub fn resolve_music_path(configured: &str) -> PathBuf {
    let p = PathBuf::from(configured);
    if p.is_absolute() {
        p
    } else {
        app_root().join(p)
    }
}

pub fn load_config() -> AppConfig {
    let path = config_path();
    match fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_default(),
        Err(_) => {
            let cfg = AppConfig::default();
            let _ = save_config(&cfg);
            cfg
        }
    }
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let raw = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| e.to_string())
}

pub fn load_library() -> MediaLibrary {
    let path = media_db_path();
    match fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_else(|_| {
            let cfg = load_config();
            MediaLibrary::empty(cfg.music_path)
        }),
        Err(_) => {
            let cfg = load_config();
            MediaLibrary::empty(cfg.music_path)
        }
    }
}

pub fn save_library(lib: &MediaLibrary) -> Result<(), String> {
    let path = media_db_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let raw = serde_json::to_string_pretty(lib).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| e.to_string())
}

pub fn ensure_dirs() {
    let _ = fs::create_dir_all(covers_dir());
    let music = resolve_music_path(&load_config().music_path);
    let _ = fs::create_dir_all(&music);
}

pub fn path_to_string(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}
