import { getAnalytics } from "../db/client.js";
import { setAnalyticsFilter, store } from "../state/store.js";
import { esc, fmtMinutes, STATUSES, today } from "../utils/format.js";

let analyticsToken = 0;

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function firstOfMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

function renderBars(rows, { emptyText = "Sin datos en este periodo", defaultColor = "var(--ac)" } = {}) {
  if (!rows.length || rows.every((r) => !r.minutes)) {
    return `<p class="m" style="margin:6px 0">${esc(emptyText)}</p>`;
  }
  const max = Math.max(1, ...rows.map((r) => r.minutes || 0));
  return rows
    .map((r) => {
      const pct = Math.round(((r.minutes || 0) / max) * 100);
      const color = r.color || defaultColor;
      return `
        <div class="bar-row">
          <span class="bar-label" title="${esc(r.label)}">
            ${r.dotColor ? `<i class="dot" style="background:${esc(r.dotColor)}"></i>` : ""}
            <span>${esc(r.label)}</span>
          </span>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:${esc(color)}"></div>
          </div>
          <span class="bar-val">${fmtMinutes(r.minutes || 0)}</span>
        </div>
      `;
    })
    .join("");
}

function renderStatusBreakdown(byStatus) {
  const map = new Map(byStatus.map((r) => [Number(r.status), Number(r.count)]));
  const counts = [1, 2, 3].map((s) => map.get(s) || 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const colors = ["var(--warn)", "var(--ac)", "var(--ok)"];

  if (total === 0) {
    return `<p class="m" style="margin:6px 0">Sin tareas en esta selección</p>`;
  }

  return `
    <div class="seg-bar" aria-label="Distribución de tareas por estado">
      ${counts
        .map((c, i) => (c > 0 ? `<div style="width:${(c / total) * 100}%;background:${colors[i]}"></div>` : ""))
        .join("")}
    </div>
    ${STATUSES.map((label, i) => {
      const c = counts[i];
      const pct = Math.round((c / total) * 100);
      return `
        <div class="bar-row">
          <span class="bar-label"><span class="sd s${i + 1}"></span><span>${label}</span></span>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:${colors[i]}"></div>
          </div>
          <span class="bar-val">${c}</span>
        </div>
      `;
    }).join("")}
  `;
}

export function renderAnalyticsView(container) {
  const token = ++analyticsToken;
  const { projectId, dateFrom, dateTo } = store.analyticsFilter;

  container.innerHTML = `
    <div class="page-head">
      <h2>Análisis</h2>
    </div>
    <div class="filter-bar">
      <select id="an-project" aria-label="Filtrar por proyecto">
        <option value="all" ${projectId === "all" ? "selected" : ""}>Todos los proyectos</option>
        ${store.projects
          .map((p) => `<option value="${p.id}" ${String(projectId) === String(p.id) ? "selected" : ""}>${esc(p.name)}</option>`)
          .join("")}
      </select>
      <label class="date-field">
        <span class="m">Desde</span>
        <input id="an-from" type="date" value="${esc(dateFrom)}" />
      </label>
      <label class="date-field">
        <span class="m">Hasta</span>
        <input id="an-to" type="date" value="${esc(dateTo)}" />
      </label>
      <div class="preset-group">
        <button type="button" data-preset="all">Todo</button>
        <button type="button" data-preset="7d">7 días</button>
        <button type="button" data-preset="30d">30 días</button>
        <button type="button" data-preset="month">Este mes</button>
      </div>
    </div>
    <div id="an-content"><p class="m">Cargando datos…</p></div>
  `;

  container.querySelector("#an-project").addEventListener("change", (e) => {
    setAnalyticsFilter({ projectId: e.target.value });
  });
  container.querySelector("#an-from").addEventListener("change", (e) => {
    setAnalyticsFilter({ dateFrom: e.target.value });
  });
  container.querySelector("#an-to").addEventListener("change", (e) => {
    setAnalyticsFilter({ dateTo: e.target.value });
  });

  container.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.preset;
      if (p === "all") setAnalyticsFilter({ dateFrom: "", dateTo: "" });
      else if (p === "7d") setAnalyticsFilter({ dateFrom: daysAgo(6), dateTo: today() });
      else if (p === "30d") setAnalyticsFilter({ dateFrom: daysAgo(29), dateTo: today() });
      else if (p === "month") setAnalyticsFilter({ dateFrom: firstOfMonth(), dateTo: today() });
    });
  });

  getAnalytics({ projectId, dateFrom, dateTo })
    .then(({ byProject, byUser, byStatus, topTasks }) => {
      if (token !== analyticsToken) return;
      const content = container.querySelector("#an-content");
      if (!content) return;

      const totalMinutes = byProject.reduce((sum, r) => sum + Number(r.minutes || 0), 0);
      const statusMap = new Map(byStatus.map((r) => [Number(r.status), Number(r.count)]));
      const doneTasks = statusMap.get(3) || 0;
      const activeTasks = (statusMap.get(1) || 0) + (statusMap.get(2) || 0);
      const totalTasks = doneTasks + activeTasks;
      const donePct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

      content.innerHTML = `
        <div class="kpi-strip">
          <div class="kpi">
            <span class="kpi-label">Tiempo registrado</span>
            <span class="kpi-value">${fmtMinutes(totalMinutes)}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">Tareas abiertas</span>
            <span class="kpi-value">${activeTasks}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">Completadas</span>
            <span class="kpi-value">${doneTasks}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">Avance</span>
            <span class="kpi-value">${donePct}%</span>
          </div>
        </div>

        <div class="stats-grid">
          <section class="stat-panel">
            <h3>Horas por proyecto</h3>
            ${renderBars(
              byProject.map((p) => ({ label: p.name, minutes: Number(p.minutes), color: p.color, dotColor: p.color })),
              { emptyText: "Sin tiempo registrado en los proyectos" }
            )}
          </section>

          <section class="stat-panel">
            <h3>Horas por persona</h3>
            ${renderBars(
              byUser.map((u) => ({ label: u.name, minutes: Number(u.minutes) })),
              { emptyText: "Sin tiempo registrado por persona" }
            )}
          </section>

          <section class="stat-panel">
            <h3>Tareas por estado</h3>
            ${renderStatusBreakdown(byStatus)}
          </section>

          <section class="stat-panel">
            <h3>Tareas con más tiempo</h3>
            ${renderBars(
              topTasks.map((t) => ({
                label: t.title,
                minutes: Number(t.minutes),
                color: t.project_color,
                dotColor: t.project_color,
              })),
              { emptyText: "Sin tareas con tiempo registrado" }
            )}
          </section>
        </div>
      `;
    })
    .catch((err) => {
      if (token !== analyticsToken) return;
      const content = container.querySelector("#an-content");
      if (content) content.innerHTML = `<p class="m late">Error cargando análisis: ${esc(String(err))}</p>`;
    });
}
