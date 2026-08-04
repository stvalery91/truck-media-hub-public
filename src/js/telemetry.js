/**
 * Funbit telemetry UI binder (StatusBar + Job + Fuel).
 * Cabin alerts: low fuel (20%/5%) + wear service (≥30%).
 */

import { t as tr, getLocale } from "./i18n.js";

const ALARM_SRC = "assets/sounds/alarm_sound.mp3";
const ICON_ENGINE = "assets/alerts/engine_check.png";

/** @type {HTMLAudioElement | null} */
let alarmAudio = null;

/** one-shot latches (reset when condition clears) */
const alertLatch = {
  fuelLow: false,
  fuelCrit: false,
  service: false,
};

/**
 * Fuel alarms only after real in-world tank data was seen this session.
 * Profile / menu often reports capacity with amount=0 → would false-trigger LOW FUEL.
 */
let wasConnected = false;
let connectedAtMs = 0;
/** @type {boolean} true after amount≥2 L with capacity while connected */
let seenLiveFuel = false;
const FUEL_ALARM_GRACE_MS = 3000;

/**
 * Format duration from whole minutes using active locale.
 * @param {unknown} mins
 * @returns {string}
 */
function formatDurationMins(mins) {
  if (mins == null || mins === "" || mins === "—") return "—";
  const n = Math.round(Number(mins));
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n === 0) return tr("unit.now");
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h > 0) {
    return tr("unit.hm", { h: String(h), m: String(m).padStart(2, "0") });
  }
  return tr("unit.m", { m: String(m) });
}

/**
 * Prefer numeric minutes from backend; fall back to legacy string.
 * @param {any} job
 * @param {"remain"|"rest"} kind
 */
function jobDurationLabel(job, kind) {
  if (!job) return "—";
  if (kind === "rest") {
    if (job.restMinutes != null && job.restMinutes !== "") {
      return formatDurationMins(job.restMinutes);
    }
    const s = job.restRemaining;
    if (!s || s === "—" || s === "now" || s === "Сейчас") {
      return s === "now" || s === "Сейчас" ? tr("unit.now") : "—";
    }
    return String(s);
  }
  if (job.remainingMinutes != null && job.remainingMinutes !== "") {
    return formatDurationMins(job.remainingMinutes);
  }
  const s = job.remainingTime;
  if (!s || s === "—") return "—";
  return String(s);
}

let toastTimer = 0;

function getAlarmAudio() {
  if (!alarmAudio) {
    alarmAudio = new Audio(ALARM_SRC);
    alarmAudio.preload = "auto";
  }
  return alarmAudio;
}

/**
 * Play alarm once, or `times` times (sequential).
 * @param {number} times
 */
function playAlarm(times = 1) {
  const n = Math.max(1, Math.min(5, times | 0));
  const a = getAlarmAudio();
  let left = n;
  const fire = () => {
    try {
      a.currentTime = 0;
      const p = a.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      /* ignore autoplay blocks */
    }
  };
  const onEnd = () => {
    left -= 1;
    if (left > 0) fire();
    else a.removeEventListener("ended", onEnd);
  };
  if (n > 1) a.addEventListener("ended", onEnd);
  fire();
}

/**
 * @param {string} text
 * @param {"fuel"|"fuel-crit"|"service"} kind
 * @param {number} [ms]
 */
function showToast(text, kind, ms = 6000) {
  const el = document.getElementById("tmh-toast");
  const txt = document.getElementById("tmh-toast-text");
  const icon = document.getElementById("tmh-toast-icon");
  const glyph = document.getElementById("tmh-toast-glyph");
  if (!el || !txt) return;
  txt.textContent = text;
  el.classList.toggle("is-crit", kind === "fuel-crit");
  el.classList.toggle("is-fuel", kind === "fuel" || kind === "fuel-crit");
  el.classList.toggle("is-service", kind === "service");
  if (kind === "service") {
    if (icon) {
      icon.src = ICON_ENGINE;
      icon.hidden = false;
    }
    if (glyph) glyph.hidden = true;
  } else {
    // Fuel: monochrome SVG mask icon (assets/alerts/fuel_icon.svg)
    if (icon) {
      icon.removeAttribute("src");
      icon.hidden = true;
    }
    if (glyph) {
      glyph.hidden = false;
    }
  }
  el.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.hidden = true;
  }, ms);
}

