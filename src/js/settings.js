/**
 * Settings screen — H3 panels + full hotkey capture + display mode.
 */

import { t, setLocale, getLocale, applyDom } from "./i18n.js";

const HK_FIELDS = [
  { kind: "cycle", id: "set-cycle-hotkey", cfg: "globalCycleHotkey", def: "Numpad0" },
  { kind: "off", id: "set-off-hotkey", cfg: "globalOffHotkey", def: "NumpadEnter" },
  { kind: "playlist", id: "set-playlist-hotkey", cfg: "globalPlaylistHotkey", def: "NumpadDecimal" },
  { kind: "play", id: "set-hk-play", cfg: "hotkeyPlay", def: "MediaPlayPause" },
  { kind: "next", id: "set-hk-next", cfg: "hotkeyNext", def: "MediaTrackNext" },
  { kind: "prev", id: "set-hk-prev", cfg: "hotkeyPrev", def: "MediaTrackPrevious" },
  { kind: "theme", id: "set-hk-theme", cfg: "hotkeyTheme", def: "F10" },
  { kind: "fullscreen", id: "set-hk-fullscreen", cfg: "hotkeyFullscreen", def: "F11" },
  { kind: "navHome", id: "set-hk-nav-home", cfg: "hotkeyNavHome", def: "1" },
  { kind: "navMedia", id: "set-hk-nav-media", cfg: "hotkeyNavMedia", def: "2" },
  { kind: "navRadio", id: "set-hk-nav-radio", cfg: "hotkeyNavRadio", def: "3" },
  { kind: "navJob", id: "set-hk-nav-job", cfg: "hotkeyNavJob", def: "4" },
  { kind: "navVehicle", id: "set-hk-nav-vehicle", cfg: "hotkeyNavVehicle", def: "5" },
  { kind: "navStatus", id: "set-hk-nav-status", cfg: "hotkeyNavStatus", def: "6" },
  { kind: "navSettings", id: "set-hk-nav-settings", cfg: "hotkeyNavSettings", def: "7" },
];

/**
 * @param {KeyboardEvent} e
 * @returns {string|null}
 */
export function eventToHotkeySpec(e) {
  const code = e.code || "";
  if (
    code.startsWith("Control") ||
    code.startsWith("Shift") ||
    code.startsWith("Alt") ||
    code.startsWith("Meta") ||
    code === "OSLeft" ||
    code === "OSRight"
  ) {
    return null;
  }

  /** @type {string|null} */
  let keyTok = null;

  if (code === "MediaPlayPause") keyTok = "MediaPlayPause";
  else if (code === "MediaTrackNext") keyTok = "MediaTrackNext";
  else if (code === "MediaTrackPrevious") keyTok = "MediaTrackPrevious";
  else if (code.startsWith("Numpad")) {
    if (code === "NumpadEnter") keyTok = "NumpadEnter";
    else if (code === "NumpadDecimal") keyTok = "NumpadDecimal";
    else if (code === "NumpadAdd") keyTok = "NumpadAdd";
    else if (code === "NumpadSubtract") keyTok = "NumpadSubtract";
    else if (code === "NumpadMultiply") keyTok = "NumpadMultiply";
    else if (code === "NumpadDivide") keyTok = "NumpadDivide";
    else if (/^Numpad\d$/.test(code)) keyTok = code;
    else keyTok = code;
  } else if (/^Digit\d$/.test(code)) {
    keyTok = code.slice(5);
  } else if (/^Key[A-Z]$/.test(code)) {
    keyTok = code.slice(3);
  } else if (/^F([1-9]|1[0-2])$/.test(code)) {
    keyTok = code;
  } else {
    const map = {
      Space: "Space",
      Tab: "Tab",
      Escape: "Escape",
      Enter: "Enter",
      Backspace: "Backspace",
      Insert: "Insert",
      Delete: "Delete",
      Home: "Home",
      End: "End",
      PageUp: "PageUp",
      PageDown: "PageDown",
      ArrowUp: "Up",
      ArrowDown: "Down",
      ArrowLeft: "Left",
      ArrowRight: "Right",
    };
    keyTok = map[code] || null;
  }

  if (!keyTok) return null;

  const parts = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  parts.push(keyTok);
  return parts.join("+");
}

