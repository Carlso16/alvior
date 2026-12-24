import { t } from "../i18n/index.js";
import { store } from "../state/store.js";
import { esc } from "../utils/format.js";
import { icons } from "../utils/icons.js";

let activeScopeCleanup = null;

export function closeAnyScopeSelect() {
  if (activeScopeCleanup) {
    const fn = activeScopeCleanup;
    activeScopeCleanup = null;
    fn();
  }
}

function resolveScopeTrigger(scope) {
  if (typeof scope === "string" && scope.startsWith("folder:")) {
    const id = Number(scope.slice(7));
    const folder = store.folders.find((f) => f.id === id);
    if (folder) {
      return `<span class="folder-ic" style="color:${esc(folder.color || "var(--mu)")}">${icons.folder}</span><span>${esc(folder.name)}</span>`;
    }
  } else if (typeof scope === "string" && scope.startsWith("project:")) {
    const id = Number(scope.slice(8));
    const proj = store.projects.find((p) => p.id === id);
    if (proj) {
      return `<i class="dot" style="background:${esc(proj.color)}"></i><span>${esc(proj.name)}</span>`;
    }
  }
  return `<span>${t("analytics.allProjects")}</span>`;
}

function renderScopeTreeMenu(currentScope) {
  const rootProjects = store.projects.filter((p) => !p.folder_id);

  const folderItems = store.folders
    .map((f) => {
      const children = store.projects.filter((p) => p.folder_id === f.id);
      const fVal = `folder:${f.id}`;
      const fSel = currentScope === fVal;
      return `
        <div class="tree-group">
          <button type="button" role="option" aria-selected="${fSel}" class="tree-opt tree-folder ${fSel ? "is-selected" : ""}" data-scope-opt="${fVal}">
            <span class="folder-ic" style="color:${esc(f.color || "var(--mu)")}">${icons.folder}</span>
            <span class="tree-label">${esc(f.name)}</span>
            <span class="tree-meta">${children.length}</span>
          </button>
          ${
            children.length > 0
              ? `<div class="tree-branch">
                  ${children
                    .map((p) => {
                      const pVal = `project:${p.id}`;
                      const pSel = currentScope === pVal;
                      return `
                        <button type="button" role="option" aria-selected="${pSel}" class="tree-opt ${pSel ? "is-selected" : ""}" data-scope-opt="${pVal}">
                          <i class="dot" style="background:${esc(p.color)}"></i>
                          <span class="tree-label">${esc(p.name)}</span>
                        </button>
                      `;
                    })
                    .join("")}
                </div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  const rootItems = rootProjects
    .map((p) => {
      const pVal = `project:${p.id}`;
      const pSel = currentScope === pVal;
      return `
        <button type="button" role="option" aria-selected="${pSel}" class="tree-opt ${pSel ? "is-selected" : ""}" data-scope-opt="${pVal}">
          <i class="dot" style="background:${esc(p.color)}"></i>
          <span class="tree-label">${esc(p.name)}</span>
        </button>
      `;
    })
    .join("");

  const allSel = currentScope === "all";
  return `
    <button type="button" role="option" aria-selected="${allSel}" class="tree-opt ${allSel ? "is-selected" : ""}" data-scope-opt="all">
      <span class="tree-label">${t("analytics.allProjects")}</span>
    </button>
    ${folderItems || rootItems ? `<div class="tree-sep"></div>` : ""}
    ${folderItems}
    ${rootItems}
  `;
}

export function renderScopeSelect({ idPrefix, scope = "all", ariaLabel = t("analytics.scopeAria") }) {
  return `
    <div class="tree-select" id="${esc(idPrefix)}-wrap">
      <button type="button" id="${esc(idPrefix)}-trigger" class="tree-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(ariaLabel)}">
        <span class="tree-trigger-val">${resolveScopeTrigger(scope)}</span>
        <span class="tree-caret">${icons.chevron}</span>
      </button>
      <div id="${esc(idPrefix)}-menu" class="tree-menu" role="listbox" hidden>
        ${renderScopeTreeMenu(scope)}
      </div>
    </div>
  `;
}

export function bindScopeSelect(container, { idPrefix, onChange }) {
  closeAnyScopeSelect();

  const wrap = container.querySelector(`#${idPrefix}-wrap`);
  const trigger = container.querySelector(`#${idPrefix}-trigger`);
  const menu = container.querySelector(`#${idPrefix}-menu`);
  if (!wrap || !trigger || !menu) return;

  const options = [...menu.querySelectorAll("[data-scope-opt]")];

  const closeMenu = (restoreFocus = false) => {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", onOutsideClick);
    document.removeEventListener("keydown", onEsc);
    if (activeScopeCleanup === detach) activeScopeCleanup = null;
    if (restoreFocus && trigger.isConnected) trigger.focus();
  };

  const detach = () => {
    document.removeEventListener("click", onOutsideClick);
    document.removeEventListener("keydown", onEsc);
    if (menu.isConnected) menu.hidden = true;
    if (trigger.isConnected) trigger.setAttribute("aria-expanded", "false");
  };

  const openMenu = () => {
    closeAnyScopeSelect();
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    document.addEventListener("click", onOutsideClick);
    document.addEventListener("keydown", onEsc);
    activeScopeCleanup = detach;
    const activeOpt = menu.querySelector('[aria-selected="true"]') || options[0];
    if (activeOpt) activeOpt.focus();
  };

  const onOutsideClick = (e) => {
    if (!wrap.contains(e.target)) closeMenu(false);
  };

  const onEsc = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    }
  };

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.hidden) openMenu();
    else closeMenu(false);
  });

  trigger.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (menu.hidden) openMenu();
    }
  });

  menu.addEventListener("keydown", (e) => {
    if (!options.length) return;
    const idx = options.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      options[(idx + 1) % options.length].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      options[(idx - 1 + options.length) % options.length].focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      options[0].focus();
    } else if (e.key === "End") {
      e.preventDefault();
      options[options.length - 1].focus();
    }
  });

  options.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nextScope = btn.dataset.scopeOpt;
      closeMenu(false);
      onChange(nextScope);
    });
  });
}
