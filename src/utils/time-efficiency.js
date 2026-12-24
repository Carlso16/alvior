import { fmtMinutes } from "./format.js";

export function calcEffectiveMinutes(totalMinutes, wastedMinutes = 0) {
  const total = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const wasted = Math.max(0, Math.min(total, Math.round(Number(wastedMinutes) || 0)));
  return Math.max(0, total - wasted);
}

export function calcEfficiencyPct(totalMinutes, wastedMinutes = 0) {
  const total = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (total === 0) return 100;
  const effective = calcEffectiveMinutes(total, wastedMinutes);
  return Math.round((effective / total) * 100);
}

export function calcWastedFromPct(totalMinutes, pct) {
  const total = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const clampedPct = Math.max(0, Math.min(100, Number(pct) || 0));
  if (total === 0) return 0;
  const effective = Math.round((total * clampedPct) / 100);
  return Math.max(0, Math.min(total, total - effective));
}

export function bindTimeEfficiencyControls({
  hoursInput,
  minsInput,
  wastedInput,
  pctInput,
  effectiveEl,
  summaryBadgeEl,
  summaryBadgeMode = "full",
  meterEffectiveEl,
  meterWastedEl,
  containerEl,
  prefillDefaults = false,
}) {
  let lastDriver = "wasted"; // "wasted" | "pct"

  const readTotal = () => {
    const h = Math.max(0, Number(hoursInput.value) || 0);
    const m = Math.max(0, Number(minsInput.value) || 0);
    return Math.round(h * 60 + m);
  };

  const readRawWasted = () => {
    const raw = wastedInput.value.trim();
    if (raw === "") return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  };

  const readRawPct = () => {
    const raw = pctInput.value.trim();
    if (raw === "") return 100;
    const n = Number(raw);
    if (!Number.isFinite(n)) return 100;
    return Math.max(0, Math.min(100, n));
  };

  const paintVisuals = (total, wasted, isOverflow = false) => {
    const clampedWasted = Math.max(0, Math.min(total, wasted));
    const effective = Math.max(0, total - clampedWasted);
    const pct = calcEfficiencyPct(total, clampedWasted);

    if (effectiveEl) {
      effectiveEl.textContent = total > 0 ? fmtMinutes(effective) : "—";
    }
    if (summaryBadgeEl) {
      if (total > 0 && clampedWasted > 0) {
        summaryBadgeEl.textContent =
          summaryBadgeMode === "pct" ? `${pct}%` : `${pct}% · ${fmtMinutes(effective)}`;
        summaryBadgeEl.classList.toggle("is-zero", effective === 0);
        summaryBadgeEl.hidden = false;
      } else {
        summaryBadgeEl.textContent = "";
        summaryBadgeEl.classList.remove("is-zero");
        summaryBadgeEl.hidden = true;
      }
    }
    if (containerEl) {
      containerEl.classList.toggle("has-total", total > 0);
      containerEl.classList.toggle("has-wasted", total > 0 && clampedWasted > 0);
      containerEl.classList.toggle("is-zero-eff", total > 0 && effective === 0);
      containerEl.classList.toggle("is-overflow", isOverflow);
    }
    if (meterEffectiveEl && meterWastedEl) {
      if (total <= 0) {
        meterEffectiveEl.style.width = "0%";
        meterWastedEl.style.width = "0%";
      } else {
        const effWidth = (effective / total) * 100;
        meterEffectiveEl.style.width = `${effWidth.toFixed(2)}%`;
        meterWastedEl.style.width = `${(100 - effWidth).toFixed(2)}%`;
      }
    }
  };

  const syncFromTotal = () => {
    const total = readTotal();
    if (total <= 0) {
      paintVisuals(0, 0, false);
      return;
    }

    if (lastDriver === "pct") {
      const pct = readRawPct();
      const wasted = calcWastedFromPct(total, pct);
      if (pctInput.value.trim() !== "" || prefillDefaults) {
        wastedInput.value = String(wasted);
      }
      paintVisuals(total, wasted, false);
      return;
    }

    const rawWasted = readRawWasted();
    const isOverflow = rawWasted > total;
    const clampedWasted = Math.min(total, rawWasted);
    const pct = calcEfficiencyPct(total, clampedWasted);
    if (wastedInput.value.trim() !== "" || pctInput.value.trim() !== "" || prefillDefaults) {
      pctInput.value = String(pct);
    }
    paintVisuals(total, clampedWasted, isOverflow);
  };

  const onWastedInput = () => {
    lastDriver = "wasted";
    const total = readTotal();
    const rawWasted = readRawWasted();
    if (total <= 0) {
      paintVisuals(0, 0, false);
      return;
    }
    const isOverflow = rawWasted > total;
    const clampedWasted = Math.min(total, rawWasted);
    const pct = calcEfficiencyPct(total, clampedWasted);
    pctInput.value = String(pct);
    paintVisuals(total, clampedWasted, isOverflow);
  };

  const onWastedBlur = () => {
    const total = readTotal();
    const raw = wastedInput.value.trim();
    if (raw === "") {
      if (prefillDefaults) wastedInput.value = "0";
      if (total > 0) {
        if (pctInput.value.trim() !== "" || prefillDefaults) pctInput.value = "100";
        paintVisuals(total, 0, false);
      }
      return;
    }
    const rawWasted = readRawWasted();
    const normalized = total > 0 ? Math.min(total, rawWasted) : rawWasted;
    wastedInput.value = String(normalized);
    if (total > 0) {
      pctInput.value = String(calcEfficiencyPct(total, normalized));
      paintVisuals(total, normalized, false);
    }
  };

  const onPctInput = () => {
    lastDriver = "pct";
    const total = readTotal();
    const pct = readRawPct();
    if (total <= 0) {
      paintVisuals(0, 0, false);
      return;
    }
    const wasted = calcWastedFromPct(total, pct);
    wastedInput.value = String(wasted);
    paintVisuals(total, wasted, false);
  };

  const onPctBlur = () => {
    const total = readTotal();
    const raw = pctInput.value.trim();
    if (raw === "") {
      if (prefillDefaults) pctInput.value = "100";
      if (total > 0) {
        if (wastedInput.value.trim() !== "" || prefillDefaults) wastedInput.value = "0";
        paintVisuals(total, 0, false);
      }
      return;
    }
    const pct = Math.round(readRawPct());
    pctInput.value = String(pct);
    if (total > 0) {
      const wasted = calcWastedFromPct(total, pct);
      wastedInput.value = String(wasted);
      paintVisuals(total, wasted, false);
    }
  };

  hoursInput.addEventListener("input", syncFromTotal);
  minsInput.addEventListener("input", syncFromTotal);
  wastedInput.addEventListener("input", onWastedInput);
  wastedInput.addEventListener("blur", onWastedBlur);
  pctInput.addEventListener("input", onPctInput);
  pctInput.addEventListener("blur", onPctBlur);

  // Pintado inicial
  syncFromTotal();

  return {
    getValues() {
      const totalMinutes = readTotal();
      if (totalMinutes <= 0) {
        return { totalMinutes: 0, wastedMinutes: 0, effectiveMinutes: 0, efficiencyPct: 100 };
      }
      const wastedMinutes =
        lastDriver === "pct"
          ? calcWastedFromPct(totalMinutes, readRawPct())
          : Math.min(totalMinutes, readRawWasted());
      const effectiveMinutes = calcEffectiveMinutes(totalMinutes, wastedMinutes);
      const efficiencyPct = calcEfficiencyPct(totalMinutes, wastedMinutes);
      return { totalMinutes, wastedMinutes, effectiveMinutes, efficiencyPct };
    },
    reset() {
      lastDriver = "wasted";
      wastedInput.value = prefillDefaults ? "0" : "";
      pctInput.value = prefillDefaults ? "100" : "";
      paintVisuals(0, 0, false);
    },
  };
}
