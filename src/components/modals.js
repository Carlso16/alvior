import { esc, PROJECT_COLORS } from "../utils/format.js";

function closeModal() {
  const root = document.getElementById("modal-root");
  root.hidden = true;
  root.innerHTML = "";
}

export function openProjectModal({ title, initialName = "", initialColor = PROJECT_COLORS[0], onSave }) {
  const root = document.getElementById("modal-root");
  let selectedColor = initialColor;

  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>
      <form id="project-form">
        <div class="modal-field">
          <label for="project-name">Nombre</label>
          <input id="project-name" value="${esc(initialName)}" placeholder="Nombre del proyecto" required autofocus />
        </div>
        <div class="modal-field">
          <label>Color</label>
          <div class="color-grid">
            ${PROJECT_COLORS.map(
              (c) =>
                `<button type="button" class="color-opt ${c === selectedColor ? "selected" : ""}" data-color="${c}" style="background:${c}" title="${c}"></button>`
            ).join("")}
          </div>
        </div>
        <div id="modal-error" class="m late" style="margin-top:8px;white-space:normal" hidden></div>
        <div class="modal-actions">
          <button type="button" id="modal-cancel">Cancelar</button>
          <button type="submit" class="pri">Guardar</button>
        </div>
      </form>
    </div>
  `;
  root.hidden = false;

  const input = root.querySelector("#project-name");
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
  root.onclick = (e) => {
    if (e.target === root) closeModal();
  };

  root.querySelector("#project-form").addEventListener("submit", async (e) => {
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

export function openConfirmModal({ title, message, confirmLabel = "Eliminar", onConfirm }) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>
      <p class="m" style="white-space:normal;margin:0 0 12px">${esc(message)}</p>
      <div class="modal-actions">
        <button type="button" id="modal-cancel">Cancelar</button>
        <button type="button" id="modal-confirm" class="danger">${esc(confirmLabel)}</button>
      </div>
    </div>
  `;
  root.hidden = false;

  root.querySelector("#modal-cancel").addEventListener("click", closeModal);
  root.addEventListener("click", (e) => {
    if (e.target === root) closeModal();
  });
  root.querySelector("#modal-confirm").addEventListener("click", async () => {
    await onConfirm();
    closeModal();
  });
}
