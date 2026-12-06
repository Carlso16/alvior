import { getAnalytics } from "../db/client.js";
import { getStatuses, t } from "../i18n/index.js";
import { setAnalyticsFilter, store } from "../state/store.js";
import { esc, fmtMinutes, today } from "../utils/format.js";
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
      return `<span class="folder-ic" style="color:${esc(folder.color || "var(--mu)")}">${icons.folder}</span><span>${esc(folder.name)}</span>`;
    }
  } else if (scope.startsWith("project:")) {
    const id = Number(scope.slice(8));
    const proj = store.projects.find((p) => p.id === id);
    if (proj) {
      return `<i class="dot" style="background:${esc(proj.color)}"></i><span>${esc(proj.name)}</span>`;
    }
  }
  return `<span>${t("analytics.allProjects")}</span>`;
}

function renderScopeTreeMenu(currentScope) {
  const rootProjects = store.projects.filter((p) => !p.folder_id);

  const folderItems = store.folders
    .map((f) => {
      const children = store.projects.filter((p) => p.folder_id === f.id);
      const fVal = `folder:${f.id}`;
      const fSel = currentScope === fVal;
      return `
        <div class="tree-group">
          <button type="button" role="option" aria-selected="${fSel}" class="tree-opt tree-folder ${fSel ? "is-selected" : ""}" data-scope-opt="${fVal}">
            <span class="folder-ic" style="color:${esc(f.color || "var(--mu)")}">${icons.folder}</span>
            <span class="tree-label">${esc(f.name)}</span>
            <span class="tree-meta">${children.length}</span>
          </button>
          ${
            children.length > 0
              ? `<div class="tree-branch">
                  ${children
                    .map((p) => {
                      const pVal = `project:${p.id}`;
                      const pSel = currentScope === pVal;
                      return `
                        <button type="button" role="option" aria-selected="${pSel}" class="tree-opt ${pSel ? "is-selected" : ""}" data-scope-opt="${pVal}">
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
      const pSel = currentScope === pVal;
      return `
        <button type="button" role="option" aria-selected="${pSel}" class="tree-opt ${pSel ? "is-selected" : ""}" data-scope-opt="${pVal}">
          <i class="dot" style="background:${esc(p.color)}"></i>
          <span class="tree-label">${esc(p.name)}</span>
        </button>
      `;
    })
    .join("");

  const allSel = currentScope === "all";
  return `
    <button type="button" role="option" aria-selected="${allSel}" class="tree-opt ${allSel ? "is-selected" : ""}" data-scope-opt="all">
      <span class="tree-label">${t("analytics.allProjects")}</span>
    </button>
    ${folderItems || rootItems ? `<div class="tree-sep"></div>` : ""}
    ${folderItems}
    ${rootItems}
  `;
}

function renderBars(rows, { emptyText, defaultColor = "var(--ac)" } = {}) {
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
  const order = [2, 1, 3]; // En curso -> Pendiente -> Hecha
  const map = new Map(byStatus.map((r) => [Number(r.status), Number(r.count)]));
  const counts = order.map((s) => map.get(s) || 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const colorByStatus = { 1: "var(--warn)", 2: "var(--ac)", 3: "var(--ok)" };
  const statuses = getStatuses();

  if (total === 0) {
    return `<p class="m" style="margin:6px 0">${t("analytics.emptyStatus")}</p>`;
  }

  return `
    <div class="seg-bar" aria-label="${t("analytics.statusBarAria")}">
      ${order
        .map((status, i) => {
          const c = counts[i];
          return c > 0 ? `<div style="width:${(c / total) * 100}%;background:${colorByStatus[status]}"></div>` : "";
        })
        .join("")}
    </div>
    ${order
      .map((status, i) => {
        const label = statuses[status - 1];
        const c = counts[i];
        const pct = Math.round((c / total) * 100);
        return `
        <div class="bar-row">
          <span class="bar-label"><span class="sd s${status}"></span><span>${esc(label)}</span></span>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:${colorByStatus[status]}"></div>
          </div>
          <span class="bar-val">${c}</span>
        </div>
      `;
      })
      .join("")}
  `;
}

export function renderAnalyticsView(container) {
  const token = ++analyticsToken;
  const { scope, dateFrom, dateTo } = store.analyticsFilter;

  container.innerHTML = `
    <div class="page-head">
      <h1>${t("analytics.title")}</h1>
    </div>
    <div class="filter-bar">
      <div class="tree-select" id="an-scope-wrap">
        <button type="button" id="an-scope-trigger" class="tree-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="${t("analytics.scopeAria")}">
          <span class="tree-trigger-val">${resolveScopeTrigger(scope)}</span>
          <span class="tree-caret">${icons.chevron}</span>
        </button>
        <div id="an-scope-menu" class="tree-menu" role="listbox" hidden>
          ${renderScopeTreeMenu(scope)}
        </div>
      </div>
      <label class="date-field">
        <span class="m">${t("analytics.from")}</span>
        <input id="an-from" type="date" value="${esc(dateFrom)}" />
      </label>
      <label class="date-field">
        <span class="m">${t("analytics.to")}</span>
        <input id="an-to" type="date" value="${esc(dateTo)}" />
      </label>
      <div class="preset-group">
        <button type="button" data-preset="all">${t("analytics.presetAll")}</button>
        <button type="button" data-preset="7d">${t("analytics.preset7d")}</button>
        <button type="button" data-preset="30d">${t("analytics.preset30d")}</button>
        <button type="button" data-preset="month">${t("analytics.presetMonth")}</button>
      </div>
    </div>
    <div id="an-content"><p class="m">${t("common.loadingData")}</p></div>
  `;

  const wrap = container.querySelector("#an-scope-wrap");
  const trigger = container.querySelector("#an-scope-trigger");
  const menu = container.querySelector("#an-scope-menu");
  const options = [...menu.querySelectorAll("[data-scope-opt]")];

  const closeMenu = (restoreFocus = false) => {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", onOutsideClick);
    document.removeEventListener("keydown", onEsc);
    if (restoreFocus) trigger.focus();
  };

  const openMenu = () => {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    document.addEventListener("click", onOutsideClick);
    document.addEventListener("keydown", onEsc);
    const activeOpt = menu.querySelector('[aria-selected="true"]') || options[0];
    if (activeOpt) activeOpt.focus();
  };

  const onOutsideClick = (e) => {
    if (!wrap.contains(e.target)) closeMenu(false);
  };

  const onEsc = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu(true);
    }
  };

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.hidden) openMenu();
    else closeMenu(false);
  });

  trigger.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (menu.hidden) openMenu();
    }
  });

  menu.addEventListener("keydown", (e) => {
    if (!options.length) return;
    const idx = options.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      options[(idx + 1) % options.length].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      options[(idx - 1 + options.length) % options.length].focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      options[0].focus();
    } else if (e.key === "End") {
      e.preventDefault();
      options[options.length - 1].focus();
    }
  });

  options.forEach((btn) => {
    btn.addEventListener("click", () => {
      closeMenu(true);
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

  if (dateFrom && dateTo && dateFrom > dateTo) {
    const content = container.querySelector("#an-content");
    if (content) {
      content.innerHTML = `<p class="m late">${esc(t("analytics.invalidRange", { from: dateFrom, to: dateTo }))}</p>`;
    }
    return;
  }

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
            <span class="kpi-label">${t("analytics.kpiTime")}</span>
            <span class="kpi-value">${fmtMinutes(totalMinutes)}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">${t("analytics.kpiOpen")}</span>
            <span class="kpi-value">${activeTasks}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">${t("analytics.kpiDone")}</span>
            <span class="kpi-value">${doneTasks}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">${t("analytics.kpiProgress")}</span>
            <span class="kpi-value">${donePct}%</span>
          </div>
        </div>

        <div class="stats-grid">
          <section class="stat-panel">
            <h2>${t("analytics.byProject")}</h2>
            ${renderBars(
              byProject.map((p) => ({ label: p.name, minutes: Number(p.minutes), color: p.color, dotColor: p.color })),
              { emptyText: t("analytics.emptyProjects") }
            )}
          </section>

          <section class="stat-panel">
            <h2>${t("analytics.byUser")}</h2>
            ${renderBars(
              byUser.map((u) => ({ label: u.name || t("common.unassigned"), minutes: Number(u.minutes) })),
              { emptyText: t("analytics.emptyUsers") }
            )}
          </section>

          <section class="stat-panel">
            <h2>${t("analytics.byStatus")}</h2>
            ${renderStatusBreakdown(byStatus)}
          </section>

          <section class="stat-panel">
            <h2>${t("analytics.topTasks")}</h2>
            ${renderBars(
              topTasks.map((tk) => ({
                label: tk.title,
                minutes: Number(tk.minutes),
                color: tk.project_color,
                dotColor: tk.project_color,
              })),
              { emptyText: t("analytics.emptyTasks") }
            )}
          </section>
        </div>
      `;
    })
    .catch((err) => {
      if (token !== analyticsToken) return;
      const content = container.querySelector("#an-content");
      if (content) content.innerHTML = `<p class="m late">${esc(t("analytics.loadError", { err: String(err) }))}</p>`;
    });
}
