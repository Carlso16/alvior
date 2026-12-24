import { appDataDir, join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import { BaseDirectory, copyFile, exists, mkdir, readFile, remove, stat, writeFile } from "@tauri-apps/plugin-fs";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  addAttachment,
  addComment,
  deleteAttachment,
  deleteComment,
  listAttachments,
  listComments,
  listTimeEntries,
} from "../db/client.js";
import { getPriorities, getStatuses, t } from "../i18n/index.js";
import {
  addUser,
  editTimeEntry,
  logTime,
  patchTask,
  removeTask,
  removeTimeEntry,
  selectTask,
  store,
  toggleTimer,
} from "../state/store.js";
import {
  countChecklist,
  serializeDescription,
  splitDescription,
} from "../utils/checklist.js";
import { dueCountdown, esc, fmtBytes, fmtElapsed, fmtMinutes } from "../utils/format.js";
import { icons, priorityIcon } from "../utils/icons.js";
import {
  bindTimeEfficiencyControls,
  calcEffectiveMinutes,
  calcEfficiencyPct,
} from "../utils/time-efficiency.js";
import {
  openConfirmModal,
  openPreviewModal,
  openQuickUserModal,
  openTimeEntryModal,
} from "./modals.js";

let renderToken = 0;
let showTimeHistory = false;
let showTimeEfficiency = false;
let checklistOpen = false;
let focusChecklistInputAfterRender = false;
let checklistResizeObserver = null;
let drawerCache = {
  taskId: null,
  timeVersion: null,
  timeEntries: null,
  attachments: null,
  comments: null,
  thumbMap: new Map(),
};

const IMAGE_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

function disconnectChecklistResizeObserver() {
  if (checklistResizeObserver) {
    checklistResizeObserver.disconnect();
    checklistResizeObserver = null;
  }
}

function autoSizeChecklistTextarea(el) {
  if (!el) return;
  const borderY = Math.max(0, el.offsetHeight - el.clientHeight);
  el.style.height = "auto";
  if (el.scrollHeight > 0) {
    el.style.height = `${el.scrollHeight + borderY}px`;
  }
}

function flattenChecklistNewlines(el) {
  if (!el || (!el.value.includes("\n") && !el.value.includes("\r"))) return;
  const pos = el.selectionStart ?? el.value.length;
  const before = el.value.slice(0, pos).replace(/\r?\n+/g, " ");
  const after = el.value.slice(pos).replace(/\r?\n+/g, " ");
  el.value = before + after;
  el.setSelectionRange(before.length, before.length);
}

function resetDrawerCache() {
  disconnectChecklistResizeObserver();
  for (const url of drawerCache.thumbMap.values()) URL.revokeObjectURL(url);
  drawerCache = {
    taskId: null,
    timeVersion: null,
    timeEntries: null,
    attachments: null,
    comments: null,
    thumbMap: new Map(),
  };
}

function getExt(filename) {
  const idx = String(filename).lastIndexOf(".");
  return idx > 0 ? String(filename).slice(idx + 1).toLowerCase() : "";
}

function getPreviewKind(filename) {
  const ext = getExt(filename);
  if (IMAGE_MIME[ext]) return { kind: "image", mime: IMAGE_MIME[ext] };
  if (ext === "pdf") return { kind: "pdf", mime: "application/pdf" };
  if (ext === "md" || ext === "markdown") return { kind: "markdown", mime: "text/markdown" };
  if (ext === "txt") return { kind: "text", mime: "text/plain" };
  return null;
}

function baseName(filePath) {
  return String(filePath).split(/[\\/]/).pop() || "archivo";
}

async function resolveUniqueRelPath(taskId, filename) {
  const dir = `files/${taskId}`;
  const candidate = `${dir}/${filename}`;
  if (!(await exists(candidate, { baseDir: BaseDirectory.AppData }))) {
    return { relPath: candidate, finalName: filename };
  }
  const dotIdx = filename.lastIndexOf(".");
  const stem = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  const ext = dotIdx > 0 ? filename.slice(dotIdx) : "";
  const stamped = `${stem}-${Date.now()}${ext}`;
  return { relPath: `${dir}/${stamped}`, finalName: stamped };
}

async function attachFiles(taskId, onDone) {
  const selected = await open({ multiple: true });
  if (!selected) return;
  const paths = Array.isArray(selected) ? selected : [selected];
  if (paths.length === 0) return;

  await mkdir(`files/${taskId}`, { baseDir: BaseDirectory.AppData, recursive: true });

  for (const srcPath of paths) {
    const rawName = baseName(srcPath);
    const { relPath, finalName } = await resolveUniqueRelPath(taskId, rawName);
    await copyFile(srcPath, relPath, { toPathBaseDir: BaseDirectory.AppData });
    const info = await stat(relPath, { baseDir: BaseDirectory.AppData });
    await addAttachment({
      taskId,
      filename: finalName,
      path: relPath,
      size: info.size ?? 0,
    });
  }
  await onDone();
}

