import { getLang, getStatuses, t } from "../i18n/index.js";
import { openTaskById, setAnalyticsFilter, store } from "../state/store.js";
import {
  computeGanttBar,
  dayOfWeekMon0,
  dayToYmd,
  fmtMonthShort,
  fmtShortDate,
  fmtWeekdayShort,
  parseYmd,
} from "../utils/dates.js";
import { esc, fmtMinutes, today } from "../utils/format.js";
import { icons, priorityIcon } from "../utils/icons.js";

const ZOOM_CONFIG = {
  "2w": { days: 14, leadPast: 3, step: 7 },
  month: { days: 30, leadPast: 5, step: 14 },
  quarter: { days: 90, leadPast: 14, step: 30 },
};

let unscheduledExpanded = false;
const collapsedGanttGroups = new Set();

export function getGanttStep(zoom) {
  return (ZOOM_CONFIG[zoom] || ZOOM_CONFIG.month).step;
}

function renderTimelineHeader(winStartDay, totalDays, zoom, todayDay, lang) {
  const cells = [];
  const bgBands = [];

  if (zoom === "quarter") {
    // Agrupar por meses en la cabecera y rejilla semanal de fondo
    let cursor = winStartDay;
    const endDay = winStartDay + totalDays - 1;
    while (cursor <= endDay) {
      const ymd = dayToYmd(cursor);
      const monthPrefix = ymd.slice(0, 7);
      let spanEnd = cursor;
      while (spanEnd < endDay && dayToYmd(spanEnd + 1).slice(0, 7) === monthPrefix) {
        spanEnd++;
      }
      const spanDays = spanEnd - cursor + 1;
      const pct = (spanDays / totalDays) * 100;
      const label = `${fmtMonthShort(ymd, lang)} ${ymd.slice(0, 4)}`;
      cells.push(`<span class="gantt-hcell is-month" style="width:${pct}%">${esc(label)}</span>`);
      cursor = spanEnd + 1;
    }

    for (let i = 0; i < totalDays; i++) {
      const d = winStartDay + i;
      const ymd = dayToYmd(d);
      if (dayOfWeekMon0(ymd) === 0) {
        const leftPct = (i / totalDays) * 100;
        bgBands.push(`<span class="gantt-gridline" style="left:${leftPct}%"></span>`);
      }
    }
  } else {
    const colPct = 100 / totalDays;
    let prevMonth = "";
    for (let i = 0; i < totalDays; i++) {
      const d = winStartDay + i;
      const ymd = dayToYmd(d);
      const dow = dayOfWeekMon0(ymd);
      const isWeekend = dow >= 5;
      const isToday = d === todayDay;
      const dayNum = Number(ymd.slice(8, 10));
      const monthKey = ymd.slice(0, 7);
      const showMonth = monthKey !== prevMonth;
      prevMonth = monthKey;

      const labelHtml =
        zoom === "2w"
          ? `<span class="gantt-wd">${esc(fmtWeekdayShort(ymd, lang).slice(0, 2))}</span><b>${dayNum}</b>`
          : showMonth
            ? `<span class="gantt-mo">${esc(fmtMonthShort(ymd, lang))}</span><b>${dayNum}</b>`
            : i % 2 === 0 || isToday
              ? `<b>${dayNum}</b>`
              : "";

      cells.push(
        `<span class="gantt-hcell ${isWeekend ? "is-weekend" : ""} ${isToday ? "is-today" : ""}" style="width:${colPct}%">${labelHtml}</span>`
      );
      if (isWeekend) {
        bgBands.push(`<span class="gantt-wknd" style="left:${i * colPct}%;width:${colPct}%"></span>`);
      }
      if (dow === 0 && i > 0) {
        bgBands.push(`<span class="gantt-gridline" style="left:${i * colPct}%"></span>`);
      }
    }
  }

  let todayLineHtml = "";
  let todayBadgeHtml = "";
  if (todayDay >= winStartDay && todayDay < winStartDay + totalDays) {
    const todayPct = ((todayDay - winStartDay + 0.5) / totalDays) * 100;
    todayLineHtml = `<span class="gantt-today-line" style="left:${todayPct}%"></span>`;
    todayBadgeHtml = `<span class="gantt-today-badge" style="left:${todayPct}%">${t("due.today")}</span>`;
  }

  return {
    headerHtml: `<div class="gantt-hcells">${cells.join("")}${todayBadgeHtml}</div>`,
    backdropHtml: `${bgBands.join("")}${todayLineHtml}`,
  };
}

