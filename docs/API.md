# CaseSim API reference

Base URL (local): `http://localhost:3000` (the port is `APP_PORT` from `.env`). All endpoints live under `/api`, requests and responses are JSON.

## Conventions

**Authentication.** `GET` requests of the catalog are **public**: `/api/cases`, `/api/skins`, `/api/rarities`, each by id, and `/api/rarities/:id/skins`, `/api/cases/:id/skins`, `/api/skins/:id/cases`. So are `/api/health`, `/api/auth/register` and `/api/auth/login`. **Everything else, including every `POST`, `PUT`, `PATCH` and `DELETE` (except register and login), needs the header**

```
Authorization: Bearer <token>
```

The token is returned by register/login, is valid for 7 days and stops working when the password is changed. On a public endpoint you may send it too (`owned` in cases then shows your cases); an invalid token is answered with `401` there as well. Endpoints marked **admin** also require `is_admin = true`.

**Errors.** Every error has the same shape: `{ "error": "human readable message" }`.

| Status | Meaning |
|---|---|
| 400 | Bad request: invalid or missing fields |
| 401 | No token, expired token, or wrong login |
| 402 | Not enough coins |
| 403 | Logged in, but not an admin |
| 404 | The thing with this id does not exist |
| 409 | Conflict: nick taken, or the row is still used by other rows |
| 500 | Unexpected server error |

**Numbers.** Floats (`float`, `min_float`, `max_float`) and `balance` are returned as **strings** (e.g. `"0.12345678"`): PostgreSQL `NUMERIC`/`BIGINT` is exact and JSON numbers are not.

---

## Health

### `GET /api/health`
Checks that the backend is up and can query the database. No auth.
`200` → `{ "status": "ok" }`

## Auth

### `POST /api/auth/register`
Body: `{ "nick": "player_1", "password": "secret123" }`. Nick: 3-20 letters/digits/underscore (unique, case-insensitive). Password: 6-72 characters.
`201` → `{ "token": "...", "user": { "id": 3, "nick": "player_1", "balance": "1000", "is_admin": false } }`
Errors: `400` invalid nick/password, `409` nick already taken.

### `POST /api/auth/login`
Body: `{ "nick": "player_1", "password": "secret123" }`
`200` → same shape as register. Error: `401` wrong nick or password.

---

## My account

The user id always comes from the token, so these endpoints only ever touch your own data.

### `GET /api/me`
`200` → `{ "id": 3, "nick": "player_1", "balance": "1000", "is_admin": false, "created_at": "...", "profile": { "bio": "", "avatar_url": "", "updated_at": "..." } }`

### `PATCH /api/me` : change username
Body: `{ "nick": "new_name" }` (same rules as at sign-up; no other field is accepted).
`200` → same shape as `GET /api/me`. Errors: `400`, `409` nick already taken. The token stays valid.

### `PUT /api/me/password` : change password
Body: `{ "current_password": "...", "new_password": "..." }` (new: 6-72 characters, different from the current one).
`200` → `{ "token": "..." }`. All older tokens stop working, so the client must store this new one. Errors: `400` wrong current password or invalid new one (deliberately not `401`).

