const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const config = require("./config");

const pool = new Pool(config.db);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs fn(client) inside BEGIN/COMMIT. Any thrown error rolls EVERYTHING back,
// so e.g. "take money" and "give item" either both happen or neither does.
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

const readData = (file) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", file), "utf8"));

// Catalog = rarities, skins, cases and the case <-> skin links. Rows that already exist are left as they are.
async function seedCatalog(c) {
  const seed = readData("seed.json");
  for (const r of seed.rarities) {
    await c.query(
      `INSERT INTO rarities (code, name, color, item_type, tier, drop_weight, base_price)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (code) DO NOTHING`,
      [r.code, r.name, r.color, r.item_type, r.tier, r.drop_weight, r.base_price]
    );
  }
  for (const s of seed.skins) {
    await c.query(
      `INSERT INTO skins (id, name, rarity_id, image_url, min_float, max_float)
       SELECT $1, $2, id, $4, $5, $6 FROM rarities WHERE code = $3
       ON CONFLICT (id) DO NOTHING`,
      [s.id, s.name, s.rarity, s.image, s.min_float, s.max_float]
    );
  }
  for (const cs of seed.cases) {
    await c.query("INSERT INTO cases (name, image_url, price) VALUES ($1,$2,$3) ON CONFLICT (name) DO NOTHING", [
      cs.name,
      cs.image,
      cs.price,
    ]);
    const { rows } = await c.query("SELECT id FROM cases WHERE name = $1", [cs.name]);
    // Make the contents match the data file. This also removes links that an older seed got wrong.
    // Only the links are removed: the skins and the players' items stay.
    await c.query("DELETE FROM case_skins WHERE case_id = $1 AND NOT (skin_id = ANY($2::text[]))", [rows[0].id, cs.skins]);
    await c.query("INSERT INTO case_skins (case_id, skin_id) SELECT $1::int, unnest($2::text[]) ON CONFLICT DO NOTHING", [
      rows[0].id,
      cs.skins,
    ]);
  }
}

// Demo players, so that every table has at least 10 rows. Their password comes from DEMO_PASSWORD;
// without it they get a random one that nobody knows (they exist as data, but nobody can log in).
async function seedDemoPlayers(c) {
  const password = config.demoPassword || crypto.randomBytes(24).toString("hex");
  const hash = await bcrypt.hash(password, 10);
  const { rows: cases } = await c.query("SELECT id FROM cases ORDER BY id");

  for (const [i, player] of readData("demo.json").entries()) {
    const { rows } = await c.query(
      "INSERT INTO users (nick, password_hash, balance) VALUES ($1,$2,$3) ON CONFLICT (lower(nick)) DO NOTHING RETURNING id",
      [player.nick, hash, config.startingBalance]
    );
    if (!rows[0]) continue; // somebody already uses this nick: don't touch a real player
    const userId = rows[0].id;
    await c.query("INSERT INTO user_profiles (user_id, bio) VALUES ($1,$2)", [userId, player.bio]);
    await c.query("INSERT INTO transactions (user_id, kind, amount, note) VALUES ($1,'signup',$2,'Starting capital')", [
      userId,
      config.startingBalance,
    ]);
    const owned = cases[i % cases.length];
    await c.query("INSERT INTO user_cases (user_id, case_id, qty) VALUES ($1,$2,$3)", [userId, owned.id, 1 + (i % 3)]);
    // two items from that case, each with a float inside the skin's own range
    await c.query(
      `INSERT INTO inventory (user_id, skin_id, wear_float, source)
       SELECT $1::int, s.id, round(s.min_float + (s.max_float - s.min_float) * $3::numeric, 8), 'admin'
       FROM case_skins cs JOIN skins s ON s.id = cs.skin_id
       WHERE cs.case_id = $2 ORDER BY s.id LIMIT 2`,
      [userId, owned.id, (0.2 + i * 0.06).toFixed(2)]
    );
  }
}

// Runs ONCE per database: on an empty one, and on one created before profiles existed. The marker is
// the user_profiles table: it is empty only until this transaction commits. Running the seed on every
// start would bring back rows that were deleted on purpose through the API.
async function seedOnce() {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM user_profiles");
  if (rows[0].n > 0) return;

  await withTransaction(async (c) => {
    await seedCatalog(c);
    await seedDemoPlayers(c);
    // players who registered before this version get an empty profile
    await c.query("INSERT INTO user_profiles (user_id) SELECT id FROM users ON CONFLICT DO NOTHING");
  });
  console.log("Seeded the catalog, demo players and profiles");
}

async function ensureAdmin() {
  const { nick, password } = config.admin;
  if (!nick || !password) return;
  // Only when there is no admin at all. Otherwise an admin who changed his nick would get a SECOND
  // admin account (with the password from .env) after the next restart.
  const admins = await pool.query("SELECT 1 FROM users WHERE is_admin LIMIT 1");
  if (admins.rowCount > 0) return;
  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO users (nick, password_hash, balance, is_admin)
     VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (lower(nick)) DO UPDATE SET is_admin = TRUE`,
    [nick, hash, config.startingBalance]
  );
  await pool.query("INSERT INTO user_profiles (user_id) SELECT id FROM users WHERE lower(nick) = lower($1) ON CONFLICT DO NOTHING", [
    nick,
  ]);
}

// The DB container may still be starting: retry for ~40 s.
async function init() {
  const schema = fs.readFileSync(path.join(__dirname, "..", "sql", "schema.sql"), "utf8");
  for (let attempt = 1; attempt <= 20; attempt++) {
    try {
      await pool.query(schema);
      await seedOnce();
      await ensureAdmin();
      console.log("Database ready");
      return;
    } catch (err) {
      console.log(`DB not ready (attempt ${attempt}): ${err.message}`);
      await sleep(2000);
    }
  }
  throw new Error("Could not initialise the database");
}

module.exports = { pool, withTransaction, init };
