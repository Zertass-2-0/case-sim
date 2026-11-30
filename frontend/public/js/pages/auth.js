// Log in and sign up. Both receive a JWT from the server.
import { api } from "../api.js";
import { session } from "../session.js";
import { navigate, afterLoginPath, loadUser } from "../router.js";
import { $, esc, onSubmit } from "../ui.js";

function authForm(root, { query, mode }) {
  const isLogin = mode === "login";
  const next = query.get("next");
  const suffix = next ? "?next=" + encodeURIComponent(next) : "";
  root.innerHTML = `
    <div class="card auth">
      <h2>${isLogin ? "Log in" : "Create account"}</h2>
      ${next ? `<p class="notice">Log in to open <b>${esc(next)}</b>.</p>` : ""}
      <form novalidate>
        <label for="nick-input">Nick</label>
        <input id="nick-input" name="nick" autocomplete="username" maxlength="20">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="${isLogin ? "current-password" : "new-password"}" maxlength="72">
        <div class="error" role="alert"></div>
        <button class="primary wide" type="submit">${isLogin ? "Log in" : "Create account"}</button>
      </form>
      <p class="muted">${isLogin
        ? `No account? <a href="#/register${suffix}">Sign up</a>`
        : `Already registered? <a href="#/login${suffix}">Log in</a>`}</p>
      <p class="muted">Virtual currency only.</p>
    </div>`;

  onSubmit($("form", root), async ({ nick, password }) => {
    // the server validates everything again; this only saves a useless request
    if (!nick || !password) throw new Error("Enter your nick and password.");
    const data = await api(isLogin ? "/auth/login" : "/auth/register", { method: "POST", body: { nick, password } });
    session.setToken(data.token);
    await loadUser();
    navigate(afterLoginPath(query), { replace: true });
  });
}

export const loginPage = (root, ctx) => authForm(root, { ...ctx, mode: "login" });
export const registerPage = (root, ctx) => authForm(root, { ...ctx, mode: "register" });
