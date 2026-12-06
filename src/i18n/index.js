import en from "./en.js";
import es from "./es.js";

const DICTS = { es, en };
const STORAGE_KEY = "taskflow-lang";
const listeners = new Set();

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && DICTS[saved]) return saved;
  } catch {
    // Ignore storage errors
  }
  const nav = (navigator.language || "en").toLowerCase();
  return nav.startsWith("es") ? "es" : "en";
}

let currentLang = detectInitialLang();
document.documentElement.lang = currentLang;

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  if (!DICTS[lang] || lang === currentLang) return;
  currentLang = lang;
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
  for (const fn of listeners) fn(lang);
}

export function toggleLang() {
  setLang(currentLang === "es" ? "en" : "es");
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, vars) {
  const dict = DICTS[currentLang] || en;
  let text = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function getStatuses() {
  return [t("status.1"), t("status.2"), t("status.3")];
}

export function getPriorities() {
  return [t("prio.0"), t("prio.1"), t("prio.2"), t("prio.3"), t("prio.4"), t("prio.5")];
}
