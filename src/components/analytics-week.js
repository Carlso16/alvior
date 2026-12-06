import { getLang, t } from "../i18n/index.js";
import { openTaskById, store } from "../state/store.js";
import { fmtShortDate, fmtWeekdayShort, fmtWeekRange, getWeekRange } from "../utils/dates.js";
import { esc, fmtMinutes, today } from "../utils/format.js";

export function aggregateWeekEntries(days, entries) {
  const byDate = new Map(days.map((d) => [d, []]));
  for (const entry of entries) {
    const list = byDate.get(entry.date);
    if (list) list.push(entry);
  }

  let weekTotal = 0;
  let activeDays = 0;
  let maxDayMinutes = 0;
  let busiestDate = null;

  const columns = days.map((date) => {
    const rawEntries = byDate.get(date) || [];
    const byTask = new Map();
    let dayMinutes = 0;

    for (const e of rawEntries) {
      const mins = Number(e.minutes || 0);
      dayMinutes += mins;
      let agg = byTask.get(e.task_id);
      if (!agg) {
        agg = {
          taskId: e.task_id,
          title: e.task_title,
          status: e.task_status,
          projectName: e.project_name,
          projectColor: e.project_color,
          minutes: 0,
          entriesCount: 0,
          notes: [],
          users: new Set(),
        };
        byTask.set(e.task_id, agg);
      }
      agg.minutes += mins;
      agg.entriesCount += 1;
      if (e.note && e.note.trim() && e.note.trim().toLowerCase() !== "timer") {
        agg.notes.push(e.note.trim());
      }
      if (e.user_name) agg.users.add(e.user_name);
    }

    const items = [...byTask.values()].sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title));
    weekTotal += dayMinutes;
    if (dayMinutes > 0) activeDays += 1;
    if (dayMinutes > maxDayMinutes) {
      maxDayMinutes = dayMinutes;
      busiestDate = date;
    }

    return { date, dayMinutes, items };
  });

  return {
    columns,
    weekTotal,
    activeDays,
    avgActiveDay: activeDays > 0 ? Math.round(weekTotal / activeDays) : 0,
    maxDayMinutes,
    busiestDate,
  };
}

export function renderWeeklyView(contentEl, entries) {
  const { weekOffset = 0 } = store.analyticsFilter;
  const todayYmd = today();
  const lang = getLang();
  const { start, end, days } = getWeekRange(todayYmd, weekOffset);
  const stats = aggregateWeekEntries(days, entries);

  const busiestLabel = stats.busiestDate
    ? `${fmtWeekdayShort(stats.busiestDate, lang)} (${fmtMinutes(stats.maxDayMinutes)})`
    : "—";

  const maxDay = Math.max(1, stats.maxDayMinutes);

  contentEl.innerHTML = `
    <div class="kpi-strip">
      <div class="kpi">
        <span class="kpi-label">${t("analytics.weekTotal")}</span>
        <span class="kpi-value">${fmtMinutes(stats.weekTotal)}</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">${t("analytics.weekActiveDays")}</span>
        <span class="kpi-value">${stats.activeDays}/7</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">${t("analytics.weekDailyAvg")}</span>
        <span class="kpi-value">${stats.activeDays ? fmtMinutes(stats.avgActiveDay) : "—"}</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">${t("analytics.weekBusiest")}</span>
        <span class="kpi-value kpi-value-sm">${esc(busiestLabel)}</span>
      </div>
    </div>

    <div class="week-grid" aria-label="${esc(fmtWeekRange(start, end, lang))}">
      ${stats.columns
        .map((col, idx) => {
          const isToday = col.date === todayYmd;
          const isWeekend = idx >= 5;
          const pct = col.dayMinutes > 0 ? Math.max(8, Math.round((col.dayMinutes / maxDay) * 100)) : 0;
          const dayNum = Number(col.date.slice(8, 10));
          const wd = fmtWeekdayShort(col.date, lang);

          return `
            <section class="week-col ${isToday ? "is-today" : ""} ${isWeekend ? "is-weekend" : ""} ${col.dayMinutes === 0 ? "is-empty" : ""}">
              <header class="week-col-head">
                <div class="week-day-title">
                  <span class="week-wd">${esc(wd)}</span>
                  <span class="week-day-num ${isToday ? "is-today" : ""}">${dayNum}</span>
                </div>
                <span class="week-day-total ${col.dayMinutes > 0 ? "has-time" : "m"}">${col.dayMinutes > 0 ? fmtMinutes(col.dayMinutes) : "—"}</span>
              </header>
              <div class="week-day-bar" aria-hidden="true">
                <div class="week-day-bar-fill" style="width:${pct}%"></div>
              </div>
              <div class="week-day-body">
                ${
                  col.items.length > 0
                    ? col.items
                        .map((item) => {
                          const noteText = item.notes[0] || "";
                          const metaTip = `${item.title} · ${item.projectName} · ${fmtMinutes(item.minutes)}${noteText ? ` · ${noteText}` : ""}`;
                          return `
                            <button type="button" class="week-task-card ${store.selectedTaskId === item.taskId ? "is-selected" : ""}" data-open-task="${item.taskId}" style="--wt-c:${esc(item.projectColor)}" title="${esc(metaTip)}">
                              <div class="week-task-top">
                                <span class="week-task-proj">
                                  <i class="dot" style="background:${esc(item.projectColor)}"></i>
                                  <span>${esc(item.projectName)}</span>
                                </span>
                                <span class="week-task-dur">${fmtMinutes(item.minutes)}</span>
                              </div>
                              <div class="week-task-title">${esc(item.title)}</div>
                              ${noteText ? `<div class="week-task-note">${esc(noteText)}</div>` : ""}
                            </button>
                          `;
                        })
                        .join("")
                    : `<div class="week-day-empty" title="${esc(fmtShortDate(col.date, lang))}">${t("analytics.weekNoTime")}</div>`
                }
              </div>
            </section>
          `;
        })
        .join("")}
    </div>
  `;

  contentEl.querySelectorAll("[data-open-task]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openTaskById(Number(btn.dataset.openTask));
    });
  });
}
