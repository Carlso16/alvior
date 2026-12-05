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
import {
  addUser,
  logTime,
  patchTask,
  removeTask,
  removeTimeEntry,
  selectTask,
  store,
  toggleTimer,
} from "../state/store.js";
import { dueCountdown, esc, fmtBytes, fmtElapsed, fmtMinutes, PRIORITIES, STATUSES } from "../utils/format.js";
import { icons, priorityIcon } from "../utils/icons.js";
import { openPreviewModal } from "./modals.js";

let renderToken = 0;
let showTimeHistory = false;
let lastRenderedTaskId = null;
let thumbUrls = [];

const IMAGE_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

function revokeThumbUrls() {
  for (const url of thumbUrls) URL.revokeObjectURL(url);
  thumbUrls = [];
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
    showError(`No se pudo guardar: ${String(err)}`);
  }
}

async function openAttachmentExternal(att, showError) {
  try {
    const fullPath = await join(await appDataDir(), att.path);
    await openPath(fullPath);
  } catch (err) {
    showError(`No se pudo abrir con el sistema: ${String(err)}`);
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
    showError(`No se pudo previsualizar: ${String(err)}`);
  }
}

function renderAttachmentsSection(container, attachments, reload, token) {
  const listEl = container.querySelector("#dr-attachments");
  const errEl = container.querySelector("#dr-att-error");
  if (!listEl) return;

  const showError = (msg) => {
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.hidden = false;
  };

  revokeThumbUrls();

  if (attachments.length === 0) {
    listEl.innerHTML = `<p class="m" style="margin:6px 0">Sin archivos adjuntos</p>`;
    return;
  }

  listEl.innerHTML = attachments
    .map((a) => {
      const meta = getPreviewKind(a.filename);
      const isImg = meta?.kind === "image";
      const isPdf = meta?.kind === "pdf";
      const isMd = meta?.kind === "markdown";
      const isTxt = meta?.kind === "text";
      const badgeClass = isImg ? "is-img" : isPdf ? "is-pdf" : isMd || isTxt ? "is-doc" : "";
      const thumbInner = isPdf ? `<span>PDF</span>` : isMd ? `<span>MD</span>` : isTxt ? `<span>TXT</span>` : icons.fileText;
      return `
        <div class="att-card" data-att-card="${a.id}">
          <button type="button" class="att-thumb ${badgeClass}" data-preview-att="${a.id}" title="${meta ? "Previsualizar" : "Abrir archivo"}">
            ${thumbInner}
          </button>
          <button type="button" class="att-info" data-preview-att="${a.id}" title="${meta ? "Previsualizar" : "Abrir archivo"}">
            <span class="att-name">${esc(a.filename)}</span>
            <span class="m">${fmtBytes(a.size)}</span>
          </button>
          <div class="att-actions">
            ${
              meta
                ? `<button type="button" class="icon-btn" data-preview-att="${a.id}" title="Previsualizar">${icons.eye}</button>`
                : ""
            }
            <button type="button" class="icon-btn" data-dl-att="${a.id}" title="Guardar copia">${icons.download}</button>
            <button type="button" class="icon-btn" data-ext-att="${a.id}" title="Abrir con app del sistema">${icons.external}</button>
            <button type="button" class="icon-btn is-del" data-del-att="${a.id}" title="Eliminar adjunto">${icons.close}</button>
          </div>
        </div>
      `;
    })
    .join("");

  // Cargar miniaturas locales de imagenes de forma asincrona
  attachments.forEach(async (a) => {
    const meta = getPreviewKind(a.filename);
    if (meta?.kind !== "image") return;
    try {
      const bytes = await readFile(a.path, { baseDir: BaseDirectory.AppData });
      if (token !== renderToken) return;
      const url = URL.createObjectURL(new Blob([bytes], { type: meta.mime }));
      thumbUrls.push(url);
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
      await remove(att.path, { baseDir: BaseDirectory.AppData }).catch(() => {});
      await deleteAttachment(att.id);
      await reload();
    });
  });
}

