import { getPriorities } from "../i18n/index.js";

const svg = (paths, size = 15) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const icons = {
  copy: svg('<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>', 13),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  chart: svg('<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>'),
  theme: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor" stroke="none"/>'),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 13),
  close: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 13),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>', 14),
  clip: svg('<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>', 14),
  plus: svg('<path d="M12 5v14"/><path d="M5 12h14"/>', 14),
  play: svg('<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>', 13),
  playSm: svg('<polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"/>', 10),
  stop: svg('<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>', 12),
  stopSm: svg('<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>', 9),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 13),
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>', 14),
  folderPlus: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 11v6"/><path d="M9 14h6"/>', 14),
  chevron: svg('<path d="m9 6 6 6-6 6"/>', 12),
  chevronLeft: svg('<path d="m15 6-6 6 6 6"/>', 12),
  gantt: svg('<path d="M4 6h9"/><path d="M8 12h12"/><path d="M6 18h10"/>', 14),
  calendar: svg('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>', 14),
  eye: svg('<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3"/>', 14),
  download: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>', 14),
  external: svg('<path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>', 13),
  fileText: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/>', 15),
  history: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>', 13),
  users: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>', 15),
  archive: svg('<rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>', 15),
  upload: svg('<path d="M12 21V9"/><path d="m7 14 5-5 5 5"/><path d="M5 4h14"/>', 14),
  palette: svg('<circle cx="13.5" cy="6.5" r=".7" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".7" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".7" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".7" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-5-4.5-8.6-10-8.6Z"/>', 14),
  sort: svg('<path d="M3 6h18"/><path d="M6 12h12"/><path d="M10 18h4"/>', 14),
  arrowUp: svg('<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>', 13),
  arrowDown: svg('<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>', 13),
  checkSquare: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8.5 12.2 2.4 2.4 4.8-5.2"/>', 13),
  checkSm: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 11),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>', 16),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13.5 13.5 0 0 1 0 18"/><path d="M12 3a13.5 13.5 0 0 0 0 18"/>', 15),
  keyboard: svg('<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 9.5h1.5"/><path d="M11.25 9.5h1.5"/><path d="M16.5 9.5H18"/><path d="M6 12.8h1.5"/><path d="M11.25 12.8h1.5"/><path d="M16.5 12.8H18"/><path d="M7.5 16h9"/>', 15),
  power: svg('<path d="M12 3v8"/><path d="M17.5 6.5a8 8 0 1 1-11 0"/>', 15),
  swapHoriz: svg('<path d="M4 9h16"/><path d="m16 5 4 4-4 4"/><path d="M20 15H4"/><path d="m8 11-4 4 4 4"/>', 13),
  crfLogo: `<svg class="ic crf-svg" viewBox="0 0 212 226" fill="currentColor" aria-hidden="true"><path d="M171 19 A110.5 112.5 0 1 0 174 205 L159 177 A78.5 81.5 0 1 1 159 49 Z"/><path fill-rule="evenodd" d="M87 49 H118 C142 49 150 57 150 73 V93 C150 101 143 105 134 107 C144 109 150 115 150 125 V162 C150 169 152 174 155 177 H127 C124 173 123 168 123 162 V120 C123 117 120 116 114 116 V177 H87 Z M114 66 H119 C122 66 123 68 123 71 V94 C123 97 122 99 119 99 H114 Z"/><path d="M159 49 H211 V66 H186 V101 H208 V116 H186 V177 H159 Z"/></svg>`,
};

export function priorityIcon(level) {
  const n = Number(level) || 0;
  if (n <= 0 || n > 5) return "";
  const label = getPriorities()[n];

  if (n === 5) {
    return `<span class="prio-ic prio-5" title="${label}" aria-label="${label}">
      <svg class="ic" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="currentColor"/>
        <path d="M8 4.4v4.3" stroke="var(--sf)" stroke-width="1.8" stroke-linecap="round"/>
        <circle cx="8" cy="11.3" r="1" fill="var(--sf)"/>
      </svg>
    </span>`;
  }

  // 1..4: barras geometricas de intensidad creciente estilo Linear
  const bars = [
    { x: 2, y: 10.5, h: 3.5 },
    { x: 5.3, y: 8.2, h: 5.8 },
    { x: 8.6, y: 5.8, h: 8.2 },
    { x: 11.9, y: 3.2, h: 10.8 },
  ];

  const rects = bars
    .map((b, idx) => {
      const active = idx < n;
      return `<rect x="${b.x}" y="${b.y}" width="2.2" height="${b.h}" rx="0.9" fill="currentColor" opacity="${active ? "1" : "0.22"}"/>`;
    })
    .join("");

  return `<span class="prio-ic prio-${n}" title="${label}" aria-label="${label}">
    <svg class="ic" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">${rects}</svg>
  </span>`;
}
