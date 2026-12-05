export const STATUSES = ["Pendiente", "En curso", "Hecha"];
export const PRIORITIES = ["Sin prioridad", "Muy baja", "Baja", "Media", "Alta", "Urgente"];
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

export function dueCountdown(dueDate, status) {
  if (!dueDate) return null;
  const [y, m, d] = dueDate.split("-").map(Number);
  if (!y || !m || !d) return null;

  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dueUtc = Date.UTC(y, m - 1, d);
  const diff = Math.round((dueUtc - todayUtc) / 86400000);

  let text;
  if (diff < 0) {
    const abs = Math.abs(diff);
    text = abs === 1 ? "Hace 1 día" : `Hace ${abs} días`;
  } else if (diff === 0) {
    text = "Hoy";
  } else if (diff === 1) {
    text = "Queda 1 día";
  } else {
    text = `Quedan ${diff} días`;
  }

  let tone = "due-ok";
  if (status === 3) tone = "due-done";
  else if (diff < 0) tone = "due-late";
  else if (diff <= 3) tone = "due-soon";

  return { text, tone, diff };
}

export const fmtBytes = (bytes) => {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const fmtElapsed = (startedAt) => {
  const secs = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};