async function downloadAttachment(att, showError) {
  try {
    const dest = await save({ defaultPath: att.filename });
    if (!dest) return;
    const bytes = await readFile(att.path, { baseDir: BaseDirectory.AppData });
    await writeFile(dest, bytes);
  } catch (err) {
    showError(t("drawer.saveError", { err: String(err) }));
  }
}

async function openAttachmentExternal(att, showError) {
  try {
    const fullPath = await join(await appDataDir(), att.path);
    await openPath(fullPath);
  } catch (err) {
    showError(t("drawer.externalError", { err: String(err) }));
  }
}

async function previewAttachment(att, showError) {
  const meta = getPreviewKind(att.filename);
  if (!meta) {
    await openAttachmentExternal(att, showError);
    return;
  }
  try {
    const bytes = await readFile(att.path, { baseDir: BaseDirectory.AppData });
    if (meta.kind === "text" || meta.kind === "markdown") {
      const textContent = new TextDecoder("utf-8").decode(bytes);
      openPreviewModal({
        filename: att.filename,
        kind: meta.kind,
        textContent,
        onDownload: () => downloadAttachment(att, showError),
        onOpenExternal: () => openAttachmentExternal(att, showError),
      });
      return;
    }
    const blob = new Blob([bytes], { type: meta.mime });
    const blobUrl = URL.createObjectURL(blob);
    openPreviewModal({
      filename: att.filename,
      kind: meta.kind,
      blobUrl,
      onDownload: () => downloadAttachment(att, showError),
      onOpenExternal: () => openAttachmentExternal(att, showError),
      onClose: () => URL.revokeObjectURL(blobUrl),
    });
  } catch (err) {
    showError(t("drawer.previewError", { err: String(err) }));
  }
}

function renderAttachmentsSection(container, attachments, reloadAttachments, token) {
  const listEl = container.querySelector("#dr-attachments");
  const errEl = container.querySelector("#dr-att-error");
  if (!listEl) return;

  const showError = (msg) => {
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.hidden = false;
  };

  if (attachments.length === 0) {
    listEl.innerHTML = `<p class="m" style="margin:6px 0">${t("drawer.noAttachments")}</p>`;
    return;
  }

  listEl.innerHTML = attachments
    .map((a) => {
      const meta = getPreviewKind(a.filename);
      const isImg = meta?.kind === "image";
      const isPdf = meta?.kind === "pdf";
      const isMd = meta?.kind === "markdown";
      const isTxt = meta?.kind === "text";
      const cachedThumb = isImg ? drawerCache.thumbMap.get(a.id) : null;
      const badgeClass = isImg ? "is-img" : isPdf ? "is-pdf" : isMd || isTxt ? "is-doc" : "";
      const thumbInner = cachedThumb
        ? `<img src="${cachedThumb}" alt="" />`
        : isPdf
          ? `<span>PDF</span>`
          : isMd
            ? `<span>MD</span>`
            : isTxt
              ? `<span>TXT</span>`
              : icons.fileText;
      const actionTitle = meta ? t("drawer.preview") : t("drawer.openFile");
      return `
        <div class="att-card" data-att-card="${a.id}">
          <button type="button" class="att-thumb ${badgeClass}" data-preview-att="${a.id}" title="${actionTitle}">
            ${thumbInner}
          </button>
          <button type="button" class="att-info" data-preview-att="${a.id}" title="${actionTitle}">
            <span class="att-name">${esc(a.filename)}</span>
            <span class="m">${fmtBytes(a.size)}</span>
          </button>
          <div class="att-actions">
            ${
              meta
                ? `<button type="button" class="icon-btn" data-preview-att="${a.id}" title="${t("drawer.preview")}" aria-label="${esc(t("drawer.previewOf", { name: a.filename }))}">${icons.eye}</button>`
                : ""
            }
            <button type="button" class="icon-btn" data-dl-att="${a.id}" title="${t("drawer.saveCopy")}" aria-label="${esc(t("drawer.saveCopyOf", { name: a.filename }))}">${icons.download}</button>
            <button type="button" class="icon-btn" data-ext-att="${a.id}" title="${t("drawer.openExternal")}" aria-label="${esc(t("drawer.openExternalOf", { name: a.filename }))}">${icons.external}</button>
            <button type="button" class="icon-btn is-del" data-del-att="${a.id}" title="${t("drawer.deleteAttachment")}" aria-label="${esc(t("drawer.deleteAttachmentOf", { name: a.filename }))}">${icons.close}</button>
          </div>
        </div>
      `;
    })
    .join("");

  // Cargar solo miniaturas de imagenes que no esten ya en cache
  attachments.forEach(async (a) => {
    const meta = getPreviewKind(a.filename);
    if (meta?.kind !== "image" || drawerCache.thumbMap.has(a.id)) return;
    try {
      const bytes = await readFile(a.path, { baseDir: BaseDirectory.AppData });
      if (token !== renderToken || drawerCache.taskId !== a.task_id) return;
      const url = URL.createObjectURL(new Blob([bytes], { type: meta.mime }));
      drawerCache.thumbMap.set(a.id, url);
      const thumbBtn = listEl.querySelector(`[data-att-card="${a.id}"] .att-thumb`);
      if (thumbBtn) thumbBtn.innerHTML = `<img src="${url}" alt="" />`;
    } catch {
      // Si falla la miniatura, mantiene el icono de archivo
    }
  });

  listEl.querySelectorAll("[data-preview-att]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (errEl) errEl.hidden = true;
      const att = attachments.find((a) => a.id === Number(btn.dataset.previewAtt));
      if (att) previewAttachment(att, showError);
    });
  });

  listEl.querySelectorAll("[data-dl-att]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (errEl) errEl.hidden = true;
      const att = attachments.find((a) => a.id === Number(btn.dataset.dlAtt));
      if (att) downloadAttachment(att, showError);
    });
  });

  listEl.querySelectorAll("[data-ext-att]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (errEl) errEl.hidden = true;
      const att = attachments.find((a) => a.id === Number(btn.dataset.extAtt));
      if (att) openAttachmentExternal(att, showError);
    });
  });

  listEl.querySelectorAll("[data-del-att]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const att = attachments.find((a) => a.id === Number(btn.dataset.delAtt));
      if (!att) return;
      const cachedUrl = drawerCache.thumbMap.get(att.id);
      if (cachedUrl) {
        URL.revokeObjectURL(cachedUrl);
        drawerCache.thumbMap.delete(att.id);
      }
      await remove(att.path, { baseDir: BaseDirectory.AppData }).catch(() => {});
      await deleteAttachment(att.id);
      await reloadAttachments();
    });
  });
}

