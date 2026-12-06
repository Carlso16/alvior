import { t } from "../i18n/index.js";
import { esc, PROJECT_COLORS } from "../utils/format.js";
import { icons } from "../utils/icons.js";

let activeModalCleanup = null;

function getFocusable(container) {
  return [...container.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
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
  root.onclick = (e) => {
    if (e.target === root) closeModal();
  };

  activeModalCleanup = () => {
    document.removeEventListener("keydown", onKeyDown);
    root.onclick = null;
    if (onExtraClose) onExtraClose();
    if (prevFocus && prevFocus.isConnected) prevFocus.focus();
  };
}

export function openProjectModal({
  title,
  initialName = "",
  initialColor = PROJECT_COLORS[0],
  initialFolderId = null,
  folders = [],
  onSave,
}) {
  closeModal();
  const root = document.getElementById("modal-root");
  let selectedColor = initialColor;

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${esc(title)}</h3>
      <form id="project-form">
        <div class="modal-field">
          <label for="project-name">${t("modal.name")}</label>
          <input id="project-name" value="${esc(initialName)}" placeholder="${t("modal.projectPlaceholder")}" required autofocus />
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
        <div class="modal-field">
          <label>${t("modal.color")}</label>
          <div class="color-grid">
            ${PROJECT_COLORS.map(
              (c) =>
                `<button type="button" class="color-opt ${c === selectedColor ? "selected" : ""}" data-color="${c}" style="background:${c}" title="${c}" aria-label="${esc(t("modal.colorAria", { color: c }))}"></button>`
            ).join("")}
          </div>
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

  const input = root.querySelector("#project-name");
  const folderSelect = root.querySelector("#project-folder");
  const errorEl = root.querySelector("#modal-error");
  input.focus();
  input.select();

  root.querySelectorAll(".color-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedColor = btn.dataset.color;
      root.querySelectorAll(".color-opt").forEach((b) => b.classList.toggle("selected", b === btn));
    });
  });

  root.querySelector("#modal-cancel").addEventListener("click", closeModal);

  root.querySelector("#project-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    const folderId = folderSelect && folderSelect.value ? Number(folderSelect.value) : null;
    errorEl.hidden = true;
    try {
      await onSave({ name, color: selectedColor, folderId });
      closeModal();
    } catch (err) {
      errorEl.textContent = String(err);
      errorEl.hidden = false;
    }
  });
}

export function openFolderModal({ title, initialName = "", initialColor = PROJECT_COLORS[0], onSave }) {
  closeModal();
  const root = document.getElementById("modal-root");
  let selectedColor = initialColor;

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${esc(title)}</h3>
      <form id="folder-form">
        <div class="modal-field">
          <label for="folder-name">${t("modal.folderName")}</label>
          <input id="folder-name" value="${esc(initialName)}" placeholder="${t("modal.folderPlaceholder")}" required autofocus />
        </div>
        <div class="modal-field">
          <label>${t("modal.color")}</label>
          <div class="color-grid">
            ${PROJECT_COLORS.map(
              (c) =>
                `<button type="button" class="color-opt ${c === selectedColor ? "selected" : ""}" data-color="${c}" style="background:${c}" title="${c}" aria-label="${esc(t("modal.colorAria", { color: c }))}"></button>`
            ).join("")}
          </div>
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

  const input = root.querySelector("#folder-name");
  const errorEl = root.querySelector("#modal-error");
  input.focus();
  input.select();

  root.querySelectorAll(".color-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedColor = btn.dataset.color;
      root.querySelectorAll(".color-opt").forEach((b) => b.classList.toggle("selected", b === btn));
    });
  });

  root.querySelector("#modal-cancel").addEventListener("click", closeModal);

  root.querySelector("#folder-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    errorEl.hidden = true;
    try {
      await onSave({ name, color: selectedColor });
      closeModal();
    } catch (err) {
      errorEl.textContent = String(err);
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
      <form id="quick-user-form">
        <div class="modal-field">
          <label for="quick-user-name">${t("modal.name")}</label>
          <input id="quick-user-name" placeholder="${t("modal.personPlaceholder")}" required autofocus />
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
      errorEl.textContent = String(err);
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
        <form id="user-add-form" class="add" style="margin-bottom:12px">
          <input id="new-user-name" placeholder="${t("modal.personNamePlaceholder")}" aria-label="${t("modal.personNamePlaceholder")}" required />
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
        errEl.textContent = String(err);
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
