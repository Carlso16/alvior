import { getAnalytics } from "../db/client.js";
import { setAnalyticsFilter, store } from "../state/store.js";
import { esc, fmtMinutes, STATUSES, today } from "../utils/format.js";
import { icons } from "../utils/icons.js";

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

function resolveScopeTrigger(scope) {
  if (scope.startsWith("folder:")) {
    const id = Number(scope.slice(7));
    const folder = store.folders.find((f) => f.id === id);
    if (folder) {
      return `<span class="folder-ic" style="color:${esc(folder.color || "#64748b")}">${icons.folder}</span><span>${esc(folder.name)}</span>`;
    }
  } else if (scope.startsWith("project:")) {
    const id = Number(scope.slice(8));
    const proj = store.projects.find((p) => p.id === id);
    if (proj) {
      return `<i class="dot" style="background:${esc(proj.color)}"></i><span>${esc(proj.name)}</span>`;
    }
  }
  return `<span>Todos los proyectos</span>`;
}

function renderScopeTreeMenu(currentScope) {
  const rootProjects = store.projects.filter((p) => !p.folder_id);

  const folderItems = store.folders
    .map((f) => {
      const children = store.projects.filter((p) => p.folder_id === f.id);
      const fVal = `folder:${f.id}`;
      return `
        <div class="tree-group">
          <button type="button" class="tree-opt tree-folder ${currentScope === fVal ? "is-selected" : ""}" data-scope-opt="${fVal}">
            <span class="folder-ic" style="color:${esc(f.color || "#64748b")}">${icons.folder}</span>
            <span class="tree-label">${esc(f.name)}</span>
            <span class="tree-meta">${children.length}</span>
          </button>
          ${
            children.length > 0
              ? `<div class="tree-branch">
                  ${children
                    .map((p) => {
                      const pVal = `project:${p.id}`;
                      return `
                        <button type="button" class="tree-opt ${currentScope === pVal ? "is-selected" : ""}" data-scope-opt="${pVal}">
                          <i class="dot" style="background:${esc(p.color)}"></i>
                          <span class="tree-label">${esc(p.name)}</span>
                        </button>
                      `;
                    })
                    .join("")}
                </div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  const rootItems = rootProjects
    .map((p) => {
      const pVal = `project:${p.id}`;
      return `
        <button type="button" class="tree-opt ${currentScope === pVal ? "is-selected" : ""}" data-scope-opt="${pVal}">
          <i class="dot" style="background:${esc(p.color)}"></i>
          <span class="tree-label">${esc(p.name)}</span>
        </button>
      `;
    })
    .join("");

  return `
    <button type="button" class="tree-opt ${currentScope === "all" ? "is-selected" : ""}" data-scope-opt="all">
      <span class="tree-label">Todos los proyectos</span>
    </button>
    ${folderItems || rootItems ? `<div class="tree-sep"></div>` : ""}
    ${folderItems}
    ${rootItems}
  `;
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
  const { scope, dateFrom, dateTo } = store.analyticsFilter;

  container.innerHTML = `
    <div class="page-head">
      <h2>Análisis</h2>
    </div>
    <div class="filter-bar">
      <div class="tree-select" id="an-scope-wrap">
        <button type="button" id="an-scope-trigger" class="tree-trigger" aria-haspopup="listbox" aria-expanded="false">
          <span class="tree-trigger-val">${resolveScopeTrigger(scope)}</span>
          <span class="tree-caret">${icons.chevron}</span>
        </button>
        <div id="an-scope-menu" class="tree-menu" role="listbox" hidden>
          ${renderScopeTreeMenu(scope)}
        </div>
      </div>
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

  const wrap = container.querySelector("#an-scope-wrap");
  const trigger = container.querySelector("#an-scope-trigger");
  const menu = container.querySelector("#an-scope-menu");

  const closeMenu = () => {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", onOutsideClick);
    document.removeEventListener("keydown", onEsc);
  };

  const onOutsideClick = (e) => {
    if (!wrap.contains(e.target)) closeMenu();
  };

  const onEsc = (e) => {
    if (e.key === "Escape") closeMenu();
  };

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const opening = menu.hidden;
    menu.hidden = !opening;
    trigger.setAttribute("aria-expanded", String(opening));
    if (opening) {
      document.addEventListener("click", onOutsideClick);
      document.addEventListener("keydown", onEsc);
    } else {
      closeMenu();
    }
  });

  menu.querySelectorAll("[data-scope-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeMenu();
      setAnalyticsFilter({ scope: btn.dataset.scopeOpt });
    });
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

  getAnalytics({ scope, dateFrom, dateTo })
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