function renderGanttRow(task, winStartDay, totalDays, todayYmd, backdropHtml, lang) {
  const bar = computeGanttBar(task, winStartDay, totalDays, todayYmd);
  const selected = store.selectedTaskId === task.id;
  const dueText = fmtShortDate(task.due_date, lang);
  const startText = fmtShortDate(bar.startYmd, lang);
  const tipParts = [
    `${task.title} (${task.project_name})`,
    `${startText} → ${dueText} (${bar.durationDays}d)`,
  ];
  if (task.total_minutes) tipParts.push(fmtMinutes(task.total_minutes));
  const tooltip = tipParts.join(" · ");

  let barHtml = "";
  if (bar.visible) {
    const cls = [
      "gantt-bar",
      bar.clippedLeft ? "is-clip-l" : "",
      bar.clippedRight ? "is-clip-r" : "",
      bar.isOverdue ? "is-overdue" : "",
      task.status === 2 ? "is-active" : "is-pending",
    ]
      .filter(Boolean)
      .join(" ");
    barHtml = `
      <button type="button" class="${cls}" data-open-task="${task.id}" style="left:${bar.leftPct.toFixed(3)}%;width:${bar.widthPct.toFixed(3)}%;--bar-c:${esc(task.project_color)}" title="${esc(tooltip)}">
        <span class="gantt-bar-label">${esc(task.title)}</span>
      </button>
    `;
  } else {
    const dirCls = bar.side === "before" ? "is-left" : "is-right";
    const arrow = bar.side === "before" ? `← ${dueText}` : `${startText} →`;
    barHtml = `
      <button type="button" class="gantt-jump ${dirCls} ${bar.isOverdue ? "is-overdue" : ""}" data-gantt-jump="${bar.targetDay}" title="${esc(t("analytics.ganttJumpTo", { date: dueText }))}">
        ${esc(arrow)}
      </button>
    `;
  }

  return `
    <div class="gantt-row ${selected ? "is-selected" : ""}">
      <button type="button" class="gantt-task-cell" data-open-task="${task.id}" title="${esc(tooltip)}">
        <i class="dot" style="background:${esc(task.project_color)}"></i>
        <span class="gantt-task-title">${esc(task.title)}</span>
        ${priorityIcon(task.priority)}
        <span class="gantt-task-due ${bar.isOverdue ? "late" : "m"}">${esc(dueText)}</span>
      </button>
      <div class="gantt-track">
        <div class="gantt-track-bg" aria-hidden="true">${backdropHtml}</div>
        ${barHtml}
      </div>
    </div>
  `;
}

function renderGanttGroup(status, label, tasks, winStartDay, totalDays, todayYmd, backdropHtml, lang) {
  const collapsed = collapsedGanttGroups.has(status);
  return `
    <div class="gantt-group">
      <button type="button" class="gantt-group-head ${collapsed ? "is-collapsed" : ""}" data-gantt-group="${status}" aria-expanded="${!collapsed}">
        <span class="gh-chev" aria-hidden="true">${icons.chevron}</span>
        <span class="sd s${status}"></span>
        <span>${esc(label)} (${tasks.length})</span>
      </button>
      ${
        collapsed
          ? ""
          : tasks.length > 0
            ? tasks
                .map((task) => renderGanttRow(task, winStartDay, totalDays, todayYmd, backdropHtml, lang))
                .join("")
            : `<div class="gantt-group-empty">${esc(t("analytics.ganttGroupEmpty"))}</div>`
      }
    </div>
  `;
}