function renderCommentsSection(container, comments, reload) {
  const listEl = container.querySelector("#dr-comments");
  if (!listEl) return;

  listEl.innerHTML =
    comments.length === 0
      ? `<p class="m" style="margin:6px 0">Sin comentarios todavía</p>`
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
                    <button type="button" class="icon-btn comment-del" data-del-comment="${c.id}" title="Eliminar comentario">${icons.close}</button>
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

function renderTimeSection(container, entries) {
  const wrap = container.querySelector("#dr-time-history-wrap");
  if (!wrap) return;

  if (entries.length === 0) {
    wrap.innerHTML = "";
    return;
  }

  wrap.innerHTML = `
    <button type="button" id="dr-time-history-toggle" class="history-toggle" aria-expanded="${showTimeHistory}">
      ${icons.history}
      <span>${showTimeHistory ? "Ocultar historial" : `Ver historial (${entries.length})`}</span>
    </button>
    <div id="dr-time-entries" class="time-history-list" ${showTimeHistory ? "" : "hidden"}>
      ${entries
        .map(
          (e) => `
        <div class="time-row">
          <span class="time-meta">
            <span class="m">${esc(e.date)}</span>
            <b>${esc(e.user_name || "Yo")}</b>
            <span class="time-dur">${fmtMinutes(e.minutes)}</span>
            ${e.note ? `<span class="m time-note">${esc(e.note)}</span>` : ""}
          </span>
          <button type="button" class="icon-btn is-del" data-del-time="${e.id}" title="Eliminar registro">${icons.close}</button>
        </div>`
        )
        .join("")}
    </div>
  `;

  wrap.querySelector("#dr-time-history-toggle").addEventListener("click", () => {
    showTimeHistory = !showTimeHistory;
    renderTimeSection(container, entries);
  });

  wrap.querySelectorAll("[data-del-time]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await removeTimeEntry(Number(btn.dataset.delTime));
    });
  });
}

