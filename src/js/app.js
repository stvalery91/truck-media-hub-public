/**
 * Truck Media Hub — shell + media + telemetry + settings (Phase 4)
 */

import { initTelemetry } from "./telemetry.js";
import { initSettings, initWindowPersist } from "./settings.js";
import { initRadio } from "./radio.js";
import { initI18n, t, tTracks } from "./i18n.js";

const SCREEN_I18N = {
  idle: "screen.idle",
  home: "screen.home",
  media: "screen.media",
  radio: "screen.radio",
  job: "screen.job",
  fuel: "screen.fuel",
  status: "screen.status",
  settings: "screen.settings",
  off: "screen.off",
};

const SCREENS = {
  idle: { id: "idle", title: "Idle" },
  home: { id: "home", title: "Home" },
  media: { id: "media", title: "Media" },
  radio: { id: "radio", title: "Radio" },
  job: { id: "job", title: "Job" },
  fuel: { id: "fuel", title: "Vehicle" },
  status: { id: "status", title: "Status" },
  settings: { id: "settings", title: "Settings" },
  off: { id: "off", title: "Off" },
};

function screenTitle(name) {
  const key = SCREEN_I18N[name];
  return key ? t(key) : SCREENS[name]?.title || name;
}

const THEME_KEY = "tmh-theme";
const REPEAT_MODES = ["off", "all", "one"];

/** @type {keyof typeof SCREENS} */
let currentScreen = "home";
/** @type {"day" | "night"} */
let theme = "day";
let isFullscreen = false;

/** @type {any} */
let library = { playlists: [], trackCount: 0, musicPath: "music" };
/** @type {any} */
let config = {
  volume: 0.7,
  shuffle: false,
  repeatMode: "off",
  lastPlaylistId: null,
  lastTrackId: null,
  lastPosition: 0,
};

/** @type {string | null} */
let activePlaylistId = null;
/** @type {any[]} */
let queue = [];
/** @type {number} */
let queueIndex = -1;
/** @type {number[]} */
let shuffleOrder = [];
/** @type {number} */
let shufflePos = -1;

let isPlaying = false;
let isSeeking = false;
let persistTimer = null;
let restorePosition = 0;
/** @type {"media"|"radio"|null} */
let audioSource = null;
/** @type {ReturnType<typeof initRadio> | null} */
let radioApi = null;
/** @type {null | { screen: string, source: "media"|"radio"|null, wasPlaying: boolean, currentTime: number, queueIndex: number, radioIndex: number }} */
let offSnapshot = null;
let appIsOff = false;

const audio = /** @type {HTMLAudioElement} */ (document.getElementById("audio-el"));

const els = {
  root: document.documentElement,
  screenTitle: document.getElementById("screen-title"),
  gameTime: document.getElementById("game-time"),
  idleClock: document.getElementById("idle-clock"),
  connectionDot: document.getElementById("connection-dot"),
  connectionLabel: document.getElementById("connection-label"),
  btnTheme: document.getElementById("btn-theme"),
  appPhase: document.getElementById("app-phase"),
  appName: document.getElementById("app-name"),
  appVersion: document.getElementById("app-version"),
  appAuthor: document.getElementById("app-author"),
  appAuthorUrl: document.getElementById("app-author-url"),
  appAgent: document.getElementById("app-agent"),
  appRoot: document.getElementById("app-root"),
  screens: {
    idle: document.getElementById("screen-idle"),
    home: document.getElementById("screen-home"),
    media: document.getElementById("screen-media"),
    radio: document.getElementById("screen-radio"),
    job: document.getElementById("screen-job"),
    fuel: document.getElementById("screen-fuel"),
    status: document.getElementById("screen-status"),
    settings: document.getElementById("screen-settings"),
    off: document.getElementById("screen-off"),
  },
  // media
  playlistStrip: document.getElementById("playlist-strip"),
  trackList: document.getElementById("track-list"),
  cover: document.getElementById("mm-cover"),
  title: document.getElementById("mm-title"),
  artist: document.getElementById("mm-artist"),
  album: document.getElementById("mm-album"),
  seek: /** @type {HTMLInputElement} */ (document.getElementById("mm-seek")),
  timeCur: document.getElementById("mm-time-cur"),
  timeDur: document.getElementById("mm-time-dur"),
  volume: /** @type {HTMLInputElement} */ (document.getElementById("mm-volume")),
  volIcon: document.getElementById("mm-vol-icon"),
  status: document.getElementById("mm-status"),
  btnPick: document.getElementById("btn-pick-folder"),
  btnScan: document.getElementById("btn-scan"),
  btnPlay: document.getElementById("btn-play"),
  btnPrev: document.getElementById("btn-prev"),
  btnNext: document.getElementById("btn-next"),
  btnShuffle: document.getElementById("btn-shuffle"),
  btnRepeat: document.getElementById("btn-repeat"),
};

function invoke(cmd, args) {
  const fn = window.__TAURI__?.core?.invoke;
  if (!fn) return Promise.reject(new Error("Tauri IPC unavailable"));
  return fn(cmd, args);
}

