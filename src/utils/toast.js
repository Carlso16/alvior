let toastTimer = null;

export function showToast(message, { tone = "error", duration = 3600 } = {}) {
  let el = document.getElementById("tf-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "tf-toast";
    el.className = "tf-toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }

  el.textContent = String(message ?? "");
  el.dataset.tone = tone;
  el.classList.add("is-visible");

  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.remove("is-visible");
    toastTimer = null;
  }, duration);
}
