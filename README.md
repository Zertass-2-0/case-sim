# CaseSim

A small CS-style **case opening simulator** with floats and trade-up contracts.
Node.js/Express backend + PostgreSQL, everything runs with Docker Compose.

> Unofficial fan-made practice project. Virtual coins only, no real money. Not affiliated with Valve.
> Skin names and images come from the open [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) dataset and belong to their owners; images are hot-linked, not stored.

## Run it

```bash
cp .env.example .env     # then replace every CHANGE_ME (Windows: copy .env.example .env)
docker compose up --build
```

Open the site at **http://localhost:8080** (`FRONTEND_PORT`). The API is also published at http://localhost:3000/api (`APP_PORT`) for Postman. Log in as the admin from `.env` (`ADMIN_NICK` / `ADMIN_PASSWORD`) or sign up as a normal player (1000 starting coins).

Stop with `docker compose down`. Data **stays** in the named volume `pgdata`; only `docker compose down -v` wipes it.

## Features

- Sign up / log in (passwords hashed with bcrypt, sessions are signed JWTs).
- Profile page: account information, change username, change password, bio and avatar.
- Public case catalog for guests.
- Open cases (server-side weighted random roll, animated roulette in the browser).
- Every item is a unique instance with a **float** (0-1, stored as exact `NUMERIC`), which decides its wear and price.
- **Trade-up contracts**: 10 items of one rarity -> 1 item of the next rarity. The resulting float is the average of the inputs, so it can be aimed: an exact **0.5** (x25 price) is realistically only reachable through a contract; floats below 0.001 and the cleanest float in the whole game are worth even more.
- Sell items, inventory sorting, leaderboards (cleanest floats, richest players), transaction history.
- Admin panel: give/take coins, give cases, give skins (with a chosen float).

## Architecture

Three separate services:

```
                 :8080                       :3000 (also published for Postman)
browser  ----->  frontend (nginx)  --/api-->  backend (Node/Express)  --SQL-->  db (PostgreSQL)
                 serves HTML/CSS/JS                                              named volume pgdata

networks:        |------- frontend-net -------|------------- backend-net -------------|
```

- **frontend** serves the static site and proxies `/api` to `backend:3000`. The browser sees one address, so no CORS is needed. If the backend is down, it answers `503` with a JSON error.
- **backend** is the only service in both networks. It serves only the API.
- **db** publishes no port and is not reachable from the frontend.
- Start order: `db` healthy -> `backend` healthy -> `frontend`.

## Frontend

A single-page app in plain JavaScript (ES modules, no framework, no build step). It uses hash routing (`#/profile`).

| Route | Access |
|---|---|
| `#/cases` | public: guests can look inside every case; opening needs a login |
| `#/login`, `#/register` | guests only |
| `#/profile` | **protected**: current user, change username, change password, edit profile |
| `#/inventory`, `#/contracts`, `#/leaderboard`, `#/history` | **protected** |
| `#/admin` | **protected**, admins only |

- **Route protection** (`js/router.js`): a guest who opens a protected route is sent to `#/login?next=...` and returns there after logging in. `next` is accepted only if it is one of the app's own routes. This is for convenience; the real protection is the token check in the backend.
- **JWT** (`js/session.js`, `js/api.js`): the token is kept in `localStorage` and sent as `Authorization: Bearer`. If the server rejects it (expired, or the password was changed elsewhere), it is removed and the user is asked to log in again. Tabs stay in sync.
- **Loading states:** a spinner while a page loads; buttons are disabled with a spinner while a request runs.
- **Errors:** server messages are shown in the form or as a toast. If a page can't load (server down, no answer within 15 s) there is a "Try again" button, and the token is kept.

| File in `frontend/public/js/` | Responsibility |
|---|---|
| `main.js` | start: connects the parts |
| `router.js` | routes, guards, drawing pages |
| `session.js` | the token and the current user |
| `api.js` | every request to the backend, errors |
| `ui.js`, `header.js` | shared UI pieces, top bar |
| `pages/` | one file per page (or pair of related pages) |

| Path | What |
|---|---|
| `compose.yaml` | `db`, `backend` and `frontend` services, two networks, named volume, healthcheck-based start order |
| `frontend/` | `Dockerfile`, `nginx.conf` (static files + `/api` proxy), `public/` (the single-page app, see Frontend) |
| `backend/Dockerfile` | custom image for the backend (node:20-alpine, non-root user) |
| `backend/sql/schema.sql` | tables, constraints, indexes (idempotent, applied on start) |
| `backend/data/seed.json` | 11 rarities, 10 cases, 166 skins (generated once by `scripts/build_seed.py`) |
| `backend/data/demo.json` | 10 demo players, so that every table starts with at least 10 rows |
| `backend/src/` | `server.js` (app), `auth.js`, `skins.js` / `cases.js` / `rarities.js` (CRUD resources), `me.js` (account and profile), `validate.js`, `related.js` (parent -> children endpoints), `game.js` (cases/inventory/contracts), `admin.js`, `pricing.js`, `db.js` |
| `docs/API.md` | API documentation for every endpoint |
| `postman/` | Postman collection + environment template (no secrets) |

