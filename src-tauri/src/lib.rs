//! Truck Media Hub — Tauri backend.

mod hotkeys;
mod media;
mod radio;
mod telemetry;
mod window_util;

use std::sync::Mutex;

use hotkeys::HotkeyState;
use media::{
    ensure_dirs, load_config, load_library, save_config, save_library, scan_music_library,
    AppConfig, MediaLibrary, PlayerPersist, SettingsUpdate, WindowGeometry,
};
use serde::Serialize;
use tauri_plugin_dialog::DialogExt;
use telemetry::{new_shared, poll_once, spawn_poller, NormalizedTelemetry, SharedTelemetry};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    name: String,
    version: String,
    /// release | pre-release label for UI
    phase: String,
    app_root: String,
    author: String,
    author_url: String,
    agent: String,
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    ensure_dirs();
    AppInfo {
        name: "Truck Media Hub".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        phase: "release".into(),
        app_root: media::path_to_string(&media::app_root()),
        author: "Валерий 10AVOID".into(),
        author_url: "https://goga.zone/u/10avoid".into(),
        agent: "Grok (xAI)".into(),
    }
}

#[tauri::command]
fn media_get_library() -> MediaLibrary {
    ensure_dirs();
    load_library()
}

#[tauri::command]
fn media_get_config() -> AppConfig {
    ensure_dirs();
    load_config()
}

#[tauri::command]
fn media_save_player_state(state: PlayerPersist) -> Result<(), String> {
    let mut cfg = load_config();
    cfg.volume = state.volume.clamp(0.0, 1.0);
    cfg.shuffle = state.shuffle;
    cfg.repeat_mode = state.repeat_mode;
    cfg.last_playlist_id = state.playlist_id;
    cfg.last_track_id = state.track_id;
    cfg.last_position = state.position.max(0.0);
    save_config(&cfg)
}

