import { t } from "../i18n/index.js";
import { DEFAULT_PROJECT_COLOR, esc } from "../utils/format.js";
import { icons } from "../utils/icons.js";
import { bindTimeEfficiencyControls, calcEfficiencyPct } from "../utils/time-efficiency.js";
import { bindColorPicker, renderColorPicker } from "./color-picker.js";

let activeModalCleanup = null;

function getFocusable(container) {
  return [...container.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.closest("[hidden]"));
}

function closeModal() {
  if (activeModalCleanup) {
    const fn = activeModalCleanup;
    activeModalCleanup = null;
    fn();
  }
  const root = document.getElementById("modal-root");
  root.hidden = true;
  root.innerHTML = "";
}

function bindDialogLifecycle(root, onExtraClose) {
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === "Tab") {
      const focusables = getFocusable(root);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  document.addEventListener("keydown", onKeyDown);
  let pointerDownOnBackdrop = false;
  root.onpointerdown = (e) => {
    pointerDownOnBackdrop = e.target === root;
  };
  root.onclick = (e) => {
    if (pointerDownOnBackdrop && e.target === root) closeModal();
    pointerDownOnBackdrop = false;
  };

  activeModalCleanup = () => {
    document.removeEventListener("keydown", onKeyDown);
    root.onpointerdown = null;
    root.onclick = null;
    if (onExtraClose) onExtraClose();
    if (prevFocus && prevFocus.isConnected) prevFocus.focus();
  };
}

export function openProjectModal({
  title,
  copying = false,
  initialName = "",
  initialColor = DEFAULT_PROJECT_COLOR,
  initialFolderId = null,
  folders = [],
  onSave,
}) {
  closeModal();
  const root = document.getElementById("modal-root");

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${esc(title)}</h3>
      <form id="project-form" autocomplete="off">
        ${copying ? `<p class="m" style="white-space:normal;margin:0 0 12px">${t("modal.copyProjectInfo")}</p>` : ""}
        <div class="modal-field">
          <label for="project-name">${t("modal.name")}</label>
          <input id="project-name" value="${esc(initialName)}" placeholder="${t("modal.projectPlaceholder")}" autocomplete="off" required autofocus />
        </div>
        ${
          folders.length > 0
            ? `<div class="modal-field">
                <label for="project-folder">${t("modal.folder")}</label>
                <select id="project-folder">
                  <option value="">${t("modal.noFolder")}</option>
                  ${folders
                    .map(
                      (f) =>
                        `<option value="${f.id}" ${Number(initialFolderId) === f.id ? "selected" : ""}>${esc(f.name)}</option>`
                    )
                    .join("")}
                </select>
              </div>`
            : ""
        }
        ${renderColorPicker({ initialColor, previewKind: "dot" })}
        <div id="modal-error" class="m late" style="margin-top:8px;white-space:normal" hidden></div>
        <div class="modal-actions">
          <button type="button" id="modal-cancel">${t("common.cancel")}</button>
          <button type="submit" class="pri">${t(copying ? "nav.copyProject" : "common.save")}</button>
        </div>
      </form>
    </div>
  `;
  root.hidden = false;
  bindDialogLifecycle(root);

  const input = root.querySelector("#project-name");
  const folderSelect = root.querySelector("#project-folder");
  const errorEl = root.querySelector("#modal-error");
  const colorPicker = bindColorPicker(root, { initialColor, previewKind: "dot" });
  input.focus();
  input.select();

  root.querySelector("#modal-cancel").addEventListener("click", closeModal);

  root.querySelector("#project-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = e.currentTarget.querySelector('[type="submit"]');
    const name = input.value.trim();
    if (!name || submit.disabled) return;
    submit.disabled = true;
    const folderId = folderSelect && folderSelect.value ? Number(folderSelect.value) : null;
    errorEl.hidden = true;
    try {
      await onSave({ name, color: colorPicker.getColor(), folderId });
      if (submit.isConnected) closeModal();
    } catch (err) {
      submit.disabled = false;
      errorEl.textContent = err instanceof Error ? err.message : String(err);
      errorEl.hidden = false;
    }
  });
}

export function openFolderModal({ title, initialName = "", initialColor = DEFAULT_PROJECT_COLOR, onSave }) {
  closeModal();
  const root = document.getElementById("modal-root");

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${esc(title)}</h3>
      <form id="folder-form" autocomplete="off">
        <div class="modal-field">
          <label for="folder-name">${t("modal.folderName")}</label>
          <input id="folder-name" value="${esc(initialName)}" placeholder="${t("modal.folderPlaceholder")}" autocomplete="off" required autofocus />
        </div>
        ${renderColorPicker({ initialColor, previewKind: "folder" })}
        <div id="modal-error" class="m late" style="margin-top:8px;white-space:normal" hidden></div>
        <div class="modal-actions">
          <button type="button" id="modal-cancel">${t("common.cancel")}</button>
          <button type="submit" class="pri">${t("common.save")}</button>
        </div>
      </form>
    </div>
  `;
  root.hidden = false;
  bindDialogLifecycle(root);

  const input = root.querySelector("#folder-name");
  const errorEl = root.querySelector("#modal-error");
  const colorPicker = bindColorPicker(root, { initialColor, previewKind: "folder" });
  input.focus();
  input.select();

  root.querySelector("#modal-cancel").addEventListener("click", closeModal);

  root.querySelector("#folder-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    errorEl.hidden = true;
    try {
      await onSave({ name, color: colorPicker.getColor() });
      closeModal();
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : String(err);
      errorEl.hidden = false;
    }
  });
}