function hotkeyTitle(kind) {
  const map = {
    cycle: "hotkey.captureCycle",
    off: "hotkey.captureOff",
    playlist: "hotkey.capturePlaylist",
    play: "settings.hk.play",
    next: "settings.hk.next",
    prev: "settings.hk.prev",
    theme: "settings.hk.theme",
    fullscreen: "settings.hk.fullscreen",
    navHome: "settings.hk.navHome",
    navMedia: "settings.hk.navMedia",
    navRadio: "settings.hk.navRadio",
    navJob: "settings.hk.navJob",
    navVehicle: "settings.hk.navVehicle",
    navStatus: "settings.hk.navStatus",
    navSettings: "settings.hk.navSettings",
  };
  return t(map[kind] || "hotkey.captureTitle");
}

/**
 * @param {(cmd: string, args?: object) => Promise<any>} invoke
 * @param {() => any} getConfig
 * @param {(cfg: any) => void} setConfig
 * @param {(theme: "day"|"night"|"dark"|"light") => void} applyTheme
 * @param {(mode: string, cfg: any) => void} [onDisplayMode]
 * @param {() => void} [onExit] leave Settings → cabin work screens (Home)
 */
export function initSettings(invoke, getConfig, setConfig, applyTheme, onDisplayMode, onExit) {
  const els = {
    music: /** @type {HTMLInputElement|null} */ (document.getElementById("set-music-path")),
    radio: /** @type {HTMLInputElement|null} */ (document.getElementById("set-radio-path")),
    funbit: /** @type {HTMLInputElement|null} */ (document.getElementById("set-funbit-url")),
    poll: /** @type {HTMLInputElement|null} */ (document.getElementById("set-poll-ms")),
    telSource: /** @type {HTMLSelectElement|null} */ (document.getElementById("set-tel-source")),
    frameless: /** @type {HTMLInputElement|null} */ (document.getElementById("set-frameless")),
    winW: /** @type {HTMLInputElement|null} */ (document.getElementById("set-win-w")),
    winH: /** @type {HTMLInputElement|null} */ (document.getElementById("set-win-h")),
    displayMode: /** @type {HTMLSelectElement|null} */ (document.getElementById("set-display-mode")),
    dayScheme: /** @type {HTMLSelectElement|null} */ (document.getElementById("set-day-scheme")),
    daySchemeReset: document.getElementById("set-day-scheme-reset"),
    navHotkeys: /** @type {HTMLInputElement|null} */ (document.getElementById("set-nav-hotkeys")),
    pick: document.getElementById("set-pick-music"),
    pickRadio: document.getElementById("set-pick-radio"),
    loadRadio: document.getElementById("set-load-radio"),
    save: document.getElementById("set-save"),
    saveDisplay: document.getElementById("set-save-display"),
    saveFiles: document.getElementById("set-save-files"),
    refreshTel: document.getElementById("set-refresh-tel"),
    resetWindow: document.getElementById("set-reset-window"),
    exit: document.getElementById("set-exit"),
    status: document.getElementById("set-status"),
    modal: document.getElementById("hotkey-capture-modal"),
    modalTitle: document.getElementById("hotkey-capture-title"),
    modalDesc: document.getElementById("hotkey-capture-desc"),
    modalValue: document.getElementById("hotkey-capture-value"),
    modalOk: /** @type {HTMLButtonElement|null} */ (document.getElementById("hotkey-capture-ok")),
    modalCancel: document.getElementById("hotkey-capture-cancel"),
    helpCycle: document.getElementById("help-cycle-key"),
    helpOff: document.getElementById("help-off-key"),
    helpPlaylist: document.getElementById("help-playlist-key"),
    locale: /** @type {HTMLSelectElement|null} */ (document.getElementById("set-locale")),
  };

  /** @type {Record<string, HTMLInputElement|null>} */
  const hkInputs = {};
  for (const f of HK_FIELDS) {
    hkInputs[f.kind] = /** @type {HTMLInputElement|null} */ (document.getElementById(f.id));
  }

  /** @type {string|null} */
  let captureKind = null;
  /** @type {string|null} */
  let captureSpec = null;
  let captureOpen = false;

  function setStatus(msg) {
    if (els.status) els.status.textContent = msg || "";
  }

  function syncHelpKeys() {
    if (els.helpCycle) els.helpCycle.textContent = hkInputs.cycle?.value || "Numpad0";
    if (els.helpOff) els.helpOff.textContent = hkInputs.off?.value || "NumpadEnter";
    if (els.helpPlaylist) els.helpPlaylist.textContent = hkInputs.playlist?.value || "NumpadDecimal";
  }

  function showPanel(id) {
    document.querySelectorAll(".settings-nav__item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-settings-panel") === id);
    });
    document.querySelectorAll(".settings-panel").forEach((panel) => {
      const on = panel.getAttribute("data-panel") === id;
      panel.classList.toggle("is-active", on);
      /** @type {HTMLElement} */ (panel).hidden = !on;
    });
    try {
      sessionStorage.setItem("tmh-settings-panel", id);
    } catch {
      /* ignore */
    }
  }

  function fillFromConfig(cfg) {
    if (!cfg) return;
    if (els.music) els.music.value = cfg.musicPath || "music";
    if (els.radio) els.radio.value = cfg.radioStreamsPath || "live_streams.sii";
    if (els.funbit) {
      els.funbit.value = cfg.funbitUrl || "http://127.0.0.1:25555/api/ets2/telemetry";
    }
    if (els.poll) els.poll.value = String(cfg.telemetryPollMs || 200);
    if (els.telSource) {
      const s = (cfg.telemetrySource || "auto").toLowerCase();
      els.telSource.value = ["auto", "shm", "funbit"].includes(s) ? s : "auto";
    }
    for (const f of HK_FIELDS) {
      const el = hkInputs[f.kind];
      if (el) el.value = cfg[f.cfg] || f.def;
    }
    syncHelpKeys();
    if (els.navHotkeys) els.navHotkeys.checked = cfg.navHotkeysEnabled !== false;
    if (els.frameless) els.frameless.checked = !!cfg.frameless;
    if (els.winW) els.winW.value = String(Math.round(cfg.windowWidth || 1920));
    if (els.winH) els.winH.value = String(Math.round(cfg.windowHeight || 1080));
    if (els.displayMode) {
      const m = (cfg.displayMode || "tablet").toLowerCase();
      if (m === "micro") els.displayMode.value = "micro";
      else if (m === "mini" || m === "compact") els.displayMode.value = "mini";
      else els.displayMode.value = "tablet";
    }
    if (els.dayScheme) {
      const s = (cfg.dayColorScheme || "blue").toLowerCase();
      els.dayScheme.value = ["blue", "ice", "emerald", "burgundy", "ember"].includes(s)
        ? s
        : "blue";
    }
    if (els.locale) {
      const loc = (cfg.locale || getLocale() || "en").toLowerCase();
      els.locale.value = ["en", "ru", "zh", "es", "tr"].includes(loc) ? loc : "en";
    }
  }

  function closeCapture() {
    captureOpen = false;
    captureKind = null;
    captureSpec = null;
    if (els.modal) els.modal.hidden = true;
    if (els.modalValue) els.modalValue.textContent = "—";
    if (els.modalOk) els.modalOk.disabled = true;
    window.removeEventListener("keydown", onCaptureKey, true);
  }

  /**
   * @param {KeyboardEvent} e
   */
  function onCaptureKey(e) {
    if (!captureOpen) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.code === "Escape") {
      closeCapture();
      return;
    }
    if (e.code === "Enter" && !e.ctrlKey && !e.altKey && !e.shiftKey && captureSpec) {
      if (captureSpec !== "Enter") {
        applyCapture();
        return;
      }
    }
    const spec = eventToHotkeySpec(e);
    if (!spec) return;
    captureSpec = spec;
    if (els.modalValue) els.modalValue.textContent = spec;
    if (els.modalOk) els.modalOk.disabled = false;
  }

  async function applyCapture() {
    if (!captureKind || !captureSpec) {
      closeCapture();
      return;
    }
    const kind = captureKind;
    const spec = captureSpec;
    const el = hkInputs[kind];
    if (el) el.value = spec;
    syncHelpKeys();
    closeCapture();
    // Apply immediately to the global hook (not only on Save)
    try {
      await invoke("hotkeys_rebind", { kind, hotkey: spec });
      const cfg = getConfig() || {};
      const field = HK_FIELDS.find((f) => f.kind === kind);
      if (field) cfg[field.cfg] = spec;
      setConfig(cfg);
      setStatus(t("settings.statusHotkeySet", { name: hotkeyTitle(kind), spec }));
    } catch (err) {
      console.error(err);
      setStatus(String(err));
    }
  }

  /**
   * @param {string} kind
   */
  function openCapture(kind) {
    captureKind = kind;
    captureSpec = null;
    captureOpen = true;
    if (els.modalTitle) els.modalTitle.textContent = hotkeyTitle(kind);
    if (els.modalDesc) els.modalDesc.textContent = t("hotkey.captureDesc");
    if (els.modalValue) els.modalValue.textContent = "—";
    if (els.modalOk) els.modalOk.disabled = true;
    if (els.modal) els.modal.hidden = false;
    window.addEventListener("keydown", onCaptureKey, true);
  }

  /**
   * Build a partial SettingsUpdate for one panel only.
   * Never mix panels: a full dump re-sent frameless/window geometry and
   * forced apply_config_to_window (chrome "disappeared") + legacy theme side-effects.
   * Frameless is applied live on checkbox change — do not re-send on Save.
   * @param {"control"|"display"|"files"} panel
   */
  function collectUpdate(panel) {
    /** @type {Record<string, unknown>} */
    const update = {};
    if (panel === "control") {
      update.funbitUrl = els.funbit?.value?.trim() || null;
      update.telemetryPollMs = Number(els.poll?.value) || 200;
      update.telemetrySource = els.telSource?.value || "auto";
      update.locale = els.locale?.value || getLocale() || "en";
      update.navHotkeysEnabled = !!els.navHotkeys?.checked;
      for (const f of HK_FIELDS) {
        const v = hkInputs[f.kind]?.value?.trim() || f.def;
        update[f.cfg] = v;
      }
      return update;
    }
    if (panel === "files") {
      update.musicPath = els.music?.value?.trim() || null;
      update.radioStreamsPath = els.radio?.value?.trim() || null;
      return update;
    }
    // display: scheme + mode; fixed sizes for mini/micro switches
    const prev = getConfig() || {};
    const mode = els.displayMode?.value || "tablet";
    const prevMode = (prev.displayMode || "tablet").toLowerCase();
    update.displayMode = mode;
    update.dayColorScheme = els.dayScheme?.value || "blue";
    // Day schemes are day-mode only — persist theme=day so config never stays "dark"/night
    update.theme = "day";

    const isCompact = (m) => m === "mini" || m === "micro" || m === "compact";
    // Leaving tablet → remember size for restore
    if (isCompact(mode) && !isCompact(prevMode)) {
      update.tabletWindowWidth = Number(prev.windowWidth) || 1920;
      update.tabletWindowHeight = Number(prev.windowHeight) || 1080;
    }
    // Mini: fixed 960×540 entry size.
    // Micro: free OS-frame resize — only seed 960×540 when first entering from non-micro;
    //        do not overwrite after user drag-resizes to match in-game GPS.
    if (mode === "mini" && prevMode !== "mini") {
      update.windowWidth = 960;
      update.windowHeight = 540;
    } else if (mode === "micro" && prevMode !== "micro") {
      // Starting canvas; user then resizes freely (window_set_resize_policy)
      update.windowWidth = Number(prev.windowWidth) >= 400 ? Number(prev.windowWidth) : 960;
      update.windowHeight = Number(prev.windowHeight) >= 200 ? Number(prev.windowHeight) : 540;
      // Prefer mini-sized start when leaving tablet
      if (!isCompact(prevMode)) {
        update.windowWidth = 960;
        update.windowHeight = 540;
      }
    } else if (mode === "tablet" && isCompact(prevMode)) {
      update.windowWidth = Number(prev.tabletWindowWidth) || 1920;
      update.windowHeight = Number(prev.tabletWindowHeight) || 1080;
    } else if (mode === "tablet") {
      const prevW = Math.round(Number(prev.windowWidth) || 1920);
      const prevH = Math.round(Number(prev.windowHeight) || 1080);
      const w = Math.round(Number(els.winW?.value));
      const h = Math.round(Number(els.winH?.value));
      if (Number.isFinite(w) && w >= 640 && w !== prevW) update.windowWidth = w;
      if (Number.isFinite(h) && h >= 360 && h !== prevH) update.windowHeight = h;
    }
    return update;
  }

  /**
   * @param {"control"|"display"|"files"} panel
   */
  async function save(panel) {
    setStatus(t("settings.statusSaving"));
    try {
      const update = collectUpdate(panel);
      const cfg = await invoke("config_update_settings", { update });
      setConfig(cfg);
      // Day palette save must keep Day mode (never force night from config.theme)
      if (panel === "display") {
        applyTheme("day");
      }
      if (cfg.locale && panel === "control") await setLocale(cfg.locale);
      fillFromConfig(cfg);
      if (panel === "display" && typeof onDisplayMode === "function") {
        onDisplayMode(cfg.displayMode || "tablet", cfg);
      }
      setStatus(t("settings.statusSaved"));
    } catch (err) {
      console.error(err);
      setStatus(String(err));
    }
  }

  // Panel nav
  document.querySelectorAll("[data-settings-panel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-settings-panel");
      if (id) showPanel(id);
    });
  });
  let startPanel = "control";
  try {
    startPanel = sessionStorage.getItem("tmh-settings-panel") || "control";
  } catch {
    /* ignore */
  }
  showPanel(startPanel);

  els.pick?.addEventListener("click", async () => {
    try {
      const folder = await invoke("media_pick_folder");
      if (folder && els.music) els.music.value = folder;
    } catch (err) {
      setStatus(String(err));
    }
  });

  els.pickRadio?.addEventListener("click", async () => {
    try {
      const file = await invoke("radio_pick_file");
      if (file && els.radio) els.radio.value = file;
    } catch (err) {
      setStatus(String(err));
    }
  });

  els.loadRadio?.addEventListener("click", async () => {
    setStatus(t("settings.statusRadioLoad"));
    try {
      const path = els.radio?.value?.trim();
      if (path) {
        const cfg = await invoke("radio_set_streams_path", { path });
        setConfig(cfg);
        fillFromConfig(cfg);
      }
      window.dispatchEvent(new CustomEvent("tmh-radio-reload"));
      setStatus(t("settings.statusRadioDone"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  document.getElementById("set-scan-music")?.addEventListener("click", async () => {
    setStatus(t("settings.statusScanning"));
    try {
      const path = els.music?.value?.trim() || null;
      await invoke("media_scan", { path });
      setStatus(t("settings.statusScanDone"));
      window.dispatchEvent(new CustomEvent("tmh-rescan"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  els.save?.addEventListener("click", () => void save("control"));
  els.saveDisplay?.addEventListener("click", () => void save("display"));
  els.saveFiles?.addEventListener("click", () => void save("files"));

  // Exit Settings → Home (re-enables global hotkeys via showScreen). Critical on mini (no rail).
  els.exit?.addEventListener("click", () => {
    if (typeof onExit === "function") onExit();
  });

  // Live preview day scheme (persists on Save)
  els.dayScheme?.addEventListener("change", () => {
    const id = els.dayScheme?.value || "blue";
    applyTheme("day");
    // Mirror app.applyDayColorScheme via setConfig path after save;
    // preview attributes immediately for feedback.
    if (id === "blue") {
      document.documentElement.removeAttribute("data-day-scheme");
      document.getElementById("app")?.removeAttribute("data-day-scheme");
    } else {
      document.documentElement.setAttribute("data-day-scheme", id);
      document.getElementById("app")?.setAttribute("data-day-scheme", id);
    }
  });

  els.daySchemeReset?.addEventListener("click", async () => {
    if (els.dayScheme) els.dayScheme.value = "blue";
    applyTheme("day");
    document.documentElement.removeAttribute("data-day-scheme");
    document.getElementById("app")?.removeAttribute("data-day-scheme");
    try {
      const cfg = await invoke("config_update_settings", {
        update: { dayColorScheme: "blue", theme: "day" },
      });
      setConfig(cfg);
      fillFromConfig(cfg);
      setStatus(t("settings.statusSchemeDefault"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  document.getElementById("set-reset-hotkeys")?.addEventListener("click", async () => {
    setStatus(t("settings.statusResetHotkeys"));
    try {
      const cfg = await invoke("hotkeys_reset_defaults");
      setConfig(cfg);
      fillFromConfig(cfg);
      setStatus(t("settings.statusHotkeysDefault"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  els.refreshTel?.addEventListener("click", async () => {
    try {
      await invoke("telemetry_refresh");
      setStatus(t("settings.statusTelOk"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  els.resetWindow?.addEventListener("click", async () => {
    try {
      const cfg = await invoke("window_reset_layout");
      setConfig(cfg);
      fillFromConfig(cfg);
      if (typeof onDisplayMode === "function") onDisplayMode(cfg.displayMode || "tablet", cfg);
      setStatus(t("settings.statusWinReset"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  els.frameless?.addEventListener("change", async () => {
    try {
      await invoke("window_set_frameless", { frameless: !!els.frameless?.checked });
      const cfg = getConfig();
      if (cfg) cfg.frameless = !!els.frameless?.checked;
      setStatus(
        els.frameless?.checked
          ? t("settings.statusFramelessOn")
          : t("settings.statusFramelessOff")
      );
    } catch (err) {
      setStatus(String(err));
    }
  });

  els.locale?.addEventListener("change", async () => {
    const code = els.locale?.value || "en";
    try {
      await setLocale(code);
      applyDom();
      const cfg = await invoke("config_update_settings", { update: { locale: code } });
      setConfig(cfg);
      fillFromConfig(cfg);
      setStatus(t("settings.statusSaved"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  document.querySelectorAll("[data-hotkey-kind]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.getAttribute("data-hotkey-kind");
      if (kind) openCapture(kind);
    });
  });

  els.modalOk?.addEventListener("click", () => applyCapture());
  els.modalCancel?.addEventListener("click", () => closeCapture());
  els.modal?.querySelectorAll("[data-hotkey-dismiss]").forEach((el) => {
    el.addEventListener("click", () => closeCapture());
  });

  fillFromConfig(getConfig());

  return {
    fillFromConfig,
    save,
    isCapturing: () => captureOpen,
  };
}

/**
 * Persist window geometry on move/resize (debounced).
 * @param {(cmd: string, args?: object) => Promise<any>} invoke
 */
export async function initWindowPersist(invoke) {
  const tauri = window.__TAURI__;
  if (!tauri?.window?.getCurrentWindow) return;

  const win = tauri.window.getCurrentWindow();
  let timer = 0;

  const flush = async () => {
    try {
      const geo = await invoke("window_get_geometry");
      if (geo) await invoke("window_save_geometry", { geo });
    } catch (err) {
      console.warn("window persist", err);
    }
  };

  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), 600);
  };

  try {
    await win.onResized(() => schedule());
    await win.onMoved(() => schedule());
  } catch (err) {
    console.warn("window events", err);
  }
}
