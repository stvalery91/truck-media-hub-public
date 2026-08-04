//! Global hotkeys.
//!
//! Design (final for media Play):
//! - Play/Pause: **hook only**, VK_MEDIA_PLAY_PAUSE only (not STOP — causes double).
//! - Next/Prev: hook + optional poll (shared edge).
//! - Cycle / Off / Playlist: configurable bindings (hook + poll where safe).
//! - One rising-edge flag per action → one emit per physical press.
//! - While Settings is open, `set_enabled(false)` silences all emits.

use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{self, SyncSender};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, VK_CONTROL, VK_DECIMAL, VK_DELETE, VK_DOWN, VK_END, VK_F1, VK_HOME, VK_INSERT,
    VK_LCONTROL, VK_LEFT, VK_LMENU, VK_LSHIFT, VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE,
    VK_MEDIA_PREV_TRACK, VK_MENU, VK_NEXT, VK_NUMPAD0, VK_PRIOR, VK_RCONTROL, VK_RETURN,
    VK_RIGHT, VK_RMENU, VK_RSHIFT, VK_SHIFT, VK_UP,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, SetWindowsHookExW, TranslateMessage,
    UnhookWindowsHookEx, KBDLLHOOKSTRUCT, MSG, WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN,
    WM_SYSKEYUP,
};

use crate::media::{load_config, save_config};

// ── public ──────────────────────────────────────────────────────────

pub struct HotkeyState {
    pub cycle_key: String,
    pub off_key: String,
    pub playlist_key: String,
}

impl Default for HotkeyState {
    fn default() -> Self {
        Self {
            cycle_key: default_cycle_hotkey(),
            off_key: default_off_hotkey(),
            playlist_key: default_playlist_hotkey(),
        }
    }
}

pub fn default_cycle_hotkey() -> String {
    "Numpad0".into()
}

pub fn default_off_hotkey() -> String {
    "NumpadEnter".into()
}

