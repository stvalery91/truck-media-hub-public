/**
 * Lightweight i18n: external JSON locales under locales/{code}.json
 * Fallback chain: selected → en → key
 */

const SUPPORTED = ["en", "ru", "zh", "es", "tr"];

/** @type {Record<string, Record<string, string>>} */
const cache = {};

/** @type {string} */
let current = "en";

/** @type {Record<string, string>} */
let dict = {};

/** @type {Record<string, string>} */
let fallback = {};

/**
 * @param {string} code
 */
function normalizeCode(code) {
  if (!code) return "en";
  const c = String(code).toLowerCase().replace("_", "-");
  const base = c.split("-")[0];
  if (SUPPORTED.includes(base)) return base;
  return "en";
}

/**
 * Detect OS / browser UI language if supported.
 * @returns {string}
 */
export function detectSystemLocale() {
  try {
    const list =
      (typeof navigator !== "undefined" &&
        (navigator.languages?.length
          ? navigator.languages
          : [navigator.language || navigator.userLanguage])) ||
      [];
    for (const lang of list) {
      const n = normalizeCode(lang);
      if (n !== "en" || String(lang).toLowerCase().startsWith("en")) {
        if (SUPPORTED.includes(n)) return n;
      }
    }
    for (const lang of list) {
      const n = normalizeCode(lang);
      if (SUPPORTED.includes(n)) return n;
    }
  } catch {
    /* ignore */
  }
  return "en";
}

/**
 * @param {string} code
 * @returns {Promise<Record<string, string>>}
 */
async function fetchLocale(code) {
  const c = normalizeCode(code);
  if (cache[c]) return cache[c];
  const url = `locales/${c}.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`locale ${c}: ${res.status}`);
  const raw = await res.json();
  /** @type {Record<string, string>} */
  const flat = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === "meta") continue;
    if (typeof v === "string") flat[k] = v;
  }
  if (raw.meta?.name) flat["meta.name"] = raw.meta.name;
  if (raw.meta?.code) flat["meta.code"] = raw.meta.code;
  cache[c] = flat;
  return flat;
}

/**
 * @param {string} code
 */
export async function loadLocale(code) {
  const c = normalizeCode(code);
  if (!cache.en) {
    try {
      fallback = await fetchLocale("en");
    } catch (e) {
      console.warn("i18n: en locale missing", e);
      fallback = {};
    }
  } else {
    fallback = cache.en;
  }
  try {
    dict = c === "en" ? fallback : await fetchLocale(c);
  } catch (e) {
    console.warn("i18n: fallback to en", c, e);
    dict = fallback;
    current = "en";
    return current;
  }
  current = c;
  return current;
}

export function getLocale() {
  return current;
}

export function supportedLocales() {
  return [...SUPPORTED];
}

/**
 * @param {string} key
 * @param {Record<string, string|number>} [vars]
 */
export function t(key, vars) {
  let s = dict[key] ?? fallback[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    }
  }
  return s;
}

/**
 * Plural-aware track count for RU; other locales use media.tracks.
 * @param {number} n
 */
export function tTracks(n) {
  const num = Number(n) || 0;
  if (current === "ru") {
    const n10 = num % 10;
    const n100 = num % 100;
    if (n10 === 1 && n100 !== 11) return t("media.track1", { n: num });
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) {
      return t("media.track2", { n: num });
    }
    return t("media.track5", { n: num });
  }
  if (num === 1) return t("media.track1", { n: num });
  return t("media.tracks", { n: num });
}

/**
 * Apply data-i18n / data-i18n-title / data-i18n-placeholder / data-i18n-aria
 * across the document.
 */
export function applyDom() {
  document.documentElement.lang = current;

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (!key) return;
    const val = t(key);
    if (el.dataset.i18nHtml === "1") el.innerHTML = val;
    else el.textContent = val;
  });

  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.setAttribute("title", t(key));
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key && "placeholder" in el) el.placeholder = t(key);
  });

  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key) el.setAttribute("aria-label", t(key));
  });

  // Screen title map for app.js
  window.dispatchEvent(
    new CustomEvent("tmh-locale", { detail: { locale: current } })
  );
}

/**
 * Initial load: prefer saved code, else system, else en.
 * @param {string | null | undefined} saved
 */
export async function initI18n(saved) {
  let code = saved && String(saved).trim() ? normalizeCode(saved) : detectSystemLocale();
  if (!SUPPORTED.includes(code)) code = "en";
  await loadLocale(code);
  applyDom();
  return current;
}

/**
 * @param {string} code
 */
export async function setLocale(code) {
  await loadLocale(code);
  applyDom();
  return current;
}