/**
 * Wear 0..1 or 0..100 → 0..100
 * @param {unknown} wearRaw
 * @param {boolean} connected
 */
function wearToPct(wearRaw, connected) {
  if (!connected) return 0;
  let n = Number(wearRaw);
  if (!Number.isFinite(n) || n < 0) n = 0;
  return Math.min(100, Math.max(0, n <= 1 ? n * 100 : n));
}

/**
 * @param {(cmd: string, args?: object) => Promise<any>} invoke
 */
export async function initTelemetry(invoke) {
  const els = {
    gameTime: document.getElementById("game-time"),
    connectionDot: document.getElementById("connection-dot"),
    connectionLabel: document.getElementById("connection-label"),
    fuelChip: document.getElementById("fuel-chip"),
    // job
    jobSub: document.getElementById("job-sub"),
    jobRoute: document.getElementById("job-route"),
    jobCompanies: document.getElementById("job-companies"),
    jobCargo: document.getElementById("job-cargo"),
    jobMass: document.getElementById("job-mass"),
    jobRemain: document.getElementById("job-remain"),
    jobIncome: document.getElementById("job-income"),
    jobStatus: document.getElementById("job-status"),
    // fuel
    fuelSub: document.getElementById("fuel-sub"),
    fuelFill: document.getElementById("fuel-gauge-fill"),
    fuelPercent: document.getElementById("fuel-percent"),
    fuelAmount: document.getElementById("fuel-amount"),
    fuelRange: document.getElementById("fuel-range"),
    fuelAvg: document.getElementById("fuel-avg"),
    fuelTruck: document.getElementById("fuel-truck"),
    fuelSpeed: document.getElementById("fuel-speed"),
    fuelOdo: document.getElementById("fuel-odo"),
  };

  /** @type {any} */
  let last = null;

  function fmtNum(n, digits = 0) {
    if (!Number.isFinite(n)) return "—";
    const loc = getLocale() || "en";
    const tag =
      loc === "zh" ? "zh-CN" : loc === "es" ? "es" : loc === "tr" ? "tr" : loc === "ru" ? "ru-RU" : "en-US";
    return n.toLocaleString(tag, {
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    });
  }

  function fmtMoney(n) {
    if (!Number.isFinite(n) || n <= 0) return "—";
    return `€ ${fmtNum(n, 0)}`;
  }

  function dash(s) {
    return s && String(s).trim() ? String(s).trim() : "—";
  }

  /**
   * @param {any} t
   */
  function apply(t) {
    if (!t) return;
    last = t;

    const connected = !!t.connected;
    const paused = !!t.paused;
    if (connected && !wasConnected) {
      connectedAtMs = Date.now();
    }
    if (!connected) {
      connectedAtMs = 0;
    }
    wasConnected = connected;
    const inFuelGrace =
      connected && connectedAtMs > 0 && Date.now() - connectedAtMs < FUEL_ALARM_GRACE_MS;

    if (els.gameTime) {
      els.gameTime.textContent = connected ? t.gameTime || "--:--" : "--:--";
    }
    const idleClock = document.getElementById("idle-clock");
    if (idleClock) {
      idleClock.textContent = connected ? t.gameTime || "--:--" : "--:--";
    }

    // Signal bars (5 levels) + Bluetooth next to game clock
    const bars = document.getElementById("signal-bars");
    if (bars) {
      bars.classList.toggle("is-paused", connected && paused);
      const level = !connected ? 0 : paused ? 3 : 5;
      bars.dataset.level = String(level);
      bars.title = !connected
        ? t.error
          ? `Нет связи: ${t.error}`
          : "Нет связи с игрой"
        : paused
          ? "Игра на паузе"
          : `Онлайн · ${t.source || "?"} · ${t.gameName || "ETS2/ATS"}`;
    }
    const bt = document.getElementById("icon-bt");
    if (bt) {
      bt.dataset.on = connected ? "1" : "0";
      bt.title = connected ? "Bluetooth · связан с кабиной" : "Bluetooth · нет связи";
    }

    if (els.connectionDot) {
      els.connectionDot.classList.remove("dot--online", "dot--paused");
      if (!connected) {
        els.connectionDot.title = t.error
          ? `Нет связи: ${t.error}`
          : "Нет связи с игрой";
      } else if (paused) {
        els.connectionDot.classList.add("dot--paused");
        els.connectionDot.title = "Игра на паузе";
      } else {
        els.connectionDot.classList.add("dot--online");
        els.connectionDot.title = `Онлайн · ${t.source || "?"} · ${t.gameName || "ETS2/ATS"}`;
      }
    }

    if (els.connectionLabel) {
      if (!connected) {
        // Show short error hint so Funbit parse/connect issues are visible
        const err = t.error ? String(t.error) : "";
        els.connectionLabel.textContent = err
          ? err.length > 42
            ? `${err.slice(0, 40)}…`
            : err
          : "offline";
        els.connectionLabel.title = err || "offline";
      } else if (paused) {
        els.connectionLabel.textContent = "paused";
        els.connectionLabel.title = "Игра на паузе";
      } else {
        els.connectionLabel.textContent = t.gameName || "online";
        els.connectionLabel.title = `online · ${t.source || "funbit"}`;
      }
    }

    const fuel = t.fuel || {};
    const truckEarly = t.truck || {};
    const fuelCap = Number(fuel.capacity) || 0;
    const fuelAmount = Number(fuel.amount);
    if (!connected) {
      seenLiveFuel = false;
    } else if (fuelCap > 5 && Number.isFinite(fuelAmount) && fuelAmount >= 2) {
      // Real tank content seen (not menu zeros / pre-map handshake)
      seenLiveFuel = true;
    }
    // Dashboard “in world”: live truck signals, not just SDK connected in profile
    const rpm = Number(truckEarly.engineRpm) || 0;
    const odo = Number(truckEarly.odometerKm) || 0;
    const spd = Math.abs(Number(truckEarly.speedKmh) || 0);
    const truckLive =
      connected &&
      (rpm > 5 || odo > 0.5 || spd > 0.5 || (seenLiveFuel && fuelCap > 5));
    // Show % / arm colors only after live fuel observed in this session
    const fuelReady = seenLiveFuel && truckLive && fuelCap > 5;
    const pctRaw = Number(fuel.percent);
    const pct = fuelReady
      ? Number.isFinite(pctRaw)
        ? Math.min(100, Math.max(0, pctRaw))
        : Math.min(100, Math.max(0, (fuelAmount / fuelCap) * 100))
      : 0;
    if (els.fuelChip) {
      if (!fuelReady) {
        els.fuelChip.textContent = "⛽ —";
        els.fuelChip.classList.remove("is-warn", "is-ok", "is-danger");
      } else {
        els.fuelChip.textContent = `⛽ ${fmtNum(pct, 0)}%`;
        els.fuelChip.classList.toggle("is-warn", pct <= 20 && pct > 5);
        els.fuelChip.classList.toggle("is-ok", pct > 20);
        els.fuelChip.classList.toggle("is-danger", pct <= 5);
      }
    }

    // Job
    const job = t.job || {};
    if (els.jobSub) {
      els.jobSub.textContent = connected
        ? tr("job.subLive", {
            game: t.gameName || "Game",
            source: t.source || "?",
            pause: paused ? tr("job.paused") : "",
          })
        : t.error
          ? tr("job.offlineErr", { err: t.error })
          : tr("job.offlineHint");
    }

    if (connected && job.onJob) {
      const from = dash(job.sourceCity);
      const to = dash(job.destCity);
      if (els.jobRoute) els.jobRoute.textContent = `${from} → ${to}`;
      if (els.jobCompanies) {
        const sc = dash(job.sourceCompany);
        const dc = dash(job.destCompany);
        els.jobCompanies.textContent =
          sc === "—" && dc === "—" ? "—" : `${sc} → ${dc}`;
      }
      if (els.jobCargo) els.jobCargo.textContent = dash(job.cargo);
      if (els.jobMass) {
        els.jobMass.textContent =
          job.massT > 0 ? tr("unit.tons", { n: fmtNum(job.massT, 1) }) : "—";
      }
      if (els.jobRemain) {
        const km =
          job.distanceKm > 0
            ? tr("unit.km", { n: fmtNum(job.distanceKm, 0) })
            : "—";
        const tm = jobDurationLabel(job, "remain");
        els.jobRemain.textContent = `${km} · ${tm}`;
      }
      if (els.jobIncome) els.jobIncome.textContent = fmtMoney(job.income);
      if (els.jobStatus) els.jobStatus.textContent = tr("job.onJob");
    } else {
      if (els.jobRoute) els.jobRoute.textContent = "— → —";
      if (els.jobCompanies) els.jobCompanies.textContent = "—";
      if (els.jobCargo) {
        els.jobCargo.textContent = connected ? tr("home.noJob") : "—";
      }
      if (els.jobMass) els.jobMass.textContent = "—";
      if (els.jobRemain) els.jobRemain.textContent = "—";
      if (els.jobIncome) els.jobIncome.textContent = "—";
      if (els.jobStatus) {
        els.jobStatus.textContent = connected
          ? tr("job.free")
          : tr("job.noData");
      }
    }

    // Fuel / truck
    if (els.fuelSub) {
      els.fuelSub.textContent = connected
        ? paused
          ? tr("vehicle.paused")
          : tr("vehicle.live")
        : tr("vehicle.noTel");
    }

    // Fuel: normal >20 · low ≤20 · critical ≤5 — only after real tank data
    const fuelLow = fuelReady && pct <= 20 && pct > 5;
    const fuelCrit = fuelReady && pct <= 5;
    if (els.fuelFill) {
      const w = fuelReady ? Math.min(100, Math.max(0, pct)) : 0;
      els.fuelFill.style.width = `${w}%`;
      els.fuelFill.classList.toggle("is-warn", fuelLow);
      els.fuelFill.classList.toggle("is-danger", fuelCrit);
    }
    if (els.fuelPercent) {
      els.fuelPercent.textContent = fuelReady ? `${fmtNum(pct, 0)} %` : "— %";
      els.fuelPercent.classList.toggle("is-fuel-low", fuelLow);
      els.fuelPercent.classList.toggle("is-fuel-crit", fuelCrit);
    }
    if (els.fuelAmount) {
      els.fuelAmount.textContent = fuelReady
        ? tr("unit.litersOf", {
            a: fmtNum(fuel.amount, 0),
            b: fmtNum(fuel.capacity, 0),
          })
        : "—";
    }
    if (els.fuelRange) {
      els.fuelRange.textContent = fuelReady
        ? tr("unit.km", { n: fmtNum(fuel.rangeKm, 0) })
        : "—";
    }
    if (els.fuelAvg) {
      els.fuelAvg.textContent = fuelReady
        ? tr("unit.l100", { n: fmtNum(fuel.avgConsumptionL100, 1) })
        : "—";
    }

    const truck = t.truck || {};
    function fmtGear(g) {
      const n = Number(g);
      if (!Number.isFinite(n) || n === 0) return "N";
      if (n < 0) return `R${Math.abs(n)}`;
      return String(n);
    }

    if (els.fuelTruck) {
      const name = [truck.brand, truck.name].filter(Boolean).join(" ");
      els.fuelTruck.textContent = connected ? dash(name) : "—";
    }
    if (els.fuelSpeed) {
      els.fuelSpeed.textContent = connected
        ? tr("unit.kmh", { n: fmtNum(truck.speedKmh, 0) })
        : "—";
    }
    if (els.fuelOdo) {
      els.fuelOdo.textContent = connected
        ? tr("unit.km", { n: fmtNum(truck.odometerKm, 0) })
        : "—";
    }

    const gearEl = document.getElementById("fuel-gear");
    const cruiseEl = document.getElementById("fuel-cruise");
    const rpmEl = document.getElementById("fuel-rpm");
    const waterEl = document.getElementById("fuel-water");
    const oilEl = document.getElementById("fuel-oil");
    const airEl = document.getElementById("fuel-air");
    const batEl = document.getElementById("fuel-battery");
    const adbEl = document.getElementById("fuel-adblue");
    const adbHint = document.getElementById("fuel-adblue-hint");
    const limitEl = document.getElementById("fuel-limit");
    const jobRest = document.getElementById("job-rest");
    const jobLimit = document.getElementById("job-limit");

    if (gearEl) {
      gearEl.textContent = connected
        ? fmtGear(truck.displayedGear ?? truck.gear)
        : "—";
    }
    if (cruiseEl) {
      if (!connected) cruiseEl.textContent = "—";
      else if (truck.cruiseOn) {
        cruiseEl.textContent = tr("unit.kmh", {
          n: fmtNum(truck.cruiseSpeedKmh, 0),
        });
      } else {
        cruiseEl.textContent = tr("vehicle.cruiseOff");
      }
    }
    if (rpmEl) {
      rpmEl.textContent = connected ? `${fmtNum(truck.engineRpm, 0)}` : "—";
    }
    if (waterEl) {
      waterEl.textContent = connected
        ? `${fmtNum(truck.waterTempC, 0)} °C`
        : "—";
    }
    if (oilEl) {
      oilEl.textContent = connected
        ? `${fmtNum(truck.oilTempC, 0)} °C`
        : "—";
    }
    if (airEl) {
      airEl.textContent = connected
        ? `${fmtNum(truck.airPressure, 0)} psi`
        : "—";
    }
    if (batEl) {
      batEl.textContent = connected ? `${fmtNum(truck.batteryV, 1)} В` : "—";
    }
    if (adbEl) {
      if (!connected) adbEl.textContent = "—";
      else if (truck.adblueCapacity > 0) {
        const ap = (truck.adblue / truck.adblueCapacity) * 100;
        adbEl.textContent = `${fmtNum(ap, 0)} %`;
      } else {
        adbEl.textContent = "—";
      }
    }
    if (adbHint) {
      adbHint.textContent = connected
        ? truck.adblueCapacity > 0
          ? tr("unit.litersOf", {
              a: fmtNum(truck.adblue, 0),
              b: fmtNum(truck.adblueCapacity, 0),
            })
          : "n/a"
        : "—";
    }
    if (limitEl) {
      const lim = Number(job.speedLimitKmh) || 0;
      limitEl.textContent =
        connected && lim > 0 ? `${fmtNum(lim, 0)}` : "—";
    }
    if (els.fuelRange) {
      els.fuelRange.textContent = fuelReady
        ? tr("unit.km", { n: fmtNum(fuel.rangeKm, 0) })
        : "—";
    }
    if (els.fuelAvg) {
      els.fuelAvg.textContent = fuelReady
        ? tr("unit.l100", { n: fmtNum(fuel.avgConsumptionL100, 1) })
        : "—";
    }

    if (jobRest) {
      const restLabel = connected ? jobDurationLabel(job, "rest") : "—";
      jobRest.textContent = restLabel === "—" ? "—" : restLabel;
    }
    if (jobLimit) {
      const lim = Number(job.speedLimitKmh) || 0;
      jobLimit.textContent =
        connected && lim > 0 ? tr("unit.kmh", { n: fmtNum(lim, 0) }) : "—";
    }

    // Status screen — wear (API 0..1; also tolerate 0..100 if plugin sends percent)
    // Colors: ≥30% orange (warn), ≥50% red (crit). Service if ANY ≥30%.
    function setWear(idBar, idPct, wearRaw) {
      const bar = document.getElementById(idBar);
      const pctEl = document.getElementById(idPct);
      const w = wearToPct(wearRaw, connected);
      if (bar) {
        bar.style.width = `${w}%`;
        bar.classList.toggle("is-warn", w >= 30 && w < 50);
        bar.classList.toggle("is-crit", w >= 50);
        if (w < 30) {
          bar.style.background = "";
        } else {
          bar.style.background = ""; // classes control color
        }
      }
      if (pctEl) pctEl.textContent = connected ? `${fmtNum(w, 0)}%` : "—";
      return w;
    }
    const wears = [
      setWear("wear-engine", "wear-engine-pct", truck.wearEngine),
      setWear("wear-trans", "wear-trans-pct", truck.wearTransmission),
      setWear("wear-cabin", "wear-cabin-pct", truck.wearCabin),
      setWear("wear-chassis", "wear-chassis-pct", truck.wearChassis),
      setWear("wear-wheels", "wear-wheels-pct", truck.wearWheels),
    ];
    const wearMax = connected ? Math.max(0, ...wears) : 0;
    const serviceOn = connected && wearMax >= 30;

    const serviceBanner = document.getElementById("status-service-banner");
    const serviceDetail = document.getElementById("status-service-detail");
    const wearSummary = document.getElementById("status-wear-summary");
    const bbService = document.getElementById("bb-service");
    if (serviceBanner) serviceBanner.hidden = !serviceOn;
    if (serviceDetail && serviceOn) {
      serviceDetail.textContent = tr("status.serviceDetail", {
        n: fmtNum(wearMax, 0),
      });
    }
    if (wearSummary) {
      wearSummary.textContent = connected
        ? tr("status.wearMax", { n: fmtNum(wearMax, 0) })
        : tr("status.wearMaxOffline");
      wearSummary.classList.toggle("is-warn", serviceOn && wearMax < 50);
      wearSummary.classList.toggle("is-crit", wearMax >= 50);
    }
    if (bbService) bbService.hidden = !serviceOn;

    if (!connected || wearMax < 30) {
      alertLatch.service = false;
    } else if (serviceOn && !alertLatch.service) {
      alertLatch.service = true;
      playAlarm(1);
      showToast(tr("alert.service"), "service");
    }

    const statusSub = document.getElementById("status-sub");
    if (statusSub) {
      statusSub.textContent = connected
        ? tr("status.subLive", {
            game: t.gameName || "Game",
            source: t.source || "?",
          })
        : tr("status.subOffline");
    }
    const airNote = document.getElementById("status-air-note");
    const batNote = document.getElementById("status-bat-note");
    const adbNote = document.getElementById("status-adblue-note");
    if (airNote) {
      airNote.textContent = connected
        ? tr("status.airNote", {
            v: `${fmtNum(truck.airPressure, 0)} psi${truck.airPressureWarning ? " · WARN" : ""}`,
          })
        : tr("status.airNote", { v: "—" });
    }
    if (batNote) {
      batNote.textContent = connected
        ? tr("status.batNote", {
            v: `${fmtNum(truck.batteryV, 1)} V${truck.batteryWarning ? " · WARN" : ""}`,
          })
        : tr("status.batNote", { v: "—" });
    }
    if (adbNote) {
      let av = "—";
      if (connected) {
        if (truck.adblueCapacity > 0) {
          av = `${fmtNum(truck.adblue, 0)} / ${fmtNum(truck.adblueCapacity, 0)} L${truck.adblueWarning ? " · WARN" : ""}`;
        } else if (truck.adblue > 0) {
          av = `${fmtNum(truck.adblue, 0)} L`;
        } else {
          av = "0 / n/a";
        }
      }
      adbNote.textContent = tr("status.adblueNote", { v: av });
    }

    // Bottom status bar + Home widgets
    const bbFuel = document.getElementById("bb-fuel-val");
    const bbSpeed = document.getElementById("bb-speed-val");
    const bbJob = document.getElementById("bb-job-val");
    const bbEta = document.getElementById("bb-eta-val");
    const bbCruise = document.getElementById("bb-cruise");
    const bbCruiseVal = document.getElementById("bb-cruise-val");
    const bbRest = document.getElementById("bb-rest");
    const bbRestVal = document.getElementById("bb-rest-val");
    const chipFuel = document.getElementById("bb-fuel");
    const chipJob = document.getElementById("bb-job");
    const lightPark = document.getElementById("bb-light-park");
    const lightLow = document.getElementById("bb-light-low");
    const lightHigh = document.getElementById("bb-light-high");
    const parkBrake = document.getElementById("bb-park-brake");
    const hazardEl = document.getElementById("bb-hazard");

    if (bbFuel) {
      // Icon + percentage text (not a solid square) — show — until tank data is valid
      bbFuel.textContent = fuelReady ? `${fmtNum(pct, 0)}%` : "—";
    }
    if (chipFuel) {
      // 100–21 green · 20–6 yellow · 5–0 red
      chipFuel.classList.toggle("bottom-chip--fuel-ok", fuelReady && pct > 20);
      chipFuel.classList.toggle("bottom-chip--fuel-low", fuelLow);
      chipFuel.classList.toggle("bottom-chip--fuel-crit", fuelCrit);
      chipFuel.classList.remove("bottom-chip--ok", "bottom-chip--warn");
      chipFuel.title = fuelCrit
        ? tr("alert.lowFuel")
        : fuelLow
          ? tr("alert.lowFuel")
          : tr("bb.fuel");
    }

    // Alarms only after real in-world fuel (seenLiveFuel) + grace — never in profile/menu zeros
    const alarmArmed = fuelReady && !inFuelGrace;
    if (!alarmArmed || pct > 20) {
      if (!fuelReady || pct > 20) {
        alertLatch.fuelLow = false;
        alertLatch.fuelCrit = false;
      }
    } else if (fuelCrit) {
      if (!alertLatch.fuelCrit) {
        alertLatch.fuelCrit = true;
        alertLatch.fuelLow = true;
        playAlarm(3);
        showToast(tr("alert.lowFuel"), "fuel-crit");
      }
    } else if (fuelLow) {
      if (!alertLatch.fuelLow) {
        alertLatch.fuelLow = true;
        playAlarm(1);
        showToast(tr("alert.lowFuel"), "fuel");
      }
      alertLatch.fuelCrit = false;
    }
    if (bbSpeed) {
      bbSpeed.textContent = connected
        ? tr("unit.kmh", { n: fmtNum(truck.speedKmh, 0) })
        : "—";
    }
    if (bbCruise && bbCruiseVal) {
      if (connected && truck.cruiseOn) {
        bbCruise.hidden = false;
        bbCruiseVal.textContent = `${fmtNum(truck.cruiseSpeedKmh, 0)}`;
      } else {
        bbCruise.hidden = true;
      }
    }
    if (bbJob) {
      bbJob.textContent =
        connected && job.onJob
          ? tr("job.onJob")
          : connected
            ? tr("job.free")
            : tr("home.offline");
    }
    if (chipJob) {
      chipJob.classList.toggle("bottom-chip--ok", connected && job.onJob);
    }
    if (bbEta) {
      if (connected && job.onJob) {
        const km =
          job.distanceKm > 0
            ? tr("unit.km", { n: fmtNum(job.distanceKm, 0) })
            : "—";
        bbEta.textContent = `${km} · ${jobDurationLabel(job, "remain")}`;
      } else {
        bbEta.textContent = "—";
      }
    }
    if (bbRest && bbRestVal) {
      const rest = connected ? jobDurationLabel(job, "rest") : "—";
      if (rest && rest !== "—") {
        bbRest.hidden = false;
        bbRestVal.textContent = rest;
      } else {
        bbRest.hidden = true;
      }
    }

    // Lights + park brake + hazard (Funbit/SHM)
    if (lightPark) {
      lightPark.dataset.on = connected && truck.lightsParking ? "1" : "0";
    }
    if (lightLow) {
      lightLow.dataset.on = connected && truck.lightsBeamLow ? "1" : "0";
    }
    if (lightHigh) {
      lightHigh.dataset.on = connected && truck.lightsBeamHigh ? "1" : "0";
    }
    if (parkBrake) {
      parkBrake.dataset.on = connected && truck.parkBrake ? "1" : "0";
    }
    if (hazardEl) {
      hazardEl.dataset.on = connected && truck.lightsHazard ? "1" : "0";
    }

    const homeRoute = document.getElementById("home-job-route");
    const homeJobMeta = document.getElementById("home-job-meta");
    const homeFuelPct = document.getElementById("home-fuel-pct");
    const homeFuelMeta = document.getElementById("home-fuel-meta");
    if (homeFuelPct) {
      homeFuelPct.classList.toggle("is-fuel-low", fuelLow);
      homeFuelPct.classList.toggle("is-fuel-crit", fuelCrit);
    }
    const homeSpeed = document.getElementById("home-truck-speed");
    const homeTruckMeta = document.getElementById("home-truck-meta");

    if (homeRoute) {
      if (connected && job.onJob) {
        homeRoute.textContent = `${dash(job.sourceCity)} → ${dash(job.destCity)}`;
      } else {
        homeRoute.textContent = "— → —";
      }
    }
    if (homeJobMeta) {
      homeJobMeta.textContent =
        connected && job.onJob
          ? `${job.distanceKm > 0 ? tr("unit.km", { n: fmtNum(job.distanceKm, 0) }) : "—"} · ${jobDurationLabel(job, "remain")}`
          : connected
            ? tr("home.noJob")
            : tr("home.offline");
    }
    if (homeFuelPct) {
      homeFuelPct.textContent = fuelReady ? `${fmtNum(pct, 0)} %` : "— %";
    }
    if (homeFuelMeta) {
      homeFuelMeta.textContent = fuelReady
        ? tr("home.rangeKm", { n: fmtNum(fuel.rangeKm, 0) })
        : tr("home.rangeOffline");
    }
    if (homeSpeed) {
      homeSpeed.textContent = connected
        ? tr("unit.kmh", { n: fmtNum(truck.speedKmh, 0) })
        : "—";
    }
    if (homeTruckMeta) {
      if (!connected) {
        homeTruckMeta.textContent = "—";
      } else {
        const name = [truck.brand, truck.name].filter(Boolean).join(" ");
        const g = truck.displayedGear ?? truck.gear;
        let gear = "N";
        if (Number.isFinite(Number(g)) && Number(g) !== 0) {
          gear = Number(g) < 0 ? `R${Math.abs(Number(g))}` : String(g);
        }
        const cruise = truck.cruiseOn
          ? ` · CC ${fmtNum(truck.cruiseSpeedKmh, 0)}`
          : "";
        homeTruckMeta.textContent = `${dash(name)} · ${gear}${cruise}`;
      }
    }
  }

  // Initial pull
  try {
    const snap = await invoke("telemetry_get");
    apply(snap);
  } catch (err) {
    console.warn("telemetry_get", err);
    apply({
      connected: false,
      gameTime: "--:--",
      error: "IPC недоступен",
      job: {},
      fuel: {},
      truck: {},
    });
  }

  // Event stream from Rust poller
  try {
    const listen = window.__TAURI__?.event?.listen;
    if (listen) {
      await listen("telemetry", (event) => {
        apply(event.payload);
      });
    } else {
      // Fallback poll
      setInterval(() => {
        invoke("telemetry_get")
          .then(apply)
          .catch(() => {});
      }, 1000);
    }
  } catch (err) {
    console.warn("telemetry listen", err);
  }

  return {
    getLast: () => last,
    refresh: async () => {
      try {
        const snap = await invoke("telemetry_refresh");
        apply(snap);
        return snap;
      } catch (e) {
        console.warn(e);
        return null;
      }
    },
  };
}