pub fn default_playlist_hotkey() -> String {
    "NumpadDecimal".into()
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyEvent {
    pub action: String,
}

// ── enable / mute (Settings open) ───────────────────────────────────

static HOTKEYS_ENABLED: AtomicBool = AtomicBool::new(true);

pub fn set_enabled(on: bool) {
    HOTKEYS_ENABLED.store(on, Ordering::SeqCst);
    if !on {
        // Drop pending edges so a held key cannot fire the moment settings close.
        edge_clear(&EDGE_PP);
        edge_clear(&EDGE_NEXT);
        edge_clear(&EDGE_PREV);
        edge_clear(&EDGE_CYCLE);
        edge_clear(&EDGE_PL);
        edge_clear(&EDGE_OFF);
        CYCLE_DOWN_MS.store(0, Ordering::Release);
        CYCLE_LONG_SENT.store(false, Ordering::Release);
    }
}

pub fn is_enabled() -> bool {
    HOTKEYS_ENABLED.load(Ordering::Relaxed)
}

// ── key binding ─────────────────────────────────────────────────────

#[derive(Clone, Copy, Debug, Default)]
struct KeyBinding {
    vk: u32,
    vk_alt: u32,
    ctrl: bool,
    alt: bool,
    shift: bool,
    /// Require LLKHF_EXTENDED (Numpad Enter = extended RETURN).
    extended: bool,
}

/// Packed binding slots: cycle / off / playlist
static CYCLE_VKS: AtomicU32 = AtomicU32::new(0);
static CYCLE_MODS: AtomicU32 = AtomicU32::new(0);
static OFF_VKS: AtomicU32 = AtomicU32::new(0);
static OFF_MODS: AtomicU32 = AtomicU32::new(0);
static PL_VKS: AtomicU32 = AtomicU32::new(0);
static PL_MODS: AtomicU32 = AtomicU32::new(0);

const MOD_CTRL: u32 = 1;
const MOD_ALT: u32 = 2;
const MOD_SHIFT: u32 = 4;
const MOD_EXTENDED: u32 = 8;
const MOD_ON: u32 = 1 << 31;

fn store_slot(vks: &AtomicU32, mods: &AtomicU32, b: KeyBinding) {
    let packed = (b.vk & 0xFFFF) | ((b.vk_alt & 0xFFFF) << 16);
    let mut m = MOD_ON;
    if b.ctrl {
        m |= MOD_CTRL;
    }
    if b.alt {
        m |= MOD_ALT;
    }
    if b.shift {
        m |= MOD_SHIFT;
    }
    if b.extended {
        m |= MOD_EXTENDED;
    }
    vks.store(packed, Ordering::SeqCst);
    mods.store(m, Ordering::SeqCst);
}

fn load_slot(vks: &AtomicU32, mods: &AtomicU32) -> Option<KeyBinding> {
    let m = mods.load(Ordering::Relaxed);
    if m & MOD_ON == 0 {
        return None;
    }
    let v = vks.load(Ordering::Relaxed);
    Some(KeyBinding {
        vk: v & 0xFFFF,
        vk_alt: (v >> 16) & 0xFFFF,
        ctrl: m & MOD_CTRL != 0,
        alt: m & MOD_ALT != 0,
        shift: m & MOD_SHIFT != 0,
        extended: m & MOD_EXTENDED != 0,
    })
}

fn store_cycle(b: KeyBinding) {
    store_slot(&CYCLE_VKS, &CYCLE_MODS, b);
}
fn load_cycle() -> Option<KeyBinding> {
    load_slot(&CYCLE_VKS, &CYCLE_MODS)
}
fn store_off(b: KeyBinding) {
    store_slot(&OFF_VKS, &OFF_MODS, b);
}
fn load_off() -> Option<KeyBinding> {
    load_slot(&OFF_VKS, &OFF_MODS)
}
fn store_playlist(b: KeyBinding) {
    store_slot(&PL_VKS, &PL_MODS, b);
}
fn load_playlist() -> Option<KeyBinding> {
    load_slot(&PL_VKS, &PL_MODS)
}

// ── emit ────────────────────────────────────────────────────────────

static TX: OnceLock<SyncSender<&'static str>> = OnceLock::new();

fn emit(action: &'static str) {
    if !is_enabled() {
        return;
    }
    if let Some(tx) = TX.get() {
        let _ = tx.try_send(action);
    }
}

// ── edges ───────────────────────────────────────────────────────────

static EDGE_PP: AtomicBool = AtomicBool::new(false);
static EDGE_NEXT: AtomicBool = AtomicBool::new(false);
static EDGE_PREV: AtomicBool = AtomicBool::new(false);
static EDGE_CYCLE: AtomicBool = AtomicBool::new(false);
static EDGE_PL: AtomicBool = AtomicBool::new(false);
static EDGE_OFF: AtomicBool = AtomicBool::new(false);
/// Cycle key long-press → Status screen (ms since press; 0 = not held)
static CYCLE_DOWN_MS: AtomicU64 = AtomicU64::new(0);
static CYCLE_LONG_SENT: AtomicBool = AtomicBool::new(false);
const CYCLE_LONG_MS: u64 = 700;
/// LLKHF_EXTENDED — Numpad Enter reports VK_RETURN with this flag
const LLKHF_EXTENDED: u32 = 0x01;

/// Hard mute for play/pause after a successful fire (ms since epoch).
static PP_MUTE_UNTIL_MS: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn edge_fire(flag: &AtomicBool, action: &'static str) {
    if !is_enabled() {
        return;
    }
    if flag
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_ok()
    {
        emit(action);
    }
}

fn edge_clear(flag: &AtomicBool) {
    flag.store(false, Ordering::Release);
}

/// Play/Pause: edge + hard cooldown so dual VK / hook+poll cannot double-toggle.
fn fire_play_pause() {
    if !is_enabled() {
        return;
    }
    let t = now_ms();
    let mute = PP_MUTE_UNTIL_MS.load(Ordering::Acquire);
    if t < mute {
        let _ = EDGE_PP.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire);
        return;
    }
    if EDGE_PP
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return;
    }
    PP_MUTE_UNTIL_MS.store(t + 550, Ordering::Release);
    emit("media_play_pause");
}