#[tauri::command]
fn media_set_music_path(path: String) -> Result<AppConfig, String> {
    if path.trim().is_empty() {
        return Err("empty path".into());
    }
    let mut cfg = load_config();
    cfg.music_path = path;
    save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn media_scan(path: Option<String>) -> Result<MediaLibrary, String> {
    ensure_dirs();
    let mut cfg = load_config();
    if let Some(p) = path {
        if !p.trim().is_empty() {
            cfg.music_path = p;
            save_config(&cfg)?;
        }
    }
    let lib = scan_music_library(&cfg.music_path)?;
    save_library(&lib)?;
    cfg.music_path = lib.music_path.clone();
    let _ = save_config(&cfg);
    Ok(lib)
}

#[tauri::command]
fn media_pick_folder(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let folder = app
        .dialog()
        .file()
        .set_title("Выберите папку с музыкой")
        .blocking_pick_folder();
    Ok(folder.map(|p| p.to_string().replace('\\', "/")))
}

/// Load ETS2/ATS `live_streams.sii` (path from config or default next to exe).
#[tauri::command]
fn radio_get_stations() -> radio::RadioLibrary {
    ensure_dirs();
    let cfg = load_config();
    radio::load_live_streams(Some(&cfg.radio_streams_path))
}

#[tauri::command]
fn radio_pick_file(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let file = app
        .dialog()
        .file()
        .set_title("Выберите live_streams.sii")
        .add_filter("ETS2/ATS radio", &["sii"])
        .add_filter("All", &["*"])
        .blocking_pick_file();
    Ok(file.map(|p| p.to_string().replace('\\', "/")))
}

#[tauri::command]
fn radio_set_streams_path(path: String) -> Result<AppConfig, String> {
    if path.trim().is_empty() {
        return Err("empty path".into());
    }
    let mut cfg = load_config();
    cfg.radio_streams_path = path.trim().to_string();
    save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn telemetry_get(state: tauri::State<'_, SharedTelemetry>) -> NormalizedTelemetry {
    state
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| NormalizedTelemetry::offline())
}

#[tauri::command]
fn telemetry_refresh(
    state: tauri::State<'_, SharedTelemetry>,
) -> Result<NormalizedTelemetry, String> {
    let cfg = load_config();
    let snap = poll_once(&cfg);
    if let Ok(mut guard) = state.lock() {
        *guard = snap.clone();
    }
    Ok(snap)
}

#[tauri::command]
fn config_update_settings(
    app: tauri::AppHandle,
    update: SettingsUpdate,
) -> Result<AppConfig, String> {
    let mut cfg = load_config();

    // Track which side-effects are actually needed (partial panel saves).
    let mut touch_hotkeys = false;
    let mut touch_window = false;

    if let Some(p) = update.music_path {
        if !p.trim().is_empty() {
            cfg.music_path = p.trim().to_string();
        }
    }
    if let Some(p) = update.radio_streams_path {
        let p = p.trim().to_string();
        if !p.is_empty() {
            cfg.radio_streams_path = p;
        }
    }
    if let Some(u) = update.funbit_url {
        let u = u.trim().to_string();
        if !u.is_empty() {
            cfg.funbit_url = u;
        }
    }
    if let Some(ms) = update.telemetry_poll_ms {
        cfg.telemetry_poll_ms = ms.clamp(100, 5000);
    }
    if let Some(src) = update.telemetry_source {
        let s = src.trim().to_ascii_lowercase();
        if matches!(s.as_str(), "auto" | "funbit" | "shm") {
            cfg.telemetry_source = s;
        }
    }
    if let Some(f) = update.frameless {
        cfg.frameless = f;
        touch_window = true;
    }
    if let Some(t) = update.theme {
        let t = t.trim().to_ascii_lowercase();
        if matches!(t.as_str(), "day" | "night" | "light" | "dark") {
            cfg.theme = if t == "night" || t == "dark" {
                "night".into()
            } else {
                "day".into()
            };
        }
    }
    if let Some(w) = update.window_width {
        cfg.window_width = w.clamp(640.0, 7680.0);
        touch_window = true;
    }
    if let Some(h) = update.window_height {
        // Mini 540 / micro 360 (scaled mini canvas)
        cfg.window_height = h.clamp(360.0, 4320.0);
        touch_window = true;
    }

    if let Some(hk) = update.global_cycle_hotkey {
        let hk = hk.trim().to_string();
        if !hk.is_empty() {
            cfg.global_cycle_hotkey = hk;
            touch_hotkeys = true;
        }
    }
    if let Some(hk) = update.global_off_hotkey {
        let hk = hk.trim().to_string();
        if !hk.is_empty() {
            cfg.global_off_hotkey = hk;
            touch_hotkeys = true;
        }
    }
    if let Some(hk) = update.global_playlist_hotkey {
        let hk = hk.trim().to_string();
        if !hk.is_empty() {
            cfg.global_playlist_hotkey = hk;
            touch_hotkeys = true;
        }
    }
    fn set_hk(target: &mut String, v: Option<String>, touched: &mut bool) {
        if let Some(hk) = v {
            let hk = hk.trim().to_string();
            if !hk.is_empty() {
                *target = hk;
                *touched = true;
            }
        }
    }
    set_hk(&mut cfg.hotkey_play, update.hotkey_play, &mut touch_hotkeys);
    set_hk(&mut cfg.hotkey_next, update.hotkey_next, &mut touch_hotkeys);
    set_hk(&mut cfg.hotkey_prev, update.hotkey_prev, &mut touch_hotkeys);
    set_hk(&mut cfg.hotkey_theme, update.hotkey_theme, &mut touch_hotkeys);
    set_hk(
        &mut cfg.hotkey_fullscreen,
        update.hotkey_fullscreen,
        &mut touch_hotkeys,
    );
    set_hk(
        &mut cfg.hotkey_nav_home,
        update.hotkey_nav_home,
        &mut touch_hotkeys,
    );
    set_hk(
        &mut cfg.hotkey_nav_media,
        update.hotkey_nav_media,
        &mut touch_hotkeys,
    );
    set_hk(
        &mut cfg.hotkey_nav_radio,
        update.hotkey_nav_radio,
        &mut touch_hotkeys,
    );
    set_hk(
        &mut cfg.hotkey_nav_job,
        update.hotkey_nav_job,
        &mut touch_hotkeys,
    );
    set_hk(
        &mut cfg.hotkey_nav_vehicle,
        update.hotkey_nav_vehicle,
        &mut touch_hotkeys,
    );
    set_hk(
        &mut cfg.hotkey_nav_status,
        update.hotkey_nav_status,
        &mut touch_hotkeys,
    );
    set_hk(
        &mut cfg.hotkey_nav_settings,
        update.hotkey_nav_settings,
        &mut touch_hotkeys,
    );
    if let Some(v) = update.nav_hotkeys_enabled {
        cfg.nav_hotkeys_enabled = v;
        touch_hotkeys = true;
    }
    if let Some(mode) = update.display_mode {
        let m = mode.trim().to_ascii_lowercase();
        if m == "mini" || m == "tablet" || m == "cabin" || m == "compact" || m == "micro" {
            cfg.display_mode = if m == "micro" {
                "micro".into()
            } else if m == "mini" || m == "compact" {
                "mini".into()
            } else {
                "tablet".into()
            };
        }
    }
    if let Some(w) = update.tablet_window_width {
        cfg.tablet_window_width = w.clamp(800.0, 7680.0);
    }
    if let Some(h) = update.tablet_window_height {
        cfg.tablet_window_height = h.clamp(600.0, 4320.0);
    }
    if let Some(loc) = update.locale {
        let loc = loc.trim().to_ascii_lowercase();
        if matches!(loc.as_str(), "en" | "ru" | "zh" | "es" | "tr" | "") {
            cfg.locale = loc;
        }
    }
    if let Some(scheme) = update.day_color_scheme {
        let s = scheme.trim().to_ascii_lowercase();
        if matches!(
            s.as_str(),
            "blue" | "default" | "ice" | "emerald" | "burgundy" | "ember"
        ) {
            cfg.day_color_scheme = if s == "default" { "blue".into() } else { s };
        }
    }

    // Rebind globals only when hotkey fields were part of this update.
    if touch_hotkeys {
        hotkeys::apply_from_config(&app, &cfg)
            .map_err(|e| format!("hotkey binding failed: {e}"))?;
    }

    save_config(&cfg)?;

    // Re-apply decorations/size only when window fields changed.
    // Previously every Save (incl. day color scheme) called apply_config_to_window
    // and could strip the OS frame / jump geometry.
    if touch_window {
        let _ = window_util::apply_config_to_window(&app, &cfg);
    }

    Ok(cfg)
}

#[tauri::command]
fn window_save_geometry(geo: WindowGeometry) -> Result<AppConfig, String> {
    window_util::save_geometry(geo)
}

#[tauri::command]
fn window_get_geometry(app: tauri::AppHandle) -> Result<WindowGeometry, String> {
    window_util::read_geometry(&app)
}

#[tauri::command]
fn window_set_frameless(app: tauri::AppHandle, frameless: bool) -> Result<(), String> {
    window_util::set_frameless(&app, frameless)
}

/// Micro: free OS-frame resize; tablet/mini keep default min size.
#[tauri::command]
fn window_set_resize_policy(app: tauri::AppHandle, mode: String) -> Result<(), String> {
    window_util::apply_resize_policy(&app, &mode)
}

#[tauri::command]
fn window_reset_layout(app: tauri::AppHandle) -> Result<AppConfig, String> {
    window_util::reset_window_layout(&app)
}

#[tauri::command]
fn hotkeys_rebind_cycle(app: tauri::AppHandle, hotkey: String) -> Result<String, String> {
    hotkeys::rebind_cycle(&app, &hotkey)
}

#[tauri::command]
fn hotkeys_rebind_off(app: tauri::AppHandle, hotkey: String) -> Result<String, String> {
    hotkeys::rebind_off(&app, &hotkey)
}

#[tauri::command]
fn hotkeys_rebind_playlist(app: tauri::AppHandle, hotkey: String) -> Result<String, String> {
    hotkeys::rebind_playlist(&app, &hotkey)
}

#[tauri::command]
fn hotkeys_rebind(app: tauri::AppHandle, kind: String, hotkey: String) -> Result<String, String> {
    hotkeys::rebind_one(&app, &kind, &hotkey)
}

#[tauri::command]
fn hotkeys_reset_defaults(app: tauri::AppHandle) -> Result<AppConfig, String> {
    hotkeys::reset_hotkeys_to_defaults(&app)
}

#[tauri::command]
fn hotkeys_get_cycle(app: tauri::AppHandle) -> String {
    hotkeys::current_cycle(&app)
}

#[tauri::command]
fn hotkeys_set_enabled(enabled: bool) {
    hotkeys::set_enabled(enabled);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared = new_shared();
    let hotkey_state = Mutex::new(HotkeyState::default());

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(shared.clone())
        .manage(hotkey_state)
        .setup(move |app| {
            ensure_dirs();
            let cfg = load_config();
            let lib = load_library();
            if lib.playlists.is_empty() {
                if let Ok(scanned) = scan_music_library(&cfg.music_path) {
                    let _ = save_library(&scanned);
                }
            }

            let snap = poll_once(&cfg);
            if let Ok(mut g) = shared.lock() {
                *g = snap;
            }

            spawn_poller(app.handle().clone(), shared.clone());

            if let Err(e) = hotkeys::setup_plugin(app.handle()) {
                eprintln!("tmh: global hotkeys setup failed: {e}");
            }

            let handle = app.handle().clone();
            let cfg_win = cfg.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(200));
                if let Err(e) = window_util::apply_config_to_window(&handle, &cfg_win) {
                    eprintln!("tmh: apply window config: {e}");
                    let _ = window_util::reset_window_layout(&handle);
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            media_get_library,
            media_get_config,
            media_save_player_state,
            media_set_music_path,
            media_scan,
            media_pick_folder,
            radio_get_stations,
            radio_pick_file,
            radio_set_streams_path,
            telemetry_get,
            telemetry_refresh,
            config_update_settings,
            window_save_geometry,
            window_get_geometry,
            window_set_frameless,
            window_set_resize_policy,
            window_reset_layout,
            hotkeys_rebind_cycle,
            hotkeys_rebind_off,
            hotkeys_rebind_playlist,
            hotkeys_rebind,
            hotkeys_reset_defaults,
            hotkeys_get_cycle,
            hotkeys_set_enabled
        ])
        .run(tauri::generate_context!())
        .expect("error while running Truck Media Hub");
}