export function openQuickUserModal({ onSave }) {
  closeModal();
  const root = document.getElementById("modal-root");

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${t("modal.newPerson")}</h3>
      <form id="quick-user-form" autocomplete="off">
        <div class="modal-field">
          <label for="quick-user-name">${t("modal.name")}</label>
          <input id="quick-user-name" placeholder="${t("modal.personPlaceholder")}" autocomplete="off" required autofocus />
        </div>
        <div id="modal-error" class="m late" style="margin-top:8px;white-space:normal" hidden></div>
        <div class="modal-actions">
          <button type="button" id="modal-cancel">${t("common.cancel")}</button>
          <button type="submit" class="pri">${t("common.add")}</button>
        </div>
      </form>
    </div>
  `;
  root.hidden = false;
  bindDialogLifecycle(root);

  const input = root.querySelector("#quick-user-name");
  const errorEl = root.querySelector("#modal-error");
  input.focus();
  root.querySelector("#modal-cancel").addEventListener("click", closeModal);

  root.querySelector("#quick-user-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    errorEl.hidden = true;
    try {
      await onSave(name);
      closeModal();
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : String(err);
      errorEl.hidden = false;
    }
  });
}

export function openConfirmModal({ title, message, confirmLabel = t("common.delete"), onConfirm }) {
  closeModal();
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${esc(title)}</h3>
      <p class="m" style="white-space:normal;margin:0 0 12px">${esc(message)}</p>
      <div class="modal-actions">
        <button type="button" id="modal-cancel">${t("common.cancel")}</button>
        <button type="button" id="modal-confirm" class="danger">${esc(confirmLabel)}</button>
      </div>
    </div>
  `;
  root.hidden = false;
  bindDialogLifecycle(root);

  root.querySelector("#modal-cancel").focus();
  root.querySelector("#modal-cancel").addEventListener("click", closeModal);
  root.querySelector("#modal-confirm").addEventListener("click", async () => {
    await onConfirm();
    closeModal();
  });
}

