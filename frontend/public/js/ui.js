// Small building blocks shared by the pages.
export const $ = (sel, root = document) => root.querySelector(sel);
// Everything that comes from the server or the user goes through esc() before it is put into HTML (XSS).
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (n) => Number(n).toLocaleString("en-US");
export const pct = (x) => (x * 100).toFixed(x < 0.001 ? 3 : 2) + "%";

// ---------- loading and errors ----------
export const spinnerHtml = (text = "Loading…") => `<div class="loading" role="status"><span class="spinner"></span>${esc(text)}</div>`;

export function showError(root, error, onRetry) {
  root.innerHTML = `<div class="card state" role="alert">
    <h2>Something went wrong</h2>
    <p>${esc(error.message)}</p>
    <button class="primary" type="button">Try again</button>
  </div>`;
  $("button", root).onclick = onRetry;
}

export function toast(msg, kind = "ok") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = kind === "err" ? "err" : "ok";
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 3500);
}

// Runs an action while its button is disabled and shows a spinner: no double submits.
export async function withBusy(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  button.classList.add("busy");
  try {
    await action();
  } finally {
    button.disabled = false;
    button.classList.remove("busy");
  }
}

// For click handlers: busy button + errors shown as a toast.
export const runAction = (button, action) => withBusy(button, action).catch((e) => toast(e.message, "err"));

// For forms: busy submit button + the error message shown inside the form (element .error).
export function onSubmit(form, action) {
  const errorBox = $(".error", form);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    errorBox.textContent = "";
    withBusy($('button[type="submit"]', form), () => action(Object.fromEntries(new FormData(form)))).catch((err) => {
      errorBox.textContent = err.message;
    });
  });
}

// ---------- shared pieces ----------
export function itemCard(it, selected) {
  return `<div class="card item ${selected ? "selected" : ""}" data-id="${esc(it.id)}" style="--c:${esc(it.color)}">
    <img src="${esc(it.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">
    <div class="name">${esc(it.name)}</div>
    <div class="meta"><span>${esc(it.wear)}</span><span class="price">${fmt(it.price)}</span></div>
    <div class="meta"><span class="float">${esc(it.float)}</span><span>${esc(it.rarity)}</span></div>
    ${it.special ? `<span class="badge">${esc(it.special)}</span>` : ""}
  </div>`;
}

let modalOnClose = null;

export function showModal(html, onClose) {
  const m = $("#modal");
  m.innerHTML = `<div class="box"><button class="ghost close" type="button">Close</button>${html}</div>`;
  m.hidden = false;
  modalOnClose = onClose;
  $(".close", m).onclick = () => closeModal();
  m.onclick = (e) => { if (e.target === m) closeModal(); };
  return m.firstElementChild; // a new element every time, so a late answer can't write into the next modal
}

// silent: used by the router when the page changes (no "after close" reload)
export function closeModal({ silent = false } = {}) {
  const m = $("#modal");
  const callback = modalOnClose;
  modalOnClose = null;
  m.hidden = true;
  m.innerHTML = "";
  if (callback && !silent) callback();
}
