// Protected page: trade-up contracts.
import { api } from "../api.js";
import { $, esc, fmt, pct, itemCard, showModal, spinnerHtml, runAction } from "../ui.js";

export async function contractsPage(root) {
  let items = await api("/inventory");
  const selected = new Set(); // item ids as strings
  let previewHtml = "";
  let previewRequest = 0;
  let tierFilter = "all";

  const draw = () => {
    const tiers = [...new Map(items.map((i) => [i.rarity_tier, i.rarity])).entries()].sort((a, b) => a[0] - b[0]);
    const shown = items.filter((i) => tierFilter === "all" || String(i.rarity_tier) === tierFilter);
    root.innerHTML = `<h2>Trade-up contract</h2>
      <p class="muted">Put exactly 10 items of the same rarity in. You get 1 item of the next rarity from a case your items came from.
      The new item's float is the <b>average</b> of your inputs (as a share of each skin's float range), so you can aim for a special float — like exactly 0.5.</p>
      <div class="toolbar">
        <select class="tier" aria-label="Rarity"><option value="all">All rarities</option>${tiers.map(([t, n]) => `<option value="${t}" ${String(t) === tierFilter ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
        <span class="spacer"></span>
        <span>${selected.size} / 10 selected</span>
        <button type="button" class="ghost clear">Clear</button>
        <button type="button" class="primary sign" ${selected.size === 10 ? "" : "disabled"}>Sign contract</button>
      </div>
      <div class="preview">${previewHtml}</div>
      ${shown.length ? `<div class="grid">${shown.map((i) => itemCard(i, selected.has(String(i.id)))).join("")}</div>` : `<p class="muted">No items.</p>`}`;

    $(".tier", root).onchange = (e) => { tierFilter = e.target.value; draw(); };
    $(".clear", root).onclick = () => { selected.clear(); refreshPreview(); };
    root.querySelectorAll(".item").forEach((el) => (el.onclick = () => {
      const id = el.dataset.id;
      if (selected.has(id)) selected.delete(id);
      else if (selected.size < 10) selected.add(id);
      refreshPreview();
    }));
    $(".sign", root).onclick = (e) => runAction(e.target, async () => {
      const { item: it } = await api("/contracts", { method: "POST", body: { ids: [...selected] } });
      selected.clear();
      previewHtml = "";
      items = await api("/inventory");
      draw();
      showModal(`<h2>Contract result</h2><div class="result" style="--c:${esc(it.color)}">
        <img src="${esc(it.image_url)}" alt="" referrerpolicy="no-referrer"><h3>${esc(it.name)}</h3>
        <div>${esc(it.rarity)} · ${esc(it.wear)} · float <span class="float">${esc(it.float)}</span></div>
        ${it.special ? `<span class="badge">${esc(it.special)}</span>` : ""}
        <div class="coins" style="margin-top:6px">Worth ${fmt(it.price)}</div></div>`);
    });
  };

  async function refreshPreview() {
    const request = ++previewRequest; // only the answer to the latest selection may be shown
    previewHtml = selected.size === 10 ? spinnerHtml("Calculating possible results…") : "";
    draw();
    if (selected.size !== 10) return;
    let html;
    try {
      const out = await api("/contracts/preview", { method: "POST", body: { ids: [...selected] } });
      html = `<div class="card" style="margin-bottom:14px"><b>Possible results</b>
        <table><tr><th>Item</th><th class="num">Chance</th><th class="num">Float</th><th>Wear</th><th class="num">Price</th></tr>
        ${out.map((o) => `<tr><td style="border-left:3px solid ${esc(o.color)}">${esc(o.name)} ${o.special ? `<span class="badge">${esc(o.special)}</span>` : ""}</td>
          <td class="num">${pct(o.chance)}</td><td class="num float">${esc(o.float)}</td><td>${esc(o.wear)}</td><td class="num">${fmt(o.price)}</td></tr>`).join("")}</table></div>`;
    } catch (e) {
      html = `<div class="error">${esc(e.message)}</div>`;
    }
    if (request !== previewRequest) return;
    previewHtml = html;
    draw();
  }
  draw();
}