// ── key helpers ─────────────────────────────────────────────────────

fn key_down(vk: u32) -> bool {
    if vk == 0 {
        return false;
    }
    unsafe { GetAsyncKeyState(vk as i32) as u16 & 0x8000 != 0 }
}

fn mod_down(vk: u16) -> bool {
    unsafe { GetAsyncKeyState(vk as i32) as u16 & 0x8000 != 0 }
}

fn ctrl() -> bool {
    mod_down(VK_CONTROL.0) || mod_down(VK_LCONTROL.0) || mod_down(VK_RCONTROL.0)
}
fn alt() -> bool {
    mod_down(VK_MENU.0) || mod_down(VK_LMENU.0) || mod_down(VK_RMENU.0)
}
fn shift() -> bool {
    mod_down(VK_SHIFT.0) || mod_down(VK_LSHIFT.0) || mod_down(VK_RSHIFT.0)
}

fn mods_ok(b: &KeyBinding) -> bool {
    if b.ctrl && !ctrl() {
        return false;
    }
    if b.alt && !alt() {
        return false;
    }
    if b.shift && !shift() {
        return false;
    }
    if b.ctrl || b.alt || b.shift {
        return ctrl() == b.ctrl && alt() == b.alt && shift() == b.shift;
    }
    true
}

fn hit_vk(b: &KeyBinding, vk: u32) -> bool {
    vk == b.vk || (b.vk_alt != 0 && vk == b.vk_alt)
}

fn hit_hook(b: &KeyBinding, vk: u32, flags: u32) -> bool {
    if !hit_vk(b, vk) {
        return false;
    }
    if b.extended {
        return (flags & LLKHF_EXTENDED) != 0;
    }
    // Non-extended RETURN binding must not steal Numpad Enter
    if b.vk == VK_RETURN.0 as u32 && (flags & LLKHF_EXTENDED) != 0 {
        return false;
    }
    true
}

fn held(b: &KeyBinding) -> bool {
    // Extended-only RETURN cannot be polled reliably (main Enter shares VK).
    if b.extended {
        return false;
    }
    key_down(b.vk) || (b.vk_alt != 0 && key_down(b.vk_alt))
}

/// ONLY real play/pause — never STOP (STOP often fires with Play → double).
fn is_play_pause_vk(vk: u32) -> bool {
    vk == VK_MEDIA_PLAY_PAUSE.0 as u32
}

fn is_next_vk(vk: u32) -> bool {
    vk == VK_MEDIA_NEXT_TRACK.0 as u32
}

fn is_prev_vk(vk: u32) -> bool {
    vk == VK_MEDIA_PREV_TRACK.0 as u32
}

fn next_held() -> bool {
    key_down(VK_MEDIA_NEXT_TRACK.0 as u32)
}
fn prev_held() -> bool {
    key_down(VK_MEDIA_PREV_TRACK.0 as u32)
}
fn play_held() -> bool {
    key_down(VK_MEDIA_PLAY_PAUSE.0 as u32)
}

fn numpad_alt(vk: u32) -> u32 {
    let base = VK_NUMPAD0.0 as u32;
    if (base..=base + 9).contains(&vk) {
        return match vk - base {
            0 => VK_INSERT.0 as u32,
            1 => VK_END.0 as u32,
            2 => VK_DOWN.0 as u32,
            3 => VK_NEXT.0 as u32,
            4 => VK_LEFT.0 as u32,
            5 => 0x0C,
            6 => VK_RIGHT.0 as u32,
            7 => VK_HOME.0 as u32,
            8 => VK_UP.0 as u32,
            9 => VK_PRIOR.0 as u32,
            _ => 0,
        };
    }
    if vk == VK_DECIMAL.0 as u32 || vk == 0x6E {
        return VK_DELETE.0 as u32;
    }
    0
}

