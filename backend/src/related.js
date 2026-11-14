const express = require("express");
const { pool } = require("./db");
const { SELECT_SKIN } = require("./skins");
const { toItem, ITEM_COLUMNS, ITEM_JOINS, worldMinFloat } = require("./game");
const { HttpError, wrap, parseId } = require("./util");

// Endpoints that work with related data: "children of one parent" (like /authors/{id}/books).
//   rarities -> skins   one-to-many
//   cases    <-> skins  many-to-many (through case_skins), in both directions
//   users    -> inventory  one-to-many
// server.js mounts this router at /api behind requireAuth.
const router = express.Router();

// Throws 404 if the parent row does not exist, so "no children" (200 + []) differs from "no parent" (404).
async function mustExist(sql, id, what) {
  const { rowCount } = await pool.query(sql, [id]);
  if (rowCount === 0) throw new HttpError(404, `${what} not found`);
}

// all rarities (lowest tier first)
router.get(
  "/rarities",
  wrap(async (_req, res) => {
    const { rows } = await pool.query("SELECT id, code, name, color, tier, drop_weight, base_price FROM rarities ORDER BY tier");
    res.json(rows);
  })
);

// skins of one rarity
router.get(
  "/rarities/:id/skins",
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    await mustExist("SELECT 1 FROM rarities WHERE id = $1", id, "Rarity");
    const { rows } = await pool.query(`${SELECT_SKIN} WHERE s.rarity_id = $1 ORDER BY s.name, s.id`, [id]);
    res.json(rows);
  })
);

// skins that can drop from one case
router.get(
  "/cases/:id/skins",
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    await mustExist("SELECT 1 FROM cases WHERE id = $1", id, "Case");
    const { rows } = await pool.query(
      `${SELECT_SKIN} JOIN case_skins cs ON cs.skin_id = s.id WHERE cs.case_id = $1 ORDER BY r.tier DESC, s.name, s.id`,
      [id]
    );
    res.json(rows);
  })
);

// cases that contain one skin (the other direction of the many-to-many link)
router.get(
  "/skins/:id/cases",
  wrap(async (req, res) => {
    await mustExist("SELECT 1 FROM skins WHERE id = $1", req.params.id, "Skin");
    const { rows } = await pool.query(
      `SELECT c.id, c.name, c.image_url, c.price
       FROM case_skins cs JOIN cases c ON c.id = cs.case_id
       WHERE cs.skin_id = $1 ORDER BY c.id`,
      [req.params.id]
    );
    res.json(rows);
  })
);

// inventory of one player: the player himself or an admin
router.get(
  "/users/:id/inventory",
  wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (id !== req.user.id && !req.user.is_admin) throw new HttpError(403, "You can only view your own inventory");
    await mustExist("SELECT 1 FROM users WHERE id = $1", id, "User");
    const worldMin = await worldMinFloat(pool);
    const { rows } = await pool.query(
      `SELECT ${ITEM_COLUMNS} ${ITEM_JOINS} WHERE i.user_id = $1 ORDER BY i.acquired_at DESC, i.id DESC`,
      [id]
    );
    res.json(rows.map((r) => toItem(r, worldMin)));
  })
);

module.exports = { router };
