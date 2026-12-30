# Prompt: Gamified TODO App (Web + Home Assistant, iOS-ready)

> Copy everything below the line into your AI coding assistant. Adjust the bracketed `[...]` choices first if you have preferences.

---

## Role

You are a senior full-stack engineer and product designer. Build a production-quality **gamified TODO application** called **[QuestLog]** as a **mobile-first web app (PWA)** that integrates natively with **Home Assistant**. Both share one backend and stay in real-time sync.

The web app must be built so it can later be wrapped into an **iOS app with Capacitor** without a rewrite (see "Future iOS app"). Do **not** build a native Swift app now. Development happens on Linux, so nothing in phases 1–5 may require macOS or Xcode.

Work in phases (see "Delivery plan"). At the start of each phase, briefly state what you'll build, then build it. Ask me before making decisions that are expensive to reverse (database choice, auth provider, monorepo layout).

## Product goals

1. A fast, pleasant TODO app first — gamification must never make basic task management slower.
2. Gamification that motivates without guilt: rewards for progress, gentle (not punishing) streak mechanics, no dark patterns.
3. Works for one person **and** for a household (shared chores, family members, kids), which is where Home Assistant shines.

## Core TODO features

- Tasks: title, notes (markdown), due date/time, priority (low/med/high), tags, estimated effort (S/M/L/XL), subtasks/checklist.
- Lists/projects, plus smart lists: Today, Upcoming, Overdue, Completed.
- Recurring tasks (daily, weekly on chosen days, monthly, "every N days after completion").
- Assign tasks to household members; shared lists.
- Quick add with natural-language parsing ("take out trash every tuesday 8pm #chores !high").
- Search, filter, sort; drag-and-drop reorder.
- Offline-first on web and iOS, with conflict resolution on sync.
- Reminders / push notifications (web push; also via Home Assistant companion app notifications).

## Gamification system

Design these as a configurable rules engine on the backend (not hard-coded in clients), so all platforms award identical results.

- **XP**: earned on completion. Base by effort (S=10, M=25, L=50, XL=100), multiplied by priority, with a bonus for on-time completion. No XP for un-completing → completing again (anti-farming).
- **Levels**: smooth curve (e.g. `xp_for_level(n) = 100 * n^1.5`), with a level-up celebration.
- **Streaks**: daily streak for completing ≥1 task (threshold configurable). Include **streak freezes** (earned, e.g. 1 per 7-day streak) and rest days so one missed day isn't devastating.
- **Achievements/badges**: e.g. "First Blood" (first task), "Early Bird" (5 tasks before 9am), "Inbox Zero", "Marathon" (30-day streak), "Chore Champion" (household). Data-driven definitions with progress tracking.
- **Daily & weekly quests**: auto-generated small goals ("Finish 3 high-priority tasks today") with bonus XP.
- **Coins & reward shop**: coins earned alongside XP; users (or household admin/parents) define real-life rewards ("30 min gaming = 200 coins") and redeem them. Redemptions can require admin approval.
- **Household leaderboard**: weekly, resettable, opt-in. Show both points and "helped others" to avoid pure competition.
- **Avatar/theme unlocks** cosmetic only.
- **Settings**: every gamification element can be toggled off ("focus mode" = plain TODO app).

Emit a domain event for every gamification change (`task_completed`, `xp_gained`, `level_up`, `achievement_unlocked`, `streak_updated`, `streak_broken`, `quest_completed`, `reward_redeemed`). These events drive UI animations, push notifications, and Home Assistant events.

## Architecture

- **Monorepo** [pnpm/Turborepo] containing: `backend`, `web`, `home-assistant` (custom integration + Lovelace card), `packages/shared` (types, API client, OpenAPI spec). Leave room for a future `ios` Capacitor shell.
- **Backend**: [TypeScript + Fastify/NestJS] with **PostgreSQL** (Prisma or Drizzle). Alternative: SQLite for a simpler single-household setup. Ask me.
  - REST API defined by an **OpenAPI 3.1 spec** (source of truth; generate the TS client from it).
  - **WebSocket/SSE** stream for real-time updates and gamification events.
  - Auth: email + password and passkeys, JWT access + refresh tokens (no cookie-only auth, so a future Capacitor app works). **Long-lived scoped API tokens** for Home Assistant.
  - Multi-tenant: users belong to households; role-based permissions (admin, member, child).
  - Background jobs: recurring task generation, quest generation, streak evaluation at each user's local midnight (timezone-aware), reminders.
  - Webhooks (outbound) for any integration.
- **Self-hostable**: ship a `docker-compose.yml` (backend + Postgres) so it can run on the same machine as Home Assistant. Also provide an optional **Home Assistant add-on** wrapping the backend.

## Web app

- [React + Vite or Next.js], TypeScript, Tailwind, TanStack Query.
- **Installable PWA** with offline support (IndexedDB) and web push.
- Responsive: desktop (sidebar + list + detail pane) and mobile layouts.
- Keyboard shortcuts (`n` new task, `/` search, `x` complete, etc.).
- Satisfying micro-interactions: XP pop-ups, progress bar fill, confetti on level-up — subtle, respects `prefers-reduced-motion`.
- Light/dark theme, accessible (WCAG 2.1 AA).
- **iPhone-first**: must feel native when added to the iOS Home Screen — full-screen standalone mode, safe-area insets (notch / home indicator), 44pt touch targets, swipe to complete/delete, pull to refresh, no hover-only UI, iOS web push (iOS 16.4+), proper app icons and splash screens.

