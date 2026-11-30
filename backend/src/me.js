const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("./db");
const { issueToken, parseNick, parsePassword } = require("./auth");
const { HttpError, wrap } = require("./util");
const { parseText, parseUrl, checkPatchBody } = require("./validate");

// "My account": the logged-in user and his one-to-one profile.
// server.js mounts this router at /api/me behind requireAuth. There is no user id in any URL:
// the id always comes from the verified token, so nobody can edit somebody else.
const router = express.Router();

async function findMe(id) {
  const { rows } = await pool.query(
    `SELECT u.id, u.nick, u.balance, u.is_admin, u.created_at, p.bio, p.avatar_url, p.updated_at
     FROM users u JOIN user_profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [id]
  );
  const { bio, avatar_url, updated_at, ...user } = rows[0];
  return { ...user, profile: { bio, avatar_url, updated_at } };
}

// GET /api/me: current user information
router.get(
  "/",
  wrap(async (req, res) => {
    res.json(await findMe(req.user.id));
  })
);

// PATCH /api/me  { nick }: change the username. The token stores only the user id, so it stays valid.
router.patch(
  "/",
  wrap(async (req, res) => {
    const body = checkPatchBody(req.body, ["nick"]);
    // a taken nick is refused by the unique index (23505 -> 409 in server.js)
    await pool.query("UPDATE users SET nick = $1 WHERE id = $2", [parseNick(body.nick), req.user.id]);
    res.json(await findMe(req.user.id));
  })
);

// PUT /api/me/password  { current_password, new_password }
// A wrong current password is 400, not 401: 401 means "your session is invalid" and logs the user out.
router.put(
  "/password",
  wrap(async (req, res) => {
    const { current_password, new_password } = req.body || {};
    if (typeof current_password !== "string") throw new HttpError(400, "current_password is required");
    const next = parsePassword(new_password);

    const { rows } = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.user.id]);
    if (!(await bcrypt.compare(current_password, rows[0].password_hash))) throw new HttpError(400, "Current password is wrong");
    if (current_password === next) throw new HttpError(400, "The new password must differ from the current one");

    // Raising token_version makes every older token invalid; the caller gets a fresh one.
    const hash = await bcrypt.hash(next, 10);
    const updated = await pool.query(
      "UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING token_version",
      [hash, req.user.id]
    );
    res.json({ token: issueToken(req.user.id, updated.rows[0].token_version) });
  })
);

// ---------- profile (one-to-one with the user) ----------

async function findProfile(userId) {
  const { rows } = await pool.query("SELECT user_id, bio, avatar_url, updated_at FROM user_profiles WHERE user_id = $1", [userId]);
  return rows[0];
}

function parseProfileBody(body) {
  const { bio, avatar_url } = body || {};
  return {
    bio: parseText(bio, "bio", { max: 500 }),
    avatar_url: avatar_url === "" ? "" : parseUrl(avatar_url, "avatar_url"), // empty string = no avatar
  };
}

async function saveProfile(userId, p) {
  await pool.query("UPDATE user_profiles SET bio = $1, avatar_url = $2, updated_at = now() WHERE user_id = $3", [
    p.bio,
    p.avatar_url,
    userId,
  ]);
}

router.get(
  "/profile",
  wrap(async (req, res) => {
    res.json(await findProfile(req.user.id));
  })
);

// There is no POST: every user gets exactly one profile when he registers.
router.put(
  "/profile",
  wrap(async (req, res) => {
    await saveProfile(req.user.id, parseProfileBody(req.body));
    res.json(await findProfile(req.user.id));
  })
);

router.patch(
  "/profile",
  wrap(async (req, res) => {
    const body = checkPatchBody(req.body, ["bio", "avatar_url"]);
    const current = await findProfile(req.user.id);
    await saveProfile(req.user.id, parseProfileBody({ ...current, ...body }));
    res.json(await findProfile(req.user.id));
  })
);

// DELETE clears the profile. The row itself stays, so the one-to-one link is never broken.
router.delete(
  "/profile",
  wrap(async (req, res) => {
    await saveProfile(req.user.id, { bio: "", avatar_url: "" });
    res.status(204).end();
  })
);

module.exports = { router };
