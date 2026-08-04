//! Dual-source telemetry: Funbit HTTP + RenCloud Shared Memory.
//! Normalized DTO is what the UI always sees.

mod funbit;
mod models;
mod shm;

pub use models::*;

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter};

use crate::media::{load_config, AppConfig};
use funbit::fetch_funbit_with_fallback;
use shm::fetch_shm;

/// Latest snapshot shared with IPC.
pub type SharedTelemetry = Arc<Mutex<NormalizedTelemetry>>;

pub fn new_shared() -> SharedTelemetry {
    Arc::new(Mutex::new(NormalizedTelemetry::offline()))
}

fn poll_funbit(cfg: &AppConfig) -> NormalizedTelemetry {
    let url = if cfg.funbit_url.trim().is_empty() {
        default_funbit_url()
    } else {
        cfg.funbit_url.clone()
    };
    match fetch_funbit_with_fallback(&url) {
        Ok(t) => t,
        Err(err) => {
            let mut t = NormalizedTelemetry::offline();
            t.source = "offline".into();
            t.error = Some(err);
            t
        }
    }
}

fn poll_shm() -> NormalizedTelemetry {
    match fetch_shm() {
        Ok(t) => t,
        Err(err) => {
            let mut t = NormalizedTelemetry::offline();
            t.source = "offline".into();
            t.error = Some(err);
            t
        }
    }
}

/// Prefer live connected snapshot; otherwise keep last attempt with error.
fn pick_live(a: NormalizedTelemetry, b: NormalizedTelemetry) -> NormalizedTelemetry {
    if a.connected {
        return a;
    }
    if b.connected {
        return b;
    }
    // Neither connected — prefer the one with a more useful error / source
    if a.error.is_some() && b.error.is_some() {
        let mut t = a;
        t.error = Some(format!(
            "{}; {}",
            t.error.unwrap_or_default(),
            b.error.unwrap_or_default()
        ));
        t.source = "offline".into();
        return t;
    }
    if a.error.is_some() {
        a
    } else {
        b
    }
}

/// One-shot fetch according to `telemetry_source`: auto | funbit | shm.
pub fn poll_once(cfg: &AppConfig) -> NormalizedTelemetry {
    let source = cfg.telemetry_source.trim().to_ascii_lowercase();
    match source.as_str() {
        "funbit" => poll_funbit(cfg),
        "shm" | "shared_memory" | "scs" => poll_shm(),
        // auto: SHM first (cheap, no server), then Funbit
        _ => {
            let shm = poll_shm();
            if shm.connected {
                return shm;
            }
            let funbit = poll_funbit(cfg);
            if funbit.connected {
                return funbit;
            }
            pick_live(shm, funbit)
        }
    }
}

/// Background poller → updates shared state + emits `telemetry` events.
pub fn spawn_poller(app: AppHandle, shared: SharedTelemetry) {
    thread::Builder::new()
        .name("tmh-telemetry".into())
        .spawn(move || {
            let mut last_json = String::new();
            loop {
                let cfg = load_config();
                let poll_ms = cfg.telemetry_poll_ms.clamp(100, 5000);
                let snap = poll_once(&cfg);

                if let Ok(mut guard) = shared.lock() {
                    *guard = snap.clone();
                }

                if let Ok(json) = serde_json::to_string(&snap) {
                    if json != last_json {
                        last_json = json;
                        let _ = app.emit("telemetry", &snap);
                    }
                }

                thread::sleep(Duration::from_millis(poll_ms));
            }
        })
        .expect("spawn telemetry poller");
}
