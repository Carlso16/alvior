export function sortTasks(tasks, sort = { by: "priority", dir: "desc" }) {
  const by = sort?.by || "priority";
  const dir = sort?.dir === "asc" ? "asc" : "desc";
  const mult = dir === "asc" ? 1 : -1;

  return [...tasks].sort((a, b) => {
    let cmp = 0;

    if (by === "priority") {
      const pa = Number(a.priority) || 0;
      const pb = Number(b.priority) || 0;
      if (pa === 0 && pb !== 0) return 1;
      if (pb === 0 && pa !== 0) return -1;
      cmp = (pa - pb) * mult;
    } else if (by === "due") {
      const da = a.due_date || "";
      const db = b.due_date || "";
      if (!da && db) return 1;
      if (da && !db) return -1;
      if (da !== db) cmp = (da < db ? -1 : 1) * mult;
    } else if (by === "time") {
      const ta = Number(a.total_minutes) || 0;
      const tb = Number(b.total_minutes) || 0;
      cmp = (ta - tb) * mult;
    }

    if (cmp !== 0) return cmp;
    return (a.position ?? 0) - (b.position ?? 0) || b.id - a.id;
  });
}
