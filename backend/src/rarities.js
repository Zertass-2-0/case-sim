const express = require("express");
const { pool, withTransaction } = require("./db");
const { requireAuth, requireAdmin } = require("./auth");
const { HttpError, wrap, parseId } = require("./util");
const { parseText, parseWhole, checkPatchBody } = require("./validate");

// REST resource "rarities". Reading is PUBLIC, every change needs a logged-in admin.
const router = express.Router();
const adminOnly = [requireAuth, requireAdmin];

const FIELDS = ["code", "name", "color", "item_type", "tier", "drop_weight", "base_price"];
const SELECT_RARITY = `SELECT id, ${FIELDS.join(", ")} FROM rarities`;

async function findRarity(id) {
  const { rows } = await pool.query(`${SELECT_RARITY} WHERE id = $1`, [id]);
  if (!rows[0]) throw new HttpError(404, "Rarity not found");
  return rows[0];
}

// A grade either drops from cases (tier, drop_weight and base_price are all numbers)
// or is reference-only (all three are null). A mix would break the game math.
function parseRarityBody(body) {
  const b = body || {};
  const code = parseText(b.code, "code", { min: 3, max: 60 });
  if (!/^[a-z0-9_]+$/.test(code)) throw new HttpError(400, "code may contain only a-z, 0-9 and _");
  const color = parseText(b.color, "color", { min: 7, max: 7 });
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new HttpError(400, "color must look like #4b69ff");
  if (b.item_type !== "weapon" && b.item_type !== "agent") throw new HttpError(400, 'item_type must be "weapon" or "agent"');

  const game = [b.tier, b.drop_weight, b.base_price];
  const reference = game.every((v) => v === null);
  if (!reference) {
    if (b.item_type !== "weapon") throw new HttpError(400, "Only weapon grades can drop: send tier, drop_weight, base_price as null");
    parseWhole(b.tier, "tier", { min: 1, max: 100 });
    parseWhole(b.drop_weight, "drop_weight", { min: 1, max: 1000000 });
    parseWhole(b.base_price, "base_price", { min: 1, max: 1000000 });
  }
  return {
    code,
    name: parseText(b.name, "name", { min: 1, max: 60 }),
    color,
    item_type: b.item_type,
    tier: b.tier,
    drop_weight: b.drop_weight,
    base_price: b.base_price,
  };
}

const values = (r) => FIELDS.map((f) => r[f]);

async function updateRarity(id, r) {
  await withTransaction(async (c) => {
    const { rowCount } = await c.query("SELECT 1 FROM rarities WHERE id = $1 FOR UPDATE", [id]);
    if (rowCount === 0) throw new HttpError(404, "Rarity not found");
    if (r.tier === null) {
      const used = await c.query("SELECT 1 FROM skins WHERE rarity_id = $1 LIMIT 1", [id]);
      if (used.rowCount > 0) throw new HttpError(409, "Skins use this rarity, so it can't become reference-only");
    }
    await c.query(`UPDATE rarities SET ${FIELDS.map((f, i) => `${f} = $${i + 1}`).join(", ")} WHERE id = $${FIELDS.length + 1}`, [
      ...values(r),
      id,
    ]);
  });
}

// LIST  GET /api/rarities   (public): lowest tier first, reference grades (tier null) last
router.get(
  "/",
  wrap(async (_req, res) => {
    const { rows } = await pool.query(`${SELECT_RARITY} ORDER BY tier, id`);
    res.json(rows);
  })
);

// GET BY ID  GET /api/rarities/:id   (public)
router.get(
  "/:id",
  wrap(async (req, res) => {
    res.json(await findRarity(parseId(req.params.id)));
  })
);

// CREATE  POST /api/rarities   (admin)
router.post(
  "/",
  adminOnly,
  wrap(async (req, res) => {
    const r = parseRarityBody(req.body);
    const { rows } = await pool.query(
      `INSERT INTO rarities (${FIELDS.join(", ")}) VALUES (${FIELDS.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
      values(r)
    );
    res.status(201).location(`/api/rarities/${rows[0].id}`).json(await findRarity(rows[0].id));
  })
);

// UPDATE  PUT /api/rarities/:id   (admin): all fields
router.put(
  "/:id",
  adminOnly,
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    await updateRarity(id, parseRarityBody(req.body));
    res.json(await findRarity(id));
  })
);

// PARTIAL UPDATE  PATCH /api/rarities/:id   (admin)
router.patch(
  "/:id",
  adminOnly,
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    const body = checkPatchBody(req.body, FIELDS);
    const current = await findRarity(id);
    await updateRarity(id, parseRarityBody({ ...current, ...body }));
    res.json(await findRarity(id));
  })
);

// DELETE  DELETE /api/rarities/:id   (admin). If skins use it, the foreign key refuses -> 409.
router.delete(
  "/:id",
  adminOnly,
  wrap(async (req, res) => {
    const result = await pool.query("DELETE FROM rarities WHERE id = $1", [parseId(req.params.id)]);
    if (result.rowCount === 0) throw new HttpError(404, "Rarity not found");
    res.status(204).end();
  })
);

module.exports = { router };