function renderCommentsSection(container, comments, reload) {
  const listEl = container.querySelector("#dr-comments");
  if (!listEl) return;

  listEl.innerHTML =
    comments.length === 0
      ? `<p class="m" style="margin:6px 0">${t("drawer.noComments")}</p>`
      : comments
          .map((c) => {
            const author = c.user_name || "Yo";
            const dateStr = c.created_at.slice(0, 16).replace("T", " ");
            return `
              <article class="comment-card">
                <span class="comment-av" aria-hidden="true">${esc(author[0].toUpperCase())}</span>
                <div class="comment-content">
                  <div class="comment-head">
                    <span class="comment-author">${esc(author)}</span>
                    <span class="m">${esc(dateStr)}</span>
                    <button type="button" class="icon-btn comment-del" data-del-comment="${c.id}" title="${t("drawer.deleteComment")}" aria-label="${t("drawer.deleteComment")}">${icons.close}</button>
                  </div>
                  <div class="comment-body">${esc(c.body)}</div>
                </div>
              </article>
            `;
          })
          .join("");

  listEl.querySelectorAll("[data-del-comment]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteComment(Number(btn.dataset.delComment));
      await reload();
    });
  });
}

function renderTimeSection(container, entries, task, project) {
  const wrap = container.querySelector("#dr-time-history-wrap");
  if (!wrap) return;

  if (entries.length === 0) {
    wrap.innerHTML = "";
    return;
  }

  wrap.innerHTML = `
    <button type="button" id="dr-time-history-toggle" class="history-toggle" aria-expanded="${showTimeHistory}">
      ${icons.history}
      <span>${showTimeHistory ? t("drawer.hideHistory") : t("drawer.showHistory", { n: entries.length })}</span>
    </button>
    <div id="dr-time-entries" class="time-history-list" ${showTimeHistory ? "" : "hidden"}>
      ${entries
        .map((e) => {
          const rawMins = Number(e.minutes || 0);
          const wasted = Number(e.wasted_minutes || 0);
          const effMins = calcEffectiveMinutes(rawMins, wasted);
          const pct = calcEfficiencyPct(rawMins, wasted);
          const breakdown =
            wasted > 0
              ? t("drawer.timeBreakdown", {
                  effective: fmtMinutes(effMins),
                  total: fmtMinutes(rawMins),
                  wasted: fmtMinutes(wasted),
                  pct,
                })
              : "";
          return `
        <div class="time-row">
          <span class="time-meta">
            <span class="m">${esc(e.date)}</span>
            <b>${esc(e.user_name || "Yo")}</b>
            <span class="time-dur" ${breakdown ? `title="${esc(breakdown)}"` : ""}>${fmtMinutes(effMins)}</span>
            ${
              wasted > 0
                ? `<span class="time-eff-badge ${effMins === 0 ? "is-zero" : ""}" title="${esc(breakdown)}">${pct}%</span>`
                : ""
            }
            ${e.note ? `<span class="m time-note">${esc(e.note)}</span>` : ""}
          </span>
          <span class="time-row-acts">
            <button type="button" class="icon-btn" data-edit-time="${e.id}" title="${t("drawer.editTime")}" aria-label="${t("drawer.editTime")}">${icons.edit}</button>
            <button type="button" class="icon-btn is-del" data-del-time="${e.id}" title="${t("drawer.deleteTime")}" aria-label="${t("drawer.deleteTimeAria")}">${icons.close}</button>
          </span>
        </div>`;
        })
        .join("")}
    </div>
  `;

  wrap.querySelector("#dr-time-history-toggle").addEventListener("click", (e) => {
    e.stopPropagation();
    showTimeHistory = !showTimeHistory;
    renderTimeSection(container, entries, task, project);
  });

  wrap.querySelectorAll("[data-edit-time]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const entry = entries.find((item) => item.id === Number(btn.dataset.editTime));
      if (!entry) return;
      openTimeEntryModal({
        taskTitle: task?.title || "",
        projectName: project?.name || "",
        projectColor: project?.color || "var(--ac)",
        initialMinutes: entry.minutes,
        initialWastedMinutes: entry.wasted_minutes || 0,
        initialDate: entry.date,
        initialNote: entry.note || "",
        onSave: (patch) => editTimeEntry(entry.id, patch),
      });
    });
  });

  wrap.querySelectorAll("[data-del-time]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      drawerCache.timeVersion = null;
      await removeTimeEntry(Number(btn.dataset.delTime));
    });
  });
}

