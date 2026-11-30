// Protected pages: leaderboard and transaction history (read only).
import { api } from "../api.js";
import { esc, fmt } from "../ui.js";

export async function leaderboardPage(root) {
  const lb = await api("/leaderboard");
  root.innerHTML = `<div class="two">
    <div class="card"><h2>Cleanest floats</h2><table><tr><th>#</th><th>Item</th><th>Owner</th><th class="num">Float</th></tr>
      ${lb.cleanest.map((r, i) => `<tr><td>${i + 1}</td><td style="border-left:3px solid ${esc(r.color)}">${esc(r.name)}</td><td>${esc(r.nick)}</td><td class="num float">${esc(r.float)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Nothing yet</td></tr>`}</table></div>
    <div class="card"><h2>Richest players</h2><table><tr><th>#</th><th>Player</th><th class="num">Coins</th><th class="num">Items</th></tr>
      ${lb.richest.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.nick)}</td><td class="num">${fmt(r.balance)}</td><td class="num">${r.items}</td></tr>`).join("")}</table></div></div>`;
}

export async function historyPage(root) {
  const rows = await api("/transactions");
  root.innerHTML = `<h2>Last transactions</h2><div class="card"><table><tr><th>When</th><th>Type</th><th>Note</th><th class="num">Coins</th></tr>
    ${rows.map((r) => `<tr><td>${esc(new Date(r.created_at).toLocaleString())}</td><td>${esc(r.kind)}</td><td>${esc(r.note || "")}</td>
      <td class="num" style="color:${r.amount < 0 ? "var(--bad)" : r.amount > 0 ? "var(--good)" : "inherit"}">${r.amount > 0 ? "+" : ""}${fmt(r.amount)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Nothing yet</td></tr>`}</table></div>`;
}
