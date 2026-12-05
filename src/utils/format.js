export const STATUSES = ["Pendiente", "En curso", "Hecha"];
export const PRIORITIES = ["Sin prioridad", "Baja", "Media", "Alta"];
export const PROJECT_COLORS = [
  "#5b5bd6",
  "#30a46c",
  "#f76b15",
  "#e5484d",
  "#3e63dd",
  "#8e4ec6",
  "#12a594",
  "#71717a",
];

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export const fmtMinutes = (m) => {
  if (!m) return "0m";
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h ? `${h}h ` : ""}${rem ? `${rem}m` : ""}`.trim();
};

export const today = () => new Date().toISOString().slice(0, 10);

export const fmtBytes = (bytes) => {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