function renderDescriptionInner(task) {
  const { notes, items } = splitDescription(task.description);
  const total = items.length;
  const done = items.filter((it) => it.checked).length;
  const showChecklist = total > 0 || checklistOpen;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const noteLines = notes ? notes.split("\n").length : 1;
  const rows = Math.max(3, Math.min(8, noteLines + 1));

  return `
    <div class="desc-head">
      <span class="desc-head-title">${t("drawer.description")}</span>
      ${
        !showChecklist
          ? `<button type="button" id="dr-cl-open" class="desc-act-btn" title="${t("drawer.addChecklist")}">
              ${icons.checkSquare}<span>${t("drawer.addChecklist")}</span>
            </button>`
          : ""
      }
    </div>
    <div class="desc-card">
      <textarea id="dr-desc" class="desc-textarea" rows="${rows}" placeholder="${t("drawer.descPlaceholder")}" aria-label="${t("drawer.descAria")}">${esc(notes)}</textarea>
      ${
        showChecklist
          ? `
            <div class="cl-section">
              <div class="cl-head">
                <span class="cl-head-left">
                  ${icons.checkSquare}
                  <span>${t("drawer.checklistTitle")}</span>
                  ${total > 0 ? `<span class="cl-pill ${done === total ? "is-all-done" : ""}">${done}/${total}</span>` : ""}
                </span>
                ${
                  total === 0
                    ? `<button type="button" id="dr-cl-close" class="cl-head-close" title="${t("common.close")}" aria-label="${t("common.close")}">${icons.close}</button>`
                    : ""
                }
              </div>
              ${
                total > 0
                  ? `<div class="cl-progress" aria-hidden="true">
                      <div class="cl-progress-fill ${done === total ? "is-all-done" : ""}" style="width:${pct}%"></div>
                    </div>`
                  : ""
              }
              ${
                total > 0
                  ? `<div class="cl-list">
                      ${items
                        .map(
                          (it, idx) => `
                            <div class="cl-item ${it.checked ? "is-checked" : ""}">
                              <label class="cl-check-wrap" title="${it.checked ? t("drawer.uncheckItem") : t("drawer.checkItem")}">
                                <input type="checkbox" class="cl-checkbox" data-cl-toggle="${idx}" ${it.checked ? "checked" : ""} />
                                <span class="cl-box" aria-hidden="true">${icons.checkSm}</span>
                              </label>
                              <textarea class="cl-item-input" rows="1" data-cl-edit="${idx}" autocomplete="off" aria-label="${esc(t("drawer.checklistItemAria"))}">${esc(it.text)}</textarea>
                              <button type="button" class="cl-del" data-cl-del="${idx}" title="${t("drawer.removeChecklistItem")}" aria-label="${t("drawer.removeChecklistItem")}">${icons.close}</button>
                            </div>
                          `
                        )
                        .join("")}
                    </div>`
                  : ""
              }
              <div class="cl-add-row">
                <span class="cl-add-ic" aria-hidden="true">${icons.plus}</span>
                <textarea id="dr-cl-add" class="cl-add-input" rows="1" placeholder="${t("drawer.addChecklistPlaceholder")}" aria-label="${t("drawer.addChecklistPlaceholder")}" autocomplete="off"></textarea>
                <button type="button" id="dr-cl-add-btn" class="cl-add-btn" title="${t("common.add")}">${t("common.add")}</button>
              </div>
            </div>
          `
          : ""
      }
    </div>
  `;
}

