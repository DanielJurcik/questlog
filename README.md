# QuestLog

A gamified TODO app for individuals and households: web app (PWA), Home Assistant integration, and later an iOS app (Capacitor). Self-hosted: everything runs on your own hardware.

The full product spec is in [docs/PROMPT.md](docs/PROMPT.md).

## Status

| Phase | What | State |
|---|---|---|
| 1 | Backend foundation: auth, households, lists, tasks, OpenAPI | ✅ done |
| 2 | Gamification engine: XP, levels, streaks, achievements, quests, rewards | ✅ done |
| 3 | Web app (mobile-first PWA) | ✅ core done (offline edits + web push still to do) |
| 4 | Home Assistant integration + Lovelace card | ✅ done (not yet run inside a real Home Assistant) |
| 5 | Home Assistant App (runs QuestLog on the Home Assistant device) | ✅ done |
| 5b | Polish: recurring tasks, invites, onboarding | |
| 6 | iOS app via Capacitor (optional) | |

## Layout

```
backend/          Fastify API (TypeScript, runs directly on Node — no build step)
  scripts/seed.ts demo household for local development
  src/app.ts      app setup, auth hook, plugin registration
  src/db.ts       SQLite (built-in node:sqlite) + migrations
  src/routes/     auth, lists, tasks, household, gamification, rewards
  src/gamification/
    rules.ts      all tuning (XP table, level curve, quests, achievements) as data
    engine.ts     ledger, streaks, quests, achievements, events
    time.ts       timezone-aware day/week helpers
  test/           node:test integration tests
web/              React + Vite + Tailwind PWA (iPhone-first, Capacitor-ready)
  src/api/        typed client, TanStack Query hooks
  src/screens/    Tasks, Quests, Rewards, Family, Settings, sign-in
  src/platform/   storage / haptics seam (swap for Capacitor plugins later)
  src/realtime.ts live updates over the event stream
custom_components/questlog/   Home Assistant integration (HACS-ready), bundled dashboard card
ha-app/           Home Assistant App: runs the QuestLog server on the Home Assistant device
repository.yaml   lets this repo be added as a Home Assistant app repository
home-assistant/   integration docs, card source, examples, tests — see home-assistant/README.md
docs/PROMPT.md    product spec
```

## Development

Requires Node 24+ (uses built-in TypeScript type stripping and `node:sqlite`).

```bash
npm install
npm run dev          # API on :8080 + web dev server on http://localhost:5173 (proxies /api)
npm run seed -w backend   # optional demo household: dana@questlog.test / milo@questlog.test, password questlog-demo
npm test
npm run typecheck
npm run build        # server bundle (backend/build), web app (web/dist), Home Assistant card
npm start            # production server on http://localhost:8080, serving the web app too
```

### Memory

The production server is a single bundled file run with `--lite-mode --max-semi-space-size=1`
(see `backend/package.json` → `start`, and the Dockerfile). Measured with `npm run measure-memory -w backend`:

| | Idle | After 200 tasks + 200 reads |
|---|---|---|
| Development (`npm run dev`, TypeScript run directly) | ~118 MB | ~138 MB |
| Production build | ~76 MB | ~82 MB (peak ~96 MB) |

`/api/openapi.json` is off in production to save memory; set `API_DOCS=true` to turn it on.

API docs: `GET /api/openapi.json` (OpenAPI 3, generated from the route schemas).

### Web app

- Install on iPhone: open the app in Safari → Share → Add to Home Screen.
- Keyboard: `n` new task, `/` search, `Esc` closes dialogs.
- Quick add understands `tomorrow 8pm`, `fri`, `in 3 days`, `#tag`, `!high`, `~XL`, `@name`.
- Swipe a task right to complete it, left for details (touch screens).
- Live updates: every open device refreshes when anyone in the household changes something.

## Self-hosting on Home Assistant (recommended)

QuestLog runs as a Home Assistant App on the same device (for example a Raspberry Pi), opens from the
sidebar, and is included in Home Assistant backups. Updates show up in Home Assistant like any other.

1. **The app:** **Settings → Apps → App store → ⋮ → Repositories**, add
   `https://github.com/DanielJurcik/questlog`, then install **QuestLog** from the store.
2. **The integration:** in HACS, **⋮ → Custom repositories**, add the same URL as type *Integration*,
   download **QuestLog**, and restart Home Assistant.

See [ha-app/DOCS.md](ha-app/DOCS.md) for first start, phone access and connecting the integration
(server address `http://1d220afb-questlog:8080`).

### Releasing an update

Set the new version in `ha-app/config.yaml` and `custom_components/questlog/manifest.json`, add a
section for it to `ha-app/CHANGELOG.md` (it becomes the release notes), and merge to `main`.

That's all: the [release workflow](.github/workflows/release.yml) sees the new version, runs the tests,
publishes the app images, and creates the `v<version>` tag and GitHub release. Home Assistant lists both
updates under **Settings → Updates** within a few hours; **⋮ → Check for updates** in the App store and
HACS picks them up at once. Wait for the workflow to finish (about a minute) before updating: Home
Assistant sees the new version as soon as it's merged, and an update tried before the images exist fails.

