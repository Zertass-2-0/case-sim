// Admin-only page: give coins, cases and skins to players.
import { api } from "../api.js";
import { session } from "../session.js";
import { setBalance } from "../header.js";
import { $, esc, fmt, onSubmit, toast } from "../ui.js";

export async function adminPage(root) {
  const [users, skins, cases] = await Promise.all([api("/admin/users"), api("/admin/skins"), api("/cases")]);
  const form = (act, title, fields, button) => `<div class="card"><h3 class="first">${title}</h3>
    <form data-act="${act}" novalidate><label>Player nick</label><input name="nick" list="nicks">${fields}
    <div class="error" role="alert"></div><button class="primary" type="submit">${button}</button></form></div>`;

  root.innerHTML = `<h2>Admin panel</h2>
    <datalist id="nicks">${users.map((u) => `<option value="${esc(u.nick)}">`).join("")}</datalist>
    <div class="two">
      ${form("money", "Give / take coins", `<label>Amount (negative = take away)</label><input name="amount" type="number" step="1">`, "Apply")}
      ${form("case", "Give cases", `<label>Case</label><select name="caseId">${cases.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
        <label>Quantity</label><input name="qty" type="number" min="1" max="1000" value="1">`, "Give")}
      ${form("skin", "Give a skin", `<label>Skin</label><select name="skinId">${skins.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.rarity)})</option>`).join("")}</select>
        <label>Float (optional, empty = random; e.g. 0.5)</label><input name="float" placeholder="random">`, "Give")}
      <div class="card"><h3 class="first">Players</h3><table><tr><th>Nick</th><th class="num">Coins</th><th class="num">Items</th><th class="num">Cases</th></tr>
        ${users.map((u) => `<tr><td>${esc(u.nick)}${u.is_admin ? " ★" : ""}</td><td class="num">${fmt(u.balance)}</td><td class="num">${u.items}</td><td class="num">${u.cases}</td></tr>`).join("")}</table></div>
    </div>`;

  root.querySelectorAll("form[data-act]").forEach((f) => onSubmit(f, async (data) => {
    if (data.amount !== undefined) data.amount = Number(data.amount);
    if (data.qty !== undefined) data.qty = Number(data.qty);
    if (data.float === "") delete data.float;
    const out = await api("/admin/" + f.dataset.act, { method: "POST", body: data });
    toast("Done: " + JSON.stringify(out));
    if (out.nick?.toLowerCase() === session.user?.nick.toLowerCase() && out.balance !== undefined) setBalance(out.balance);
    await adminPage(root);
  }));
}
