// Public page: the case catalog. Guests can look inside every case; opening one needs a login.
import { api } from "../api.js";
import { session } from "../session.js";
import { setBalance } from "../header.js";
import { loginPath } from "../router.js";
import { $, esc, fmt, pct, showModal, showError, spinnerHtml, runAction } from "../ui.js";

export async function casesPage(root) {
  const cases = await api("/cases");
  root.innerHTML = `<h2>Cases</h2>
    ${session.user ? "" : `<p class="notice">You are browsing as a guest. <a href="${"#" + loginPath("/cases")}">Log in</a> to open cases.</p>`}
    <div class="grid">${cases.map((c) => `
      <button type="button" class="card case" data-id="${c.id}">
        <img src="${esc(c.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <div class="name">${esc(c.name)}</div>
        <div class="coins">${fmt(c.price)}</div>
        <div class="muted">${c.skin_count} skins</div>
        ${c.owned > 0 ? `<div class="owned">You own ${c.owned} (free open)</div>` : ""}
      </button>`).join("")}</div>`;
  root.querySelectorAll(".case").forEach((el) => (el.onclick = () => openCaseModal(Number(el.dataset.id), root)));
}

function openCaseModal(id, pageRoot) {
  let changed = false;
  // after closing, reload the grid if the number of owned cases may have changed
  const box = showModal(`<div class="content"></div>`, () => {
    if (changed) casesPage(pageRoot).catch((e) => showError(pageRoot, e, () => casesPage(pageRoot)));
  });
  const content = $(".content", box);

  const load = async () => {
    content.innerHTML = spinnerHtml("Loading the case…");
    try {
      drawCase(content, await api("/cases/" + id), () => { changed = true; });
    } catch (e) {
      showError(content, e, load);
    }
  };
  load();
}

function drawCase(content, c, onOpened) {
  let owned = c.owned;
  content.innerHTML = `
    <h2>${esc(c.name)}</h2>
    <div class="roulette" hidden><div class="strip"></div><div class="pointer"></div></div>
    <div class="outcome"></div>
    <div class="toolbar actions"></div>
    <h3>Contents &amp; drop chances</h3>
    <div class="tiles">${c.skins.map((s) => `
      <div class="tile" style="--c:${esc(s.color)}"><img src="${esc(s.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <div>${esc(s.name)}</div><div class="muted">${esc(s.rarity_name)} · ${pct(s.chance)}</div></div>`).join("") || `<p class="muted">This case is empty.</p>`}</div>`;

  const actions = $(".actions", content);
  if (!session.user) {
    actions.innerHTML = `<a class="primary" href="#${loginPath("/cases")}">Log in to open this case</a>`;
    return;
  }
  actions.innerHTML = `<button type="button" class="primary"></button><span class="muted"></span>`;
  const button = $("button", actions);
  const hint = $("span", actions);
  const label = () => {
    button.textContent = owned > 0 ? `Open (free, you own ${owned})` : "Open for " + fmt(c.price);
    hint.textContent = "Your balance: " + fmt(session.user?.balance ?? 0);
  };
  label();

  button.onclick = () => runAction(button, async () => {
    $(".outcome", content).innerHTML = "";
    const res = await api(`/cases/${c.id}/open`, { method: "POST" });
    onOpened();
    if (res.free_open) owned = Math.max(0, owned - 1);
    setBalance(res.balance);
    await spin(content, c.skins, res.item); // the button stays disabled until the roulette stops
    label();
  });
}

// Visual roulette. The result is ALREADY decided by the server; this is only an animation.
function spin(content, skins, won) {
  return new Promise((resolve) => {
    const CELL = 150, WIN_INDEX = 38, TOTAL = 46;
    const pickRandom = () => {
      let r = Math.random(), acc = 0;
      for (const s of skins) { acc += s.chance; if (r <= acc) return s; }
      return skins[skins.length - 1];
    };
    const cells = Array.from({ length: TOTAL }, (_, i) => (i === WIN_INDEX ? { name: won.name, image_url: won.image_url, color: won.color } : { ...pickRandom() }));
    const roulette = $(".roulette", content), strip = $(".strip", content);
    strip.style.transition = "none";
    strip.style.transform = "translateX(0)";
    strip.innerHTML = cells.map((s) => `<div class="cell" style="--c:${esc(s.color)}"><img src="${esc(s.image_url)}" alt="" referrerpolicy="no-referrer"><span>${esc(s.name)}</span></div>`).join("");
    roulette.hidden = false;
    void strip.offsetWidth; // force reflow so the transition restarts
    const jitter = Math.floor(Math.random() * 100) - 50;
    const target = WIN_INDEX * CELL + CELL / 2 + jitter - roulette.clientWidth / 2;
    strip.style.transition = "transform 6s cubic-bezier(.12,.7,.1,1)";
    strip.style.transform = `translateX(${-target}px)`;
    setTimeout(() => {
      $(".outcome", content).innerHTML = `<div class="result" style="--c:${esc(won.color)}">
        <img src="${esc(won.image_url)}" alt="" referrerpolicy="no-referrer">
        <h3>${esc(won.name)}</h3>
        <div>${esc(won.rarity)} · ${esc(won.wear)} · float <span class="float">${esc(won.float)}</span></div>
        ${won.special ? `<span class="badge">${esc(won.special)}</span>` : ""}
        <div class="coins" style="margin-top:6px">Worth ${fmt(won.price)}</div></div>`;
      resolve();
    }, 6200);
  });
}
