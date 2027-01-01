import type { DatabaseSync } from 'node:sqlite';
import { newId, now } from '../db.ts';
import { publish } from '../events.ts';
import {
  ACHIEVEMENTS,
  QUEST_TEMPLATES,
  RULES,
  advanceStreak,
  coinsFor,
  effectiveStreak,
  emptyStreak,
  levelFor,
  levelProgress,
  skillLevelFor,
  skillProgress,
  skillTitle,
  taskXp,
  type AchievementMetric,
  type Difficulty,
  type Priority,
  type StreakState,
  type TaskFilter,
} from './rules.ts';
import { isoWeekKey, localDay, localHour } from './time.ts';

export interface GameEvent {
  type: string;
  userId: string | null;
  payload: Record<string, unknown>;
  /** Set once stored; clients use it to de-duplicate response vs. stream events. */
  seq?: number;
}

/** A user acting inside a household. All gamification state is per household. */
export interface Who {
  householdId: string;
  userId: string;
}

export interface CompletedTask {
  id: string;
  title: string;
  priority: Priority;
  difficulty: Difficulty;
  category_id: string | null;
  due_at: string | null;
  tags: string; // JSON array
}

interface QuestRow {
  id: string;
  template_id: string;
  period: 'day' | 'week';
  period_key: string;
  title: string;
  target: number;
  progress: number;
  xp: number;
  completed_at: string | null;
}

const count = (db: DatabaseSync, sql: string, ...params: string[]): number =>
  (db.prepare(sql).get(...params) as { n: number }).n;

export const userTimezone = (db: DatabaseSync, userId: string): string =>
  (db.prepare('SELECT timezone FROM users WHERE id = ?').get(userId) as { timezone: string }).timezone;

export function gamificationEnabled(db: DatabaseSync, who: Who): boolean {
  const row = db
    .prepare('SELECT gamification_enabled FROM memberships WHERE household_id = ? AND user_id = ?')
    .get(who.householdId, who.userId) as { gamification_enabled: number } | undefined;
  return row?.gamification_enabled === 1;
}

// ---------- Ledger ----------

export function balances(db: DatabaseSync, who: Who): { xp: number; coins: number } {
  return db
    .prepare('SELECT COALESCE(SUM(xp), 0) AS xp, COALESCE(SUM(coins), 0) AS coins FROM xp_ledger WHERE household_id = ? AND user_id = ?')
    .get(who.householdId, who.userId) as { xp: number; coins: number };
}