function bindDescriptionSection(drawer, task) {
  disconnectChecklistResizeObserver();
  const wrap = drawer.querySelector("#dr-desc-wrap");
  if (!wrap) return;

  const { notes, items } = splitDescription(task.description);
  const ta = wrap.querySelector("#dr-desc");

  const getCurrentNotes = () => (ta ? ta.value : notes);

  const commit = (nextNotes, nextItems) => {
    const serialized = serializeDescription(nextNotes, nextItems);
    if (serialized !== task.description) {
      patchTask(task.id, "description", serialized);
    }
  };

  if (ta) {
    ta.addEventListener("blur", () => {
      commit(ta.value, items);
    });
  }

  const openClBtn = wrap.querySelector("#dr-cl-open");
  if (openClBtn) {
    openClBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      checklistOpen = true;
      wrap.innerHTML = renderDescriptionInner({
        ...task,
        description: serializeDescription(getCurrentNotes(), items),
      });
      bindDescriptionSection(drawer, task);
      wrap.querySelector("#dr-cl-add")?.focus();
    });
  }

  const closeClBtn = wrap.querySelector("#dr-cl-close");
  if (closeClBtn) {
    closeClBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      checklistOpen = false;
      wrap.innerHTML = renderDescriptionInner({
        ...task,
        description: serializeDescription(getCurrentNotes(), items),
      });
      bindDescriptionSection(drawer, task);
    });
  }

  wrap.querySelectorAll("[data-cl-toggle]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const idx = Number(cb.dataset.clToggle);
      const nextItems = items.map((it, i) => (i === idx ? { ...it, checked: cb.checked } : it));
      commit(getCurrentNotes(), nextItems);
    });
  });

  const clTextareas = [];

  wrap.querySelectorAll("[data-cl-edit]").forEach((input) => {
    clTextareas.push(input);
    const idx = Number(input.dataset.clEdit);
    const original = items[idx]?.text ?? "";

    const saveItemText = () => {
      const val = input.value.replace(/\r?\n+/g, " ").trim();
      if (val === original) {
        input.value = original;
        autoSizeChecklistTextarea(input);
        return;
      }
      if (!val) {
        const nextItems = items.filter((_, i) => i !== idx);
        if (nextItems.length === 0) checklistOpen = false;
        commit(getCurrentNotes(), nextItems);
        return;
      }
      const nextItems = items.map((it, i) => (i === idx ? { ...it, text: val } : it));
      commit(getCurrentNotes(), nextItems);
    };

    input.addEventListener("input", () => {
      flattenChecklistNewlines(input);
      autoSizeChecklistTextarea(input);
    });
    input.addEventListener("blur", saveItemText);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        input.value = original;
        autoSizeChecklistTextarea(input);
        input.blur();
      }
    });
  });

  wrap.querySelectorAll("[data-cl-del]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.clDel);
      const nextItems = items.filter((_, i) => i !== idx);
      if (nextItems.length === 0) checklistOpen = false;
      commit(getCurrentNotes(), nextItems);
    });
  });

  const addInput = wrap.querySelector("#dr-cl-add");
  const addBtn = wrap.querySelector("#dr-cl-add-btn");
  if (addInput) {
    clTextareas.push(addInput);
    if (focusChecklistInputAfterRender) {
      focusChecklistInputAfterRender = false;
      addInput.focus();
    }

    const submitNewItem = () => {
      const val = addInput.value.replace(/\r?\n+/g, " ").trim();
      if (!val) return;
      addInput.value = "";
      autoSizeChecklistTextarea(addInput);
      checklistOpen = true;
      focusChecklistInputAfterRender = true;
      commit(getCurrentNotes(), [...items, { checked: false, text: val }]);
    };

    addInput.addEventListener("input", () => {
      flattenChecklistNewlines(addInput);
      autoSizeChecklistTextarea(addInput);
    });
    addInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitNewItem();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        addInput.value = "";
        autoSizeChecklistTextarea(addInput);
        addInput.blur();
      }
    });

    if (addBtn) {
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        submitNewItem();
      });
    }
  }

  if (clTextareas.length > 0) {
    const resizeAll = () => {
      clTextareas.forEach(autoSizeChecklistTextarea);
    };
    resizeAll();
    requestAnimationFrame(resizeAll);
    const clSection = wrap.querySelector(".cl-section");
    if (clSection && typeof ResizeObserver === "function") {
      checklistResizeObserver = new ResizeObserver(resizeAll);
      checklistResizeObserver.observe(clSection);
    }
  }
}

