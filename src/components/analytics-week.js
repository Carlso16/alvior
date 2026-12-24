import { getLang, t } from "../i18n/index.js";
import { editTimeEntry, openTaskById, removeTimeEntry, store } from "../state/store.js";
import { fmtShortDate, fmtWeekdayShort, fmtWeekRange, getWeekRange } from "../utils/dates.js";
import { esc, fmtMinutes, today } from "../utils/format.js";
import { icons } from "../utils/icons.js";
import { calcEffectiveMinutes, calcEfficiencyPct } from "../utils/time-efficiency.js";
import { openConfirmModal, openTimeEntryModal } from "./modals.js";

let suppressNextClick = false;

function normalizeNote(note) {
  const trimmed = (note || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "timer") return "";
  return trimmed;
}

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
    let dayMinutes = 0;
    const items = [];

    for (const e of rawEntries) {
      const rawMins = Number(e.minutes || 0);
      const wastedMins = Number(e.wasted_minutes || 0);
      const effMins = calcEffectiveMinutes(rawMins, wastedMins);
      const efficiencyPct = calcEfficiencyPct(rawMins, wastedMins);
      dayMinutes += effMins;
      items.push({
        id: e.id,
        date,
        taskId: e.task_id,
        title: e.task_title,
        status: e.task_status,
        projectName: e.project_name,
        projectColor: e.project_color,
        minutes: rawMins,
        wastedMinutes: wastedMins,
        effectiveMinutes: effMins,
        efficiencyPct,
        note: normalizeNote(e.note),
        userName: e.user_name || "",
      });
    }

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
            <section class="week-col ${isToday ? "is-today" : ""} ${isWeekend ? "is-weekend" : ""} ${col.dayMinutes === 0 ? "is-empty" : ""}" data-week-date="${col.date}">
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
                          const noteText = item.note;
                          const effText = fmtMinutes(item.effectiveMinutes);
                          const breakdownTip =
                            item.wastedMinutes > 0
                              ? t("drawer.timeBreakdown", {
                                  effective: effText,
                                  total: fmtMinutes(item.minutes),
                                  wasted: fmtMinutes(item.wastedMinutes),
                                  pct: item.efficiencyPct,
                                })
                              : effText;
                          const metaTip = `${item.title} · ${item.projectName} · ${breakdownTip}${noteText ? ` · ${noteText}` : ""}`;
                          return `
                            <article class="week-task-card ${store.selectedTaskId === item.taskId ? "is-selected" : ""}" role="button" tabindex="0" data-open-task="${item.taskId}" data-entry-id="${item.id}" style="--wt-c:${esc(item.projectColor)}" title="${esc(metaTip)}">
                              <div class="week-task-top">
                                <span class="week-task-proj">
                                  <i class="dot" style="background:${esc(item.projectColor)}"></i>
                                  <span>${esc(item.projectName)}</span>
                                </span>
                                <span class="week-task-dur-wrap">
                                  ${
                                    item.wastedMinutes > 0
                                      ? `<span class="week-task-eff ${item.effectiveMinutes === 0 ? "is-zero" : ""}">${item.efficiencyPct}%</span>`
                                      : ""
                                  }
                                  <span class="week-task-dur">${effText}</span>
                                </span>
                              </div>
                              <div class="week-card-acts">
                                <button type="button" class="week-card-act" data-edit-entry="${item.id}" title="${t("analytics.weekEditLog")}" aria-label="${t("analytics.weekEditLog")}">${icons.edit}</button>
                                <button type="button" class="week-card-act is-del" data-del-entry="${item.id}" title="${t("analytics.weekDeleteLog")}" aria-label="${t("analytics.weekDeleteLog")}">${icons.trash}</button>
                              </div>
                              <div class="week-task-title">${esc(item.title)}</div>
                              ${noteText ? `<div class="week-task-note">${esc(noteText)}</div>` : ""}
                            </article>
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

  const entryById = new Map();
  for (const col of stats.columns) {
    for (const item of col.items) entryById.set(item.id, item);
  }

  contentEl.querySelectorAll("[data-open-task]").forEach((card) => {
    const entryId = Number(card.dataset.entryId);
    const item = entryById.get(entryId);

    card.addEventListener("click", (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.stopPropagation();
        return;
      }
      if (e.target instanceof Element && e.target.closest(".week-card-acts")) return;
      e.stopPropagation();
      openTaskById(Number(card.dataset.openTask));
    });
    card.addEventListener("keydown", (e) => {
      if (e.target !== card) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openTaskById(Number(card.dataset.openTask));
      }
    });

    if (!item) return;

    card.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (e.target instanceof Element && e.target.closest(".week-card-acts, button")) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;
      let targetCol = null;
      let targetDate = null;

      const setTargetCol = (nextCol) => {
        if (targetCol === nextCol) return;
        if (targetCol) targetCol.classList.remove("drop-target");
        targetCol = nextCol;
        if (targetCol) {
          targetCol.classList.add("drop-target");
          targetDate = targetCol.dataset.weekDate || null;
        } else {
          targetDate = null;
        }
      };

      const onMove = (ev) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
          dragging = true;
          card.classList.add("is-dragging");
          document.body.classList.add("is-week-dragging");
          ghost = document.createElement("div");
          ghost.className = "drag-ghost week-drag-ghost";
          ghost.innerHTML = `
            <i class="dot" style="background:${esc(item.projectColor)}"></i>
            <span class="week-drag-ghost-title">${esc(item.title)}</span>
            <span class="week-task-dur">${fmtMinutes(item.effectiveMinutes)}</span>
          `;
          document.body.appendChild(ghost);
        }

        ghost.style.transform = `translate3d(${ev.clientX + 12}px, ${ev.clientY + 12}px, 0)`;

        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        const colEl = under instanceof Element ? under.closest(".week-col[data-week-date]") : null;
        if (colEl && colEl.dataset.weekDate && colEl.dataset.weekDate !== item.date) {
          setTargetCol(colEl);
        } else {
          setTargetCol(null);
        }
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKeyDown, true);
        card.classList.remove("is-dragging");
        document.body.classList.remove("is-week-dragging");
        setTargetCol(null);
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
      };

      const onCancel = () => {
        const wasDragging = dragging;
        cleanup();
        if (wasDragging) {
          suppressNextClick = true;
          window.setTimeout(() => {
            suppressNextClick = false;
          }, 0);
        }
      };

      const onKeyDown = (ev) => {
        if (ev.key === "Escape" && dragging) {
          ev.preventDefault();
          ev.stopPropagation();
          onCancel();
        }
      };

      const onUp = async () => {
        const wasDragging = dragging;
        const nextDate = targetDate;
        cleanup();
        if (wasDragging) {
          suppressNextClick = true;
          window.setTimeout(() => {
            suppressNextClick = false;
          }, 0);
          if (nextDate && nextDate !== item.date) {
            await editTimeEntry(item.id, { date: nextDate });
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKeyDown, true);
    });
  });

  contentEl.querySelectorAll("[data-edit-entry]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = entryById.get(Number(btn.dataset.editEntry));
      if (!item) return;
      openTimeEntryModal({
        taskTitle: item.title,
        projectName: item.projectName,
        projectColor: item.projectColor,
        initialMinutes: item.minutes,
        initialWastedMinutes: item.wastedMinutes,
        initialDate: item.date,
        initialNote: item.note,
        onSave: (patch) => editTimeEntry(item.id, patch),
      });
    });
  });

  contentEl.querySelectorAll("[data-del-entry]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = entryById.get(Number(btn.dataset.delEntry));
      if (!item) return;
      const duration = fmtMinutes(item.effectiveMinutes);
      const message = item.note
        ? t("analytics.weekDeleteLogMsgNote", { title: item.title, duration, note: item.note })
        : t("analytics.weekDeleteLogMsg", { title: item.title, duration });
      openConfirmModal({
        title: t("analytics.weekDeleteLogTitle"),
        message,
        onConfirm: () => removeTimeEntry(item.id),
      });
    });
  });
}
