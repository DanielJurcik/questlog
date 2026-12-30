# QuestLog

A gamified TODO app for individuals and households: web app (PWA), Home Assistant integration, and later an iOS app (Capacitor). Self-hosted: everything runs on your own hardware.

The full product spec is in [docs/PROMPT.md](docs/PROMPT.md).

## Status

| Phase | What | State |
|---|---|---|
| 1 | Backend foundation: auth, households, lists, tasks, OpenAPI | ✅ done |
| 2 | Gamification engine: XP, levels, streaks, achievements, quests, rewards | next |
| 3 | Web app (mobile-first PWA) | |
| 4 | Home Assistant integration + Lovelace card | |
| 5 | Polish, Home Assistant add-on | |
| 6 | iOS app via Capacitor (optional) | |

## Layout

```
backend/          Fastify API (TypeScript, runs directly on Node — no build step)
  src/app.ts      app setup, auth hook, plugin registration
  src/db.ts       SQLite (built-in node:sqlite) + migrations
  src/routes/     auth, lists, tasks
  test/           node:test integration tests
docs/PROMPT.md    product spec
```

## Development

Requires Node 24+ (uses built-in TypeScript type stripping and `node:sqlite`).

```bash
npm install
npm run dev          # API on http://127.0.0.1:8080, data in backend/questlog.db
npm test
npm run typecheck
```

API docs: `GET /openapi.json` (OpenAPI 3, generated from the route schemas).

## Self-hosting (Docker)

```bash
cp .env.example .env   # set JWT_SECRET
docker compose up -d
```

Data is stored in the `questlog-data` volume. Back it up (or copy `/data/questlog.db`) regularly.

## API overview

All endpoints except `/auth/register|login|refresh|logout` need `Authorization: Bearer <accessToken>`.
Optional `X-Household-Id` header selects the household; otherwise the user's first one is used.

| Method | Path | |
|---|---|---|
| POST | `/auth/register` | creates user + household + Inbox list, returns tokens |
| POST | `/auth/login` | returns `accessToken` (15 min) + `refreshToken` (30 days) |
| POST | `/auth/refresh` | single-use refresh token rotation |
| POST | `/auth/logout` | revokes a refresh token |
| GET | `/auth/me` | user, households, active household |
| GET/POST | `/lists` | |
| PATCH/DELETE | `/lists/:id` | deleting a list deletes its tasks |
| GET | `/tasks?listId=&status=open\|completed\|all&assigneeId=` | |
| POST | `/tasks` | |
| GET/PATCH/DELETE | `/tasks/:id` | |
| POST | `/tasks/:id/complete`, `/tasks/:id/uncomplete` | complete is idempotent |