### Trying a change on the device before releasing

Remove the `image:` line from `ha-app/config.yaml`, run `npm run build:ha-app`, and copy the whole
`ha-app` folder to `/local_apps/questlog` on Home Assistant. It then shows up under *Local apps* and is
built on the device (its internal address is `http://local-questlog:8080`).

## Self-hosting (Docker)

```bash
cp .env.example .env   # set JWT_SECRET
docker compose up -d
```

Data is stored in the `questlog-data` volume. Back it up (or copy `/data/questlog.db`) regularly.

## API overview

All endpoints live under `/api`. All except `/api/auth/register|login|refresh|logout` need `Authorization: Bearer <accessToken>`.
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
| GET | `/tasks?listId=&parentId=&status=open\|completed\|all&assigneeId=` | each task has `subtasks: {total, done}` |
| POST | `/tasks` | pass `parentId` to add a step to a goal (one level deep) |
| GET | `/tasks/history?limit=&before=` | completed tasks, newest first, with who and XP earned |
| GET/PATCH/DELETE | `/tasks/:id` | |
| POST | `/tasks/:id/complete`, `/tasks/:id/uncomplete` | complete is idempotent; the last step completes its goal. Uncomplete (credited member or admin) takes the XP back |
| PATCH | `/auth/me` | update name / timezone |
| GET/POST | `/categories`, PATCH/DELETE `/categories/:id` | task categories (skills); children can't change them |
| GET/POST | `/household/members` | list members / add an existing user (admin) |
| POST | `/household/sample-data`, `/household/delete-all-data` | admin; delete needs `{"confirm": "delete everything"}` and keeps accounts and tokens |
| GET/POST | `/habits`, PATCH/DELETE `/habits/:id` | the signed-in member's own habits, with streaks and 12 weeks of check-ins |
| POST/DELETE | `/habits/:id/checkins`, `/habits/:id/checkins/:day` | check in (or log a slip) today or up to 6 days back (`{day}`) |
| GET | `/gamification/me` | XP, level, coins, streak, quests, achievements, settings |
| GET | `/gamification/household` | per-member stats + weekly leaderboard |
| GET | `/gamification/events?after=<seq>` | event feed for polling (Home Assistant) |
| GET | `/stream` | Server-Sent Events: live gamification events + change hints |
| GET/POST | `/tokens`, DELETE `/tokens/:id` | long-lived API tokens (`ql_…`) for Home Assistant |
| PATCH | `/gamification/settings` | `enabled` (focus mode), `leaderboard` opt-in |
| POST | `/gamification/award` | admin bonus XP/coins |
| GET/POST | `/rewards`, PATCH/DELETE `/rewards/:id` | reward shop (admins manage) |
| POST | `/rewards/:id/redeem` | spends coins; pending if the reward needs approval |
| GET | `/redemptions?status=` | |
| POST | `/redemptions/:id/approve`, `/redemptions/:id/reject` | admin; reject refunds coins |

## Gamification rules

Tuning lives in [backend/src/gamification/rules.ts](backend/src/gamification/rules.ts).

- **XP** = difficulty (easy 10, medium 25, hard 50, epic 100) × priority (low 1, medium 1.5, high 2), +20% if completed before its due time. **Coins** = XP / 10, rounded up.
- **Skills**: households create categories (Cooking, Fitness, …). A task's XP also counts toward its category's skill, which has its own gentler level curve (`50 × (n−1)^1.4`) and titles: Novice, Apprentice (3), Adept (5), Expert (8), Master (12).
- A task pays out **once at a time** (a unique index on the ledger). Undoing a completion removes its XP, coins and quest progress, so completing it again pays again; badges and streak days stay earned.
- **Habits** (`kind: good`): each check-in pays 10 XP once per habit per day, and levels the habit itself up on the skill curve and titles (separate from category skills). Every-day habits count days in a row; habits aimed at *n* days a week count weeks in a row that reached *n*.
- **Habit priority** (`low`, `medium`, `high`) only orders the list, high first. Task priority still multiplies XP.
- **Bad habits** (`kind: bad`): each slip costs 5, 15 or 30 XP (`severity` small, medium, large) plus XP / 10 coins, never taking XP or coins below zero. Removing a slip refunds exactly what it took. The streak is days clean since the last slip.
- **Levels**: level *n* needs `100 × (n−1)^1.5` total XP (100, 283, 520, 800, …).
- **Streaks**: complete ≥1 task per local day. Earn a **freeze** every 7 days (max 3); each freeze covers one missed day.
- **Quests**: 3 daily + 1 weekly, picked per user per period, generated on first use.
- **Achievements**: 9 to start (First Steps, Centurion, Early Bird, Marathon, Inbox Zero, Chore Champion, Specialist, …).
- XP, coins and achievements are **per household**; the reward shop spends that household's coins.
- **Focus mode** hides all gamification feedback; XP still accrues silently.

Every change is stored as a domain event (`task_completed`, `xp_gained`, `level_up`, `skill_level_up`, `streak_updated`, `streak_broken`, `quest_completed`, `achievement_unlocked`, `reward_redeemed`, `reward_approved`, `reward_rejected`).
