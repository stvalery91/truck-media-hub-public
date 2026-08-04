/**
 * Settings screen + window geometry persistence + hotkey capture.
 */

import { t, setLocale, getLocale, applyDom } from "./i18n.js";

/**
 * Map KeyboardEvent → config hotkey token (e.g. "Numpad0", "Ctrl+F1").
 * Returns null for pure modifiers (wait for a real key).
 * @param {KeyboardEvent} e
 * @returns {string|null}
 */
export function eventToHotkeySpec(e) {
  const code = e.code || "";
  // Pure modifiers — keep listening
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

  if (code.startsWith("Numpad")) {
    if (code === "NumpadEnter") keyTok = "NumpadEnter";
    else if (code === "NumpadDecimal") keyTok = "NumpadDecimal";
    else if (code === "NumpadAdd") keyTok = "NumpadAdd";
    else if (code === "NumpadSubtract") keyTok = "NumpadSubtract";
    else if (code === "NumpadMultiply") keyTok = "NumpadMultiply";
    else if (code === "NumpadDivide") keyTok = "NumpadDivide";
    else if (/^Numpad\d$/.test(code)) keyTok = code; // Numpad0…9
    else keyTok = code;
  } else if (/^Digit\d$/.test(code)) {
    keyTok = code.slice(5); // "0"…"9"
  } else if (/^Key[A-Z]$/.test(code)) {
    keyTok = code.slice(3); // "A"…"Z"
  } else if (/^F([1-9]|1[0-2])$/.test(code)) {
    keyTok = code; // F1…F12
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
  if (kind === "cycle") return t("hotkey.captureCycle");
  if (kind === "off") return t("hotkey.captureOff");
  if (kind === "playlist") return t("hotkey.capturePlaylist");
  return t("hotkey.captureTitle");
}

/**
 * @param {(cmd: string, args?: object) => Promise<any>} invoke
 * @param {() => any} getConfig
 * @param {(cfg: any) => void} setConfig
 * @param {(theme: "dark"|"light") => void} applyTheme
 */
export function initSettings(invoke, getConfig, setConfig, applyTheme) {
  const els = {
    music: /** @type {HTMLInputElement|null} */ (document.getElementById("set-music-path")),
    radio: /** @type {HTMLInputElement|null} */ (document.getElementById("set-radio-path")),
    funbit: /** @type {HTMLInputElement|null} */ (document.getElementById("set-funbit-url")),
    poll: /** @type {HTMLInputElement|null} */ (document.getElementById("set-poll-ms")),
    telSource: /** @type {HTMLSelectElement|null} */ (document.getElementById("set-tel-source")),
    cycleHotkey: /** @type {HTMLInputElement|null} */ (
      document.getElementById("set-cycle-hotkey")
    ),
    offHotkey: /** @type {HTMLInputElement|null} */ (document.getElementById("set-off-hotkey")),
    playlistHotkey: /** @type {HTMLInputElement|null} */ (
      document.getElementById("set-playlist-hotkey")
    ),
    frameless: /** @type {HTMLInputElement|null} */ (document.getElementById("set-frameless")),
    winW: /** @type {HTMLInputElement|null} */ (document.getElementById("set-win-w")),
    winH: /** @type {HTMLInputElement|null} */ (document.getElementById("set-win-h")),
    pick: document.getElementById("set-pick-music"),
    pickRadio: document.getElementById("set-pick-radio"),
    loadRadio: document.getElementById("set-load-radio"),
    save: document.getElementById("set-save"),
    refreshTel: document.getElementById("set-refresh-tel"),
    resetWindow: document.getElementById("set-reset-window"),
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

  /** @type {"cycle"|"off"|"playlist"|null} */
  let captureKind = null;
  /** @type {string|null} */
  let captureSpec = null;
  let captureOpen = false;

  function setStatus(msg) {
    if (els.status) els.status.textContent = msg || "";
  }

  function syncHelpKeys(cycle, off, pl) {
    if (els.helpCycle) els.helpCycle.textContent = cycle || "Numpad0";
    if (els.helpOff) els.helpOff.textContent = off || "NumpadEnter";
    if (els.helpPlaylist) els.helpPlaylist.textContent = pl || "NumpadDecimal";
  }

  function fillFromConfig(cfg) {
    if (!cfg) return;
    if (els.music) els.music.value = cfg.musicPath || "music";
    if (els.radio) els.radio.value = cfg.radioStreamsPath || "live_streams.sii";
    if (els.funbit) {
      els.funbit.value =
        cfg.funbitUrl || "http://127.0.0.1:25555/api/ets2/telemetry";
    }
    if (els.poll) els.poll.value = String(cfg.telemetryPollMs || 200);
    if (els.telSource) {
      const s = (cfg.telemetrySource || "auto").toLowerCase();
      els.telSource.value = ["auto", "shm", "funbit"].includes(s) ? s : "auto";
    }
    const cycle = cfg.globalCycleHotkey || "Numpad0";
    const off = cfg.globalOffHotkey || "NumpadEnter";
    const pl = cfg.globalPlaylistHotkey || "NumpadDecimal";
    if (els.cycleHotkey) els.cycleHotkey.value = cycle;
    if (els.offHotkey) els.offHotkey.value = off;
    if (els.playlistHotkey) els.playlistHotkey.value = pl;
    syncHelpKeys(cycle, off, pl);
    if (els.frameless) els.frameless.checked = !!cfg.frameless;
    if (els.winW) els.winW.value = String(Math.round(cfg.windowWidth || 1920));
    if (els.winH) els.winH.value = String(Math.round(cfg.windowHeight || 1080));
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

    // Enter applies only after a key was captured (and not as the captured key itself unless it's the only press)
    if (e.code === "Enter" && !e.ctrlKey && !e.altKey && !e.shiftKey && captureSpec) {
      // If user is confirming with main Enter and captured key isn't Enter alone — apply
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

  function applyCapture() {
    if (!captureKind || !captureSpec) {
      closeCapture();
      return;
    }
    const kind = captureKind;
    const spec = captureSpec;
    if (kind === "cycle" && els.cycleHotkey) els.cycleHotkey.value = spec;
    if (kind === "off" && els.offHotkey) els.offHotkey.value = spec;
    if (kind === "playlist" && els.playlistHotkey) els.playlistHotkey.value = spec;
    syncHelpKeys(
      els.cycleHotkey?.value || "Numpad0",
      els.offHotkey?.value || "NumpadEnter",
      els.playlistHotkey?.value || "NumpadDecimal"
    );
    closeCapture();
    setStatus(
      t("settings.statusHotkeySet", { name: hotkeyTitle(kind), spec })
    );
  }

  /**
   * @param {"cycle"|"off"|"playlist"} kind
   */
  function openCapture(kind) {
    captureKind = kind;
    captureSpec = null;
    captureOpen = true;
    if (els.modalTitle) {
      els.modalTitle.textContent = hotkeyTitle(kind);
    }
    if (els.modalDesc) {
      els.modalDesc.textContent = t("hotkey.captureDesc");
    }
    if (els.modalValue) els.modalValue.textContent = "—";
    if (els.modalOk) els.modalOk.disabled = true;
    if (els.modal) els.modal.hidden = false;
    window.addEventListener("keydown", onCaptureKey, true);
  }

  async function save() {
    setStatus(t("settings.statusSaving"));
    try {
      const update = {
        musicPath: els.music?.value?.trim() || null,
        radioStreamsPath: els.radio?.value?.trim() || null,
        funbitUrl: els.funbit?.value?.trim() || null,
        telemetryPollMs: Number(els.poll?.value) || 200,
        telemetrySource: els.telSource?.value || "auto",
        globalCycleHotkey: els.cycleHotkey?.value?.trim() || "Numpad0",
        globalOffHotkey: els.offHotkey?.value?.trim() || "NumpadEnter",
        globalPlaylistHotkey: els.playlistHotkey?.value?.trim() || "NumpadDecimal",
        frameless: !!els.frameless?.checked,
        windowWidth: Number(els.winW?.value) || 1920,
        windowHeight: Number(els.winH?.value) || 1080,
        locale: els.locale?.value || getLocale() || "en",
      };
      const cfg = await invoke("config_update_settings", { update });
      setConfig(cfg);
      if (cfg.theme === "light" || cfg.theme === "dark") {
        applyTheme(cfg.theme);
      }
      if (cfg.locale) {
        await setLocale(cfg.locale);
      }
      fillFromConfig(cfg);
      setStatus(t("settings.statusSaved"));
    } catch (err) {
      console.error(err);
      setStatus(String(err));
    }
  }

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

  els.save?.addEventListener("click", () => void save());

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
      setStatus(t("settings.statusWinReset"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  // Live frameless toggle (also saved)
  els.frameless?.addEventListener("change", async () => {
    try {
      await invoke("window_set_frameless", {
        frameless: !!els.frameless.checked,
      });
      const cfg = getConfig();
      if (cfg) cfg.frameless = !!els.frameless.checked;
      setStatus(
        els.frameless.checked
          ? t("settings.statusFramelessOn")
          : t("settings.statusFramelessOff")
      );
    } catch (err) {
      setStatus(String(err));
    }
  });

  // Live locale switch (persists on change)
  els.locale?.addEventListener("change", async () => {
    const code = els.locale?.value || "en";
    try {
      await setLocale(code);
      applyDom();
      const cfg = await invoke("config_update_settings", {
        update: { locale: code },
      });
      setConfig(cfg);
      fillFromConfig(cfg);
      setStatus(t("settings.statusSaved"));
    } catch (err) {
      setStatus(String(err));
    }
  });

  // Hotkey capture buttons
  document.querySelectorAll("[data-hotkey-kind]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = /** @type {"cycle"|"off"|"playlist"} */ (
        btn.getAttribute("data-hotkey-kind")
      );
      if (kind === "cycle" || kind === "off" || kind === "playlist") {
        openCapture(kind);
      }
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
 * Debounced geometry save while user moves/resizes the window.
 * @param {(cmd: string, args?: object) => Promise<any>} invoke
 */
export async function initWindowPersist(invoke) {
  const tauri = window.__TAURI__;
  if (!tauri?.window?.getCurrentWindow) return;

  const win = tauri.window.getCurrentWindow();
  let timer = null;

  const flush = async () => {
    try {
      // Prefer backend read (physical coords)
      const geo = await invoke("window_get_geometry");
      if (geo) await invoke("window_save_geometry", { geo });
    } catch (err) {
      console.warn("window persist", err);
    }
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), 600);
  };

  try {
    await win.onResized(() => schedule());
    await win.onMoved(() => schedule());
  } catch (err) {
    console.warn("window events", err);
  }
}
