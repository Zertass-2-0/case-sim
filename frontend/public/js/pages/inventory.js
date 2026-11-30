// Protected page: the player's items, sorting and selling.
import { api } from "../api.js";
import { setBalance } from "../header.js";
import { $, esc, fmt, itemCard, runAction, toast } from "../ui.js";

const SORTS = {
  new: ["Newest", () => 0],
  price: ["Price (high first)", (a, b) => b.price - a.price],
  floatLow: ["Float (lowest first)", (a, b) => Number(a.float) - Number(b.float)],
  rarity: ["Rarity (high first)", (a, b) => b.rarity_tier - a.rarity_tier || b.price - a.price],
};

export async function inventoryPage(root) {
  let items = await api("/inventory");
  const selected = new Set(); // item ids, kept as strings (the API sends BIGINT ids as strings)
  let sort = "new";

  const draw = () => {
    const list = [...items].sort(SORTS[sort][1]);
    const total = items.filter((i) => selected.has(String(i.id))).reduce((s, i) => s + i.price, 0);
    root.innerHTML = `<h2>Inventory <span class="muted">(${items.length} items, worth ${fmt(items.reduce((s, i) => s + i.price, 0))})</span></h2>
      <div class="toolbar">
        <select class="sort" aria-label="Sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === sort ? "selected" : ""}>${esc(v[0])}</option>`).join("")}</select>
        <button type="button" class="ghost all">Select all</button><button type="button" class="ghost none">Clear</button>
        <span class="spacer"></span>
        <span class="muted">${selected.size} selected · ${fmt(total)} coins</span>
        <button type="button" class="primary sell" ${selected.size ? "" : "disabled"}>Sell selected</button>
      </div>
      ${items.length
        ? `<div class="grid">${list.map((i) => itemCard(i, selected.has(String(i.id)))).join("")}</div>`
        : `<p class="muted">Your inventory is empty. <a href="#/cases">Open some cases!</a></p>`}`;

    $(".sort", root).onchange = (e) => { sort = e.target.value; draw(); };
    $(".all", root).onclick = () => { items.forEach((i) => selected.add(String(i.id))); draw(); };
    $(".none", root).onclick = () => { selected.clear(); draw(); };
    root.querySelectorAll(".item").forEach((el) => (el.onclick = () => {
      const id = el.dataset.id;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      draw();
    }));
    $(".sell", root).onclick = (e) => runAction(e.target, async () => {
      const res = await api("/inventory/sell", { method: "POST", body: { ids: [...selected] } });
      setBalance(res.balance);
      toast(`Sold ${res.sold} item(s) for ${fmt(res.earned)} coins`);
      selected.clear();
      items = await api("/inventory");
      draw();
    });
  };
  draw();
}