fn parse_binding(spec: &str) -> Result<KeyBinding, String> {
    let s = spec.trim();
    if s.is_empty() {
        return Err("empty".into());
    }
    let mut c = false;
    let mut a = false;
    let mut sh = false;
    let mut key: Option<&str> = None;
    for part in s.split('+') {
        let p = part.trim();
        if p.is_empty() {
            continue;
        }
        match p.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => c = true,
            "alt" | "menu" => a = true,
            "shift" => sh = true,
            "win" | "super" | "meta" => return Err("Win not supported".into()),
            _ => {
                if key.is_some() {
                    return Err("too many keys".into());
                }
                key = Some(p);
            }
        }
    }
    let token = key.ok_or_else(|| "no key".to_string())?;
    let (vk, extended) = token_to_vk(token)?;
    Ok(KeyBinding {
        vk,
        vk_alt: if extended { 0 } else { numpad_alt(vk) },
        ctrl: c,
        alt: a,
        shift: sh,
        extended,
    })
}

/// Returns (vk, needs_extended_flag).
fn token_to_vk(token: &str) -> Result<(u32, bool), String> {
    let lower = token
        .trim()
        .to_ascii_lowercase()
        .replace([' ', '_', '-'], "");

    // Numpad Enter must be distinguished from main Enter via extended flag.
    match lower.as_str() {
        "numpadenter" | "numenter" | "numpadreturn" => {
            return Ok((VK_RETURN.0 as u32, true));
        }
        "enter" | "return" => return Ok((VK_RETURN.0 as u32, false)),
        "numpaddecimal" | "numpadperiod" | "numpaddot" | "numdel" | "numpaddelete" => {
            return Ok((VK_DECIMAL.0 as u32, false));
        }
        "delete" | "del" => return Ok((VK_DELETE.0 as u32, false)),
        "insert" | "ins" => return Ok((VK_INSERT.0 as u32, false)),
        "home" => return Ok((VK_HOME.0 as u32, false)),
        "end" => return Ok((VK_END.0 as u32, false)),
        "pageup" | "pgup" => return Ok((VK_PRIOR.0 as u32, false)),
        "pagedown" | "pgdn" => return Ok((VK_NEXT.0 as u32, false)),
        "space" => return Ok((0x20, false)),
        "tab" => return Ok((0x09, false)),
        "escape" | "esc" => return Ok((0x1B, false)),
        "backspace" | "bksp" => return Ok((0x08, false)),
        "up" | "arrowup" => return Ok((VK_UP.0 as u32, false)),
        "down" | "arrowdown" => return Ok((VK_DOWN.0 as u32, false)),
        "left" | "arrowleft" => return Ok((VK_LEFT.0 as u32, false)),
        "right" | "arrowright" => return Ok((VK_RIGHT.0 as u32, false)),
        _ => {}
    }

    if let Some(rest) = lower
        .strip_prefix("numpad")
        .or_else(|| lower.strip_prefix("num"))
    {
        if rest.len() == 1 {
            if let Some(d) = rest.chars().next().and_then(|c| c.to_digit(10)) {
                return Ok((VK_NUMPAD0.0 as u32 + d, false));
            }
        }
        // numpad+ / numpad- / numpad* / numpad/
        match rest {
            "add" | "plus" => return Ok((0x6B, false)),
            "subtract" | "minus" => return Ok((0x6D, false)),
            "multiply" | "mul" => return Ok((0x6A, false)),
            "divide" | "div" => return Ok((0x6F, false)),
            _ => {}
        }
    }
    if let Some(rest) = lower.strip_prefix('f') {
        if let Ok(n) = rest.parse::<u32>() {
            if (1..=12).contains(&n) {
                return Ok((VK_F1.0 as u32 + (n - 1), false));
            }
        }
    }
    if lower.len() == 1 {
        let ch = lower.chars().next().unwrap();
        if ch.is_ascii_alphabetic() {
            return Ok((ch.to_ascii_uppercase() as u32, false));
        }
        if ch.is_ascii_digit() {
            return Ok((ch as u32, false));
        }
    }
    Err(format!("unknown key '{token}'"))
}

// ── hook ────────────────────────────────────────────────────────────

