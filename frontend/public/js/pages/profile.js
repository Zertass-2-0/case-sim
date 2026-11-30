// Protected page: current user information, change username, change password, edit the profile.
import { api } from "../api.js";
import { session } from "../session.js";
import { renderHeader } from "../header.js";
import { $, esc, fmt, onSubmit, runAction, toast } from "../ui.js";

export async function profilePage(root) {
  // always fresh from the server, not the copy loaded at start
  const me = await api("/me");
  session.user = me;
  renderHeader("/profile");

  root.innerHTML = `
    <h2>Profile</h2>
    <div class="two">
      <section class="card">
        <div class="who">
          <div class="avatar" id="avatar"></div>
          <div><h3 id="who-nick"></h3><div class="muted">${me.is_admin ? "Administrator" : "Player"}</div></div>
        </div>
        <table>
          <tr><th>User id</th><td class="num">${esc(me.id)}</td></tr>
          <tr><th>Balance</th><td class="num">${fmt(me.balance)}</td></tr>
          <tr><th>Member since</th><td class="num">${esc(new Date(me.created_at).toLocaleDateString())}</td></tr>
        </table>
        <p id="who-bio" class="bio"></p>
      </section>

      <section class="card">
        <h3 class="first">Change username</h3>
        <form id="nick-form" novalidate>
          <label for="new-nick">New username (3-20: letters, digits, _)</label>
          <input id="new-nick" name="nick" autocomplete="username" maxlength="20" value="${esc(me.nick)}">
          <div class="error" role="alert"></div>
          <button class="primary" type="submit">Save username</button>
        </form>
      </section>

      <section class="card">
        <h3 class="first">Change password</h3>
        <form id="password-form" novalidate>
          <label for="current">Current password</label>
          <input id="current" name="current" type="password" autocomplete="current-password" maxlength="72">
          <label for="fresh">New password (6-72 characters)</label>
          <input id="fresh" name="fresh" type="password" autocomplete="new-password" maxlength="72">
          <label for="repeat">Repeat the new password</label>
          <input id="repeat" name="repeat" type="password" autocomplete="new-password" maxlength="72">
          <div class="error" role="alert"></div>
          <button class="primary" type="submit">Change password</button>
          <p class="muted">All your other devices will be logged out.</p>
        </form>
      </section>

      <section class="card">
        <h3 class="first">About me</h3>
        <form id="profile-form" novalidate>
          <label for="bio">Bio (up to 500 characters)</label>
          <textarea id="bio" name="bio" rows="3" maxlength="500"></textarea>
          <label for="avatar_url">Avatar image URL (optional, https://…)</label>
          <input id="avatar_url" name="avatar_url" maxlength="1000">
          <div class="error" role="alert"></div>
          <button class="primary" type="submit">Save profile</button>
          <button class="ghost" type="button" id="clear-profile">Clear</button>
        </form>
      </section>
    </div>`;

  // The top card is redrawn from `me` after every change.
  const drawCard = () => {
    $("#who-nick", root).textContent = me.nick;
    $("#who-bio", root).textContent = me.profile.bio || "No bio yet.";
    $("#avatar", root).innerHTML = me.profile.avatar_url
      ? `<img src="${esc(me.profile.avatar_url)}" alt="Avatar" referrerpolicy="no-referrer">`
      : `<span>${esc(me.nick[0].toUpperCase())}</span>`;
  };
  const fillProfileForm = () => {
    $("#bio", root).value = me.profile.bio;
    $("#avatar_url", root).value = me.profile.avatar_url;
  };
  drawCard();
  fillProfileForm();

  onSubmit($("#nick-form", root), async ({ nick }) => {
    if (nick === me.nick) throw new Error("This is already your username.");
    Object.assign(me, await api("/me", { method: "PATCH", body: { nick } }));
    drawCard();
    renderHeader("/profile");
    toast("Username updated");
  });

  onSubmit($("#password-form", root), async ({ current, fresh, repeat }) => {
    if (!current) throw new Error("Enter your current password.");
    if (fresh.length < 6) throw new Error("The new password must be at least 6 characters.");
    if (fresh !== repeat) throw new Error("The new passwords don't match.");
    const { token } = await api("/me/password", { method: "PUT", body: { current_password: current, new_password: fresh } });
    session.setToken(token); // the old token stopped working: keep the new one, or we would be logged out
    $("#password-form", root).reset();
    toast("Password changed");
  });

  onSubmit($("#profile-form", root), async ({ bio, avatar_url }) => {
    const saved = await api("/me/profile", { method: "PUT", body: { bio, avatar_url: avatar_url.trim() } });
    me.profile = saved;
    drawCard();
    fillProfileForm();
    toast("Profile saved");
  });

  $("#clear-profile", root).onclick = (e) => runAction(e.target, async () => {
    await api("/me/profile", { method: "DELETE" });
    me.profile = { bio: "", avatar_url: "" };
    drawCard();
    fillProfileForm();
    toast("Profile cleared");
  });
}