export function openTimeEntryModal({
  taskTitle,
  projectName,
  projectColor,
  initialMinutes = 0,
  initialWastedMinutes = 0,
  initialDate = "",
  initialNote = "",
  onSave,
}) {
  closeModal();
  const root = document.getElementById("modal-root");
  const totalMins = Math.max(1, Math.round(Number(initialMinutes) || 0));
  const initHours = Math.floor(totalMins / 60);
  const initMins = totalMins % 60;
  const initWasted = Math.max(0, Math.min(totalMins, Math.round(Number(initialWastedMinutes) || 0)));
  const initPct = calcEfficiencyPct(totalMins, initWasted);

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${t("analytics.weekEditLogTitle")}</h3>
      <div class="modal-log-context">
        <span class="modal-log-proj">
          <i class="dot" style="background:${esc(projectColor)}"></i>
          <span>${esc(projectName)}</span>
        </span>
        <span class="modal-log-task">${esc(taskTitle)}</span>
      </div>
      <form id="time-log-form" autocomplete="off">
        <div class="modal-row-2">
          <div class="modal-field">
            <label for="time-log-hours">${t("analytics.weekLogDuration")}</label>
            <div class="modal-duration-inputs">
              <label class="unit-input" title="${t("drawer.hours")}">
                <input id="time-log-hours" type="number" min="0" max="999" inputmode="numeric" value="${initHours}" autocomplete="off" aria-label="${t("drawer.hours")}" />
                <span>h</span>
              </label>
              <label class="unit-input" title="${t("drawer.minutes")}">
                <input id="time-log-mins" type="number" min="0" max="999" inputmode="numeric" value="${initMins}" autocomplete="off" aria-label="${t("drawer.minutes")}" />
                <span>m</span>
              </label>
            </div>
          </div>
          <div class="modal-field">
            <label for="time-log-date">${t("analytics.weekLogDate")}</label>
            <input id="time-log-date" type="date" value="${esc(initialDate)}" autocomplete="off" required />
          </div>
        </div>
        <div id="time-log-eff-box" class="modal-eff-box">
          <button type="button" id="time-log-eff-toggle" class="modal-eff-head" aria-expanded="false" aria-controls="time-log-eff-panel">
            <span class="modal-eff-title-wrap">
              <span class="gh-chev" aria-hidden="true">${icons.chevron}</span>
              <span class="modal-eff-title">${t("analytics.weekLogEffective")}</span>
            </span>
            <span class="modal-eff-right">
              <span id="time-log-eff-chip" class="time-eff-chip" hidden></span>
              <span id="time-log-effective" class="time-eff-val">—</span>
            </span>
          </button>
          <div class="time-eff-meter" aria-hidden="true">
            <span id="time-log-meter-eff" class="time-eff-meter-ok"></span>
            <span id="time-log-meter-wasted" class="time-eff-meter-lost"></span>
          </div>
          <div id="time-log-eff-panel" class="modal-eff-inputs" hidden>
            <div class="modal-eff-col">
              <label for="time-log-wasted">${t("analytics.weekLogWasted")}</label>
              <label class="unit-input" title="${t("drawer.wastedTimeTitle")}">
                <input id="time-log-wasted" type="number" min="0" max="99999" inputmode="numeric" value="${initWasted}" autocomplete="off" aria-label="${t("drawer.wastedTimeTitle")}" />
                <span>m</span>
              </label>
            </div>
            <span class="time-eff-link" aria-hidden="true">${icons.swapHoriz}</span>
            <div class="modal-eff-col">
              <label for="time-log-pct">${t("analytics.weekLogEfficiency")}</label>
              <label class="unit-input" title="${t("drawer.efficiencyTitle")}">
                <input id="time-log-pct" type="number" min="0" max="100" inputmode="numeric" value="${initPct}" autocomplete="off" aria-label="${t("drawer.efficiencyTitle")}" />
                <span>%</span>
              </label>
            </div>
          </div>
        </div>
        <div class="modal-field">
          <label for="time-log-note">${t("analytics.weekLogNote")}</label>
          <input id="time-log-note" type="text" value="${esc(initialNote)}" placeholder="${t("drawer.notePlaceholder")}" autocomplete="off" />
        </div>
        <div id="modal-error" class="m late" style="margin-top:8px;white-space:normal" hidden></div>
        <div class="modal-actions">
          <button type="button" id="modal-cancel">${t("common.cancel")}</button>
          <button type="submit" class="pri">${t("common.save")}</button>
        </div>
      </form>
    </div>
  `;
  root.hidden = false;
  bindDialogLifecycle(root);

  const effBox = root.querySelector("#time-log-eff-box");
  const effToggle = root.querySelector("#time-log-eff-toggle");
  const effPanel = root.querySelector("#time-log-eff-panel");
  const hoursInput = root.querySelector("#time-log-hours");
  const minsInput = root.querySelector("#time-log-mins");
  const wastedInput = root.querySelector("#time-log-wasted");
  const pctInput = root.querySelector("#time-log-pct");
  const dateInput = root.querySelector("#time-log-date");
  const noteInput = root.querySelector("#time-log-note");
  const errorEl = root.querySelector("#modal-error");
  const effCtrl = bindTimeEfficiencyControls({
    hoursInput,
    minsInput,
    wastedInput,
    pctInput,
    effectiveEl: root.querySelector("#time-log-effective"),
    summaryBadgeEl: root.querySelector("#time-log-eff-chip"),
    summaryBadgeMode: "pct",
    meterEffectiveEl: root.querySelector("#time-log-meter-eff"),
    meterWastedEl: root.querySelector("#time-log-meter-wasted"),
    containerEl: effBox,
    prefillDefaults: true,
  });

  effToggle.addEventListener("click", () => {
    const nextOpen = effPanel.hidden;
    effPanel.hidden = !nextOpen;
    effBox.classList.toggle("is-open", nextOpen);
    effToggle.setAttribute("aria-expanded", String(nextOpen));
    if (nextOpen) {
      wastedInput.focus();
      wastedInput.select();
    }
  });

  hoursInput.focus();
  hoursInput.select();

  root.querySelector("#modal-cancel").addEventListener("click", closeModal);

  root.querySelector("#time-log-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { totalMinutes, wastedMinutes } = effCtrl.getValues();
    if (totalMinutes < 1) {
      errorEl.textContent = t("error.invalidDuration");
      errorEl.hidden = false;
      hoursInput.focus();
      hoursInput.select();
      return;
    }
    const date = dateInput.value;
    if (!date) return;
    errorEl.hidden = true;
    try {
      await onSave({ minutes: totalMinutes, wastedMinutes, date, note: noteInput.value.trim() });
      closeModal();
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : String(err);
      errorEl.hidden = false;
    }
  });
}

function renderSimpleMarkdown(md) {
  const inline = (line) =>
    esc(line)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");

  const lines = String(md).replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inCode = false;
  let codeBuf = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (const line of lines) {
    if (line.trimStart().startsWith("```")) {
      closeList();
      if (inCode) {
        out.push(`<pre><code>${esc(codeBuf.join("\n"))}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      closeList();
      const lvl = h[1].length;
      out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`);
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      closeList();
      out.push("<hr/>");
      continue;
    }
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (li) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    const bq = line.match(/^>\s?(.*)$/);
    if (bq) {
      closeList();
      out.push(`<blockquote>${inline(bq[1])}</blockquote>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  if (inCode) out.push(`<pre><code>${esc(codeBuf.join("\n"))}</code></pre>`);
  closeList();
  return out.join("");
}

export function openPreviewModal({ filename, kind, blobUrl, textContent = "", onDownload, onOpenExternal, onClose }) {
  closeModal();
  const root = document.getElementById("modal-root");

  let bodyHtml;
  if (kind === "image") {
    bodyHtml = `<div class="preview-stage"><img src="${blobUrl}" alt="${esc(filename)}" /></div>`;
  } else if (kind === "pdf") {
    bodyHtml = `<div class="preview-stage is-pdf"><iframe src="${blobUrl}" title="${esc(filename)}"></iframe></div>`;
  } else if (kind === "markdown") {
    bodyHtml = `<div class="preview-stage is-doc"><div class="preview-md">${renderSimpleMarkdown(textContent)}</div></div>`;
  } else {
    bodyHtml = `<div class="preview-stage is-doc"><pre class="preview-text">${esc(textContent)}</pre></div>`;
  }

  root.innerHTML = `
    <div class="modal modal-preview" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="preview-head">
        <h3 id="modal-title" title="${esc(filename)}">${esc(filename)}</h3>
        <div class="preview-acts">
          <button type="button" id="pv-download" title="${t("drawer.saveCopy")}">${icons.download}<span>${t("common.save")}</span></button>
          <button type="button" id="pv-external" title="${t("drawer.openExternal")}">${icons.external}<span>${t("modal.previewOpen")}</span></button>
          <button type="button" id="pv-close" class="icon-box" title="${t("common.close")}" aria-label="${t("modal.previewCloseAria")}">${icons.close}</button>
        </div>
      </div>
      ${bodyHtml}
    </div>
  `;
  root.hidden = false;
  bindDialogLifecycle(root, onClose);

  root.querySelector("#pv-close").focus();
  root.querySelector("#pv-close").addEventListener("click", closeModal);
  root.querySelector("#pv-download").addEventListener("click", () => onDownload && onDownload());
  root.querySelector("#pv-external").addEventListener("click", () => onOpenExternal && onOpenExternal());
}

export function openUsersModal({ getUsers, onAdd, onDelete }) {
  closeModal();
  const root = document.getElementById("modal-root");

  const paint = () => {
    const users = getUsers();
    root.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-head-row">
          <h3 id="modal-title">${t("nav.people")}</h3>
          <button type="button" id="modal-close" class="icon-box" title="${t("common.close")}" aria-label="${t("common.close")}">${icons.close}</button>
        </div>
        <form id="user-add-form" class="add" style="margin-bottom:12px" autocomplete="off">
          <input id="new-user-name" placeholder="${t("modal.personNamePlaceholder")}" aria-label="${t("modal.personNamePlaceholder")}" autocomplete="off" required />
          <button type="submit" class="pri">${t("common.add")}</button>
        </form>
        <div id="modal-error" class="m late" style="margin-bottom:8px;white-space:normal" hidden></div>
        <div class="people-list">
          ${users
            .map(
              (u) => `
            <div class="people-row">
              <span class="av" aria-hidden="true">${esc(u.name[0].toUpperCase())}</span>
              <span class="people-name">${esc(u.name)}</span>
              ${
                u.id === 1
                  ? `<span class="m">${t("common.primary")}</span>`
                  : `<button type="button" class="icon-btn is-del" data-del-user="${u.id}" title="${t("common.delete")}" aria-label="${esc(t("modal.deletePersonOf", { name: u.name }))}">${icons.close}</button>`
              }
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
    root.hidden = false;

    const errEl = root.querySelector("#modal-error");
    const input = root.querySelector("#new-user-name");
    input.focus();
    root.querySelector("#modal-close").addEventListener("click", closeModal);

    root.querySelector("#user-add-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      errEl.hidden = true;
      try {
        await onAdd(name);
        paint();
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.hidden = false;
      }
    });

    root.querySelectorAll("[data-del-user]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        errEl.hidden = true;
        try {
          await onDelete(Number(btn.dataset.delUser));
          paint();
        } catch (err) {
          errEl.textContent = String(err);
          errEl.hidden = false;
        }
      });
    });
  };

  bindDialogLifecycle(root);
  paint();
}