function convertFileSrc(path) {
  if (!path) return "";
  const fn = window.__TAURI__?.core?.convertFileSrc;
  if (fn) return fn(path);
  // browser fallback
  return path.startsWith("file:") ? path : `file:///${path.replace(/\\/g, "/")}`;
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** Volume icon: 0 = muted; 1–100 = dark-blue speaker (SVG for reliable color). */
const VOL_SVG_ON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18 5.5a9 9 0 0 1 0 13"/></svg>`;
const VOL_SVG_MUTED = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>`;

function updateVolumeIcon(pct) {
  const el = els.volIcon || document.getElementById("mm-vol-icon");
  if (!el) return;
  const n = Number.isFinite(pct) ? pct : Math.round((config.volume ?? 0) * 100);
  const muted = n <= 0;
  el.classList.toggle("is-muted", muted);
  el.classList.toggle("is-on", !muted);
  el.innerHTML = muted ? VOL_SVG_MUTED : VOL_SVG_ON;
  el.title = muted ? t("media.muted") : t("media.volume", { n });
}

/** Keep vertical volume length = track box height (rotate hack needs explicit width). */
function syncVolumeTrackLength() {
  document.querySelectorAll(".mm__vol-track").forEach((track) => {
    const input = track.querySelector("input[type=range]");
    if (!input) return;
    const h = Math.round(track.getBoundingClientRect().height * 0.78);
    if (h > 40) {
      track.style.setProperty("--vol-len", `${h}px`);
      input.style.width = `${h}px`;
    }
  });
}

function bindVolumeTrackResize() {
  const tracks = document.querySelectorAll(".mm__vol-track");
  if (!tracks.length || typeof ResizeObserver === "undefined") {
    syncVolumeTrackLength();
    window.addEventListener("resize", () => syncVolumeTrackLength());
    return;
  }
  const ro = new ResizeObserver(() => syncVolumeTrackLength());
  tracks.forEach((t) => ro.observe(t));
  requestAnimationFrame(() => syncVolumeTrackLength());
}

function loadTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  // Migrate old light/dark → day/night (no white theme)
  if (saved === "night" || saved === "dark") return "night";
  return "day";
}

function applyTheme(next) {
  theme = next === "night" ? "night" : "day";
  els.root.setAttribute("data-theme", theme);
  localStorage.setItem(THEME_KEY, theme);
  const icon = document.getElementById("btn-theme-icon");
  const label = document.getElementById("btn-theme-label");
  if (icon) icon.textContent = theme === "night" ? "☾" : "☀";
  if (label) label.textContent = theme === "night" ? t("theme.night") : t("theme.day");
  if (els.btnTheme) {
    els.btnTheme.title = theme === "night" ? "Day (F10)" : "Night (F10)";
  }
}

function toggleTheme() {
  applyTheme(theme === "day" ? "night" : "day");
}

/**
 * Global cycle (Numpad0): Idle first, then cabin screens.
 * Settings / Off excluded. Idle & Off are NOT left-nav items.
 */
const CYCLE_ORDER = ["idle", "home", "media", "radio", "job", "fuel", "status"];

/**
 * @param {keyof typeof SCREENS} name
 */
function showScreen(name) {
  if (!SCREENS[name]) return;
  if (appIsOff && name !== "off") return;
  const prev = currentScreen;
  currentScreen = name;

  for (const [key, el] of Object.entries(els.screens)) {
    if (!el) continue;
    const active = key === name;
    el.classList.toggle("is-active", active);
    if (active) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }

  // Nav highlight only for real menu destinations
  const navKey = name === "idle" || name === "off" ? null : name;
  document.querySelectorAll(".nav-item[data-nav]").forEach((btn) => {
    const k = btn.getAttribute("data-nav");
    btn.classList.toggle("is-active", !!navKey && k === navKey);
  });

  if (els.screenTitle) {
    els.screenTitle.textContent =
      name === "idle" || name === "off" ? "" : screenTitle(name);
  }
  if (name === "media" || name === "radio") {
    requestAnimationFrame(() => syncVolumeTrackLength());
  }
  if (name === "idle") {
    syncIdleClock();
    syncIdleMarquee();
  }

  // Mute global hotkeys while Settings is open (typing sizes / rebinding keys).
  if (name === "settings" && prev !== "settings") {
    void setGlobalHotkeysEnabled(false);
  } else if (prev === "settings" && name !== "settings") {
    void setGlobalHotkeysEnabled(true);
  }
}

/** @param {boolean} enabled */
async function setGlobalHotkeysEnabled(enabled) {
  try {
    await invoke("hotkeys_set_enabled", { enabled });
  } catch (err) {
    console.warn("hotkeys_set_enabled", err);
  }
}

function syncIdleClock() {
  const t = els.gameTime?.textContent || "--:--";
  if (els.idleClock) els.idleClock.textContent = t;
  syncIdleMarquee();
}

/** Scrolling line: track · artist  OR  radio station name — only while playing */
function syncIdleMarquee() {
  const el = document.getElementById("idle-marquee-text");
  const el2 = document.getElementById("idle-marquee-text-2");
  const wrap = document.querySelector(".idle-marquee");
  if (!el) return;

  const playing =
    !audio.paused && (audioSource === "media" || audioSource === "radio");

  let line = "";
  if (playing && audioSource === "radio" && radioApi) {
    const st =
      typeof radioApi.getCurrentStation === "function"
        ? radioApi.getCurrentStation()
        : null;
    if (st?.name) {
      const bits = [st.name, st.genre, st.language].filter(Boolean);
      line = bits.join("  ·  ");
    } else {
      line = "Radio";
    }
  } else if (playing && (audioSource === "media" || queue[queueIndex])) {
    const track = queue[queueIndex];
    if (track) {
      const title = track.title || "Track";
      const artist = track.artist || "";
      line = artist ? `${title}  ·  ${artist}` : title;
    }
  }

  if (!playing || !line) {
    wrap?.classList.add("is-hidden");
    wrap?.classList.add("is-static");
    return;
  }

  wrap?.classList.remove("is-hidden");
  wrap?.classList.remove("is-static");

  el.textContent = line;
  if (el2) el2.textContent = line;
}

function cycleScreen() {
  // Num0 wakes from OFF, then continues the screen loop
  if (appIsOff) {
    void (async () => {
      await exitOffMode();
      const idx = CYCLE_ORDER.indexOf(currentScreen);
      const next = CYCLE_ORDER[(idx < 0 ? 0 : idx + 1) % CYCLE_ORDER.length];
      showScreen(/** @type {any} */ (next));
    })();
    return;
  }
  const idx = CYCLE_ORDER.indexOf(currentScreen);
  const next = CYCLE_ORDER[(idx < 0 ? 0 : idx + 1) % CYCLE_ORDER.length];
  showScreen(/** @type {any} */ (next));
}

/** Snapshot + black screen (NumEnter). Resume audio from same media second / radio station. */
function enterOffMode() {
  if (appIsOff) return;
  const radioIdx =
    typeof radioApi?.getStationIndex === "function" ? radioApi.getStationIndex() : -1;
  offSnapshot = {
    screen: currentScreen === "off" ? "home" : currentScreen,
    source: audioSource,
    wasPlaying: !audio.paused && (audioSource === "media" || audioSource === "radio"),
    currentTime: Number(audio.currentTime) || 0,
    queueIndex,
    radioIndex: radioIdx,
  };
  try {
    audio.pause();
  } catch {
    /* ignore */
  }
  isPlaying = false;
  if (audioSource === "radio") {
    radioApi?.onMediaTakeover();
  }
  appIsOff = true;
  showScreen("off");
}

async function exitOffMode() {
  if (!appIsOff) return;
  appIsOff = false;
  const snap = offSnapshot;
  offSnapshot = null;
  const resumeScreen =
    snap?.screen && snap.screen !== "off" && SCREENS[snap.screen] ? snap.screen : "home";
  showScreen(/** @type {any} */ (resumeScreen));

  if (!snap?.wasPlaying || !snap.source) {
    updateNowPlayingUi();
    return;
  }

  try {
    if (snap.source === "media" && queue.length) {
      const idx =
        snap.queueIndex >= 0 && snap.queueIndex < queue.length ? snap.queueIndex : 0;
      await playAtIndex(idx, false);
      try {
        audio.currentTime = Math.max(0, snap.currentTime || 0);
      } catch {
        /* ignore seek errors */
      }
      await audio.play();
      isPlaying = true;
      updateNowPlayingUi();
    } else if (snap.source === "radio" && radioApi) {
      const ri = snap.radioIndex >= 0 ? snap.radioIndex : 0;
      await radioApi.playStation(ri, true);
    }
  } catch (err) {
    console.warn("resume after off", err);
  }
}

function toggleOffMode() {
  if (appIsOff) void exitOffMode();
  else enterOffMode();
}

/** Home “Now Playing” widget — media track OR live radio station */
function updateHomeNowPlaying() {
  const title = document.getElementById("home-np-title");
  const artist = document.getElementById("home-np-artist");
  const cover = document.getElementById("home-np-cover");
  if (!title) return;

  // Prefer radio when it owns the audio element
  if (audioSource === "radio" && radioApi) {
    const st =
      typeof radioApi.getCurrentStation === "function"
        ? radioApi.getCurrentStation()
        : null;
    if (st && (radioApi.isRadioActive?.() || !audio.paused)) {
      title.textContent = st.name || t("radio.noSignal");
      if (artist) {
        const bits = [st.genre, st.language, st.bitrate].filter(Boolean);
        artist.textContent = bits.length
          ? bits.join(" · ")
          : t("home.radioLive");
      }
      if (cover) {
        cover.style.backgroundImage = "";
        cover.classList.add("widget__cover--radio");
      }
      return;
    }
  }

  const track = queue[queueIndex] ?? null;
  if (cover) cover.classList.remove("widget__cover--radio");
  if (!track) {
    title.textContent = t("home.noTrack");
    if (artist) artist.textContent = t("home.openMedia");
    if (cover) cover.style.backgroundImage = "";
    return;
  }
  title.textContent = track.title || "Track";
  if (artist) artist.textContent = track.artist || "—";
  if (cover) {
    if (track.cover) {
      cover.style.backgroundImage = `url("${convertFileSrc(track.cover)}")`;
    } else {
      cover.style.backgroundImage = "";
    }
  }
}

/** Absolute UI gate for play/pause only — backend should already be single-fire. */
let lastPlayPauseUi = 0;

async function initGlobalHotkeys() {
  try {
    const listen = window.__TAURI__?.event?.listen;
    if (!listen) {
      console.warn("tmh: no event.listen — global hotkeys disabled");
      return;
    }
    await listen("tmh-hotkey", (event) => {
      const action = event?.payload?.action;
      if (!action) return;
      // Safety net: ignore globals while Settings (or capture dialog) is open.
      if (currentScreen === "settings") return;
      if (settingsApi?.isCapturing?.()) return;
      switch (action) {
        case "cycle_screen":
          cycleScreen();
          break;
        case "open_status":
          if (!appIsOff) showScreen("status");
          break;
        case "toggle_off":
          toggleOffMode();
          break;
        case "media_play_pause": {
          if (appIsOff) break;
          const t = Date.now();
          if (t - lastPlayPauseUi < 500) return;
          lastPlayPauseUi = t;
          void togglePlay();
          break;
        }
        case "media_next":
          if (!appIsOff) stepFromGlobal(1);
          break;
        case "media_prev":
          if (!appIsOff) stepFromGlobal(-1);
          break;
        case "cycle_playlist":
          if (!appIsOff) cyclePlaylist();
          break;
        default:
          break;
      }
    });
  } catch (err) {
    console.warn("global hotkeys listen", err);
  }
}

async function toggleFullscreen() {
  try {
    const tauri = window.__TAURI__;
    if (tauri?.window?.getCurrentWindow) {
      const win = tauri.window.getCurrentWindow();
      isFullscreen = !(await win.isFullscreen());
      await win.setFullscreen(isFullscreen);
      return;
    }
  } catch (err) {
    console.warn("Tauri fullscreen failed", err);
  }

  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen?.();
    isFullscreen = true;
  } else {
    await document.exitFullscreen?.();
    isFullscreen = false;
  }
}

/* ——— Library / playlists ——— */

function getPlaylist(id) {
  return library.playlists?.find((p) => p.id === id) ?? null;
}

function setStatus(text) {
  // transient status near playlists (no music path / address)
  if (els.status) els.status.textContent = text || "";
}

function updateTrackCountLabel() {
  const el = document.getElementById("mm-track-count");
  if (!el) return;
  const pl = getPlaylist(activePlaylistId);
  const n = pl?.tracks?.length ?? queue.length ?? 0;
  el.textContent = tTracks(n);
}

function renderPlaylists() {
  if (!els.playlistStrip) return;
  const list = library.playlists ?? [];
  if (!list.length) {
    els.playlistStrip.innerHTML = `<p class="mm__empty">${t("media.noPlaylists")}</p>`;
    updateTrackCountLabel();
    return;
  }

  els.playlistStrip.innerHTML = "";
  for (const pl of list) {
    const coverTrack = pl.tracks.find((t) => t.cover) ?? pl.tracks[0];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mm__playlist" + (pl.id === activePlaylistId ? " is-active" : "");
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", pl.id === activePlaylistId ? "true" : "false");

    const cover = document.createElement("div");
    cover.className = "mm__playlist-cover";
    if (coverTrack?.cover) {
      cover.style.backgroundImage = `url("${convertFileSrc(coverTrack.cover)}")`;
    }

    const fade = document.createElement("div");
    fade.className = "mm__playlist-fade";

    const name = document.createElement("span");
    name.className = "mm__playlist-name";
    name.textContent = `${pl.name} (${pl.tracks.length})`;

    btn.append(cover, fade, name);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      selectPlaylist(pl.id, true);
    });
    els.playlistStrip.appendChild(btn);
  }
  requestAnimationFrame(() => scrollActivePlaylistIntoView());
}

function renderTrackList() {
  if (!els.trackList) return;
  if (!queue.length) {
    els.trackList.innerHTML = '<p class="mm__empty">В этом плейлисте нет треков</p>';
    return;
  }

  const current = queue[queueIndex];
  els.trackList.innerHTML = "";

  queue.forEach((track, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mm__track" + (current && track.id === current.id ? " is-active" : "");
    btn.innerHTML = `
      <span class="mm__track-idx">${i + 1}</span>
      <span>
        <div class="mm__track-title"></div>
        <div class="mm__track-sub"></div>
      </span>
      <span class="mm__track-dur">${formatTime(track.duration)}</span>
    `;
    btn.querySelector(".mm__track-title").textContent = track.title;
    btn.querySelector(".mm__track-sub").textContent = track.artist;
    btn.addEventListener("click", () => void playAtIndex(i, true));
    els.trackList.appendChild(btn);

    if (current && track.id === current.id) {
      // Scroll ONLY the track list — never document/stage (scrollIntoView shifted layout)
      requestAnimationFrame(() => scrollTrackIntoList(btn));
    }
  });
}

function scrollTrackIntoList(btn) {
  const list = els.trackList;
  const root = document.getElementById("mm-root");
  if (!list || !btn || root?.classList.contains("is-list-collapsed")) return;
  const top = btn.offsetTop;
  const h = btn.offsetHeight;
  const view = list.clientHeight;
  list.scrollTop = Math.max(0, top - (view - h) / 2);
}

function updateNowPlayingUi() {
  const track = queue[queueIndex] ?? null;
  if (!track) {
    if (els.title) els.title.textContent = "Нет трека";
    if (els.artist) els.artist.textContent = "Музыка в Settings";
    if (els.album) els.album.textContent = "";
    const sep0 = document.getElementById("mm-album-sep");
    if (sep0) sep0.setAttribute("hidden", "");
    if (els.cover) {
      els.cover.classList.add("mm__cover--empty");
      els.cover.classList.remove("is-playing");
      els.cover.style.backgroundImage = "";
    }
    if (els.btnPlay) els.btnPlay.textContent = "▶";
    updateHomeNowPlaying();
    syncIdleMarquee();
    return;
  }

  if (els.title) els.title.textContent = track.title;
  if (els.artist) els.artist.textContent = track.artist || "—";
  const albumEl = els.album;
  const sep = document.getElementById("mm-album-sep");
  const albumName = (track.album || "").trim();
  if (albumEl) {
    albumEl.textContent = albumName;
  }
  if (sep) {
    if (albumName) sep.removeAttribute("hidden");
    else sep.setAttribute("hidden", "");
  }

  if (els.cover) {
    if (track.cover) {
      els.cover.classList.remove("mm__cover--empty");
      els.cover.style.backgroundImage = `url("${convertFileSrc(track.cover)}")`;
    } else {
      els.cover.classList.add("mm__cover--empty");
      els.cover.style.backgroundImage = "";
    }
    els.cover.classList.toggle("is-playing", isPlaying);
  }

  if (els.btnPlay) els.btnPlay.textContent = isPlaying ? "❚❚" : "▶";
  els.btnShuffle?.classList.toggle("is-on", !!config.shuffle);
  updateRepeatButton();
  updateHomeNowPlaying();
  syncIdleMarquee();
}

function updateRepeatButton() {
  if (!els.btnRepeat) return;
  const mode = config.repeatMode || "off";
  els.btnRepeat.classList.toggle("is-on", mode !== "off");
  els.btnRepeat.textContent = mode === "one" ? "🔂" : "🔁";
  els.btnRepeat.title =
    mode === "off" ? "Repeat: off" : mode === "all" ? "Repeat: all" : "Repeat: one";
}

function selectPlaylist(id, autoPlayFirst = false) {
  const pl = getPlaylist(id);
  if (!pl) return;
  activePlaylistId = id;
  queue = pl.tracks.slice();
  queueIndex = queue.length ? 0 : -1;
  rebuildShuffleOrder(false);
  renderPlaylists();
  renderTrackList();
  updateNowPlayingUi();
  updateTrackCountLabel();
  requestAnimationFrame(() => scrollActivePlaylistIntoView());
  if (autoPlayFirst && queue.length) void playAtIndex(0, true);
}

/** Global hotkey: cycle playlists (NumDel). */
function cyclePlaylist() {
  const list = library.playlists ?? [];
  if (list.length < 2) {
    setStatus(list.length ? "Один плейлист" : "Нет плейлистов");
    return;
  }
  const idx = Math.max(
    0,
    list.findIndex((p) => p.id === activePlaylistId),
  );
  const next = list[(idx + 1) % list.length];
  selectPlaylist(next.id, true);
  setStatus(next.name || "");
  updateTrackCountLabel();
  // ensure scroll after re-render (hotkey path)
  requestAnimationFrame(() => {
    requestAnimationFrame(() => scrollActivePlaylistIntoView());
  });
}

function syncTrackListPanelUi() {
  const root = document.getElementById("mm-root");
  const btn = document.getElementById("btn-toggle-playlist");
  if (!root) return;
  const collapsed = root.classList.contains("is-list-collapsed");
  if (btn) {
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.title = collapsed ? "Показать список треков" : "Скрыть список треков";
  }
}

function toggleTrackListPanel() {
  const root = document.getElementById("mm-root");
  if (!root) return;
  root.classList.toggle("is-list-collapsed");
  const collapsed = root.classList.contains("is-list-collapsed");
  syncTrackListPanelUi();
  try {
    localStorage.setItem("tmh-list-collapsed", collapsed ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function restoreListPanelState() {
  const root = document.getElementById("mm-root");
  try {
    if (localStorage.getItem("tmh-list-collapsed") === "1") {
      root?.classList.add("is-list-collapsed");
    }
  } catch {
    /* ignore */
  }
  syncTrackListPanelUi();
}

function rebuildShuffleOrder(keepCurrent) {
  const n = queue.length;
  shuffleOrder = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffleOrder[i], shuffleOrder[j]] = [shuffleOrder[j], shuffleOrder[i]];
  }
  if (keepCurrent && queueIndex >= 0) {
    shufflePos = shuffleOrder.indexOf(queueIndex);
    if (shufflePos < 0) shufflePos = 0;
  } else {
    shufflePos = queueIndex >= 0 ? shuffleOrder.indexOf(queueIndex) : -1;
  }
}

/* ——— Playback ——— */

function claimMediaAudio() {
  if (audioSource === "radio") {
    radioApi?.onMediaTakeover();
  }
  audioSource = "media";
}

/** Pause without clearing active source (other tabs keep controlling it). */
function pauseKeepSource() {
  audio.pause();
  isPlaying = false;
  if (audioSource === "radio") {
    radioApi?.onMediaTakeover(); // UI → no signal / standby, source stays radio
  }
  updateNowPlayingUi();
  schedulePersist();
}

async function playAtIndex(index, startPlayback) {
  if (index < 0 || index >= queue.length) return;
  queueIndex = index;
  if (config.shuffle) {
    shufflePos = shuffleOrder.indexOf(queueIndex);
  }

  claimMediaAudio();
  const track = queue[queueIndex];
  const src = convertFileSrc(track.file);
  audio.pause();
  try {
    audio.removeAttribute("src");
    audio.load();
  } catch {
    /* ignore */
  }
  audio.src = src;
  audio.volume = clamp(config.volume, 0, 1);

  renderTrackList();
  updateNowPlayingUi();

  if (startPlayback) {
    try {
      await audio.play();
      isPlaying = true;
    } catch (err) {
      if (err?.name === "AbortError") return;
      console.warn("play failed", err);
      isPlaying = false;
      setStatus("Ошибка воспроизведения");
    }
  } else {
    isPlaying = false;
    audio.pause();
  }
  updateNowPlayingUi();
  schedulePersist();
}

/**
 * Media tab controls — always music catalog.
 * If radio is live: play/next/prev switch to media immediately.
 */
async function toggleMediaPlay() {
  if (!audio.paused && audioSource === "media") {
    pauseKeepSource();
    return;
  }
  // Radio playing or idle → take over as media
  if (!queue.length) {
    setStatus("Нет треков");
    return;
  }
  if (queueIndex < 0) {
    await playAtIndex(0, true);
    return;
  }
  if (audioSource !== "media" || audio.paused) {
    await playAtIndex(queueIndex, true);
    return;
  }
  claimMediaAudio();
  try {
    await audio.play();
    isPlaying = true;
  } catch (err) {
    if (err?.name === "AbortError") return;
    await playAtIndex(queueIndex, true);
    return;
  }
  updateNowPlayingUi();
  schedulePersist();
}

/**
 * Global / other tabs: keep active source.
 * Media tab → media; Radio tab → radio; else → audioSource only.
 */
async function togglePlay() {
  if (currentScreen === "media") {
    await toggleMediaPlay();
    return;
  }
  if (currentScreen === "radio" && radioApi) {
    await radioApi.togglePlay();
    return;
  }
  if (audioSource === "radio" && radioApi) {
    await radioApi.togglePlay();
    return;
  }
  if (audioSource === "media") {
    await toggleMediaPlay();
    return;
  }
  // no source yet — do nothing (don't force media default)
}

function stepFromGlobal(delta) {
  // Media tab → always music (switches from radio if needed)
  if (currentScreen === "media") {
    if (delta < 0 && audioSource === "media" && (audio.currentTime || 0) > 3) {
      audio.currentTime = 0;
      return;
    }
    stepTrack(delta);
    return;
  }
  // Radio tab → always stations
  if (currentScreen === "radio" && radioApi) {
    radioApi.step(delta);
    return;
  }
  // Other tabs → keep active source
  if (audioSource === "radio" && radioApi) {
    radioApi.step(delta);
    return;
  }
  if (audioSource === "media") {
    if (delta < 0 && (audio.currentTime || 0) > 3) {
      audio.currentTime = 0;
      return;
    }
    stepTrack(delta);
  }
}

function stepTrack(delta) {
  if (!queue.length) return;

  if (config.repeatMode === "one" && delta === 1 && !audio.paused) {
    audio.currentTime = 0;
    void audio.play();
    return;
  }

  let next;
  if (config.shuffle && shuffleOrder.length) {
    let pos = shufflePos;
    if (pos < 0) pos = 0;
    pos = pos + delta;
    if (pos >= shuffleOrder.length) {
      if (config.repeatMode === "all") {
        rebuildShuffleOrder(false);
        pos = 0;
      } else {
        isPlaying = false;
        audio.pause();
        updateNowPlayingUi();
        return;
      }
    } else if (pos < 0) {
      if (config.repeatMode === "all") pos = shuffleOrder.length - 1;
      else pos = 0;
    }
    shufflePos = pos;
    next = shuffleOrder[pos];
  } else {
    next = queueIndex + delta;
    if (next >= queue.length) {
      if (config.repeatMode === "all") next = 0;
      else {
        isPlaying = false;
        audio.pause();
        audio.currentTime = 0;
        updateNowPlayingUi();
        return;
      }
    } else if (next < 0) {
      next = config.repeatMode === "all" ? queue.length - 1 : 0;
    }
  }

  void playAtIndex(next, true);
}

function onEnded() {
  if (config.repeatMode === "one") {
    audio.currentTime = 0;
    void audio.play();
    return;
  }
  stepTrack(1);
}

function clamp(n, a, b) {
  return Math.min(b, Math.max(a, n));
}

function onTimeUpdate() {
  if (isSeeking) return;
  const dur = audio.duration || queue[queueIndex]?.duration || 0;
  const cur = audio.currentTime || 0;
  if (els.timeCur) els.timeCur.textContent = formatTime(cur);
  if (els.timeDur) els.timeDur.textContent = formatTime(dur);
  if (els.seek && dur > 0) {
    els.seek.value = String(Math.round((cur / dur) * 1000));
  }
}

function bindAudio() {
  audio.addEventListener("timeupdate", onTimeUpdate);
  audio.addEventListener("ended", onEnded);
  audio.addEventListener("play", () => {
    isPlaying = true;
    updateNowPlayingUi();
    syncIdleMarquee();
  });
  audio.addEventListener("pause", () => {
    isPlaying = false;
    updateNowPlayingUi();
    syncIdleMarquee();
    schedulePersist();
  });
  audio.addEventListener("loadedmetadata", () => {
    if (restorePosition > 0 && restorePosition < (audio.duration || Infinity)) {
      audio.currentTime = restorePosition;
      restorePosition = 0;
    }
    onTimeUpdate();
  });
  audio.addEventListener("error", () => {
    setStatus("Ошибка файла");
    isPlaying = false;
    updateNowPlayingUi();
  });
}

/* ——— Persist ——— */

function schedulePersist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => void persistState(), 400);
}

async function persistState() {
  const state = {
    volume: config.volume,
    shuffle: !!config.shuffle,
    repeatMode: config.repeatMode || "off",
    playlistId: activePlaylistId,
    trackId: queue[queueIndex]?.id ?? null,
    position: audio.currentTime || 0,
  };
  config = { ...config, ...state, lastPlaylistId: state.playlistId, lastTrackId: state.trackId, lastPosition: state.position };
  try {
    await invoke("media_save_player_state", { state });
  } catch (err) {
    console.warn("persist failed", err);
  }
}

/* ——— Scan / load ——— */

async function doScan(path) {
  els.btnScan?.classList.add("is-busy");
  els.btnPick?.classList.add("is-busy");
  setStatus("Сканирование…");
  try {
    library = await invoke("media_scan", { path: path ?? null });
    setStatus("");
    afterLibraryLoad(false);
    updateTrackCountLabel();
  } catch (err) {
    console.error(err);
    setStatus(String(err));
  } finally {
    els.btnScan?.classList.remove("is-busy");
    els.btnPick?.classList.remove("is-busy");
  }
}

async function pickFolder() {
  try {
    const folder = await invoke("media_pick_folder");
    if (!folder) {
      setStatus("Папка не выбрана");
      return;
    }
    await doScan(folder);
  } catch (err) {
    console.error(err);
    setStatus(String(err));
  }
}

function afterLibraryLoad(restore) {
  renderPlaylists();
  const playlists = library.playlists ?? [];
  if (!playlists.length) {
    queue = [];
    queueIndex = -1;
    renderTrackList();
    updateNowPlayingUi();
    updateTrackCountLabel();
    return;
  }

  let plId = activePlaylistId;
  if (restore && config.lastPlaylistId && getPlaylist(config.lastPlaylistId)) {
    plId = config.lastPlaylistId;
  }
  if (!plId || !getPlaylist(plId)) plId = playlists[0].id;

  activePlaylistId = plId;
  queue = getPlaylist(plId).tracks.slice();
  rebuildShuffleOrder(false);

  let idx = 0;
  if (restore && config.lastTrackId) {
    const found = queue.findIndex((t) => t.id === config.lastTrackId);
    if (found >= 0) idx = found;
  }
  queueIndex = queue.length ? idx : -1;
  if (config.shuffle) rebuildShuffleOrder(true);

  renderPlaylists();
  renderTrackList();
  updateTrackCountLabel();

  if (queueIndex >= 0) {
    restorePosition = restore ? Number(config.lastPosition) || 0 : 0;
    void playAtIndex(queueIndex, false);
  } else {
    updateNowPlayingUi();
  }
}

async function loadMediaBackend() {
  try {
    config = await invoke("media_get_config");
    library = await invoke("media_get_library");

    audio.volume = clamp(Number(config.volume) || 0.7, 0, 1);
    if (els.volume) els.volume.value = String(Math.round(audio.volume * 100));
    updateVolumeIcon(Math.round(audio.volume * 100));
    els.btnShuffle?.classList.toggle("is-on", !!config.shuffle);
    updateRepeatButton();

    if (!library.playlists?.length) {
      // try auto-scan default music folder
      try {
        library = await invoke("media_scan", { path: null });
      } catch {
        /* empty ok */
      }
    }

    setStatus("");
    afterLibraryLoad(true);
    updateTrackCountLabel();
  } catch (err) {
    console.warn("media backend", err);
    setStatus("IPC недоступен (откройте через npm run dev)");
  }
}

/* ——— UI binds ——— */

function onKeyDown(event) {
  // Capture dialog owns the keyboard
  if (settingsApi?.isCapturing?.()) {
    return;
  }

  const tag = event.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || event.target?.isContentEditable) {
    return;
  }

  // In Settings: only theme / fullscreen — no local tab / off / playlist shortcuts
  // (global hotkeys are already muted via hotkeys_set_enabled).
  if (currentScreen === "settings") {
    if (event.code === "F10") {
      event.preventDefault();
      toggleTheme();
    } else if (event.code === "F11") {
      event.preventDefault();
      void toggleFullscreen();
    }
    return;
  }

  // Numpad Enter — toggle OFF (also handled globally via hook)
  if (event.code === "NumpadEnter") {
    event.preventDefault();
    toggleOffMode();
    return;
  }

  if (appIsOff) {
    // Only power wake / NumEnter while off
    return;
  }

  switch (event.code) {
    case "Digit1":
    case "Numpad1":
      event.preventDefault();
      showScreen("home");
      break;
    case "Digit2":
    case "Numpad2":
      event.preventDefault();
      showScreen("media");
      break;
    case "Digit3":
    case "Numpad3":
      event.preventDefault();
      showScreen("radio");
      break;
    case "Digit4":
    case "Numpad4":
      event.preventDefault();
      showScreen("job");
      break;
    case "Digit5":
    case "Numpad5":
      event.preventDefault();
      showScreen("fuel");
      break;
    case "Digit6":
    case "Numpad6":
      event.preventDefault();
      showScreen("status");
      break;
    case "Digit7":
    case "Numpad7":
    case "Digit0":
    case "Numpad0":
      // local only: settings via 7 (0 may be cycle globally — keep settings as 7)
      if (event.code === "Digit7" || event.code === "Numpad7") {
        event.preventDefault();
        showScreen("settings");
      }
      break;
    case "F10":
      event.preventDefault();
      toggleTheme();
      break;
    case "F11":
      event.preventDefault();
      void toggleFullscreen();
      break;
    case "Space":
      if (currentScreen === "media") {
        event.preventDefault();
        void toggleMediaPlay();
      } else if (currentScreen === "radio" && radioApi) {
        event.preventDefault();
        void radioApi.togglePlay();
      }
      break;
    case "MediaPlayPause":
      event.preventDefault();
      void togglePlay();
      break;
    case "MediaTrackNext":
      event.preventDefault();
      stepFromGlobal(1);
      break;
    case "MediaTrackPrevious":
      event.preventDefault();
      stepFromGlobal(-1);
      break;
    case "NumpadDecimal":
    case "Delete":
      // Numpad Del (and Delete when NumLock off) — cycle playlists
      event.preventDefault();
      cyclePlaylist();
      break;
    default:
      break;
  }
}

/**
 * Keep the active playlist tile visible in the horizontal strip.
 */
function scrollActivePlaylistIntoView() {
  const strip = els.playlistStrip;
  if (!strip) return;
  const active = strip.querySelector(".mm__playlist.is-active");
  if (!active) return;
  // Prefer center so the player always sees the current selection
  try {
    active.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  } catch {
    const left =
      active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    strip.scrollLeft = Math.max(0, left);
  }
}

/**
 * Horizontal drag-to-scroll for playlist strip (pseudo-touch: LMB + move).
 * Does NOT disable clicks unless the pointer actually moved past threshold.
 */
function initPlaylistStripPan() {
  const strip = els.playlistStrip;
  if (!strip || strip.dataset.panBound === "1") return;
  strip.dataset.panBound = "1";

  let tracking = false;
  let dragging = false;
  let startX = 0;
  let startScroll = 0;
  const DRAG_THRESHOLD = 8;

  strip.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    tracking = true;
    dragging = false;
    startX = e.clientX;
    startScroll = strip.scrollLeft;
    // Do not set is-dragging yet — that would block button clicks via CSS
  });

  strip.addEventListener("pointermove", (e) => {
    if (!tracking) return;
    const dx = e.clientX - startX;
    if (!dragging && Math.abs(dx) > DRAG_THRESHOLD) {
      dragging = true;
      strip.classList.add("is-dragging");
      try {
        strip.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
    if (dragging) {
      strip.scrollLeft = startScroll - dx;
      e.preventDefault();
    }
  });

  const endDrag = (e) => {
    if (!tracking) return;
    const wasDragging = dragging;
    tracking = false;
    dragging = false;
    strip.classList.remove("is-dragging");
    try {
      if (e?.pointerId != null) strip.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    // Only suppress the synthetic click after a real pan
    if (wasDragging) {
      const block = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        strip.removeEventListener("click", block, true);
      };
      strip.addEventListener("click", block, true);
      window.setTimeout(() => strip.removeEventListener("click", block, true), 120);
    }
  };

  strip.addEventListener("pointerup", endDrag);
  strip.addEventListener("pointercancel", endDrag);
  strip.addEventListener("lostpointercapture", () => {
    tracking = false;
    dragging = false;
    strip.classList.remove("is-dragging");
  });
}

function bindUi() {
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-nav");
      if (target && SCREENS[target]) showScreen(/** @type {any} */ (target));
    });
  });

  initPlaylistStripPan();

  els.btnTheme?.addEventListener("click", toggleTheme);
  document.getElementById("btn-power-wake")?.addEventListener("click", () => {
    void exitOffMode();
  });
  window.addEventListener("tmh-idle-marquee", () => syncIdleMarquee());
  window.addEventListener("keydown", onKeyDown);

  // Folder/scan live on Settings only (hidden stubs may still exist)
  els.btnPick?.addEventListener("click", () => void pickFolder());
  els.btnScan?.addEventListener("click", () => void doScan(null));
  document.getElementById("btn-toggle-playlist")?.addEventListener("click", () => {
    toggleTrackListPanel();
  });
  // Media screen: always music source (switches away from radio if needed)
  els.btnPlay?.addEventListener("click", () => void toggleMediaPlay());
  els.btnPrev?.addEventListener("click", () => stepFromGlobal(-1));
  els.btnNext?.addEventListener("click", () => stepFromGlobal(1));

  els.btnShuffle?.addEventListener("click", () => {
    config.shuffle = !config.shuffle;
    if (config.shuffle) rebuildShuffleOrder(true);
    els.btnShuffle.classList.toggle("is-on", config.shuffle);
    schedulePersist();
  });

  els.btnRepeat?.addEventListener("click", () => {
    const i = REPEAT_MODES.indexOf(config.repeatMode || "off");
    config.repeatMode = REPEAT_MODES[(i + 1) % REPEAT_MODES.length];
    updateRepeatButton();
    schedulePersist();
  });

  els.volume?.addEventListener("input", () => {
    const v = Number(els.volume.value) / 100;
    config.volume = v;
    audio.volume = v;
    updateVolumeIcon(Number(els.volume.value));
    radioApi?.syncVolumeUi();
    schedulePersist();
  });

  els.seek?.addEventListener("pointerdown", () => {
    isSeeking = true;
  });
  els.seek?.addEventListener("pointerup", () => {
    isSeeking = false;
  });
  els.seek?.addEventListener("change", () => {
    const dur = audio.duration || queue[queueIndex]?.duration || 0;
    if (dur > 0) {
      audio.currentTime = (Number(els.seek.value) / 1000) * dur;
      schedulePersist();
    }
    isSeeking = false;
  });
  els.seek?.addEventListener("input", () => {
    const dur = audio.duration || queue[queueIndex]?.duration || 0;
    if (dur > 0 && els.timeCur) {
      const cur = (Number(els.seek.value) / 1000) * dur;
      els.timeCur.textContent = formatTime(cur);
    }
  });

  // Persist periodically while playing
  setInterval(() => {
    if (isPlaying) schedulePersist();
  }, 5000);
}

async function initBackendHandshake() {
  // Settings → «О приложении»
  try {
    const info = await invoke("get_app_info");
    if (!info) return;
    if (els.appName) els.appName.textContent = info.name || "Truck Media Hub";
    if (els.appVersion) els.appVersion.textContent = info.version || "1.0.0";
    if (els.appPhase) els.appPhase.textContent = info.phase || "release";
    if (els.appAuthor) els.appAuthor.textContent = info.author || "Валерий 10AVOID";
    if (els.appAgent) els.appAgent.textContent = info.agent || "Grok (xAI)";
    if (els.appRoot) els.appRoot.textContent = info.appRoot || "—";
    if (els.appAuthorUrl && info.authorUrl) {
      els.appAuthorUrl.href = info.authorUrl;
      els.appAuthorUrl.textContent = info.authorUrl;
    }
  } catch {
    if (els.appPhase) els.appPhase.textContent = "browser preview";
    if (els.appRoot) els.appRoot.textContent = "browser preview";
  }

  // External links in Settings (including links injected by i18n HTML) → system browser
  document.addEventListener("click", async (e) => {
    const a = e.target?.closest?.("a.settings-about__link");
    if (!a) return;
    const href = a.getAttribute("href");
    if (!href || !/^https?:\/\//i.test(href)) return;
    try {
      if (window.__TAURI__?.opener?.openUrl) {
        e.preventDefault();
        await window.__TAURI__.opener.openUrl(href);
      } else if (window.__TAURI__?.core?.invoke) {
        e.preventDefault();
        await invoke("plugin:opener|open_url", { url: href }).catch(() => {
          window.open(href, "_blank");
        });
      }
    } catch {
      /* default navigation */
    }
  });
}

/** @type {ReturnType<typeof initSettings> | null} */
let settingsApi = null;

async function boot() {
  applyTheme(loadTheme());
  // Load config early for locale; full media load follows
  try {
    config = (await invoke("media_get_config")) || config;
  } catch {
    /* browser preview */
  }
  const savedLocale = config?.locale ? String(config.locale) : "";
  await initI18n(savedLocale || null);
  // Persist detected locale if config empty
  if (!savedLocale) {
    try {
      const { getLocale } = await import("./i18n.js");
      const code = getLocale();
      if (code) {
        config.locale = code;
        await invoke("config_update_settings", { update: { locale: code } }).catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }

  showScreen("home");
  restoreListPanelState();
  updateVolumeIcon(Math.round((config.volume ?? 0.7) * 100));
  radioApi = initRadio({
    invoke,
    getAudio: () => audio,
    getVolume: () => clamp(Number(config.volume) || 0.7, 0, 1),
    setVolume: (v) => {
      config.volume = clamp(v, 0, 1);
      if (els.volume) els.volume.value = String(Math.round(config.volume * 100));
      updateVolumeIcon(Math.round(config.volume * 100));
      schedulePersist();
    },
    onRadioTakeover: () => {
      // stop media file playback cleanly
      isPlaying = false;
      if (audioSource === "media") {
        audio.pause();
      }
      updateNowPlayingUi();
    },
    getAudioSource: () => audioSource,
    setAudioSource: (s) => {
      audioSource = s;
    },
  });
  bindUi();
  bindAudio();
  bindVolumeTrackResize();
  window.addEventListener("tmh-rescan", () => {
    void loadMediaBackend();
  });
  window.addEventListener("tmh-locale", () => {
    // Refresh dynamic titles / theme label after locale change
    if (els.screenTitle && currentScreen !== "idle" && currentScreen !== "off") {
      els.screenTitle.textContent = screenTitle(currentScreen);
    }
    const themeLabel = document.getElementById("btn-theme-label");
    if (themeLabel) {
      themeLabel.textContent = theme === "night" ? t("theme.night") : t("theme.day");
    }
    updateVolumeIcon(Math.round((config.volume ?? 0.7) * 100));
    updateTrackCountLabel();
    updateHomeNowPlaying();
    updateNowPlayingUi?.();
  });
  window.addEventListener("tmh-home-nowplaying", () => {
    updateHomeNowPlaying();
  });
  await initBackendHandshake();
  await loadMediaBackend();
  await radioApi.loadStations();

  // Theme from config (day/night; migrate old light/dark)
  if (config.theme === "night" || config.theme === "dark") {
    applyTheme("night");
  } else if (config.theme === "day" || config.theme === "light") {
    applyTheme("day");
  }

  settingsApi = initSettings(
    invoke,
    () => config,
    (cfg) => {
      config = { ...config, ...cfg };
    },
    (t) => applyTheme(t === "night" || t === "dark" ? "night" : "day"),
  );
  settingsApi.fillFromConfig(config);

  try {
    await initTelemetry(invoke);
  } catch (err) {
    console.warn("telemetry init", err);
  }

  try {
    await initWindowPersist(invoke);
  } catch (err) {
    console.warn("window persist", err);
  }

  try {
    await initGlobalHotkeys();
  } catch (err) {
    console.warn("global hotkeys", err);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => void boot());
} else {
  void boot();
}