fn hook_down(vk: u32, flags: u32) {
    if is_play_pause_vk(vk) {
        fire_play_pause();
        return;
    }
    if is_next_vk(vk) {
        edge_fire(&EDGE_NEXT, "media_next");
        return;
    }
    if is_prev_vk(vk) {
        edge_fire(&EDGE_PREV, "media_prev");
        return;
    }

    // Configurable actions — check playlist / off / cycle (cycle only tracks hold in poll)
    if let Some(b) = load_playlist() {
        if hit_hook(&b, vk, flags) && mods_ok(&b) {
            edge_fire(&EDGE_PL, "cycle_playlist");
            return;
        }
    }
    if let Some(b) = load_off() {
        if hit_hook(&b, vk, flags) && mods_ok(&b) {
            edge_fire(&EDGE_OFF, "toggle_off");
            return;
        }
    }
    // Cycle key: short = cycle on release; long-hold = open_status (poll)
}

fn hook_up(vk: u32, flags: u32) {
    if is_play_pause_vk(vk) {
        if !play_held() {
            edge_clear(&EDGE_PP);
        }
        return;
    }
    if is_next_vk(vk) {
        if !next_held() {
            edge_clear(&EDGE_NEXT);
        }
        return;
    }
    if is_prev_vk(vk) {
        if !prev_held() {
            edge_clear(&EDGE_PREV);
        }
        return;
    }
    if let Some(b) = load_playlist() {
        if hit_hook(&b, vk, flags) && !held(&b) {
            edge_clear(&EDGE_PL);
        }
    }
    if let Some(b) = load_off() {
        if hit_hook(&b, vk, flags) {
            edge_clear(&EDGE_OFF);
        }
    }
    if let Some(b) = load_cycle() {
        if hit_vk(&b, vk) && !held(&b) {
            edge_clear(&EDGE_CYCLE);
        }
    }
}

unsafe extern "system" fn ll_proc(code: i32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if code >= 0 {
        let msg = wp.0 as u32;
        let kb = &*(lp.0 as *const KBDLLHOOKSTRUCT);
        let vk = kb.vkCode;
        let flags = kb.flags.0;
        if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
            hook_down(vk, flags);
        } else if msg == WM_KEYUP || msg == WM_SYSKEYUP {
            hook_up(vk, flags);
        }
    }
    unsafe { CallNextHookEx(None, code, wp, lp) }
}

fn hook_thread() {
    unsafe {
        let h = match SetWindowsHookExW(WH_KEYBOARD_LL, Some(ll_proc), None, 0) {
            Ok(h) => h,
            Err(e) => {
                eprintln!("tmh: hook failed: {e}");
                return;
            }
        };
        eprintln!("tmh: hotkey hook OK (play=hook-only, no STOP alias)");
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).into() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        let _ = UnhookWindowsHookEx(h);
    }
}

// ── poll: cycle + next/prev + playlist/off (when pollable) ──────────

