/**
 * Internet radio from ETS2/ATS live_streams.sii (next to exe).
 */

/**
 * @param {object} deps
 * @param {(cmd: string, args?: object) => Promise<any>} deps.invoke
 * @param {() => HTMLAudioElement} deps.getAudio
 * @param {() => number} deps.getVolume 0..1
 * @param {(v: number) => void} deps.setVolume
 * @param {() => void} deps.onRadioTakeover  pause media / claim exclusive source
 * @param {() => "media"|"radio"|null} deps.getAudioSource
 * @param {(src: "media"|"radio"|null) => void} deps.setAudioSource
 */
export function initRadio(deps) {
  const {
    invoke,
    getAudio,
    getVolume,
    setVolume,
    onRadioTakeover,
    getAudioSource,
    setAudioSource,
  } = deps;

  /** @type {any[]} */
  let stations = [];
  let stationIndex = -1;
  let listCollapsed = false;
  /** @type {"offline"|"connecting"|"live"|"error"} */
  let streamState = "offline";
  /** Supersede rapid station switches (avoids crash / AbortError storms). */
  let playGen = 0;
  let stepTimer = 0;

  const els = {
    root: document.getElementById("radio-root"),
    list: document.getElementById("radio-station-list"),
    title: document.getElementById("radio-title"),
    genre: document.getElementById("radio-genre"),
    meta: document.getElementById("radio-meta"),
    status: document.getElementById("radio-status"),
    cover: document.getElementById("radio-cover"),
    count: document.getElementById("radio-station-count"),
    play: document.getElementById("radio-play"),
    prev: document.getElementById("radio-prev"),
    next: document.getElementById("radio-next"),
    volume: /** @type {HTMLInputElement|null} */ (document.getElementById("radio-volume")),
    volIcon: document.getElementById("radio-vol-icon"),
    reload: document.getElementById("radio-reload"),
    toggleList: document.getElementById("btn-toggle-radio-list"),
  };

  const VOL_ON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18 5.5a9 9 0 0 1 0 13"/></svg>`;
  const VOL_MUTE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>`;

  function updateVolIcon(pct) {
    if (!els.volIcon) return;
    const muted = pct <= 0;
    els.volIcon.classList.toggle("is-muted", muted);
    els.volIcon.classList.toggle("is-on", !muted);
    els.volIcon.innerHTML = muted ? VOL_MUTE : VOL_ON;
  }

  function setStreamState(s) {
    streamState = s;
    if (!els.status) return;
    els.status.classList.remove("is-live", "is-error", "is-offline", "is-connecting");
    if (s === "live") {
      els.status.textContent = "on air";
      els.status.classList.add("is-live");
    } else if (s === "connecting") {
      els.status.textContent = "…";
      els.status.classList.add("is-connecting");
    } else {
      // offline + error → same simple copy
      els.status.textContent = "no signal";
      els.status.classList.add(s === "error" ? "is-error" : "is-offline");
    }
    if (els.cover) {
      els.cover.classList.toggle("is-playing", s === "live");
      els.cover.classList.toggle("is-error", s === "error" || s === "offline");
      els.cover.classList.toggle("is-offline", s === "offline" || s === "connecting");
    }
  }

  function current() {
    return stationIndex >= 0 ? stations[stationIndex] : null;
  }

  function updateMeta() {
    const st = current();
    const n = stations.length;
    // Keep idle marquee in sync when radio station changes
    try {
      window.dispatchEvent(new CustomEvent("tmh-idle-marquee"));
      window.dispatchEvent(new CustomEvent("tmh-home-nowplaying"));
    } catch {
      /* ignore */
    }
    if (els.count) {
      els.count.textContent = n > 0 ? String(n) : "";
    }
    const sep = document.getElementById("radio-album-sep");
    if (!st) {
      if (els.title) els.title.textContent = "no signal";
      if (els.genre) els.genre.textContent = "";
      if (els.meta) els.meta.textContent = "";
      if (sep) sep.setAttribute("hidden", "");
      if (els.play) els.play.textContent = "▶";
      return;
    }
    if (els.title) els.title.textContent = st.name || "no signal";
    if (els.genre) els.genre.textContent = st.genre || "";
    const bits = [st.language, st.bitrate ? `${st.bitrate} kbps` : ""].filter(Boolean);
    if (els.meta) els.meta.textContent = bits.join(" · ");
    if (sep) {
      if (st.genre && bits.length) sep.removeAttribute("hidden");
      else sep.setAttribute("hidden", "");
    }
    const audio = getAudio();
    const live = getAudioSource() === "radio" && !audio.paused && streamState === "live";
    if (els.play) els.play.textContent = live ? "❚❚" : "▶";
  }

  function renderList() {
    if (!els.list) return;
    if (!stations.length) {
      els.list.innerHTML = '<p class="mm__empty">no signal</p>';
      return;
    }
    els.list.innerHTML = "";
    stations.forEach((st, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mm__track" + (i === stationIndex ? " is-active" : "");
      const active = i === stationIndex;
      const name = st.name || "—";
      btn.innerHTML = `
        <span class="mm__track-idx">${i + 1}</span>
        <span class="mm__track-main">
          <div class="mm__track-title"><span class="mm__track-title-run"></span></div>
          <div class="radio-station-sub mm__track-sub"></div>
        </span>
        <span class="mm__track-dur"></span>
      `;
      const run = btn.querySelector(".mm__track-title-run");
      if (run) {
        const mini =
          document.documentElement.dataset.displayMode === "mini" ||
          document.getElementById("app")?.dataset?.displayMode === "mini";
        if (active && mini) {
          const esc = (s) =>
            String(s)
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;");
          run.innerHTML = `<span>${esc(name)}</span><span aria-hidden="true">${esc(name)}</span>`;
          run.classList.add("is-marquee");
        } else {
          run.textContent = name;
        }
      }
      btn.querySelector(".radio-station-sub").textContent = [st.genre, st.language]
        .filter(Boolean)
        .join(" · ");
      btn.querySelector(".mm__track-dur").textContent = st.bitrate ? `${st.bitrate}` : "";
      btn.addEventListener("click", () => void playStation(i, true));
      els.list.appendChild(btn);
      if (i === stationIndex) {
        requestAnimationFrame(() => {
          const top = btn.offsetTop;
          const h = btn.offsetHeight;
          const view = els.list.clientHeight;
          els.list.scrollTop = Math.max(0, top - (view - h) / 2);
        });
      }
    });
  }

  async function loadStations() {
    try {
      const lib = await invoke("radio_get_stations");
      stations = lib?.stations || [];
      if (!lib?.found || lib.error || !stations.length) {
        setStreamState("offline");
        stationIndex = -1;
      } else {
        if (stationIndex < 0 || stationIndex >= stations.length) stationIndex = 0;
        if (getAudioSource() !== "radio" || getAudio().paused) {
          setStreamState("offline");
        }
      }
      renderList();
      updateMeta();
      return lib;
    } catch (err) {
      console.warn("radio load", err);
      stations = [];
      stationIndex = -1;
      setStreamState("error");
      renderList();
      updateMeta();
      return null;
    }
  }

  async function playStation(index, start) {
    if (index < 0 || index >= stations.length) return;
    const gen = ++playGen;
    stationIndex = index;
    const st = stations[stationIndex];
    // Light UI update (avoid full list rebuild on every step — cheaper + less crashy)
    updateMeta();
    highlightActiveInList();

    if (!start) return;

    onRadioTakeover();
    setAudioSource("radio");
    const audio = getAudio();
    try {
      audio.pause();
    } catch {
      /* ignore */
    }
    audio.volume = getVolume();
    setStreamState("connecting");
    try {
      // Prefer assign src without thrashing load() on rapid switches
      audio.src = st.url;
      if (gen !== playGen) return;
      await audio.play();
      if (gen !== playGen) return;
      setStreamState("live");
      updateMeta();
    } catch (err) {
      if (gen !== playGen) return;
      if (err?.name === "AbortError" || err?.name === "NotAllowedError") return;
      console.warn("radio play", err);
      setStreamState("error");
      updateMeta();
    }
  }

  function highlightActiveInList() {
    if (!els.list) return;
    const buttons = els.list.querySelectorAll(".mm__track");
    buttons.forEach((btn, i) => {
      btn.classList.toggle("is-active", i === stationIndex);
    });
    const active = buttons[stationIndex];
    if (active && !els.root?.classList.contains("is-list-collapsed")) {
      const top = active.offsetTop;
      const h = active.offsetHeight;
      const view = els.list.clientHeight;
      els.list.scrollTop = Math.max(0, top - (view - h) / 2);
    }
  }

  /**
   * Radio tab controls — always radio source.
   * If media is live: play switches to radio immediately.
   * Pause keeps source = radio for other tabs.
   */
  async function togglePlay() {
    if (!stations.length) {
      setStreamState("offline");
      return;
    }
    const audio = getAudio();
    // Radio live → pause (keep source radio)
    if (getAudioSource() === "radio" && !audio.paused && streamState === "live") {
      audio.pause();
      setStreamState("offline");
      updateMeta();
      return;
    }
    // Media playing or idle → start radio
    if (stationIndex < 0) stationIndex = 0;
    await playStation(stationIndex, true);
  }

  function step(delta) {
    if (!stations.length) return;
    let i = stationIndex < 0 ? 0 : stationIndex + delta;
    if (i < 0) i = stations.length - 1;
    if (i >= stations.length) i = 0;
    // Debounce rapid next/prev (500+ stations) — cancel in-flight via playGen
    stationIndex = i;
    updateMeta();
    highlightActiveInList();
    window.clearTimeout(stepTimer);
    // Radio tab or active radio source → change station stream
    const play =
      getAudioSource() === "radio" ||
      document.getElementById("screen-radio")?.classList.contains("is-active");
    stepTimer = window.setTimeout(() => {
      void playStation(stationIndex, !!play);
    }, 140);
  }

  function syncVolumeUi() {
    const pct = Math.round(getVolume() * 100);
    if (els.volume) els.volume.value = String(pct);
    updateVolIcon(pct);
  }

  function bindAudioEvents() {
    const audio = getAudio();
    audio.addEventListener("error", () => {
      if (getAudioSource() !== "radio") return;
      setStreamState("error");
      updateMeta();
    });
    audio.addEventListener("playing", () => {
      if (getAudioSource() !== "radio") return;
      setStreamState("live");
      updateMeta();
    });
    audio.addEventListener("waiting", () => {
      if (getAudioSource() !== "radio") return;
      if (streamState === "live") setStreamState("connecting");
    });
    audio.addEventListener("stalled", () => {
      if (getAudioSource() !== "radio") return;
      setStreamState("connecting");
    });
  }

  function bindUi() {
    els.play?.addEventListener("click", () => void togglePlay());
    els.prev?.addEventListener("click", () => step(-1));
    els.next?.addEventListener("click", () => step(1));
    els.volume?.addEventListener("input", () => {
      const v = Number(els.volume.value) / 100;
      setVolume(v);
      getAudio().volume = v;
      updateVolIcon(Number(els.volume.value));
    });
    els.toggleList?.addEventListener("click", () => {
      listCollapsed = !listCollapsed;
      els.root?.classList.toggle("is-list-collapsed", listCollapsed);
      els.toggleList?.setAttribute("aria-expanded", listCollapsed ? "false" : "true");
    });
    window.addEventListener("tmh-radio-reload", () => {
      void loadStations();
    });
    bindAudioEvents();
    syncVolumeUi();
  }

  /** Media took audio — stop radio UI live state (source cleared by media claim). */
  function onMediaTakeover() {
    playGen += 1; // cancel in-flight radio play
    if (streamState === "live" || streamState === "connecting") {
      setStreamState("offline");
    }
    updateMeta();
  }

  function isRadioActive() {
    return getAudioSource() === "radio" && !getAudio().paused;
  }

  bindUi();

  /**
   * Mini dual-view: collapsed = player, open = station list.
   * @param {boolean} collapsed
   */
  function setListCollapsed(collapsed) {
    listCollapsed = !!collapsed;
    els.root?.classList.toggle("is-list-collapsed", listCollapsed);
    els.toggleList?.setAttribute("aria-expanded", listCollapsed ? "false" : "true");
  }

  function toggleListPanel() {
    setListCollapsed(!listCollapsed);
  }

  function isListCollapsed() {
    return listCollapsed;
  }

  return {
    loadStations,
    togglePlay,
    step,
    playStation,
    syncVolumeUi,
    onMediaTakeover,
    isRadioActive,
    setListCollapsed,
    toggleListPanel,
    isListCollapsed,
    getStationIndex() {
      return stationIndex;
    },
    getCurrentStation() {
      return stationIndex >= 0 ? stations[stationIndex] ?? null : null;
    },
    get stationCount() {
      return stations.length;
    },
  };
}
