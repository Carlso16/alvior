const svg = (paths, size = 15) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const icons = {
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  chart: svg('<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>'),
  theme: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor" stroke="none"/>'),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 13),
  close: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 13),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>', 14),
  clip: svg('<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>', 14),
  plus: svg('<path d="M12 5v14"/><path d="M5 12h14"/>', 14),
  play: svg('<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>', 13),
  stop: svg('<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>', 12),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 13),
};

const PRIO_LABELS = ["Sin prioridad", "Muy baja", "Baja", "Media", "Alta", "Urgente"];

export function priorityIcon(level) {
  const n = Number(level) || 0;
  if (n <= 0 || n > 5) return "";
  const label = PRIO_LABELS[n];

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