Config and secrets come from `.env` (not in Git). See `.env.example`.

### Database

`users`, `user_profiles`, `rarities`, `skins`, `cases`, `case_skins`, `user_cases`, `inventory`, `transactions` (ledger).

| Relationship | Where |
|---|---|
| one-to-one | `users` - `user_profiles` (`user_id` is both primary and foreign key) |
| one-to-many | `rarities` -> `skins`, `users` -> `inventory`, `users` -> `transactions` |
| many-to-many | `cases` - `skins` through `case_skins`; `users` - `cases` through `user_cases` (with a quantity) |

**Initial data** is loaded once, in one transaction: on an empty database, or on a database from an older version (existing players and their items are kept). Every table gets at least 10 rows. The demo players (`demo_alex`, `demo_mira`, ...) can be logged into only if `DEMO_PASSWORD` is set in `.env` before that first start. Rarities are real CS2 grades; only Mil-Spec, Restricted, Classified and Covert drop from the cases, the others are reference rows without tier, drop weight or price. Knives, gloves and StatTrak are not simulated.

Money-changing operations (open case, sell, contract, admin grants) run in a single SQL **transaction**, with the user row locked (`SELECT ... FOR UPDATE`) so parallel requests can't spend the same coins twice.

### Data access

There is no ORM. All database access is plain SQL through `node-postgres` (`pg`) in `backend/src/*.js`. Every query uses `$1, $2...` placeholders (values never get concatenated into the SQL text), and multi-step changes run in explicit transactions (`withTransaction` in `db.js`). Validation of request data happens in the route handlers before any query runs.

### API (all under `/api`, JSON)

Catalog `GET`s are public; every `POST`/`PUT`/`PATCH`/`DELETE` (except register and login) needs `Authorization: Bearer <token>`. Full reference: **[docs/API.md](docs/API.md)**.

| Method | Path | Access |
|---|---|---|
| GET | `/health` | public |
| POST | `/auth/register`, `/auth/login` | public, return a JWT |
| GET | `/cases`, `/cases/:id`, `/skins`, `/skins/:id`, `/rarities`, `/rarities/:id` | **public** |
| GET | `/rarities/:id/skins`, `/cases/:id/skins`, `/skins/:id/cases` | **public**, related data |
| POST, PUT, PATCH, DELETE | `/cases`, `/skins`, `/rarities` (full CRUD) | admin |
| PUT, DELETE | `/cases/:id/skins/:skinId` (many-to-many link) | admin |
| GET, PATCH | `/me` (current user, change username) | logged in |
| PUT | `/me/password` | logged in |
| GET, PUT, PATCH, DELETE | `/me/profile` (one-to-one) | logged in |
| GET | `/inventory`, `/transactions`, `/leaderboard`, `/users/:id/inventory` | logged in |
| POST | `/cases/:id/open`, `/inventory/sell`, `/contracts/preview`, `/contracts` | logged in |
| GET, POST | `/admin/...` | admin |

### Authentication

- Passwords are stored as bcrypt hashes. Login returns a JWT (signed with `JWT_SECRET`, valid 7 days) that contains the user id and a token version.
- The user is re-read from the database on every request. Changing the password raises the version, so older tokens stop working at once.
- The admin account from `.env` is created only while there is no admin at all; changing `ADMIN_PASSWORD` later does not change an existing password (use "change password").

### Postman

1. Import `postman/CaseSim.postman_collection.json` and `postman/CaseSim.postman_environment.json`.
2. Select the environment "CaseSim local" and set `adminPassword` to `ADMIN_PASSWORD` from your `.env` (the repository only contains an empty value).
3. Open the collection and press **Run**: all 123 requests run in order, every one has tests (status codes, response fields, error cases). Folders **2**, **8** and **9** are the CRUD of skins, cases and rarities, **10** is the profile, username and password; requests can also be run one by one after **1. Auth**.

Each run registers a new throw-away player (`pm_...`). The same collection can be run from the console with Newman: `docker run --rm -v "$PWD/postman:/c" postman/newman:alpine run /c/CaseSim.postman_collection.json -e <env file>`.

## Regenerating the seed (optional)

```bash
python scripts/build_seed.py skins.json
```
using the file from `https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/`.