/** Returns false when this (reason, refId) was already paid out. */
export function addLedger(
  db: DatabaseSync,
  who: Who,
  e: { reason: string; refId?: string | null; xp?: number; coins?: number; note?: string | null; at?: string; categoryId?: string | null },
): boolean {
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO xp_ledger (id, household_id, user_id, reason, ref_id, xp, coins, note, created_at, category_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(newId(), who.householdId, who.userId, e.reason, e.refId ?? null, e.xp ?? 0, e.coins ?? 0, e.note ?? null, e.at ?? now(), e.categoryId ?? null);
  return Number(result.changes) > 0;
}

export function recordEvents(db: DatabaseSync, householdId: string, events: GameEvent[]): void {
  const insert = db.prepare('INSERT INTO domain_events (household_id, user_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)');
  const ts = now();
  for (const e of events) {
    const { lastInsertRowid } = insert.run(householdId, e.userId, e.type, JSON.stringify(e.payload), ts);
    e.seq = Number(lastInsertRowid);
    publish(householdId, { seq: e.seq, type: e.type, userId: e.userId, payload: e.payload });
  }
}

function xpEvents(before: { xp: number; coins: number }, after: { xp: number; coins: number }, userId: string, reason: string) {
  const events: GameEvent[] = [];
  if (after.xp !== before.xp || after.coins !== before.coins) {
    events.push({
      type: 'xp_gained',
      userId,
      payload: { reason, xp: after.xp - before.xp, coins: after.coins - before.coins, totalXp: after.xp, totalCoins: after.coins },
    });
  }
  const [from, to] = [levelFor(before.xp), levelFor(after.xp)];
  if (to > from) events.push({ type: 'level_up', userId, payload: { from, to } });
  return events;
}

// ---------- Skills ----------

interface CategoryRow {
  id: string;
  name: string;
  color: string | null;
  icon: string | null;
  position: number;
}

const findCategory = (db: DatabaseSync, householdId: string, id: string) =>
  db.prepare('SELECT id, name, color, icon, position FROM categories WHERE id = ? AND household_id = ?').get(id, householdId) as
    | CategoryRow
    | undefined;

function skillXp(db: DatabaseSync, who: Who, categoryId: string): number {
  return (
    db
      .prepare("SELECT COALESCE(SUM(xp), 0) AS xp FROM xp_ledger WHERE household_id = ? AND user_id = ? AND reason IN ('task_completed', 'habit_checkin') AND category_id = ?")
      .get(who.householdId, who.userId, categoryId) as { xp: number }
  ).xp;
}

/** Every household category with this member's skill in it (level 1, 0 XP when untouched). */
export function skills(db: DatabaseSync, who: Who) {
  const categories = db
    .prepare('SELECT id, name, color, icon, position FROM categories WHERE household_id = ? ORDER BY position, name')
    .all(who.householdId) as unknown as CategoryRow[];
  const totals = new Map(
    (
      db
        .prepare(
          `SELECT category_id, SUM(xp) AS xp FROM xp_ledger
           WHERE household_id = ? AND user_id = ? AND reason IN ('task_completed', 'habit_checkin') AND category_id IS NOT NULL
           GROUP BY category_id`,
        )
        .all(who.householdId, who.userId) as { category_id: string; xp: number }[]
    ).map((r) => [r.category_id, r.xp]),
  );
  return categories.map((c) => {
    const xp = totals.get(c.id) ?? 0;
    return { categoryId: c.id, name: c.name, color: c.color, icon: c.icon, xp, ...skillProgress(xp) };
  });
}

// ---------- Streaks ----------

export function loadStreak(db: DatabaseSync, who: Who): StreakState {
  const row = db
    .prepare('SELECT current, longest, last_day, freezes FROM streaks WHERE household_id = ? AND user_id = ?')
    .get(who.householdId, who.userId) as { current: number; longest: number; last_day: string | null; freezes: number } | undefined;
  return row ? { current: row.current, longest: row.longest, lastDay: row.last_day, freezes: row.freezes } : emptyStreak;
}

function saveStreak(db: DatabaseSync, who: Who, s: StreakState): void {
  db.prepare(
    `INSERT INTO streaks (household_id, user_id, current, longest, last_day, freezes) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (household_id, user_id) DO UPDATE SET
       current = excluded.current, longest = excluded.longest, last_day = excluded.last_day, freezes = excluded.freezes`,
  ).run(who.householdId, who.userId, s.current, s.longest, s.lastDay, s.freezes);
}

// ---------- Quests ----------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Creates today's and this week's quests if they don't exist yet. Picks are deterministic per user and period. */
export function ensureQuests(db: DatabaseSync, who: Who, today: string): void {
  const periods = [
    { period: 'day', key: today, count: RULES.dailyQuests },
    { period: 'week', key: isoWeekKey(today), count: RULES.weeklyQuests },
  ] as const;

  for (const { period, key, count: howMany } of periods) {
    const exists = db
      .prepare('SELECT 1 FROM quests WHERE household_id = ? AND user_id = ? AND period = ? AND period_key = ? LIMIT 1')
      .get(who.householdId, who.userId, period, key);
    if (exists) continue;

    const seed = `${who.userId}:${key}:`;
    const picks = QUEST_TEMPLATES.filter((t) => t.period === period)
      .sort((a, b) => hash(seed + a.id) - hash(seed + b.id))
      .slice(0, howMany);
    const insert = db.prepare(
      `INSERT OR IGNORE INTO quests (id, household_id, user_id, template_id, period, period_key, title, target, xp, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const t of picks) insert.run(newId(), who.householdId, who.userId, t.id, period, key, t.title, t.target, t.xp, now());
  }
}

function activeQuests(db: DatabaseSync, who: Who, today: string): QuestRow[] {
  return db
    .prepare(
      `SELECT * FROM quests WHERE household_id = ? AND user_id = ?
       AND ((period = 'day' AND period_key = ?) OR (period = 'week' AND period_key = ?))
       ORDER BY period, created_at, template_id`,
    )
    .all(who.householdId, who.userId, today, isoWeekKey(today)) as unknown as QuestRow[];
}

export function questMatches(
  f: TaskFilter,
  task: { priority: Priority; difficulty: Difficulty; due_at: string | null; tags: string[] },
  completedAt: string,
  timeZone: string,
): boolean {
  if (f.priority && task.priority !== f.priority) return false;
  if (f.difficulties && !f.difficulties.includes(task.difficulty)) return false;
  if (f.tag && !task.tags.includes(f.tag)) return false;
  if (f.onTime && !(task.due_at && Date.parse(completedAt) <= Date.parse(task.due_at))) return false;
  if (f.beforeHour !== undefined && localHour(completedAt, timeZone) >= f.beforeHour) return false;
  return true;
}

const toQuest = (q: QuestRow) => ({
  id: q.id,
  period: q.period,
  periodKey: q.period_key,
  title: q.title,
  target: q.target,
  progress: q.progress,
  xp: q.xp,
  completedAt: q.completed_at,
});

// ---------- Achievements ----------

function metricValue(db: DatabaseSync, who: Who, timeZone: string, m: AchievementMetric, streak: StreakState): number {
  const { householdId: h, userId: u } = who;
  switch (m.type) {
    case 'tasks_completed':
      return count(db, "SELECT COUNT(*) AS n FROM xp_ledger WHERE household_id = ? AND user_id = ? AND reason = 'task_completed'", h, u);
    case 'tagged_completed':
      return count(
        db,
        `SELECT COUNT(*) AS n FROM xp_ledger l JOIN tasks t ON t.id = l.ref_id
         WHERE l.household_id = ? AND l.user_id = ? AND l.reason = 'task_completed'
         AND EXISTS (SELECT 1 FROM json_each(t.tags) WHERE value = ?)`,
        h, u, m.tag,
      );
    case 'completed_before_hour': {
      const rows = db
        .prepare("SELECT created_at FROM xp_ledger WHERE household_id = ? AND user_id = ? AND reason = 'task_completed'")
        .all(h, u) as { created_at: string }[];
      return rows.filter((r) => localHour(r.created_at, timeZone) < m.hour).length;
    }
    case 'longest_streak':
      return streak.longest;
    case 'max_skill_level': {
      const best = db
        .prepare(
          `SELECT COALESCE(MAX(total), 0) AS n FROM (
             SELECT SUM(xp) AS total FROM xp_ledger
             WHERE household_id = ? AND user_id = ? AND reason IN ('task_completed', 'habit_checkin') AND category_id IS NOT NULL
             GROUP BY category_id)`,
        )
        .get(h, u) as { n: number };
      return skillLevelFor(best.n);
    }
    case 'inbox_zero': {
      // Needs some history, otherwise a brand-new user's very first task would unlock it.
      const completed = count(db, "SELECT COUNT(*) AS n FROM xp_ledger WHERE household_id = ? AND user_id = ? AND reason = 'task_completed'", h, u);
      const open = count(db, 'SELECT COUNT(*) AS n FROM tasks WHERE household_id = ? AND completed_at IS NULL', h);
      return completed >= m.minCompleted && open === 0 ? 1 : 0;
    }
  }
}

function unlockedAchievements(db: DatabaseSync, who: Who): Map<string, string> {
  const rows = db
    .prepare('SELECT achievement_id, unlocked_at FROM user_achievements WHERE household_id = ? AND user_id = ?')
    .all(who.householdId, who.userId) as { achievement_id: string; unlocked_at: string }[];
  return new Map(rows.map((r) => [r.achievement_id, r.unlocked_at]));
}

function evaluateAchievements(db: DatabaseSync, who: Who, timeZone: string, streak: StreakState, at: string): GameEvent[] {
  const unlocked = unlockedAchievements(db, who);
  const events: GameEvent[] = [];
  for (const def of ACHIEVEMENTS) {
    if (unlocked.has(def.id) || metricValue(db, who, timeZone, def.metric, streak) < def.target) continue;
    db.prepare('INSERT INTO user_achievements (household_id, user_id, achievement_id, unlocked_at) VALUES (?, ?, ?, ?)')
      .run(who.householdId, who.userId, def.id, at);
    addLedger(db, who, { reason: 'achievement', refId: def.id, xp: def.xp, coins: coinsFor(def.xp), at });
    events.push({
      type: 'achievement_unlocked',
      userId: who.userId,
      payload: { achievementId: def.id, name: def.name, description: def.description, xp: def.xp },
    });
  }
  return events;
}

// ---------- Entry points ----------

/**
 * Runs all gamification for a task completion. Call inside the same transaction
 * that marks the task complete. A task pays out at most once, ever.
 */
export function onTaskCompleted(db: DatabaseSync, who: Who, task: CompletedTask, completedAt: string): GameEvent[] {
  const timeZone = userTimezone(db, who.userId);
  const before = balances(db, who);
  const { xp, coins, onTime } = taskXp(task, completedAt);
  const category = task.category_id ? findCategory(db, who.householdId, task.category_id) : undefined;
  const skillXpBefore = category ? skillXp(db, who, category.id) : 0;
  if (!addLedger(db, who, { reason: 'task_completed', refId: task.id, xp, coins, at: completedAt, categoryId: category?.id })) return [];

  const events: GameEvent[] = [
    {
      type: 'task_completed',
      userId: who.userId,
      payload: { taskId: task.id, title: task.title, onTime, categoryId: category?.id ?? null, category: category?.name ?? null },
    },
  ];

  // The task's XP also counts toward its category's skill.
  if (category) {
    const [from, to] = [skillLevelFor(skillXpBefore), skillLevelFor(skillXpBefore + xp)];
    if (to > from) {
      events.push({
        type: 'skill_level_up',
        userId: who.userId,
        payload: { categoryId: category.id, category: category.name, from, to, title: skillTitle(to), previousTitle: skillTitle(from) },
      });
    }
  }
  const today = localDay(completedAt, timeZone);

  const previous = loadStreak(db, who);
  const streak = advanceStreak(previous, today);
  if (streak.changed) {
    saveStreak(db, who, streak.next);
    if (streak.broke) events.push({ type: 'streak_broken', userId: who.userId, payload: { previous: previous.current } });
    events.push({
      type: 'streak_updated',
      userId: who.userId,
      payload: {
        current: streak.next.current,
        longest: streak.next.longest,
        freezes: streak.next.freezes,
        freezesUsed: streak.freezesUsed,
        freezeEarned: streak.freezeEarned,
      },
    });
  }

  ensureQuests(db, who, today);
  const taskForQuests = { ...task, tags: JSON.parse(task.tags) as string[] };
  for (const quest of activeQuests(db, who, today)) {
    if (quest.completed_at) continue;
    const template = QUEST_TEMPLATES.find((t) => t.id === quest.template_id);
    if (!template || !questMatches(template.filter, taskForQuests, completedAt, timeZone)) continue;

    const progress = quest.progress + 1;
    const done = progress >= quest.target;
    db.prepare('UPDATE quests SET progress = ?, completed_at = ? WHERE id = ?').run(progress, done ? completedAt : null, quest.id);
    if (done) {
      addLedger(db, who, { reason: 'quest_completed', refId: quest.id, xp: quest.xp, coins: coinsFor(quest.xp), at: completedAt });
      events.push({ type: 'quest_completed', userId: who.userId, payload: { questId: quest.id, title: quest.title, xp: quest.xp } });
    }
  }

  events.push(...evaluateAchievements(db, who, timeZone, streak.next, completedAt));
  events.push(...xpEvents(before, balances(db, who), who.userId, 'task_completed'));
  recordEvents(db, who.householdId, events);
  return events;
}

/**
 * Reverses a completion that `who` was credited for: takes back the task's XP and coins and the quest progress
 * it gave. Badges, streak days and finished quests stay earned. The task can pay out again when completed again,
 * so undoing a mistake costs nothing. Call inside the transaction that reopens the task.
 */
export function onTaskUncompleted(db: DatabaseSync, who: Who, task: CompletedTask, completedAt: string): GameEvent[] {
  const entry = db
    .prepare("SELECT id, xp, coins FROM xp_ledger WHERE household_id = ? AND user_id = ? AND reason = 'task_completed' AND ref_id = ?")
    .get(who.householdId, who.userId, task.id) as { id: string; xp: number; coins: number } | undefined;
  if (!entry) return [];
  const before = balances(db, who);
  db.prepare('DELETE FROM xp_ledger WHERE id = ?').run(entry.id);

  const timeZone = userTimezone(db, who.userId);
  const day = localDay(completedAt, timeZone);
  const taskForQuests = { ...task, tags: JSON.parse(task.tags) as string[] };
  for (const quest of activeQuests(db, who, day)) {
    if (quest.completed_at || quest.progress === 0) continue;
    const template = QUEST_TEMPLATES.find((t) => t.id === quest.template_id);
    if (!template || !questMatches(template.filter, taskForQuests, completedAt, timeZone)) continue;
    db.prepare('UPDATE quests SET progress = progress - 1 WHERE id = ?').run(quest.id);
  }

  const after = balances(db, who);
  const events: GameEvent[] = [
    { type: 'task_uncompleted', userId: who.userId, payload: { taskId: task.id, title: task.title, xp: after.xp - before.xp, coins: after.coins - before.coins } },
  ];
  recordEvents(db, who.householdId, events);
  return events;
}

/** Admin bonus (or penalty). Not deduplicated: every call is a new ledger entry. */
export function awardManual(db: DatabaseSync, who: Who, xp: number, coins: number, note: string | null): GameEvent[] {
  const before = balances(db, who);
  addLedger(db, who, { reason: 'manual', xp, coins, note });
  const events = xpEvents(before, balances(db, who), who.userId, 'manual');
  recordEvents(db, who.householdId, events);
  return events;
}

export function profile(db: DatabaseSync, who: Who) {
  const timeZone = userTimezone(db, who.userId);
  const today = localDay(now(), timeZone);
  ensureQuests(db, who, today);

  const { xp, coins } = balances(db, who);
  const streak = loadStreak(db, who);
  const unlocked = unlockedAchievements(db, who);
  const settings = db
    .prepare('SELECT gamification_enabled, leaderboard_opt_in FROM memberships WHERE household_id = ? AND user_id = ?')
    .get(who.householdId, who.userId) as { gamification_enabled: number; leaderboard_opt_in: number };

  return {
    xp,
    coins,
    ...levelProgress(xp),
    streak: { current: effectiveStreak(streak, today), longest: streak.longest, freezes: streak.freezes, lastActiveDay: streak.lastDay },
    quests: activeQuests(db, who, today).map(toQuest),
    skills: skills(db, who),
    achievements: ACHIEVEMENTS.map((d) => {
      const unlockedAt = unlocked.get(d.id) ?? null;
      // inbox_zero is a moment, not a running total: only show progress once earned.
      const value = unlockedAt ? d.target : d.metric.type === 'inbox_zero' ? 0 : metricValue(db, who, timeZone, d.metric, streak);
      return { id: d.id, name: d.name, description: d.description, xp: d.xp, target: d.target, progress: Math.min(value, d.target), unlockedAt };
    }),
    settings: { enabled: settings.gamification_enabled === 1, leaderboard: settings.leaderboard_opt_in === 1 },
  };
}

/** Per-member stats and this week's leaderboard (week = ISO week in the viewer's timezone). */
export function householdSummary(db: DatabaseSync, householdId: string, viewerTimeZone: string) {
  const members = db
    .prepare(
      `SELECT u.id, u.name, u.timezone, m.role, m.leaderboard_opt_in FROM memberships m
       JOIN users u ON u.id = m.user_id WHERE m.household_id = ? ORDER BY m.created_at`,
    )
    .all(householdId) as { id: string; name: string; timezone: string; role: string; leaderboard_opt_in: number }[];

  const nowIso = now();
  const week = isoWeekKey(localDay(nowIso, viewerTimeZone));
  const openTasks = db
    .prepare('SELECT assignee_id, due_at FROM tasks WHERE household_id = ? AND completed_at IS NULL')
    .all(householdId) as { assignee_id: string | null; due_at: string | null }[];
  const since = new Date(Date.now() - 8 * 86_400_000).toISOString();
  const inThisWeek = (iso: string) => isoWeekKey(localDay(iso, viewerTimeZone)) === week;

  const stats = members.map((m) => {
    const who = { householdId, userId: m.id };
    const { xp, coins } = balances(db, who);
    const recent = db
      .prepare('SELECT xp, created_at FROM xp_ledger WHERE household_id = ? AND user_id = ? AND xp > 0 AND created_at >= ?')
      .all(householdId, m.id, since) as { xp: number; created_at: string }[];
    const helped = db
      .prepare(
        `SELECT l.created_at FROM xp_ledger l JOIN tasks t ON t.id = l.ref_id
         WHERE l.household_id = ? AND l.user_id = ? AND l.reason = 'task_completed'
         AND t.created_by != l.user_id AND l.created_at >= ?`,
      )
      .all(householdId, m.id, since) as { created_at: string }[];

    // Due-today / overdue counts use the member's own calendar day.
    const today = localDay(nowIso, m.timezone);
    const mine = openTasks.filter((t) => t.assignee_id === m.id && t.due_at);
    const completedToday = (
      db
        .prepare("SELECT created_at FROM xp_ledger WHERE household_id = ? AND user_id = ? AND reason = 'task_completed' AND created_at >= ?")
        .all(householdId, m.id, new Date(Date.now() - 2 * 86_400_000).toISOString()) as { created_at: string }[]
    ).filter((r) => localDay(r.created_at, m.timezone) === today).length;

    return {
      userId: m.id,
      name: m.name,
      role: m.role,
      dueToday: mine.filter((t) => localDay(t.due_at!, m.timezone) === today && Date.parse(t.due_at!) >= Date.now()).length,
      overdue: mine.filter((t) => Date.parse(t.due_at!) < Date.now()).length,
      completedToday,
      xpIntoLevel: levelProgress(xp).xpIntoLevel,
      xpForNextLevel: levelProgress(xp).xpForNextLevel,
      xp,
      coins,
      level: levelFor(xp),
      streak: effectiveStreak(loadStreak(db, who), localDay(nowIso, m.timezone)),
      weekXp: recent.filter((r) => inThisWeek(r.created_at)).reduce((sum, r) => sum + r.xp, 0),
      helpedOthers: helped.filter((r) => inThisWeek(r.created_at)).length,
      optedIn: m.leaderboard_opt_in === 1,
      skills: skills(db, who)
        .filter((sk) => sk.xp > 0)
        .map((sk) => ({ categoryId: sk.categoryId, name: sk.name, level: sk.level, title: sk.title, xp: sk.xp })),
      rank: null as number | null,
    };
  });

  stats
    .filter((s) => s.optedIn)
    .sort((a, b) => b.weekXp - a.weekXp)
    .forEach((s, i) => (s.rank = i + 1));

  return { week, members: stats };
}
