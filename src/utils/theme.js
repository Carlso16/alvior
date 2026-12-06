import { invoke } from "@tauri-apps/api/core";
import logoDarkUrl from "../assets/logo.png";
import logoLightUrl from "../assets/logo-light.png";

const THEME_STORAGE_KEY = "taskflow-theme";
let lastAppliedIconTheme = null;

export function getEffectiveTheme() {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "light" || explicit === "dark") return explicit;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getBrandLogoUrl() {
  return getEffectiveTheme() === "light" ? logoLightUrl : logoDarkUrl;
}

export function syncThemeIcon(force = false) {
  const theme = getEffectiveTheme();
  const logoSrc = theme === "light" ? logoLightUrl : logoDarkUrl;

  document.querySelectorAll(".brand-mark").forEach((img) => {
    if (img instanceof HTMLImageElement && img.getAttribute("src") !== logoSrc) {
      img.src = logoSrc;
    }
  });

  if (!force && lastAppliedIconTheme === theme) return;
  lastAppliedIconTheme = theme;
  invoke("set_window_theme_icon", { theme }).catch(() => {});
}

export function toggleTheme() {
  const next = getEffectiveTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignorar si storage no esta disponible
  }
  syncThemeIcon(true);
}

export function initTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      document.documentElement.dataset.theme = saved;
    }
  } catch {
    // Ignorar si storage no esta disponible
  }

  syncThemeIcon(true);

  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", () => {
    if (!document.documentElement.dataset.theme) {
      syncThemeIcon(true);
    }
  });
}