## Future iOS app (design for it now, build it later)

Keep the web app ready to be wrapped with **Capacitor** into an App Store / TestFlight iOS app:

- Single-page app with client-side routing that builds to static files (no server-side rendering required to run). If using Next.js, it must support static export; otherwise prefer Vite.
- API base URL is configurable at runtime (the app may talk to a self-hosted server on a different origin) — CORS configured on the backend.
- Wrap platform-specific features behind a small `platform` module (`notifications`, `haptics`, `storage`, `share`) with a web implementation now, so Capacitor plugins can be swapped in later without touching feature code.
- Don't depend on browser-only features that WKWebView lacks.
- Later phase (requires a Mac + Apple Developer account): Capacitor iOS shell, native push via APNs, haptics, and optionally a WidgetKit widget and Siri Shortcuts via a small Swift extension.

## Home Assistant integration

Build a **custom integration** (`custom_components/questlog`) installable via **HACS**, following current HA developer guidelines (config flow, `async` only, `DataUpdateCoordinator`, translations, diagnostics).

- **Config flow**: enter server URL + API token (or OAuth2 via HA Application Credentials). Support local self-hosted URL. Zeroconf/mDNS discovery if the backend advertises itself.
- **`todo` entity platform**: expose each list as a native HA `TodoListEntity` supporting create, update, delete, move, due dates and descriptions — so lists work in HA's built-in To-do dashboard and with Assist voice ("add milk to my shopping list").
- **Sensors per household member**: level, XP, XP to next level, coins, current streak, tasks due today, overdue count, weekly leaderboard rank.
- **Binary sensors**: "has overdue tasks", "daily goal reached".
- **Events** on the HA event bus (`questlog_task_completed`, `questlog_level_up`, `questlog_achievement_unlocked`, `questlog_streak_broken`, `questlog_reward_redeemed`) with useful payloads, so users can write automations (e.g. flash lights green on level-up, announce on speakers when a kid finishes chores).
- **Services/actions**: `questlog.add_task`, `questlog.complete_task`, `questlog.award_xp` (manual bonus), `questlog.redeem_reward`, `questlog.generate_quest`.
- **Real-time** updates via the backend's WebSocket (push), falling back to polling.
- **Device-triggered tasks**: document example automations, e.g. "washing machine finished → create task 'Unload washer' assigned to whoever is home", "NFC tag scanned on the trash can → complete 'Take out trash'".
- **Custom Lovelace card** (`questlog-card`, TypeScript + Lit, distributed via HACS): household leaderboard, member avatars with level rings, today's chores with tap-to-complete, streak flames.
- Provide a sample dashboard YAML and 5 example automations in the README.
- **Home Assistant companion app** (iPhone) as the interim native experience: document how to show QuestLog sensors in companion-app widgets, send actionable notifications ("Complete" / "Snooze" buttons that call `questlog.complete_task`), and trigger `questlog.add_task` from Siri Shortcuts.

## Quality bar

- Tests: backend unit + integration tests (gamification rules engine fully covered, including timezone/streak edge cases); web component tests + Playwright e2e for core flows (including a mobile Safari / WebKit viewport); HA integration tests with `pytest-homeassistant-custom-component`.
- CI (GitHub Actions): lint, type-check, test for each package.
- Security: input validation, rate limiting, per-household data isolation, hashed API tokens, no secrets in repo.
- Docs: root README with architecture diagram, local dev setup, self-hosting guide, HA installation guide.

## Data model (starting point — refine it)

`User`, `Household`, `Membership(role)`, `List`, `Task`, `Subtask`, `RecurrenceRule`, `Tag`, `XpLedger` (append-only, source of truth for XP/coins), `Level` (derived), `Streak`, `StreakFreeze`, `AchievementDefinition`, `UserAchievement(progress)`, `Quest`, `Reward`, `Redemption`, `ApiToken`, `PushSubscription` (web push now, APNs later), `DomainEvent`.

## Delivery plan

1. **Foundation**: monorepo, OpenAPI spec, data model, auth, task CRUD, docker-compose.
2. **Gamification engine**: XP ledger, levels, streaks, achievements, quests, rewards, events + tests.
3. **Web app** (mobile-first PWA) with real-time sync, offline support, web push and gamification UI.
4. **Home Assistant integration**: config flow, `todo` entities, sensors, events, services; then the Lovelace card and companion-app docs.
5. **Polish**: onboarding, accessibility pass, performance, docs, HA add-on.
6. **(Later, optional) iOS app**: Capacitor wrapper, native push, haptics, widget — only when I have a Mac and Apple Developer account.

At the end of each phase: list what was built, how to run it, what's tested, and known gaps.

## Constraints & preferences

- Keep dependencies minimal and well-maintained.
- Prefer simple, readable code over clever abstractions.
- Everything must work fully self-hosted with no paid third-party services required (push notifications excepted).
- [Add your own: language/locale support, design style, hosting target, etc.]