fn poll_thread() {
    eprintln!("tmh: hotkey poll OK (cycle/next/prev/playlist)");
    loop {
        thread::sleep(Duration::from_millis(20));

        if !is_enabled() {
            // Keep edges cleared while muted so nothing latches.
            edge_clear(&EDGE_PP);
            edge_clear(&EDGE_NEXT);
            edge_clear(&EDGE_PREV);
            edge_clear(&EDGE_PL);
            edge_clear(&EDGE_OFF);
            CYCLE_DOWN_MS.store(0, Ordering::Release);
            CYCLE_LONG_SENT.store(false, Ordering::Release);
            edge_clear(&EDGE_CYCLE);
            continue;
        }

        if !play_held() {
            edge_clear(&EDGE_PP);
        }

        if next_held() {
            edge_fire(&EDGE_NEXT, "media_next");
        } else {
            edge_clear(&EDGE_NEXT);
        }

        if prev_held() {
            edge_fire(&EDGE_PREV, "media_prev");
        } else {
            edge_clear(&EDGE_PREV);
        }

        // Playlist (poll when not extended-only)
        let pl_down = match load_playlist() {
            Some(b) if mods_ok(&b) => held(&b),
            _ => false,
        };
        if pl_down {
            edge_fire(&EDGE_PL, "cycle_playlist");
        } else {
            edge_clear(&EDGE_PL);
        }

        // Off (poll only for non-extended bindings; NumpadEnter is hook-only)
        let off_down = match load_off() {
            Some(b) if mods_ok(&b) => held(&b),
            _ => false,
        };
        if off_down {
            edge_fire(&EDGE_OFF, "toggle_off");
        } else if load_off().map(|b| !b.extended).unwrap_or(true) {
            edge_clear(&EDGE_OFF);
        }

        // Cycle: short press (release <700ms) → cycle_screen; hold ≥700ms → open_status
        let cyc = match load_cycle() {
            Some(b) if mods_ok(&b) => held(&b),
            _ => false,
        };
        if cyc {
            let t = now_ms();
            let down = CYCLE_DOWN_MS.load(Ordering::Acquire);
            if down == 0 {
                CYCLE_DOWN_MS.store(t, Ordering::Release);
                CYCLE_LONG_SENT.store(false, Ordering::Release);
            } else if !CYCLE_LONG_SENT.load(Ordering::Acquire)
                && t.saturating_sub(down) >= CYCLE_LONG_MS
            {
                CYCLE_LONG_SENT.store(true, Ordering::Release);
                emit("open_status");
            }
        } else {
            let down = CYCLE_DOWN_MS.swap(0, Ordering::AcqRel);
            let long = CYCLE_LONG_SENT.swap(false, Ordering::AcqRel);
            if down != 0 && !long {
                emit("cycle_screen");
            }
            edge_clear(&EDGE_CYCLE);
        }
    }
}

fn emit_thread(app: AppHandle, rx: mpsc::Receiver<&'static str>) {
    while let Ok(a) = rx.recv() {
        if !is_enabled() {
            continue;
        }
        let _ = app.emit("tmh-hotkey", HotkeyEvent { action: a.into() });
    }
}

fn apply_to_state(app: &AppHandle, cycle: &str, off: &str, playlist: &str) {
    if let Some(st) = app.try_state::<Mutex<HotkeyState>>() {
        if let Ok(mut g) = st.lock() {
            g.cycle_key = cycle.to_string();
            g.off_key = off.to_string();
            g.playlist_key = playlist.to_string();
        }
    }
}

pub fn setup_plugin(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let (tx, rx) = mpsc::sync_channel(32);
    let _ = TX.set(tx);

    let app_e = app.clone();
    thread::Builder::new()
        .name("tmh-hk-emit".into())
        .spawn(move || emit_thread(app_e, rx))?;

    let cfg = load_config();
    let cycle_spec = if cfg.global_cycle_hotkey.trim().is_empty() {
        default_cycle_hotkey()
    } else {
        cfg.global_cycle_hotkey.clone()
    };
    let off_spec = if cfg.global_off_hotkey.trim().is_empty() {
        default_off_hotkey()
    } else {
        cfg.global_off_hotkey.clone()
    };
    let pl_spec = if cfg.global_playlist_hotkey.trim().is_empty() {
        default_playlist_hotkey()
    } else {
        cfg.global_playlist_hotkey.clone()
    };

    let cb = parse_binding(&cycle_spec).unwrap_or_else(|_| parse_binding("Numpad0").unwrap());
    let ob = parse_binding(&off_spec).unwrap_or_else(|_| parse_binding("NumpadEnter").unwrap());
    let pb =
        parse_binding(&pl_spec).unwrap_or_else(|_| parse_binding("NumpadDecimal").unwrap());
    store_cycle(cb);
    store_off(ob);
    store_playlist(pb);
    apply_to_state(app, &cycle_spec, &off_spec, &pl_spec);

    thread::spawn(|| {
        thread::sleep(Duration::from_millis(250));
        let _ = thread::Builder::new()
            .name("tmh-hk-hook".into())
            .spawn(hook_thread);
        thread::sleep(Duration::from_millis(100));
        let _ = thread::Builder::new()
            .name("tmh-hk-poll".into())
            .spawn(poll_thread);
    });

    Ok(())
}