export function renderGanttView(contentEl, tasks) {
  const { ganttZoom = "month", ganttOffsetDays = 0 } = store.analyticsFilter;
  const cfg = ZOOM_CONFIG[ganttZoom] || ZOOM_CONFIG.month;
  const todayYmd = today();
  const todayDay = parseYmd(todayYmd);
  const winStartDay = todayDay - cfg.leadPast + ganttOffsetDays;
  const lang = getLang();
  const statuses = getStatuses();

  const scheduled = tasks.filter((item) => Boolean(item.due_date));
  const unscheduled = tasks.filter((item) => !item.due_date);

  const inProgress = scheduled.filter((item) => item.status === 2);
  const pending = scheduled.filter((item) => item.status === 1);

  const { headerHtml, backdropHtml } = renderTimelineHeader(
    winStartDay,
    cfg.days,
    ganttZoom,
    todayDay,
    lang
  );

  const winStartYmd = dayToYmd(winStartDay);
  const winEndYmd = dayToYmd(winStartDay + cfg.days - 1);

  const chartHtml =
    scheduled.length === 0
      ? `<div class="gantt-empty-card">
          <p class="m" style="margin:0">${esc(t("analytics.ganttEmpty"))}</p>
        </div>`
      : `<div class="gantt-card">
          <div class="gantt-head-row">
            <div class="gantt-head-left">
              <span>${t("analytics.ganttTaskCol")}</span>
              <span class="m">${esc(fmtShortDate(winStartYmd, lang))} – ${esc(fmtShortDate(winEndYmd, lang))}</span>
            </div>
            <div class="gantt-head-right">${headerHtml}</div>
          </div>
          <div class="gantt-body">
            ${renderGanttGroup(2, statuses[1], inProgress, winStartDay, cfg.days, todayYmd, backdropHtml, lang)}
            ${renderGanttGroup(1, statuses[0], pending, winStartDay, cfg.days, todayYmd, backdropHtml, lang)}
          </div>
        </div>`;

  const unscheduledHtml =
    unscheduled.length > 0
      ? `<div class="gantt-unsched">
          <button type="button" id="gantt-unsched-toggle" class="gh gh-toggle ${unscheduledExpanded ? "" : "is-collapsed"}" aria-expanded="${unscheduledExpanded}">
            <span class="gh-chev" aria-hidden="true">${icons.chevron}</span>
            <span>${esc(t("analytics.ganttUnscheduled", { n: unscheduled.length }))}</span>
          </button>
          ${
            unscheduledExpanded
              ? `<div class="gantt-unsched-list">
                  ${unscheduled
                    .map(
                      (item) => `
                      <button type="button" class="gantt-unsched-row ${store.selectedTaskId === item.id ? "is-selected" : ""}" data-open-task="${item.id}">
                        <span class="sd s${item.status}"></span>
                        <i class="dot" style="background:${esc(item.project_color)}"></i>
                        <span class="gantt-unsched-title">${esc(item.title)}</span>
                        <span class="m">${esc(item.project_name)}</span>
                        ${priorityIcon(item.priority)}
                        <span class="gantt-unsched-cta">${t("analytics.ganttAssignDate")}</span>
                      </button>
                    `
                    )
                    .join("")}
                </div>`
              : ""
          }
        </div>`
      : "";

  contentEl.innerHTML = `${chartHtml}${unscheduledHtml}`;

  contentEl.querySelectorAll("[data-open-task]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openTaskById(Number(btn.dataset.openTask));
    });
  });

  contentEl.querySelectorAll("[data-gantt-jump]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const targetDay = Number(btn.dataset.ganttJump);
      const nextOffset = targetDay - todayDay;
      setAnalyticsFilter({ ganttOffsetDays: nextOffset });
    });
  });

  contentEl.querySelectorAll("[data-gantt-group]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const status = Number(btn.dataset.ganttGroup);
      if (collapsedGanttGroups.has(status)) collapsedGanttGroups.delete(status);
      else collapsedGanttGroups.add(status);
      renderGanttView(contentEl, tasks);
    });
  });

  const unschedToggle = contentEl.querySelector("#gantt-unsched-toggle");
  if (unschedToggle) {
    unschedToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      unscheduledExpanded = !unscheduledExpanded;
      renderGanttView(contentEl, tasks);
    });
  }
}
