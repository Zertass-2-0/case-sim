const express = require("express");
const { pool, withTransaction } = require("./db");
const { requireAuth, requireAdmin, optionalAuth } = require("./auth");
const { HttpError, wrap, parseId } = require("./util");
const { parseText, parseUrl, parseWhole, checkPatchBody } = require("./validate");

// REST resource "cases". Reading is PUBLIC, every change needs a logged-in admin.
// Also manages the many-to-many link between cases and skins (table case_skins).
// (Opening a case is a game action and lives in game.js.)
const router = express.Router();
const adminOnly = [requireAuth, requireAdmin];

// $1 is the id of the viewer (NULL for a guest): "owned" is how many unopened cases that player has.
const SELECT_CASE = `SELECT c.id, c.name, c.image_url, c.price,
       COALESCE(uc.qty, 0) AS owned,
       (SELECT count(*)::int FROM case_skins cs WHERE cs.case_id = c.id) AS skin_count
  FROM cases c
  LEFT JOIN user_cases uc ON uc.case_id = c.id AND uc.user_id = $1`;

async function findCase(id, userId = null) {
  const { rows } = await pool.query(`${SELECT_CASE} WHERE c.id = $2`, [userId, id]);
  if (!rows[0]) throw new HttpError(404, "Case not found");
  return rows[0];
}

function parseCaseBody(body) {
  const { name, image_url, price } = body || {};
  return {
    name: parseText(name, "name", { min: 1, max: 100 }),
    image_url: parseUrl(image_url, "image_url"),
    price: parseWhole(price, "price", { min: 1, max: 1000000 }),
  };
}

async function updateCase(id, c) {
  const result = await pool.query("UPDATE cases SET name = $1, image_url = $2, price = $3 WHERE id = $4", [
    c.name,
    c.image_url,
    c.price,
    id,
  ]);
  if (result.rowCount === 0) throw new HttpError(404, "Case not found");
}

// LIST  GET /api/cases   (public)
router.get(
  "/",
  optionalAuth,
  wrap(async (req, res) => {
    const { rows } = await pool.query(`${SELECT_CASE} ORDER BY c.id`, [req.user?.id ?? null]);
    res.json(rows);
  })
);

// GET BY ID  GET /api/cases/:id   (public): the case, its skins and the drop chance of every skin
router.get(
  "/:id",
  optionalAuth,
  wrap(async (req, res) => {
    const found = await findCase(parseId(req.params.id), req.user?.id ?? null);
    const { rows: skins } = await pool.query(
      `SELECT s.id, s.name, s.image_url, s.min_float, s.max_float,
              r.name AS rarity_name, r.color, r.tier, r.drop_weight
       FROM case_skins cs JOIN skins s ON s.id = cs.skin_id JOIN rarities r ON r.id = s.rarity_id
       WHERE cs.case_id = $1
       ORDER BY r.tier DESC, s.name`,
      [found.id]
    );
    // chance = (rarity weight / sum of weights of the rarities PRESENT in this case) / skins of that rarity
    const weightByTier = new Map();
    const countByTier = new Map();
    for (const s of skins) {
      weightByTier.set(s.tier, s.drop_weight);
      countByTier.set(s.tier, (countByTier.get(s.tier) || 0) + 1);
    }
    const totalWeight = [...weightByTier.values()].reduce((a, b) => a + b, 0);
    res.json({
      ...found,
      skins: skins.map((s) => ({
        ...s,
        chance: weightByTier.get(s.tier) / totalWeight / countByTier.get(s.tier),
      })),
    });
  })
);

// CREATE  POST /api/cases   (admin). A new case is empty: add skins with PUT /:id/skins/:skinId
router.post(
  "/",
  adminOnly,
  wrap(async (req, res) => {
    const c = parseCaseBody(req.body);
    const { rows } = await pool.query("INSERT INTO cases (name, image_url, price) VALUES ($1,$2,$3) RETURNING id", [
      c.name,
      c.image_url,
      c.price,
    ]);
    res.status(201).location(`/api/cases/${rows[0].id}`).json(await findCase(rows[0].id));
  })
);

// UPDATE  PUT /api/cases/:id   (admin): all fields
router.put(
  "/:id",
  adminOnly,
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    await updateCase(id, parseCaseBody(req.body));
    res.json(await findCase(id));
  })
);

// PARTIAL UPDATE  PATCH /api/cases/:id   (admin): only the sent fields
router.patch(
  "/:id",
  adminOnly,
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    const body = checkPatchBody(req.body, ["name", "image_url", "price"]);
    const current = await findCase(id);
    await updateCase(id, parseCaseBody({ ...current, ...body }));
    res.json(await findCase(id));
  })
);

// DELETE  DELETE /api/cases/:id   (admin)
// The foreign key of user_cases is ON DELETE CASCADE, so the database alone would silently take away
// players' unopened cases. That is why we check first, with the case row locked.
router.delete(
  "/:id",
  adminOnly,
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    await withTransaction(async (c) => {
      const { rowCount } = await c.query("SELECT 1 FROM cases WHERE id = $1 FOR UPDATE", [id]);
      if (rowCount === 0) throw new HttpError(404, "Case not found");
      const owned = await c.query("SELECT 1 FROM user_cases WHERE case_id = $1 AND qty > 0 LIMIT 1", [id]);
      if (owned.rowCount > 0) throw new HttpError(409, "Players own unopened copies of this case, so it can't be deleted");
      await c.query("DELETE FROM cases WHERE id = $1", [id]);
    });
    res.status(204).end();
  })
);

// ---------- many-to-many: which skins a case contains ----------

// PUT /api/cases/:id/skins/:skinId   (admin): add the link. Repeating it changes nothing (idempotent).
router.put(
  "/:id/skins/:skinId",
  adminOnly,
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    await findCase(id);
    const skin = await pool.query("SELECT 1 FROM skins WHERE id = $1", [req.params.skinId]);
    if (skin.rowCount === 0) throw new HttpError(404, "Skin not found");
    await pool.query("INSERT INTO case_skins (case_id, skin_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [id, req.params.skinId]);
    res.json(await findCase(id));
  })
);

// DELETE /api/cases/:id/skins/:skinId   (admin): remove the link; the case and the skin stay
router.delete(
  "/:id/skins/:skinId",
  adminOnly,
  wrap(async (req, res) => {
    const result = await pool.query("DELETE FROM case_skins WHERE case_id = $1 AND skin_id = $2", [
      parseId(req.params.id),
      req.params.skinId,
    ]);
    if (result.rowCount === 0) throw new HttpError(404, "This case does not contain this skin");
    res.status(204).end();
  })
);

module.exports = { router };