export function renderTaskDrawer() {
  const drawer = document.getElementById("dr");
  const task = store.selectedTaskId ? store.tasks.find((t) => t.id === store.selectedTaskId) : null;

  if (!task) {
    resetDrawerCache();
    showTimeEfficiency = false;
    checklistOpen = false;
    focusChecklistInputAfterRender = false;
    drawer.hidden = true;
    drawer.innerHTML = "";
    return;
  }

  const isSameTask = drawerCache.taskId === task.id;
  const prevScrollTop = isSameTask ? drawer.scrollTop : 0;
  if (!isSameTask) {
    resetDrawerCache();
    drawerCache.taskId = task.id;
    showTimeHistory = false;
    showTimeEfficiency = false;
    checklistOpen = false;
    focusChecklistInputAfterRender = false;
  }

  const token = ++renderToken;
  const project = store.projects.find((p) => p.id === task.project_id);
  const isTimerRunning = store.activeTimer?.task_id === task.id;
  const dueInfo = dueCountdown(task.due_date, task.status);
  const statuses = getStatuses();
  const priorities = getPriorities();
  drawer.hidden = false;

  drawer.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span class="m">${esc(project?.name || "")}</span>
      <span style="display:inline-flex;gap:6px">
        <button type="button" id="dr-delete" class="icon-box" title="${t("drawer.deleteTask")}" aria-label="${t("drawer.deleteTask")}">${icons.trash}</button>
        <button type="button" id="dr-close" class="icon-box" title="${t("common.close")}" aria-label="${t("drawer.close")}">${icons.close}</button>
      </span>
    </div>
    <h3 id="dr-title" contenteditable="true" role="textbox" aria-label="${t("drawer.titleAria")}">${esc(task.title)}</h3>
    <div class="f">
      <label for="dr-status">${t("drawer.status")}</label>
      <select id="dr-status">
        ${statuses.map((s, i) => `<option value="${i + 1}" ${task.status === i + 1 ? "selected" : ""}>${esc(s)}</option>`).join("")}
      </select>

      <label for="dr-priority">${t("drawer.priority")}</label>
      <div class="prio-select-wrap">
        ${priorityIcon(task.priority)}
        <select id="dr-priority" style="flex:1">
          ${priorities.map((p, i) => `<option value="${i}" ${task.priority === i ? "selected" : ""}>${esc(p)}</option>`).join("")}
        </select>
      </div>

      <label for="dr-assignee">${t("drawer.assignee")}</label>
      <div style="display:flex;gap:6px">
        <select id="dr-assignee" style="flex:1">
          <option value="">${t("common.unassigned")}</option>
          ${store.users.map((u) => `<option value="${u.id}" ${task.assignee_id === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
        </select>
        <button type="button" id="dr-add-user" title="${t("drawer.addPerson")}" aria-label="${t("drawer.addPerson")}">+</button>
      </div>

      <label for="dr-start">${t("drawer.startDate")}</label>
      <input id="dr-start" type="date" value="${esc(task.start_date || "")}" />

      <label for="dr-due">${t("drawer.dueDate")}</label>
      <div class="due-input-wrap">
        <input id="dr-due" type="date" value="${esc(task.due_date || "")}" style="flex:1" />
        ${dueInfo ? `<span class="due-pill ${dueInfo.tone}">${esc(dueInfo.text)}</span>` : ""}
      </div>
    </div>
    <div id="dr-desc-wrap" class="desc-wrap">${renderDescriptionInner(task)}</div>

    <div class="sec sec-row">
      <span class="sec-title">${t("drawer.time")} <span class="m">${fmtMinutes(task.total_minutes)}</span></span>
      <button type="button" id="dr-timer-btn" class="timer-btn ${isTimerRunning ? "timer-stop" : ""}">
        ${
          isTimerRunning
            ? `${icons.clock}<span data-timer-elapsed>${fmtElapsed(store.activeTimer.started_at)}</span>${icons.stopSm}<span>${t("drawer.stop")}</span>`
            : `${icons.clock}${icons.playSm}<span>${t("tasks.startTimer")}</span>`
        }
      </button>
    </div>
    <div id="dr-time-composer" class="time-composer ${showTimeEfficiency ? "is-open" : ""}">
      <div class="time-entry-bar">
        <label class="unit-input" title="${t("drawer.hours")}">
          <input id="dr-time-hours" type="number" min="0" max="999" inputmode="numeric" placeholder="0" autocomplete="off" aria-label="${t("drawer.hours")}" />
          <span>h</span>
        </label>
        <label class="unit-input" title="${t("drawer.minutes")}">
          <input id="dr-time-min" type="number" min="0" max="59" inputmode="numeric" placeholder="0" autocomplete="off" aria-label="${t("drawer.minutes")}" />
          <span>m</span>
        </label>
        <input id="dr-time-note" class="time-note-input" placeholder="${t("drawer.notePlaceholder")}" aria-label="${t("drawer.noteAria")}" autocomplete="off" />
        <button type="button" id="dr-time-add" class="pri">${t("common.add")}</button>
      </div>
      <div class="time-eff-meter" aria-hidden="true">
        <span id="dr-time-meter-eff" class="time-eff-meter-ok"></span>
        <span id="dr-time-meter-wasted" class="time-eff-meter-lost"></span>
      </div>
      <button type="button" id="dr-time-eff-toggle" class="time-eff-toggle" aria-expanded="${showTimeEfficiency}" aria-controls="dr-time-eff-panel">
        <span class="time-eff-toggle-left">
          <span class="gh-chev" aria-hidden="true">${icons.chevron}</span>
          <span>${t("drawer.effToggle")}</span>
        </span>
        <span id="dr-time-eff-chip" class="time-eff-chip" hidden></span>
      </button>
      <div id="dr-time-eff-panel" class="time-eff-row" ${showTimeEfficiency ? "" : "hidden"}>
        <div class="time-eff-field">
          <label for="dr-time-wasted" class="time-eff-label">${t("drawer.wastedTime")}</label>
          <label class="unit-input unit-input-sm" title="${t("drawer.wastedTimeTitle")}">
            <input id="dr-time-wasted" type="number" min="0" max="99999" inputmode="numeric" placeholder="0" autocomplete="off" aria-label="${t("drawer.wastedTimeTitle")}" />
            <span>m</span>
          </label>
        </div>
        <span class="time-eff-link" aria-hidden="true">${icons.swapHoriz}</span>
        <div class="time-eff-field">
          <label for="dr-time-pct" class="time-eff-label">${t("drawer.efficiency")}</label>
          <label class="unit-input unit-input-sm" title="${t("drawer.efficiencyTitle")}">
            <input id="dr-time-pct" type="number" min="0" max="100" inputmode="numeric" placeholder="100" autocomplete="off" aria-label="${t("drawer.efficiencyTitle")}" />
            <span>%</span>
          </label>
        </div>
        <div class="time-eff-summary">
          <span class="time-eff-label">${t("drawer.effective")}</span>
          <span id="dr-time-effective" class="time-eff-val">—</span>
        </div>
      </div>
    </div>
    <div id="dr-time-history-wrap"></div>

    <div class="sec sec-row">
      <span>${t("drawer.attachments")}</span>
      <button type="button" id="dr-add-file">${t("drawer.addFile")}</button>
    </div>
    <div id="dr-att-error" class="m late" style="margin-top:6px;white-space:normal" hidden></div>
    <div id="dr-attachments" class="att-list"><p class="m">${t("common.loading")}</p></div>

    <div class="sec">${t("drawer.comments")}</div>
    <div id="dr-comments" class="comment-list"><p class="m">${t("common.loading")}</p></div>
    <div class="comment-composer">
      <textarea id="dr-comment-input" rows="2" placeholder="${t("drawer.commentPlaceholder")}" aria-label="${t("drawer.commentPlaceholder")}"></textarea>
      <div class="composer-bar">
        <span class="m">${t("drawer.commentHint")}</span>
        <button type="button" id="dr-comment-send" class="pri">${t("drawer.commentSend")}</button>
      </div>
    </div>
  `;

  drawer.querySelector("#dr-close").addEventListener("click", () => selectTask(null));
  drawer.querySelector("#dr-delete").addEventListener("click", () => {
    openConfirmModal({
      title: t("drawer.deleteTask"),
      message: t("drawer.deleteTaskMsg", { title: task.title }),
      onConfirm: () => removeTask(task.id),
    });
  });

  const titleEl = drawer.querySelector("#dr-title");
  titleEl.addEventListener("blur", () => {
    const next = titleEl.textContent.trim();
    if (next && next !== task.title) patchTask(task.id, "title", next);
    else titleEl.textContent = task.title;
  });
  titleEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      titleEl.blur();
    }
  });

  drawer.querySelector("#dr-status").addEventListener("change", (e) => {
    patchTask(task.id, "status", Number(e.target.value));
  });
  drawer.querySelector("#dr-priority").addEventListener("change", (e) => {
    patchTask(task.id, "priority", Number(e.target.value));
  });
  drawer.querySelector("#dr-assignee").addEventListener("change", (e) => {
    const val = e.target.value ? Number(e.target.value) : null;
    patchTask(task.id, "assignee_id", val);
  });
  drawer.querySelector("#dr-start").addEventListener("change", (e) => {
    patchTask(task.id, "start_date", e.target.value || null);
  });
  drawer.querySelector("#dr-due").addEventListener("change", (e) => {
    patchTask(task.id, "due_date", e.target.value || null);
  });
  bindDescriptionSection(drawer, task);

  drawer.querySelector("#dr-add-user").addEventListener("click", () => {
    openQuickUserModal({
      onSave: async (name) => {
        const newId = await addUser(name);
        await patchTask(task.id, "assignee_id", newId);
      },
    });
  });

  const reloadTime = async () => {
    const entries = await listTimeEntries(task.id);
    if (token !== renderToken) return;
    drawerCache.timeEntries = entries;
    drawerCache.timeVersion = store.timeVersion;
    renderTimeSection(drawer, entries, task, project);
  };

  const reloadAttachments = async () => {
    const attachments = await listAttachments(task.id);
    if (token !== renderToken) return;
    drawerCache.attachments = attachments;
    renderAttachmentsSection(drawer, attachments, reloadAttachments, token);
  };

  const reloadComments = async () => {
    const comments = await listComments(task.id);
    if (token !== renderToken) return;
    drawerCache.comments = comments;
    renderCommentsSection(drawer, comments, reloadComments);
  };

  const loadDetails = async () => {
    const hasWarmCache =
      isSameTask && drawerCache.timeEntries && drawerCache.attachments && drawerCache.comments;

    if (hasWarmCache) {
      renderTimeSection(drawer, drawerCache.timeEntries, task, project);
      renderAttachmentsSection(drawer, drawerCache.attachments, reloadAttachments, token);
      renderCommentsSection(drawer, drawerCache.comments, reloadComments);
      if (drawerCache.timeVersion !== store.timeVersion) {
        await reloadTime();
      }
      return;
    }

    const [timeEntries, attachments, comments] = await Promise.all([
      listTimeEntries(task.id),
      listAttachments(task.id),
      listComments(task.id),
    ]);
    if (token !== renderToken) return;
    drawerCache.timeEntries = timeEntries;
    drawerCache.timeVersion = store.timeVersion;
    drawerCache.attachments = attachments;
    drawerCache.comments = comments;
    renderTimeSection(drawer, timeEntries, task, project);
    renderAttachmentsSection(drawer, attachments, reloadAttachments, token);
    renderCommentsSection(drawer, comments, reloadComments);
  };

  const timeComposer = drawer.querySelector("#dr-time-composer");
  const effToggleBtn = drawer.querySelector("#dr-time-eff-toggle");
  const effPanel = drawer.querySelector("#dr-time-eff-panel");
  const hoursInput = drawer.querySelector("#dr-time-hours");
  const minInput = drawer.querySelector("#dr-time-min");
  const wastedInput = drawer.querySelector("#dr-time-wasted");
  const pctInput = drawer.querySelector("#dr-time-pct");
  const noteInput = drawer.querySelector("#dr-time-note");
  const effCtrl = bindTimeEfficiencyControls({
    hoursInput,
    minsInput: minInput,
    wastedInput,
    pctInput,
    effectiveEl: drawer.querySelector("#dr-time-effective"),
    summaryBadgeEl: drawer.querySelector("#dr-time-eff-chip"),
    meterEffectiveEl: drawer.querySelector("#dr-time-meter-eff"),
    meterWastedEl: drawer.querySelector("#dr-time-meter-wasted"),
    containerEl: timeComposer,
  });

  effToggleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    showTimeEfficiency = !showTimeEfficiency;
    timeComposer.classList.toggle("is-open", showTimeEfficiency);
    effToggleBtn.setAttribute("aria-expanded", String(showTimeEfficiency));
    effPanel.hidden = !showTimeEfficiency;
    if (showTimeEfficiency) wastedInput.focus();
  });

  const submitTime = async () => {
    const { totalMinutes, wastedMinutes } = effCtrl.getValues();
    if (totalMinutes < 1) return;
    const note = noteInput.value;
    hoursInput.value = "";
    minInput.value = "";
    noteInput.value = "";
    effCtrl.reset();
    showTimeEfficiency = false;
    timeComposer.classList.remove("is-open");
    effToggleBtn.setAttribute("aria-expanded", "false");
    effPanel.hidden = true;
    drawerCache.timeVersion = null;
    await logTime(task.id, totalMinutes, note, wastedMinutes);
  };
  drawer.querySelector("#dr-time-add").addEventListener("click", submitTime);
  [hoursInput, minInput, wastedInput, pctInput, noteInput].forEach((el) => {
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submitTime();
    });
  });

  drawer.querySelector("#dr-timer-btn").addEventListener("click", async () => {
    drawerCache.timeVersion = null;
    await toggleTimer(task.id, noteInput.value);
  });

  drawer.querySelector("#dr-add-file").addEventListener("click", async () => {
    const errEl = drawer.querySelector("#dr-att-error");
    errEl.hidden = true;
    try {
      await attachFiles(task.id, reloadAttachments);
    } catch (err) {
      errEl.textContent = t("drawer.attachError", { err: String(err) });
      errEl.hidden = false;
    }
  });

  const commentInput = drawer.querySelector("#dr-comment-input");
  const submitComment = async () => {
    const body = commentInput.value.trim();
    if (!body) return;
    commentInput.value = "";
    await addComment(task.id, body, 1);
    await reloadComments();
    commentInput.focus();
  };

  drawer.querySelector("#dr-comment-send").addEventListener("click", submitComment);
  commentInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submitComment();
    }
  });

  loadDetails().catch((err) => {
    console.error("Error cargando detalles de tarea:", err);
  });

  if (isSameTask && prevScrollTop > 0) {
    drawer.scrollTop = prevScrollTop;
  }
}
