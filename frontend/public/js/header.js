// The top bar: links depend on whether somebody is logged in.
import { session } from "./session.js";
import { $, esc, fmt } from "./ui.js";

const GUEST_LINKS = [["/cases", "Cases"]];
const USER_LINKS = [["/cases", "Cases"], ["/inventory", "Inventory"], ["/contracts", "Contracts"], ["/leaderboard", "Leaderboard"], ["/history", "History"], ["/profile", "Profile"]];

export function renderHeader(activePath) {
  const user = session.user;
  const links = user ? (user.is_admin ? [...USER_LINKS, ["/admin", "Admin"]] : USER_LINKS) : GUEST_LINKS;
  $("#tabs").innerHTML = links
    .map(([path, label]) => `<a href="#${path}" class="${path === activePath ? "active" : ""}">${label}</a>`)
    .join("");

  // session.token without a user = the server could not be reached yet: still offer "Log out"
  $("#guestbox").hidden = Boolean(session.token);
  $("#userbox").hidden = !session.token;
  $("#nick").innerHTML = user ? `<a href="#/profile">${esc(user.nick)}</a>${user.is_admin ? " (admin)" : ""}` : "";
  $("#balance").hidden = !user;
  $("#balance").textContent = user ? fmt(user.balance) : "";
}

export function setBalance(balance) {
  if (!session.user) return;
  session.user.balance = balance;
  $("#balance").textContent = fmt(balance);
}