export function openBackupModal({ onExport, onImport }) {
  closeModal();
  const root = document.getElementById("modal-root");

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head-row">
        <h3 id="modal-title">${t("nav.backupTitle")}</h3>
        <button type="button" id="modal-close" class="icon-box" title="${t("common.close")}" aria-label="${t("common.close")}">${icons.close}</button>
      </div>
      <p class="m" style="white-space:normal;margin:0 0 14px">
        ${t("modal.backupDesc")}
      </p>
      <div class="backup-actions">
        <button type="button" id="bk-export" class="pri">${icons.download}<span>${t("modal.backupExport")}</span></button>
        <button type="button" id="bk-import">${icons.upload}<span>${t("modal.backupImport")}</span></button>
      </div>
      <div id="bk-status" class="backup-msg" hidden></div>
    </div>
  `;
  root.hidden = false;
  bindDialogLifecycle(root);

  const statusEl = root.querySelector("#bk-status");
  const exportBtn = root.querySelector("#bk-export");
  const importBtn = root.querySelector("#bk-import");
  exportBtn.focus();

  const setBusy = (busy) => {
    exportBtn.disabled = busy;
    importBtn.disabled = busy;
  };

  const setStatus = (msg, isError = false) => {
    statusEl.textContent = msg;
    statusEl.className = `backup-msg ${isError ? "is-err" : "is-ok"}`;
    statusEl.hidden = false;
  };

  root.querySelector("#modal-close").addEventListener("click", closeModal);

  exportBtn.addEventListener("click", async () => {
    setBusy(true);
    try {
      const msg = await onExport();
      if (msg) setStatus(msg, false);
    } catch (err) {
      setStatus(String(err), true);
    } finally {
      setBusy(false);
    }
  });

  importBtn.addEventListener("click", async () => {
    setBusy(true);
    try {
      const msg = await onImport();
      if (msg) setStatus(msg, false);
    } catch (err) {
      setStatus(String(err), true);
    } finally {
      setBusy(false);
    }
  });
}

const MODIFIER_KEYS = new Set(["Control", "Alt", "Shift", "Meta", "AltGraph"]);
const SHORTCUT_PRESETS = ["Alt+A", "Ctrl+Alt+A", "Alt+Shift+A"];

function mapEventKeyToAccelerator(e) {
  const code = e.code || "";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  const codeMap = {
    Space: "Space",
    Tab: "Tab",
    Enter: "Enter",
    Backspace: "Backspace",
    Delete: "Delete",
    Insert: "Insert",
    Home: "Home",
    End: "End",
    PageUp: "PageUp",
    PageDown: "PageDown",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backquote: "`",
    Slash: "/",
    Period: ".",
    Comma: ",",
    Semicolon: ";",
  };
  return codeMap[code] || null;
}

