import { DatabaseSync } from 'node:sqlite';

// Append-only: never edit a migration that has shipped, add a new one.
const migrations: string[] = [
  `
  CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    timezone      TEXT NOT NULL DEFAULT 'UTC',
    created_at    TEXT NOT NULL
  );

  CREATE TABLE households (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE memberships (
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role         TEXT NOT NULL CHECK (role IN ('admin', 'member', 'child')),
    created_at   TEXT NOT NULL,
    PRIMARY KEY (household_id, user_id)
  );

  CREATE TABLE refresh_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE lists (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    color        TEXT,
    position     INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL
  );

  CREATE TABLE tasks (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    list_id      TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    notes        TEXT NOT NULL DEFAULT '',
    due_at       TEXT,
    priority     TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    effort       TEXT NOT NULL DEFAULT 'S' CHECK (effort IN ('S', 'M', 'L', 'XL')),
    tags         TEXT NOT NULL DEFAULT '[]',
    assignee_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
    position     INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    completed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_by   TEXT NOT NULL REFERENCES users(id),
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE INDEX tasks_by_list ON tasks(list_id, completed_at, position);
  CREATE INDEX tasks_by_due ON tasks(household_id, due_at);
  `,
  // 2: gamification
  `
  ALTER TABLE memberships ADD COLUMN gamification_enabled INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE memberships ADD COLUMN leaderboard_opt_in INTEGER NOT NULL DEFAULT 1;

  -- Append-only source of truth for XP and coins. Balances are SUMs.
  CREATE TABLE xp_ledger (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason       TEXT NOT NULL,
    ref_id       TEXT,
    xp           INTEGER NOT NULL DEFAULT 0,
    coins        INTEGER NOT NULL DEFAULT 0,
    note         TEXT,
    created_at   TEXT NOT NULL
  );
  -- Each (reason, ref) pays out once: this is what prevents XP farming.
  CREATE UNIQUE INDEX xp_ledger_once ON xp_ledger(household_id, user_id, reason, ref_id) WHERE ref_id IS NOT NULL;
  CREATE INDEX xp_ledger_by_user ON xp_ledger(household_id, user_id, created_at);

  CREATE TABLE streaks (
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    current      INTEGER NOT NULL DEFAULT 0,
    longest      INTEGER NOT NULL DEFAULT 0,
    last_day     TEXT,
    freezes      INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (household_id, user_id)
  );

  CREATE TABLE quests (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_id  TEXT NOT NULL,
    period       TEXT NOT NULL CHECK (period IN ('day', 'week')),
    period_key   TEXT NOT NULL,
    title        TEXT NOT NULL,
    target       INTEGER NOT NULL,
    progress     INTEGER NOT NULL DEFAULT 0,
    xp           INTEGER NOT NULL,
    completed_at TEXT,
    created_at   TEXT NOT NULL
  );
  CREATE UNIQUE INDEX quests_once ON quests(household_id, user_id, period, period_key, template_id);

  CREATE TABLE user_achievements (
    household_id   TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    achievement_id TEXT NOT NULL,
    unlocked_at    TEXT NOT NULL,
    PRIMARY KEY (household_id, user_id, achievement_id)
  );

  CREATE TABLE rewards (
    id                TEXT PRIMARY KEY,
    household_id      TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    title             TEXT NOT NULL,
    cost              INTEGER NOT NULL CHECK (cost > 0),
    requires_approval INTEGER NOT NULL DEFAULT 0,
    created_by        TEXT NOT NULL REFERENCES users(id),
    created_at        TEXT NOT NULL,
    archived_at       TEXT
  );

  CREATE TABLE redemptions (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    reward_id    TEXT NOT NULL REFERENCES rewards(id),
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    cost         INTEGER NOT NULL,
    status       TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at   TEXT NOT NULL,
    decided_by   TEXT REFERENCES users(id),
    decided_at   TEXT
  );

  CREATE TABLE domain_events (
    seq          INTEGER PRIMARY KEY AUTOINCREMENT,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id      TEXT,
    type         TEXT NOT NULL,
    payload      TEXT NOT NULL,
    created_at   TEXT NOT NULL
  );
  CREATE INDEX domain_events_by_household ON domain_events(household_id, seq);
  `,
  // 3: long-lived API tokens (Home Assistant and other integrations)
  `
  CREATE TABLE api_tokens (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    token_hash   TEXT NOT NULL UNIQUE,
    created_at   TEXT NOT NULL,
    last_used_at TEXT
  );
  `,
  // 4: categories (skills) and difficulty instead of size
  `
  CREATE TABLE categories (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    color        TEXT,
    icon         TEXT,
    position     INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL
  );
  CREATE UNIQUE INDEX categories_by_name ON categories(household_id, name COLLATE NOCASE);

  -- Rebuild tasks: effort (S/M/L/XL) becomes difficulty, plus an optional category.
  CREATE TABLE tasks_v4 (
    id           TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    list_id      TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    category_id  TEXT REFERENCES categories(id) ON DELETE SET NULL,
    title        TEXT NOT NULL,
    notes        TEXT NOT NULL DEFAULT '',
    due_at       TEXT,
    priority     TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    difficulty   TEXT NOT NULL DEFAULT 'easy' CHECK (difficulty IN ('easy', 'medium', 'hard', 'epic')),
    tags         TEXT NOT NULL DEFAULT '[]',
    assignee_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
    position     INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    completed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_by   TEXT NOT NULL REFERENCES users(id),
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );
  INSERT INTO tasks_v4 (id, household_id, list_id, category_id, title, notes, due_at, priority, difficulty, tags,
                        assignee_id, position, completed_at, completed_by, created_by, created_at, updated_at)
    SELECT id, household_id, list_id, NULL, title, notes, due_at, priority,
           CASE effort WHEN 'S' THEN 'easy' WHEN 'M' THEN 'medium' WHEN 'L' THEN 'hard' ELSE 'epic' END,
           tags, assignee_id, position, completed_at, completed_by, created_by, created_at, updated_at
    FROM tasks;
  DROP TABLE tasks;
  ALTER TABLE tasks_v4 RENAME TO tasks;
  CREATE INDEX tasks_by_list ON tasks(list_id, completed_at, position);
  CREATE INDEX tasks_by_due ON tasks(household_id, due_at);
  CREATE INDEX tasks_by_category ON tasks(category_id);

  -- Skill XP: the category at completion time is kept with the XP (no FK, so history outlives the category).
  ALTER TABLE xp_ledger ADD COLUMN category_id TEXT;
  CREATE INDEX xp_ledger_by_category ON xp_ledger(household_id, user_id, category_id) WHERE category_id IS NOT NULL;
  `,
  // 5: subtasks. A task with subtasks is a goal; subtasks go when their goal is deleted. One level deep.
  `
  ALTER TABLE tasks ADD COLUMN parent_id TEXT REFERENCES tasks(id) ON DELETE CASCADE;
  CREATE INDEX tasks_by_parent ON tasks(parent_id);
  `,
  // 6: habits. Each member has their own. A good habit's check-in is one day it was done (pays XP);
  // a bad habit's check-in is one day it slipped (costs XP and coins).
  `
  CREATE TABLE habits (
    id              TEXT PRIMARY KEY,
    household_id    TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id     TEXT REFERENCES categories(id) ON DELETE SET NULL,
    title           TEXT NOT NULL,
    kind            TEXT NOT NULL DEFAULT 'good' CHECK (kind IN ('good', 'bad')),
    penalty         INTEGER NOT NULL DEFAULT 0 CHECK (penalty >= 0),
    priority        TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    target_per_week INTEGER NOT NULL DEFAULT 7 CHECK (target_per_week BETWEEN 1 AND 7),
    position        INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL
  );
  CREATE INDEX habits_by_user ON habits(household_id, user_id);

  CREATE TABLE habit_checkins (
    habit_id   TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    day        TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (habit_id, day)
  );
  `,
];

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let version = user_version; version < migrations.length; version++) {
    transaction(db, () => {
      db.exec(migrations[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export const now = (): string => new Date().toISOString();
export const newId = (): string => crypto.randomUUID();
