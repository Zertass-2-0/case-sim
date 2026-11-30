// Client-side router with route protection.
// The address looks like http://localhost:8080/#/profile. The part after # never goes to the server;
// changing it fires "hashchange" and we draw another page without reloading.
//
// IMPORTANT: this protection is for CONVENIENCE (don't show pages that can't work). Anybody can change
// JavaScript in his own browser. The data is protected by the backend, which checks the token itself.
import { api } from "./api.js";
import { session } from "./session.js";
import { closeModal, spinnerHtml, showError } from "./ui.js";
import { loginPage, registerPage } from "./pages/auth.js";
import { casesPage } from "./pages/cases.js";
import { inventoryPage } from "./pages/inventory.js";
import { contractsPage } from "./pages/contracts.js";
import { leaderboardPage, historyPage } from "./pages/stats.js";
import { profilePage } from "./pages/profile.js";
import { adminPage } from "./pages/admin.js";
import { renderHeader } from "./header.js";

// auth: only for logged-in users; admin: only for admins; guestOnly: pointless when logged in
export const ROUTES = {
  "/cases": { title: "Cases", page: casesPage },
  "/inventory": { title: "Inventory", page: inventoryPage, auth: true },
  "/contracts": { title: "Contracts", page: contractsPage, auth: true },
  "/leaderboard": { title: "Leaderboard", page: leaderboardPage, auth: true },
  "/history": { title: "History", page: historyPage, auth: true },
  "/profile": { title: "Profile", page: profilePage, auth: true },
  "/admin": { title: "Admin", page: adminPage, auth: true, admin: true },
  "/login": { title: "Log in", page: loginPage, guestOnly: true },
  "/register": { title: "Sign up", page: registerPage, guestOnly: true },
};

// "#/login?next=%2Fprofile" -> { path: "/login", query: URLSearchParams }
export function currentLocation() {
  const [path, query = ""] = location.hash.slice(1).split("?");
  return { path: path || "/cases", query: new URLSearchParams(query) };
}

export function navigate(path, { replace = false } = {}) {
  const hash = "#" + path;
  if (location.hash === hash) return render();
  if (replace) location.replace(hash); // redirects must not stay in the Back history
  else location.hash = hash;
}

// Where to send somebody after login. Only our own pages are accepted, never a value taken as it is.
export function afterLoginPath(query) {
  const next = query.get("next");
  return next && Object.hasOwn(ROUTES, next) && !ROUTES[next].guestOnly ? next : "/profile";
}

export const loginPath = (next) => "/login?next=" + encodeURIComponent(next);

// Loads the current user once; the result stays in session.user.
export async function loadUser() {
  if (!session.token || session.user) return;
  const user = await api("/me");
  if (session.token) session.user = user;
}

let renderId = 0;

export async function render() {
  const id = ++renderId;
  const { path, query } = currentLocation();
  const route = ROUTES[path];
  if (!route) return navigate("/cases", { replace: true });

  closeModal({ silent: true });
  // Every render gets a NEW box. If the user leaves while a page is still loading, the old page writes
  // into its old box, which is no longer on the screen, instead of overwriting the new page.
  const root = document.createElement("div");
  root.innerHTML = spinnerHtml();
  document.getElementById("app").replaceChildren(root);
  renderHeader(path);

  try {
    await loadUser();
    if (id !== renderId) return;
    renderHeader(path);

    // ---------- route guards ----------
    if (route.auth && !session.user) return navigate(loginPath(path), { replace: true });
    if (route.guestOnly && session.user) return navigate(afterLoginPath(query), { replace: true });
    if (route.admin && !session.user.is_admin) {
      root.innerHTML = `<div class="card state"><h2>Admins only</h2><p>Your account can't open this page.</p></div>`;
      return;
    }

    document.title = `${route.title} · CaseSim`;
    await route.page(root, { query });
  } catch (error) {
    // 401 = the session expired: api.js has already started the redirect to the login page
    if (id !== renderId || (error.status === 401 && !session.token)) return;
    showError(root, error, render);
    renderHeader(path);
  }
}