### Profile (one-to-one with the user)
Every user has exactly one profile, created at sign-up, so there is no `POST`.

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/me/profile` | | `200` `{ "user_id", "bio", "avatar_url", "updated_at" }` |
| PUT | `/api/me/profile` | `bio` (0-500 chars) and `avatar_url` (http(s) URL or `""`) | `200` profile |
| PATCH | `/api/me/profile` | any of the two | `200` profile |
| DELETE | `/api/me/profile` | | `204`; clears both fields, the row stays |

---

## Skins: full CRUD (the resource for the Midterm)

A skin is a weapon design that can drop from cases.

```json
{
  "id": "skin-39c96dc59741",
  "name": "AK-47 | Vulcan",
  "image_url": "https://example.com/vulcan.png",
  "min_float": "0.00000000",
  "max_float": "1.00000000",
  "rarity": "rarity_rare_weapon",
  "rarity_name": "Mil-Spec",
  "rarity_tier": 1
}
```

Rarity codes: `rarity_rare_weapon` (tier 1), `rarity_mythical_weapon` (2), `rarity_legendary_weapon` (3), `rarity_ancient_weapon` (4).

`GET /api/rarities` also returns reference grades (Consumer, Industrial, Contraband and the agent grades). Each rarity has `item_type` (`weapon` or `agent`); reference grades have `tier`, `drop_weight` and `base_price` set to `null`, and using one in `POST`/`PUT`/`PATCH /api/skins` answers `400`.

### `GET /api/skins` : list
Query parameters (all optional): `rarity` (rarity code), `q` (part of the name, case-insensitive), `limit` (1-100, default 20), `offset` (default 0).
`200` → `{ "total": 69, "limit": 20, "offset": 0, "items": [ <skin>, ... ] }`
`total` is the number of skins matching the filters, ignoring limit/offset. Error: `400` invalid limit/offset.

### `GET /api/skins/:id` : get by id
`200` → `<skin>`. Error: `404` unknown id.

### `POST /api/skins` : create (**admin**)
Body (all fields required):
```json
{ "name": "Test | Skin", "rarity": "rarity_rare_weapon", "image_url": "https://example.com/x.png", "min_float": 0, "max_float": 0.5 }
```
The id is generated by the server.
`201` + header `Location: /api/skins/<id>` → `<skin>`.
Errors: `400` validation (name 1-100 chars, known rarity code, http(s) URL, floats in 0..1 and min ≤ max), `403` not admin.

### `PUT /api/skins/:id` : update (**admin**)
Body: the same full object as for create (PUT replaces all editable fields).
`200` → updated `<skin>`. Errors: `400`, `403`, `404`.
Items that players already own keep their float; only the skin template changes.

### `PATCH /api/skins/:id` : partial update (**admin**)
Body: any non-empty subset of `name`, `rarity`, `image_url`, `min_float`, `max_float`; fields that are not sent keep their value. The resulting skin goes through the same validation as `PUT`.
```json
{ "name": "Renamed | Skin" }
```
`200` → updated `<skin>`. Errors: `400` (empty body, unknown field, invalid value, resulting min_float > max_float), `403` not admin, `404` unknown id.

### `DELETE /api/skins/:id` : delete (**admin**)
`204` (empty body). Errors: `403`, `404`, `409` if some player owns an item of this skin.

---

## Cases and inventory

### `GET /api/cases` : list (public)
`200` → `[ { "id": 1, "name": "Huntsman Weapon Case", "image_url": "...", "price": 80, "owned": 0, "skin_count": 15 }, ... ]` (`owned` = unopened cases you hold, `0` for a guest).

### `GET /api/cases/:id` : get by id (public)
`200` → the case plus `skins: [ { id, name, image_url, min_float, max_float, rarity_name, color, tier, drop_weight, chance }, ... ]` where `chance` is the drop probability (0..1). Errors: `400` invalid id, `404`.

### Case management (**admin**)

| Method | Path | Body | Answer |
|---|---|---|---|
| POST | `/api/cases` | `name` (1-100, unique), `image_url`, `price` (1-1000000) | `201` + `Location`, the new empty case |
| PUT | `/api/cases/:id` | all three fields | `200` case |
| PATCH | `/api/cases/:id` | any of the three | `200` case |
| DELETE | `/api/cases/:id` | | `204`; `409` while players own unopened copies |
| PUT | `/api/cases/:id/skins/:skinId` | | `200` case; adds the skin, repeating changes nothing |
| DELETE | `/api/cases/:id/skins/:skinId` | | `204`; removes only the link; `404` if not linked |

Common errors: `400`, `401`, `403`, `404`, `409` duplicate name.

### `POST /api/cases/:id/open`
Opens a case: uses an owned one first, otherwise pays its price. No body.
`201` → `{ "item": { id, skin_id, name, image_url, rarity, rarity_tier, color, float, wear, special, price, source, acquired_at }, "paid": 100, "free_open": false, "balance": "900" }`
Errors: `402` not enough coins, `404`, `409` the case has no skins yet.

### `GET /api/inventory`
`200` → array of items (same item shape as above), newest first.

### `POST /api/inventory/sell`
Body: `{ "ids": [15, 16] }` (inventory item ids, 1-100, no duplicates, must be yours).
`200` → `{ "sold": 2, "earned": 140, "balance": "1040" }`. Errors: `400`, `404` item not in your inventory.

### `GET /api/transactions`
`200` → last 30 balance changes: `[ { "id", "kind", "amount", "note", "created_at" } ]`.

### `GET /api/leaderboard`
`200` → `{ "cleanest": [ { float, name, image_url, color, nick } ], "richest": [ { nick, balance, items } ] }` (top 10 each).

## Related data (parent → children)

Endpoints that return the rows linked to one parent. An existing parent with no children gives `200` and `[]`; an unknown parent gives `404`. A malformed id (not a positive integer) gives `400`.

| Relationship | Endpoint |
|---|---|
| rarity → skins (one-to-many) | `GET /api/rarities/:id/skins` |
| case → skins (many-to-many) | `GET /api/cases/:id/skins` |
| skin → cases (many-to-many, other direction) | `GET /api/skins/:id/cases` |
| user → inventory (one-to-many) | `GET /api/users/:id/inventory` |

### `GET /api/rarities` : list (public)
`200` → `[ { "id": 1, "code": "rarity_rare_weapon", "name": "Mil-Spec", "color": "#4b69ff", "item_type": "weapon", "tier": 1, "drop_weight": 7992, "base_price": 20 }, ... ]`, lowest tier first, reference grades last.

### `GET /api/rarities/:id` : get by id (public)
`200` → one rarity. Errors: `400`, `404`.

### Rarity management (**admin**)

| Method | Path | Body | Answer |
|---|---|---|---|
| POST | `/api/rarities` | all fields below | `201` + `Location` |
| PUT | `/api/rarities/:id` | all fields below | `200` |
| PATCH | `/api/rarities/:id` | any of them | `200` |
| DELETE | `/api/rarities/:id` | | `204`; `409` while skins use it |

Fields: `code` (a-z, 0-9, `_`; unique), `name`, `color` (`#rrggbb`), `item_type` (`weapon` / `agent`), `tier` (1-100, unique), `drop_weight`, `base_price`. The last three are either all numbers (a grade that drops from cases, weapons only) or all `null` (reference grade). `409` also if you try to turn a grade used by skins into a reference one.

