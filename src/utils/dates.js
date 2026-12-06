const MS_PER_DAY = 86400000;

export function parseYmd(ymd) {
  if (typeof ymd !== "string") return null;
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const utc = Date.UTC(y, mo - 1, d);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return Math.floor(utc / MS_PER_DAY);
}

export function dayToYmd(dayNum) {
  const d = new Date(dayNum * MS_PER_DAY);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(ymd, delta) {
  const n = parseYmd(ymd);
  if (n == null) return ymd;
  return dayToYmd(n + delta);
}

export function diffDays(ymdA, ymdB) {
  const a = parseYmd(ymdA);
  const b = parseYmd(ymdB);
  if (a == null || b == null) return 0;
  return b - a;
}

// 0 = Monday .. 6 = Sunday
export function dayOfWeekMon0(ymd) {
  const n = parseYmd(ymd);
  if (n == null) return 0;
  const dowSun0 = new Date(n * MS_PER_DAY).getUTCDay();
  return (dowSun0 + 6) % 7;
}

export function getWeekRange(baseYmd, weekOffset = 0) {
  const baseDay = parseYmd(baseYmd);
  const dow = dayOfWeekMon0(baseYmd);
  const mondayDay = baseDay - dow + weekOffset * 7;
  const days = [];
  for (let i = 0; i < 7; i++) {
    days.push(dayToYmd(mondayDay + i));
  }
  return {
    start: days[0],
    end: days[6],
    days,
  };
}

function toUtcDate(ymd) {
  const n = parseYmd(ymd);
  return new Date((n ?? 0) * MS_PER_DAY);
}

export function fmtShortDate(ymd, lang = "es") {
  const locale = lang === "en" ? "en-US" : "es-ES";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(toUtcDate(ymd));
}

export function fmtMonthShort(ymd, lang = "es") {
  const locale = lang === "en" ? "en-US" : "es-ES";
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  }).format(toUtcDate(ymd));
}

export function fmtWeekdayShort(ymd, lang = "es") {
  const locale = lang === "en" ? "en-US" : "es-ES";
  const raw = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  }).format(toUtcDate(ymd));
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/\.$/, "");
}

export function fmtWeekRange(startYmd, endYmd, lang = "es") {
  const endYear = endYmd.slice(0, 4);
  const startYear = startYmd.slice(0, 4);
  const s = fmtShortDate(startYmd, lang);
  const e = fmtShortDate(endYmd, lang);
  return startYear !== endYear ? `${s} ${startYear} – ${e} ${endYear}` : `${s} – ${e} ${endYear}`;
}

export function computeGanttBar(task, winStartDay, winTotalDays, todayYmd) {
  const dueDay = parseYmd(task.due_date);
  if (dueDay == null) return null;

  const createdYmd = typeof task.created_at === "string" ? task.created_at.slice(0, 10) : null;
  const rawStartYmd = task.start_date || createdYmd || task.due_date;
  let startDay = parseYmd(rawStartYmd);
  if (startDay == null || startDay > dueDay) {
    startDay = dueDay;
  }

  const winEndDay = winStartDay + winTotalDays - 1;
  const todayDay = parseYmd(todayYmd);
  const isOverdue = todayDay != null && dueDay < todayDay;
  const durationDays = Math.max(1, dueDay - startDay + 1);
  const startYmd = dayToYmd(startDay);

  if (dueDay < winStartDay) {
    return {
      visible: false,
      side: "before",
      isOverdue,
      startYmd,
      dueYmd: task.due_date,
      durationDays,
      targetDay: dueDay,
    };
  }
  if (startDay > winEndDay) {
    return {
      visible: false,
      side: "after",
      isOverdue,
      startYmd,
      dueYmd: task.due_date,
      durationDays,
      targetDay: startDay,
    };
  }

  const clampedStart = Math.max(startDay, winStartDay);
  const clampedEnd = Math.min(dueDay, winEndDay);
  const leftPct = ((clampedStart - winStartDay) / winTotalDays) * 100;
  const rawWidthPct = ((clampedEnd - clampedStart + 1) / winTotalDays) * 100;
  const minPct = Math.max(1.8, 100 / winTotalDays);

  return {
    visible: true,
    side: "inside",
    leftPct,
    widthPct: Math.min(100 - leftPct, Math.max(rawWidthPct, minPct)),
    clippedLeft: startDay < winStartDay,
    clippedRight: dueDay > winEndDay,
    isOverdue,
    startYmd,
    dueYmd: task.due_date,
    durationDays,
    targetDay: startDay,
  };
}
