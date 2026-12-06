import { t } from "../i18n/index.js";
import { DEFAULT_PROJECT_COLOR, esc, PROJECT_COLORS } from "../utils/format.js";
import { icons } from "../utils/icons.js";

export function normalizeHex(value, allowShort = true) {
  const raw = String(value ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toLowerCase()}`;
  if (allowShort && /^[0-9a-fA-F]{3}$/.test(raw)) {
    const [r, g, b] = raw.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

function hexToRgb(hex) {
  const n = normalizeHex(hex) || DEFAULT_PROJECT_COLOR;
  return {
    r: parseInt(n.slice(1, 3), 16),
    g: parseInt(n.slice(3, 5), 16),
    b: parseInt(n.slice(5, 7), 16),
  };
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(Number(n) || 0)));
}

function rgbToHex(r, g, b) {
  const toHex = (v) => clampByte(v).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsv(r, g, b, fallbackHue = 0) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = fallbackHue;
  if (delta > 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (delta / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

function hsvToRgb(h, s, v) {
  const hh = ((Number(h) % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, Number(s))) / 100;
  const vv = Math.max(0, Math.min(100, Number(v))) / 100;
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function renderColorPicker({ initialColor = DEFAULT_PROJECT_COLOR, previewKind = "dot" } = {}) {
  const color = normalizeHex(initialColor) || DEFAULT_PROJECT_COLOR;
  const isPreset = PROJECT_COLORS.includes(color);
  const previewMark =
    previewKind === "folder"
      ? `<span class="folder-ic" data-cp-preview-mark style="color:${color}">${icons.folder}</span>`
      : `<i class="dot" data-cp-preview-mark style="background:${color}"></i>`;

  return `
    <div class="modal-field" data-color-picker>
      <div class="color-field-head">
        <label for="cp-hex">${t("modal.color")}</label>
        <span class="color-live-preview">
          ${previewMark}
          <span class="color-live-hex" data-cp-hex-label>${color.toUpperCase()}</span>
        </span>
      </div>
      <div class="color-grid" role="radiogroup" aria-label="${esc(t("modal.colorPresets"))}">
        ${PROJECT_COLORS.map((c) => {
          const sel = c === color;
          return `<button type="button" class="color-opt ${sel ? "selected" : ""}" role="radio" aria-checked="${sel}" data-color="${c}" style="background:${c}" title="${c}" aria-label="${esc(t("modal.colorAria", { color: c }))}"></button>`;
        }).join("")}
      </div>
      <div class="color-custom-bar">
        <button type="button" class="cp-swatch-btn ${isPreset ? "" : "is-custom"}" data-cp-toggle title="${esc(t("modal.customColor"))}" aria-label="${esc(t("modal.customColor"))}" aria-expanded="false" aria-controls="cp-panel">
          <span class="cp-swatch" data-cp-swatch style="background:${color}"></span>
        </button>
        <input id="cp-hex" class="cp-hex-input" type="text" value="${color}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${esc(t("modal.hexAria"))}" />
        <button type="button" class="cp-toggle-btn" data-cp-toggle aria-expanded="false" aria-controls="cp-panel">
          ${icons.palette}
          <span>${t("modal.customPicker")}</span>
          <span class="cp-toggle-chev">${icons.chevron}</span>
        </button>
      </div>
      <div id="cp-panel" class="cp-panel" hidden>
        <div class="cp-sv" data-cp-sv tabindex="0" role="slider" aria-label="${esc(t("modal.svAria"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="cp-sv-white"></div>
          <div class="cp-sv-black"></div>
          <div class="cp-sv-thumb" data-cp-sv-thumb></div>
        </div>
        <div class="cp-hue-wrap">
          <input type="range" class="cp-hue-range" data-cp-hue min="0" max="360" step="1" value="0" aria-label="${esc(t("modal.hueAria"))}" />
        </div>
        <div class="cp-rgb-row">
          <label class="cp-rgb-field"><span>R</span><input type="number" min="0" max="255" inputmode="numeric" data-cp-r aria-label="R" /></label>
          <label class="cp-rgb-field"><span>G</span><input type="number" min="0" max="255" inputmode="numeric" data-cp-g aria-label="G" /></label>
          <label class="cp-rgb-field"><span>B</span><input type="number" min="0" max="255" inputmode="numeric" data-cp-b aria-label="B" /></label>
        </div>
      </div>
    </div>
  `;
}

export function bindColorPicker(root, { initialColor = DEFAULT_PROJECT_COLOR, previewKind = "dot" } = {}) {
  const container = root.querySelector("[data-color-picker]");
  const presetBtns = [...container.querySelectorAll(".color-opt")];
  const toggleBtns = [...container.querySelectorAll("[data-cp-toggle]")];
  const swatchBtn = container.querySelector(".cp-swatch-btn");
  const swatchEl = container.querySelector("[data-cp-swatch]");
  const previewMark = container.querySelector("[data-cp-preview-mark]");
  const hexLabel = container.querySelector("[data-cp-hex-label]");
  const hexInput = container.querySelector("#cp-hex");
  const panel = container.querySelector("#cp-panel");
  const svEl = container.querySelector("[data-cp-sv]");
  const svThumb = container.querySelector("[data-cp-sv-thumb]");
  const hueInput = container.querySelector("[data-cp-hue]");
  const rInput = container.querySelector("[data-cp-r]");
  const gInput = container.querySelector("[data-cp-g]");
  const bInput = container.querySelector("[data-cp-b]");

  let currentHex = normalizeHex(initialColor) || DEFAULT_PROJECT_COLOR;
  const initRgb = hexToRgb(currentHex);
  const state = { ...rgbToHsv(initRgb.r, initRgb.g, initRgb.b, 220) };

  const syncUI = ({ skipHexInput = false, skipRgbInputs = false } = {}) => {
    const rgb = hsvToRgb(state.h, state.s, state.v);
    currentHex = rgbToHex(rgb.r, rgb.g, rgb.b);
    const hueCss = `hsl(${Math.round(state.h)} 100% 50%)`;

    if (previewKind === "folder") previewMark.style.color = currentHex;
    else previewMark.style.background = currentHex;
    hexLabel.textContent = currentHex.toUpperCase();
    swatchEl.style.background = currentHex;

    if (!skipHexInput) hexInput.value = currentHex;
    if (!skipRgbInputs) {
      rInput.value = String(rgb.r);
      gInput.value = String(rgb.g);
      bInput.value = String(rgb.b);
    }

    svEl.style.backgroundColor = hueCss;
    svThumb.style.left = `${state.s}%`;
    svThumb.style.top = `${100 - state.v}%`;
    svThumb.style.background = currentHex;
    svEl.setAttribute("aria-valuenow", String(Math.round(state.s)));
    svEl.setAttribute("aria-valuetext", `${currentHex.toUpperCase()}, S ${Math.round(state.s)}%, V ${Math.round(state.v)}%`);

    hueInput.value = String(Math.round(state.h));
    hueInput.style.setProperty("--hue-thumb", hueCss);

    let matchedPreset = false;
    for (const btn of presetBtns) {
      const sel = btn.dataset.color === currentHex;
      if (sel) matchedPreset = true;
      btn.classList.toggle("selected", sel);
      btn.setAttribute("aria-checked", String(sel));
    }
    swatchBtn.classList.toggle("is-custom", !matchedPreset);
  };

  const setFromHex = (hex, opts = {}) => {
    const norm = normalizeHex(hex);
    if (!norm) return false;
    const rgb = hexToRgb(norm);
    const next = rgbToHsv(rgb.r, rgb.g, rgb.b, state.h);
    state.h = next.h;
    state.s = next.s;
    state.v = next.v;
    syncUI(opts);
    return true;
  };

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      setFromHex(btn.dataset.color);
    });
  });

  const setPanelOpen = (open) => {
    panel.hidden = !open;
    container.classList.toggle("is-picker-open", open);
    for (const btn of toggleBtns) {
      btn.setAttribute("aria-expanded", String(open));
    }
  };

  toggleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      setPanelOpen(panel.hidden);
    });
  });

  // 2D Saturation / Value pad
  const updateSvFromPointer = (ev) => {
    const rect = svEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, ev.clientY - rect.top));
    state.s = (x / rect.width) * 100;
    state.v = (1 - y / rect.height) * 100;
    syncUI();
  };

  let draggingSv = false;
  svEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    draggingSv = true;
    svEl.setPointerCapture(e.pointerId);
    svEl.focus();
    updateSvFromPointer(e);
  });

  svEl.addEventListener("pointermove", (e) => {
    if (!draggingSv) return;
    updateSvFromPointer(e);
  });

  const endSvDrag = () => {
    draggingSv = false;
  };
  svEl.addEventListener("pointerup", endSvDrag);
  svEl.addEventListener("pointercancel", endSvDrag);

  svEl.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 10 : 2;
    let handled = true;
    if (e.key === "ArrowRight") state.s = Math.min(100, state.s + step);
    else if (e.key === "ArrowLeft") state.s = Math.max(0, state.s - step);
    else if (e.key === "ArrowUp") state.v = Math.min(100, state.v + step);
    else if (e.key === "ArrowDown") state.v = Math.max(0, state.v - step);
    else handled = false;
    if (handled) {
      e.preventDefault();
      syncUI();
    }
  });

  // Hue slider
  hueInput.addEventListener("input", () => {
    state.h = Number(hueInput.value) || 0;
    syncUI();
  });

  // Hex input
  hexInput.addEventListener("input", () => {
    const norm = normalizeHex(hexInput.value, false);
    if (norm) setFromHex(norm, { skipHexInput: true });
  });

  hexInput.addEventListener("blur", () => {
    const norm = normalizeHex(hexInput.value, true);
    if (norm) setFromHex(norm);
    else hexInput.value = currentHex;
  });

  // RGB inputs
  const onRgbInput = () => {
    const r = clampByte(rInput.value);
    const g = clampByte(gInput.value);
    const b = clampByte(bInput.value);
    const next = rgbToHsv(r, g, b, state.h);
    state.h = next.h;
    state.s = next.s;
    state.v = next.v;
    syncUI({ skipRgbInputs: true });
  };

  for (const inp of [rInput, gInput, bInput]) {
    inp.addEventListener("input", onRgbInput);
    inp.addEventListener("blur", () => syncUI());
  }

  syncUI();

  return {
    getColor() {
      const pending = normalizeHex(hexInput.value, true);
      if (pending && pending !== currentHex) setFromHex(pending);
      return currentHex;
    },
  };
}