### `GET /api/rarities/:id/skins`
Path parameter `id`: rarity id (integer).
`200` → `[ <skin>, ... ]` (same `<skin>` shape as in the Skins section), sorted by name. Errors: `400` invalid id, `404` unknown rarity.

### `GET /api/cases/:id/skins`
Path parameter `id`: case id (integer).
`200` → `[ <skin>, ... ]`, rarest first. (Drop chances are on `GET /api/cases/:id`.) Errors: `400`, `404` unknown case.

### `GET /api/skins/:id/cases`
Path parameter `id`: skin id (e.g. `skin-bc677a3996cc`).
`200` → `[ { "id": 1, "name": "Huntsman Weapon Case", "image_url": "...", "price": 100 }, ... ]`: the cases this skin can drop from. Error: `404` unknown skin.

### `GET /api/users/:id/inventory`
Path parameter `id`: user id (integer; yours is in `GET /api/me`). Allowed for the player himself and for admins.
`200` → array of items, newest first (same item shape as `GET /api/inventory`). Errors: `400` invalid id, `403` someone else's inventory (non-admin), `404` unknown user (admin only sees this, others get `403` first).

---

## Trade-up contracts

### `POST /api/contracts/preview`
Body: `{ "ids": [10 item ids of the same rarity] }`. Shows possible results without changing anything.
`200` → `[ { skin_id, name, image_url, rarity, color, float, wear, special, price, chance } ]`
Errors: `400` (not exactly 10, mixed rarity, highest rarity), `404`.

### `POST /api/contracts`
Same body. Destroys the 10 items and gives 1 item of the next rarity (float = average of the inputs).
`201` → `{ "item": { ... } }`. Same errors.

---

## Admin (all require **admin**)

### `GET /api/admin/users`
`200` → `[ { id, nick, balance, is_admin, items, cases } ]`

### `GET /api/admin/skins`
`200` → `[ { id, name, min_float, max_float, rarity } ]` (short list used by the admin panel; for full CRUD use `/api/skins`).

### `POST /api/admin/money`
Body: `{ "nick": "player_1", "amount": 500 }` (negative takes coins, non-zero integer).
`200` → `{ "nick", "balance" }`. Errors: `400`, `404` unknown nick, `400` if the balance would go below 0.

### `POST /api/admin/case`
Body: `{ "nick": "player_1", "caseId": 1, "qty": 2 }` (qty 1-1000).
`201` → `{ "nick", "case", "owned" }`. Errors: `400`, `404`.

### `POST /api/admin/skin`
Body: `{ "nick": "player_1", "skinId": "skin-...", "float": 0.5 }` (`float` optional: random inside the skin's range if omitted).
`201` → `{ "nick", "skin", "float" }`. Errors: `400` float outside the skin's range, `404`.

---

## Postman

Import `postman/CaseSim.postman_collection.json` and `postman/CaseSim.postman_environment.json`, select the environment, put `ADMIN_PASSWORD` from your `.env` into the `adminPassword` variable, then run the collection (Runner) top to bottom. Every request has tests; folders "2", "8" and "9" are the CRUD of skins, cases and rarities, "6" covers the related-data endpoints, "7" public access and "10" the profile, username and password.
