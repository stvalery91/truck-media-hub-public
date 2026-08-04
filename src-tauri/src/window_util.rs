//! Apply / persist main window geometry and decorations.
//! Geometry is stored and restored in **physical** pixels to avoid DPI skew.

use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Size};

use crate::media::{load_config, save_config, AppConfig, WindowGeometry};

fn sane_size(w: f64, h: f64) -> (f64, f64) {
    // Reject absurd values from bad saves / DPI mistakes
    let w = if w.is_finite() && (640.0..=7680.0).contains(&w) {
        w
    } else {
        1920.0
    };
    let h = if h.is_finite() && (480.0..=4320.0).contains(&h) {
        h
    } else {
        1080.0
    };
    (w, h)
}

/// Micro mode: free cursor resize — allow small GPS-sized windows.
fn sane_size_micro(w: f64, h: f64) -> (f64, f64) {
    let w = if w.is_finite() && (400.0..=7680.0).contains(&w) {
        w
    } else {
        960.0
    };
    let h = if h.is_finite() && (200.0..=4320.0).contains(&h) {
        h
    } else {
        540.0
    };
    (w, h)
}

fn is_micro_mode(cfg: &AppConfig) -> bool {
    cfg.display_mode.eq_ignore_ascii_case("micro")
}

/// Micro: low min size + free resize. Tablet/mini: stock tauri.conf mins (unchanged).
pub fn apply_resize_policy(app: &AppHandle, mode: &str) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    let _ = win.set_resizable(true);

    if mode.eq_ignore_ascii_case("micro") {
        // Allow drag-resize to match in-game micro GPS frames
        win.set_min_size(Some(Size::Logical(LogicalSize::new(400.0, 200.0))))
            .map_err(|e| format!("set_min_size: {e}"))?;
        // Clear max so user can grow freely
        let _ = win.set_max_size(None::<Size>);
    } else {
        // Match tauri.conf.json defaults (do not change tablet/mini policy)
        win.set_min_size(Some(Size::Logical(LogicalSize::new(1280.0, 720.0))))
            .map_err(|e| format!("set_min_size: {e}"))?;
        let _ = win.set_max_size(None::<Size>);
    }
    Ok(())
}

fn sane_pos(x: f64, y: f64) -> Option<(i32, i32)> {
    if !x.is_finite() || !y.is_finite() {
        return None;
    }
    // Allow multi-monitor negative origins, but not "lost in space"
    if x < -20000.0 || x > 20000.0 || y < -20000.0 || y > 20000.0 {
        return None;
    }
    Some((x.round() as i32, y.round() as i32))
}

pub fn apply_config_to_window(app: &AppHandle, cfg: &AppConfig) -> Result<(), String> {
    let Some(win) = app.get_webview_window("main") else {
        return Err("main window not found".into());
    };

    // Decorations first
    if let Err(e) = win.set_decorations(!cfg.frameless) {
        eprintln!("tmh: set_decorations: {e}");
    }

    // Micro: unlock free resize before applying size (tauri.conf min is 1280×720)
    let _ = apply_resize_policy(app, &cfg.display_mode);

    let (w, h) = if is_micro_mode(cfg) {
        sane_size_micro(cfg.window_width, cfg.window_height)
    } else {
        sane_size(cfg.window_width, cfg.window_height)
    };
    // Always physical — matches what we save from inner_size/outer_position
    if let Err(e) = win.set_size(Size::Physical(PhysicalSize::new(w.round() as u32, h.round() as u32)))
    {
        eprintln!("tmh: set_size: {e}");
        // Fallback logical default
        let _ = win.set_size(Size::Logical(tauri::LogicalSize::new(1280.0, 720.0)));
    }

    match (cfg.window_x, cfg.window_y) {
        (Some(x), Some(y)) => {
            if let Some((px, py)) = sane_pos(x, y) {
                if let Err(e) = win.set_position(tauri::Position::Physical(PhysicalPosition::new(px, py)))
                {
                    eprintln!("tmh: set_position: {e}");
                    let _ = win.center();
                }
            } else {
                let _ = win.center();
            }
        }
        _ => {
            let _ = win.center();
        }
    }

    // Ensure visible
    let _ = win.show();
    let _ = win.set_focus();
    let _ = win.unminimize();

    Ok(())
}

pub fn save_geometry(geo: WindowGeometry) -> Result<AppConfig, String> {
    let mut cfg = load_config();
    let (w, h) = if is_micro_mode(&cfg) {
        sane_size_micro(geo.width, geo.height)
    } else {
        sane_size(geo.width, geo.height)
    };
    cfg.window_width = w;
    cfg.window_height = h;
    if let Some((x, y)) = sane_pos(geo.x, geo.y) {
        cfg.window_x = Some(x as f64);
        cfg.window_y = Some(y as f64);
    }
    save_config(&cfg)?;
    Ok(cfg)
}

pub fn read_geometry(app: &AppHandle) -> Result<WindowGeometry, String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    let pos = win
        .outer_position()
        .map_err(|e| format!("position: {e}"))?;
    let size = win.inner_size().map_err(|e| format!("size: {e}"))?;

    Ok(WindowGeometry {
        x: pos.x as f64,
        y: pos.y as f64,
        width: size.width as f64,
        height: size.height as f64,
    })
}

pub fn set_frameless(app: &AppHandle, frameless: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;
    win.set_decorations(!frameless)
        .map_err(|e| format!("decorations: {e}"))?;
    let mut cfg = load_config();
    cfg.frameless = frameless;
    save_config(&cfg)?;
    Ok(())
}

/// Reset window geometry to safe defaults (recover "invisible" window).
pub fn reset_window_layout(app: &AppHandle) -> Result<AppConfig, String> {
    let mut cfg = load_config();
    cfg.window_width = 1920.0;
    cfg.window_height = 1080.0;
    cfg.window_x = None;
    cfg.window_y = None;
    cfg.frameless = false;
    save_config(&cfg)?;
    apply_config_to_window(app, &cfg)?;
    Ok(cfg)
}