function renderKeycapsHtml(shortcut) {
  const parts = String(shortcut || "")
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return `<span class="sc-empty">${t("shortcut.none")}</span>`;
  return parts.map((p) => `<kbd class="sc-key">${esc(p)}</kbd>`).join('<span class="sc-plus">+</span>');
}

export function openShortcutModal({ settings, onSave, onPauseShortcut, onResumeShortcut }) {
  closeModal();
  const root = document.getElementById("modal-root");

  let shortcutEnabled = Boolean(settings?.shortcut_enabled ?? true);
  let trayEnabled = Boolean(settings?.tray_enabled ?? true);
  let shortcut = String(settings?.shortcut || "Alt+A").trim() || "Alt+A";
  let recording = false;
  let pausedForRecording = false;
  let savedSuccessfully = false;

  root.innerHTML = `
    <div class="modal modal-shortcut" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head-row">
        <h3 id="modal-title">${t("shortcut.title")}</h3>
        <button type="button" id="modal-close" class="icon-box" title="${t("common.close")}" aria-label="${t("common.close")}">${icons.close}</button>
      </div>

      <div class="sc-toggle-row">
        <div class="sc-toggle-copy">
          <label for="sc-enabled" class="sc-label">${t("shortcut.enableLabel")}</label>
          <p class="sc-desc">${t("shortcut.enableDesc")}</p>
        </div>
        <label class="ui-switch">
          <input type="checkbox" id="sc-enabled" ${shortcutEnabled ? "checked" : ""} />
          <span class="ui-switch-track" aria-hidden="true"></span>
        </label>
      </div>

      <div id="sc-recorder-block" class="sc-recorder-block ${shortcutEnabled ? "" : "is-disabled"}">
        <div class="sc-sub-head">
          <span class="sc-sub-label">${t("shortcut.comboLabel")}</span>
          <span class="sc-sub-hint">${t("shortcut.comboHint")}</span>
        </div>
        <button type="button" id="sc-capture" class="sc-capture" ${shortcutEnabled ? "" : "disabled"}>
          <span id="sc-capture-keys" class="sc-capture-keys">${renderKeycapsHtml(shortcut)}</span>
          <span id="sc-capture-action" class="sc-capture-action">${t("shortcut.recordBtn")}</span>
        </button>
        <div class="sc-presets" role="group" aria-label="${t("shortcut.presetsAria")}">
          ${SHORTCUT_PRESETS.map(
            (preset) =>
              `<button type="button" class="sc-preset ${preset.toLowerCase() === shortcut.toLowerCase() ? "is-active" : ""}" data-sc-preset="${esc(preset)}" ${shortcutEnabled ? "" : "disabled"}>${esc(preset)}</button>`
          ).join("")}
        </div>
      </div>

      <div class="sc-divider"></div>

      <div class="sc-toggle-row">
        <div class="sc-toggle-copy">
          <label for="sc-tray" class="sc-label">${t("shortcut.trayLabel")}</label>
          <p class="sc-desc">${t("shortcut.trayDesc")}</p>
        </div>
        <label class="ui-switch">
          <input type="checkbox" id="sc-tray" ${trayEnabled ? "checked" : ""} />
          <span class="ui-switch-track" aria-hidden="true"></span>
        </label>
      </div>

      <div id="sc-error" class="backup-msg is-err" ${settings?.shortcut_error ? "" : "hidden"}>${esc(settings?.shortcut_error || "")}</div>

      <div class="modal-actions">
        <button type="button" id="sc-cancel">${t("common.cancel")}</button>
        <button type="button" id="sc-save" class="pri">${t("common.save")}</button>
      </div>
    </div>
  `;

  root.hidden = false;

  const enabledCb = root.querySelector("#sc-enabled");
  const trayCb = root.querySelector("#sc-tray");
  const blockEl = root.querySelector("#sc-recorder-block");
  const captureBtn = root.querySelector("#sc-capture");
  const captureKeysEl = root.querySelector("#sc-capture-keys");
  const captureActionEl = root.querySelector("#sc-capture-action");
  const presetBtns = [...root.querySelectorAll("[data-sc-preset]")];
  const errEl = root.querySelector("#sc-error");
  const saveBtn = root.querySelector("#sc-save");

  const showError = (msg) => {
    if (!msg) {
      errEl.hidden = true;
      errEl.textContent = "";
      return;
    }
    errEl.textContent = msg;
    errEl.hidden = false;
  };

  const syncPresetStates = () => {
    presetBtns.forEach((btn) => {
      const active = btn.dataset.scPreset.toLowerCase() === shortcut.toLowerCase();
      btn.classList.toggle("is-active", active);
      btn.disabled = !shortcutEnabled;
    });
  };

  const syncRecorderUI = () => {
    blockEl.classList.toggle("is-disabled", !shortcutEnabled);
    captureBtn.disabled = !shortcutEnabled;
    captureBtn.classList.toggle("is-recording", recording);
    if (recording) {
      captureKeysEl.innerHTML = `<span class="sc-listening">${t("shortcut.listening")}</span>`;
      captureActionEl.textContent = t("shortcut.escCancel");
    } else {
      captureKeysEl.innerHTML = renderKeycapsHtml(shortcut);
      captureActionEl.textContent = t("shortcut.recordBtn");
    }
    syncPresetStates();
  };

  const stopRecording = () => {
    if (!recording) return;
    recording = false;
    document.removeEventListener("keydown", onRecordKeyDown, true);
    syncRecorderUI();
  };

  const onRecordKeyDown = (e) => {
    if (!recording) return;
    e.preventDefault();
    e.stopImmediatePropagation();

    if (e.key === "Escape") {
      stopRecording();
      return;
    }

    if (MODIFIER_KEYS.has(e.key)) return;

    const mainKey = mapEventKeyToAccelerator(e);
    if (!mainKey) {
      showError(t("shortcut.unsupportedKey"));
      return;
    }

    const hasPrimaryMod = e.ctrlKey || e.altKey || e.metaKey;
    const isFunctionKey = /^F([1-9]|1[0-2])$/.test(mainKey);
    if (!hasPrimaryMod && !(isFunctionKey && e.shiftKey)) {
      showError(t("shortcut.needModifier"));
      return;
    }

    const parts = [];
    if (e.ctrlKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    if (e.metaKey) parts.push("Super");
    parts.push(mainKey);

    shortcut = parts.join("+");
    showError("");
    stopRecording();
  };

  const startRecording = () => {
    if (!shortcutEnabled || recording) return;
    recording = true;
    showError("");
    if (!pausedForRecording && onPauseShortcut) {
      pausedForRecording = true;
      onPauseShortcut();
    }
    syncRecorderUI();
    document.addEventListener("keydown", onRecordKeyDown, true);
  };

  bindDialogLifecycle(root, () => {
    stopRecording();
    if (pausedForRecording && !savedSuccessfully && onResumeShortcut) {
      onResumeShortcut();
    }
  });

  captureBtn.addEventListener("click", () => {
    if (recording) stopRecording();
    else startRecording();
  });

  enabledCb.addEventListener("change", () => {
    shortcutEnabled = enabledCb.checked;
    if (!shortcutEnabled) stopRecording();
    showError("");
    syncRecorderUI();
  });

  trayCb.addEventListener("change", () => {
    trayEnabled = trayCb.checked;
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      stopRecording();
      shortcut = btn.dataset.scPreset;
      showError("");
      syncRecorderUI();
    });
  });

  root.querySelector("#modal-close").addEventListener("click", closeModal);
  root.querySelector("#sc-cancel").addEventListener("click", closeModal);

  saveBtn.addEventListener("click", async () => {
    stopRecording();
    showError("");
    saveBtn.disabled = true;
    try {
      await onSave({
        tray_enabled: trayEnabled,
        shortcut_enabled: shortcutEnabled,
        shortcut,
      });
      savedSuccessfully = true;
      closeModal();
    } catch (err) {
      showError(t("shortcut.registerError", { combo: shortcut, reason: String(err) }));
      saveBtn.disabled = false;
    }
  });
}