fn rebind_one(
    app: &AppHandle,
    kind: &str,
    new_spec: &str,
) -> Result<String, String> {
    let spec = new_spec.trim();
    if spec.is_empty() {
        return Err("empty".into());
    }
    let b = parse_binding(spec)?;
    let mut cfg = load_config();
    match kind {
        "cycle" => {
            store_cycle(b);
            edge_clear(&EDGE_CYCLE);
            CYCLE_DOWN_MS.store(0, Ordering::Release);
            CYCLE_LONG_SENT.store(false, Ordering::Release);
            cfg.global_cycle_hotkey = spec.to_string();
        }
        "off" => {
            store_off(b);
            edge_clear(&EDGE_OFF);
            cfg.global_off_hotkey = spec.to_string();
        }
        "playlist" => {
            store_playlist(b);
            edge_clear(&EDGE_PL);
            cfg.global_playlist_hotkey = spec.to_string();
        }
        _ => return Err(format!("unknown hotkey kind '{kind}'")),
    }
    save_config(&cfg)?;
    apply_to_state(
        app,
        &cfg.global_cycle_hotkey,
        &cfg.global_off_hotkey,
        &cfg.global_playlist_hotkey,
    );
    Ok(spec.to_string())
}

pub fn rebind_cycle(app: &AppHandle, new_spec: &str) -> Result<String, String> {
    rebind_one(app, "cycle", new_spec)
}

pub fn rebind_off(app: &AppHandle, new_spec: &str) -> Result<String, String> {
    rebind_one(app, "off", new_spec)
}

pub fn rebind_playlist(app: &AppHandle, new_spec: &str) -> Result<String, String> {
    rebind_one(app, "playlist", new_spec)
}

/// Apply bindings already written to config (no extra save of other fields).
pub fn apply_from_config(app: &AppHandle, cfg: &crate::media::AppConfig) -> Result<(), String> {
    let cycle = if cfg.global_cycle_hotkey.trim().is_empty() {
        default_cycle_hotkey()
    } else {
        cfg.global_cycle_hotkey.clone()
    };
    let off = if cfg.global_off_hotkey.trim().is_empty() {
        default_off_hotkey()
    } else {
        cfg.global_off_hotkey.clone()
    };
    let pl = if cfg.global_playlist_hotkey.trim().is_empty() {
        default_playlist_hotkey()
    } else {
        cfg.global_playlist_hotkey.clone()
    };

    let cb = parse_binding(&cycle).map_err(|e| format!("cycle: {e}"))?;
    let ob = parse_binding(&off).map_err(|e| format!("off: {e}"))?;
    let pb = parse_binding(&pl).map_err(|e| format!("playlist: {e}"))?;
    store_cycle(cb);
    store_off(ob);
    store_playlist(pb);
    edge_clear(&EDGE_CYCLE);
    edge_clear(&EDGE_OFF);
    edge_clear(&EDGE_PL);
    apply_to_state(app, &cycle, &off, &pl);
    Ok(())
}

pub fn current_cycle(app: &AppHandle) -> String {
    if let Some(st) = app.try_state::<Mutex<HotkeyState>>() {
        if let Ok(g) = st.lock() {
            return g.cycle_key.clone();
        }
    }
    load_config().global_cycle_hotkey
}

#[allow(dead_code)]
pub fn current_off(app: &AppHandle) -> String {
    if let Some(st) = app.try_state::<Mutex<HotkeyState>>() {
        if let Ok(g) = st.lock() {
            return g.off_key.clone();
        }
    }
    load_config().global_off_hotkey
}

#[allow(dead_code)]
pub fn current_playlist(app: &AppHandle) -> String {
    if let Some(st) = app.try_state::<Mutex<HotkeyState>>() {
        if let Ok(g) = st.lock() {
            return g.playlist_key.clone();
        }
    }
    load_config().global_playlist_hotkey
}
