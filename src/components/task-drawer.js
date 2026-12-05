import { appDataDir, join } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { BaseDirectory, copyFile, exists, mkdir, remove, stat } from "@tauri-apps/plugin-fs";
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
import { esc, fmtBytes, fmtElapsed, fmtMinutes, PRIORITIES, STATUSES } from "../utils/format.js";
import { icons, priorityIcon } from "../utils/icons.js";

let renderToken = 0;

function baseName(filePath) {
  return String(filePath).split(/[\\/]/).pop() || "archivo";
}

async function resolveUniqueRelPath(taskId, filename) {
  const dir = `files/${taskId}`;
  let candidate = `${dir}/${filename}`;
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

function renderAttachmentsSection(container, taskId, attachments, reload) {
  const listEl = container.querySelector("#dr-attachments");
  if (!listEl) return;

  listEl.innerHTML =
    attachments.length === 0
      ? `<p class="m" style="margin:6px 0">Sin archivos adjuntos</p>`
      : attachments
          .map(
            (a) => `
          <div class="it att-row">
            <button type="button" class="att-open" data-open-att="${a.id}" title="Abrir archivo">
              ${icons.clip} <span>${esc(a.filename)}</span>
            </button>
            <span class="m">${fmtBytes(a.size)}</span>
            <button type="button" class="icon-btn" data-del-att="${a.id}" title="Eliminar adjunto">${icons.close}</button>
          </div>`
          )
          .join("");

  listEl.querySelectorAll("[data-open-att]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const att = attachments.find((a) => a.id === Number(btn.dataset.openAtt));
      if (!att) return;
      const fullPath = await join(await appDataDir(), att.path);
      await openPath(fullPath);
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

function renderCommentsSection(container, taskId, comments, reload) {
  const listEl = container.querySelector("#dr-comments");
  if (!listEl) return;

  listEl.innerHTML =
    comments.length === 0
      ? `<p class="m" style="margin:6px 0">Sin comentarios</p>`
      : comments
          .map(
            (c) => `
          <div class="it comment-item">
            <div class="comment-head">
              <span><b>${esc(c.user_name || "Usuario")}</b> <span class="m">${esc(c.created_at.slice(0, 16).replace("T", " "))}</span></span>
              <button type="button" class="icon-btn" data-del-comment="${c.id}" title="Eliminar comentario">${icons.close}</button>
            </div>
            <div class="comment-body">${esc(c.body)}</div>
          </div>`
          )
          .join("");

  listEl.querySelectorAll("[data-del-comment]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteComment(Number(btn.dataset.delComment));
      await reload();
    });
  });
}

function renderTimeSection(container, entries) {
  const listEl = container.querySelector("#dr-time-entries");
  if (!listEl) return;

  listEl.innerHTML =
    entries.length === 0
      ? `<p class="m" style="margin:6px 0">Sin tiempo registrado</p>`
      : entries
          .map(
            (e) => `
          <div class="it time-row">
            <span class="time-meta">
              <span class="m">${esc(e.date)}</span>
              <b>${esc(e.user_name || "Yo")}</b>
              <span>${fmtMinutes(e.minutes)}</span>
              ${e.note ? `<span class="m">${esc(e.note)}</span>` : ""}
            </span>
            <button type="button" class="icon-btn" data-del-time="${e.id}" title="Eliminar registro">${icons.close}</button>
          </div>`
          )
          .join("");

  listEl.querySelectorAll("[data-del-time]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await removeTimeEntry(Number(btn.dataset.delTime));
    });
  });
}

export function renderTaskDrawer() {
  const drawer = document.getElementById("dr");
  const task = store.selectedTaskId ? store.tasks.find((t) => t.id === store.selectedTaskId) : null;

  if (!task) {
    drawer.hidden = true;
    drawer.innerHTML = "";
    return;
  }

  const token = ++renderToken;
  const project = store.projects.find((p) => p.id === task.project_id);
  const isTimerRunning = store.activeTimer?.task_id === task.id;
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
      <input id="dr-due" type="date" value="${esc(task.due_date || "")}" />
    </div>
    <textarea id="dr-desc" rows="4" style="width:100%" placeholder="Descripción…">${esc(task.description)}</textarea>

    <div class="sec sec-row">
      <span>Tiempo · ${fmtMinutes(task.total_minutes)}</span>
      ${
        isTimerRunning
          ? `<span class="timer-badge">${icons.clock}<span data-timer-elapsed>${fmtElapsed(store.activeTimer.started_at)}</span></span>`
          : ""
      }
    </div>
    <div class="add time-form">
      <input id="dr-time-min" type="number" min="1" placeholder="min" style="width:74px;flex:none" />
      <input id="dr-time-note" placeholder="Nota opcional…" />
      <button type="button" id="dr-time-add" class="pri">Registrar</button>
      <button type="button" id="dr-timer-btn" class="timer-btn ${isTimerRunning ? "timer-stop" : ""}">
        ${isTimerRunning ? `${icons.stop}<span>Parar</span>` : `${icons.play}<span>Timer</span>`}
      </button>
    </div>
    <div id="dr-time-entries"><p class="m">Cargando…</p></div>

    <div class="sec sec-row">
      <span>Archivos adjuntos</span>
      <button type="button" id="dr-add-file">+ Añadir archivo</button>
    </div>
    <div id="dr-att-error" class="m late" hidden></div>
    <div id="dr-attachments"><p class="m">Cargando…</p></div>

    <div class="sec">Comentarios</div>
    <div class="add" style="margin:8px 0">
      <input id="dr-comment-input" placeholder="Escribe un comentario…" />
      <button type="button" id="dr-comment-send" class="pri">Enviar</button>
    </div>
    <div id="dr-comments"><p class="m">Cargando…</p></div>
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
    renderAttachmentsSection(drawer, task.id, attachments, loadDetails);
    renderCommentsSection(drawer, task.id, comments, loadDetails);
  };

  const minInput = drawer.querySelector("#dr-time-min");
  const noteInput = drawer.querySelector("#dr-time-note");
  const submitTime = async () => {
    const mins = Number(minInput.value);
    if (!mins || mins < 1) return;
    const note = noteInput.value;
    minInput.value = "";
    noteInput.value = "";
    await logTime(task.id, mins, note);
  };
  drawer.querySelector("#dr-time-add").addEventListener("click", submitTime);
  minInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitTime();
  });
  noteInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitTime();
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
    if (e.key === "Enter") submitComment();
  });

  loadDetails().catch((err) => {
    console.error("Error cargando detalles de tarea:", err);
  });
}