export function renderTaskDrawer() {
  const drawer = document.getElementById("dr");
  const task = store.selectedTaskId ? store.tasks.find((t) => t.id === store.selectedTaskId) : null;

  if (!task) {
    revokeThumbUrls();
    lastRenderedTaskId = null;
    drawer.hidden = true;
    drawer.innerHTML = "";
    return;
  }

  if (lastRenderedTaskId !== task.id) {
    showTimeHistory = false;
    lastRenderedTaskId = task.id;
  }

  const token = ++renderToken;
  const project = store.projects.find((p) => p.id === task.project_id);
  const isTimerRunning = store.activeTimer?.task_id === task.id;
  const dueInfo = dueCountdown(task.due_date, task.status);
  drawer.hidden = false;

  drawer.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span class="m">${esc(project?.name || "")}</span>
      <span style="display:inline-flex;gap:6px">
        <button id="dr-delete" class="icon-box" title="Eliminar tarea">${icons.trash}</button>
        <button id="dr-close" class="icon-box" title="Cerrar">${icons.close}</button>
      </span>
    </div>
    <h3 id="dr-title" contenteditable="true">${esc(task.title)}</h3>
    <div class="f">
      <label for="dr-status">Estado</label>
      <select id="dr-status">
        ${STATUSES.map((s, i) => `<option value="${i + 1}" ${task.status === i + 1 ? "selected" : ""}>${s}</option>`).join("")}
      </select>

      <label for="dr-priority">Prioridad</label>
      <div class="prio-select-wrap">
        ${priorityIcon(task.priority)}
        <select id="dr-priority" style="flex:1">
          ${PRIORITIES.map((p, i) => `<option value="${i}" ${task.priority === i ? "selected" : ""}>${p}</option>`).join("")}
        </select>
      </div>

      <label for="dr-assignee">Asignado</label>
      <div style="display:flex;gap:6px">
        <select id="dr-assignee" style="flex:1">
          <option value="">Sin asignar</option>
          ${store.users.map((u) => `<option value="${u.id}" ${task.assignee_id === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
        </select>
        <button type="button" id="dr-add-user" title="Añadir persona">+</button>
      </div>

      <label for="dr-due">Fecha límite</label>
      <div class="due-input-wrap">
        <input id="dr-due" type="date" value="${esc(task.due_date || "")}" style="flex:1" />
        ${dueInfo ? `<span class="due-pill ${dueInfo.tone}">${esc(dueInfo.text)}</span>` : ""}
      </div>
    </div>
    <textarea id="dr-desc" rows="3" style="width:100%" placeholder="Descripción…">${esc(task.description)}</textarea>

    <div class="sec sec-row">
      <span class="sec-title">Tiempo <span class="m">${fmtMinutes(task.total_minutes)}</span></span>
      <button type="button" id="dr-timer-btn" class="timer-btn ${isTimerRunning ? "timer-stop" : ""}">
        ${
          isTimerRunning
            ? `${icons.clock}<span data-timer-elapsed>${fmtElapsed(store.activeTimer.started_at)}</span>${icons.stopSm}<span>Parar</span>`
            : `${icons.clock}${icons.playSm}<span>Iniciar timer</span>`
        }
      </button>
    </div>
    <div class="time-entry-bar">
      <label class="unit-input" title="Horas">
        <input id="dr-time-hours" type="number" min="0" max="999" placeholder="0" />
        <span>h</span>
      </label>
      <label class="unit-input" title="Minutos">
        <input id="dr-time-min" type="number" min="0" max="59" placeholder="0" />
        <span>m</span>
      </label>
      <input id="dr-time-note" class="time-note-input" placeholder="Nota opcional…" />
      <button type="button" id="dr-time-add" class="pri">Añadir</button>
    </div>
    <div id="dr-time-history-wrap"></div>

    <div class="sec sec-row">
      <span>Archivos adjuntos</span>
      <button type="button" id="dr-add-file">+ Añadir archivo</button>
    </div>
    <div id="dr-att-error" class="m late" style="margin-top:6px;white-space:normal" hidden></div>
    <div id="dr-attachments" class="att-list"><p class="m">Cargando…</p></div>

    <div class="sec">Comentarios</div>
    <div id="dr-comments" class="comment-list"><p class="m">Cargando…</p></div>
    <div class="comment-composer">
      <textarea id="dr-comment-input" rows="2" placeholder="Escribe un comentario…"></textarea>
      <div class="composer-bar">
        <span class="m">Ctrl+Enter para enviar</span>
        <button type="button" id="dr-comment-send" class="pri">Comentar</button>
      </div>
    </div>
  `;

  drawer.querySelector("#dr-close").addEventListener("click", () => selectTask(null));
  drawer.querySelector("#dr-delete").addEventListener("click", () => removeTask(task.id));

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
  drawer.querySelector("#dr-due").addEventListener("change", (e) => {
    patchTask(task.id, "due_date", e.target.value || null);
  });
  drawer.querySelector("#dr-desc").addEventListener("blur", (e) => {
    if (e.target.value !== task.description) patchTask(task.id, "description", e.target.value);
  });

  drawer.querySelector("#dr-add-user").addEventListener("click", async () => {
    const name = window.prompt("Nombre de la persona");
    if (!name || !name.trim()) return;
    const newId = await addUser(name);
    await patchTask(task.id, "assignee_id", newId);
  });

  const loadDetails = async () => {
    const [timeEntries, attachments, comments] = await Promise.all([
      listTimeEntries(task.id),
      listAttachments(task.id),
      listComments(task.id),
    ]);
    if (token !== renderToken) return;
    renderTimeSection(drawer, timeEntries);
    renderAttachmentsSection(drawer, attachments, loadDetails, token);
    renderCommentsSection(drawer, comments, loadDetails);
  };

  const hoursInput = drawer.querySelector("#dr-time-hours");
  const minInput = drawer.querySelector("#dr-time-min");
  const noteInput = drawer.querySelector("#dr-time-note");
  const submitTime = async () => {
    const hours = Math.max(0, Number(hoursInput.value) || 0);
    const mins = Math.max(0, Number(minInput.value) || 0);
    const total = Math.round(hours * 60 + mins);
    if (total < 1) return;
    const note = noteInput.value;
    hoursInput.value = "";
    minInput.value = "";
    noteInput.value = "";
    await logTime(task.id, total, note);
  };
  drawer.querySelector("#dr-time-add").addEventListener("click", submitTime);
  [hoursInput, minInput, noteInput].forEach((el) => {
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submitTime();
    });
  });

  drawer.querySelector("#dr-timer-btn").addEventListener("click", async () => {
    await toggleTimer(task.id, noteInput.value);
  });

  drawer.querySelector("#dr-add-file").addEventListener("click", async () => {
    const errEl = drawer.querySelector("#dr-att-error");
    errEl.hidden = true;
    try {
      await attachFiles(task.id, loadDetails);
    } catch (err) {
      errEl.textContent = `No se pudo adjuntar: ${String(err)}`;
      errEl.hidden = false;
    }
  });

  const commentInput = drawer.querySelector("#dr-comment-input");
  const submitComment = async () => {
    const body = commentInput.value.trim();
    if (!body) return;
    commentInput.value = "";
    await addComment(task.id, body, 1);
    await loadDetails();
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
}
