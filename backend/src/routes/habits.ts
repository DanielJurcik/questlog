import type { FastifyInstance } from 'fastify';
import { newId, now, transaction } from '../db.ts';
import { publish } from '../events.ts';
import { addLedger, balances, gamificationEnabled, recordEvents, userTimezone, type GameEvent } from '../gamification/engine.ts';
import { addDays, cleanStreaks, habitStreaks } from '../gamification/habits.ts';
import { RULES, coinsFor, levelFor, skillProgress } from '../gamification/rules.ts';
import { dayDiff, localDay } from '../gamification/time.ts';

type Kind = 'good' | 'bad';
type Priority = 'low' | 'medium' | 'high';
type Severity = 'small' | 'medium' | 'large';
interface HabitRow { id: string; user_id: string; category_id: string | null; title: string; kind: Kind; penalty: number; priority: Priority; target_per_week: number; position: number; created_at: string }
interface HabitBody { title: string; kind?: Kind; priority?: Priority; severity?: Severity; targetPerWeek?: number; categoryId?: string | null; position?: number }
interface IdParams { id: string }
interface CheckinParams { id: string; day: string }

const props = {
  title: { type: 'string', minLength: 1, maxLength: 200 },
  kind: { type: 'string', enum: ['good', 'bad'] },
  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
  severity: { type: 'string', enum: ['small', 'medium', 'large'] },
  targetPerWeek: { type: 'integer', minimum: 1, maximum: 7 },
  categoryId: { type: ['string', 'null'] },
  position: { type: 'integer' },
} as const;
const idParams = { type: 'object', properties: { id: { type: 'string' } } } as const;
const dayPattern = '^\\d{4}-\\d{2}-\\d{2}$';

/** How far back a missed check-in can still be filled in. */
const BACKFILL_DAYS = 6;
/** Days of history returned for the heatmap: 12 full weeks. */
const HISTORY_DAYS = 84;

const severityOf = (penalty: number): Severity =>
  (Object.entries(RULES.badHabitPenalty).find(([, xp]) => xp === penalty)?.[0] as Severity | undefined) ?? 'medium';

/**
 * Each member's own habits. A good habit's check-in pays XP once per day and levels up that habit on its own
 * curve. A bad habit's check-in is a slip: it costs XP and coins (never below zero) and resets its clean streak.
 */
export async function habitRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);
  app.addHook('onResponse', async (req, reply) => {
    if (req.method !== 'GET' && reply.statusCode < 400) publish(req.householdId, { type: 'habits_changed' });
  });

  const find = (id: string, householdId: string, userId: string) =>
    db.prepare('SELECT * FROM habits WHERE id = ? AND household_id = ? AND user_id = ?').get(id, householdId, userId) as HabitRow | undefined;
  const categoryOk = (id: string | null | undefined, householdId: string) =>
    !id || !!db.prepare('SELECT 1 FROM categories WHERE id = ? AND household_id = ?').get(id, householdId);

  const toHabit = (h: HabitRow, today: string) => {
    const days = (db.prepare('SELECT day FROM habit_checkins WHERE habit_id = ? ORDER BY day').all(h.id) as { day: string }[]).map((r) => r.day);
    const from = addDays(today, -(HISTORY_DAYS - 1));
    const good = h.kind === 'good';
    const startDay = localDay(h.created_at, userTimezone(db, h.user_id));
    const streak = good ? habitStreaks(days, h.target_per_week, today) : { ...cleanStreaks(days, startDay, today), thisWeek: 0 };
    return {
      id: h.id,
      title: h.title,
      kind: h.kind,
      priority: h.priority,
      /** Bad habits: XP lost per slip, and its size. */
      penalty: good ? null : { xp: h.penalty, coins: coinsFor(h.penalty), severity: severityOf(h.penalty) },
      /** Good habits level up on their own, like a skill. */
      level: good ? skillProgress(days.length * RULES.habitXp) : null,
      categoryId: h.category_id,
      targetPerWeek: h.target_per_week,
      position: h.position,
      createdAt: h.created_at,
      today,
      doneToday: days.includes(today),
      checkins: days.filter((d) => d >= from),
      total: days.length,
      streak,
    };
  };

  app.get('/', { schema: { tags: ['habits'] } }, async (req) => {
    const today = localDay(now(), userTimezone(db, req.user.sub));
    const rows = db
      // Priority only orders the list (high first); it doesn't change XP or slip costs.
      .prepare(`SELECT * FROM habits WHERE household_id = ? AND user_id = ?
                ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, position, created_at`)
      .all(req.householdId, req.user.sub) as unknown as HabitRow[];
    return rows.map((h) => toHabit(h, today));
  });

  app.post<{ Body: HabitBody }>(
    '/',
    { schema: { tags: ['habits'], body: { type: 'object', required: ['title'], properties: props } } },
    async (req, reply) => {
      const b = req.body;
      if (!categoryOk(b.categoryId, req.householdId)) return reply.code(400).send({ error: 'Unknown category' });
      const id = newId();
      const position =
        b.position ?? (db.prepare('SELECT COUNT(*) AS n FROM habits WHERE household_id = ? AND user_id = ?').get(req.householdId, req.user.sub) as { n: number }).n;
      const kind = b.kind ?? 'good';
      const penalty = kind === 'bad' ? RULES.badHabitPenalty[b.severity ?? 'medium'] : 0;
      db.prepare('INSERT INTO habits (id, household_id, user_id, category_id, title, kind, penalty, priority, target_per_week, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, req.householdId, req.user.sub, b.categoryId ?? null, b.title, kind, penalty, b.priority ?? 'medium', b.targetPerWeek ?? 7, position, now());
      const today = localDay(now(), userTimezone(db, req.user.sub));
      return reply.code(201).send(toHabit(find(id, req.householdId, req.user.sub)!, today));
    },
  );

  app.patch<{ Params: IdParams; Body: Partial<HabitBody> }>(
    '/:id',
    { schema: { tags: ['habits'], params: idParams, body: { type: 'object', properties: props } } },
    async (req, reply) => {
      const habit = find(req.params.id, req.householdId, req.user.sub);
      if (!habit) return reply.code(404).send({ error: 'Habit not found' });
      const b = req.body;
      if (!categoryOk(b.categoryId, req.householdId)) return reply.code(400).send({ error: 'Unknown category' });
      // A habit stays good or bad; only a bad habit's cost can change.
      const penalty = habit.kind === 'bad' && b.severity ? RULES.badHabitPenalty[b.severity] : habit.penalty;
      db.prepare('UPDATE habits SET title = ?, penalty = ?, priority = ?, target_per_week = ?, category_id = ?, position = ? WHERE id = ?').run(
        b.title ?? habit.title,
        penalty,
        b.priority ?? habit.priority,
        b.targetPerWeek ?? habit.target_per_week,
        b.categoryId !== undefined ? b.categoryId : habit.category_id,
        b.position ?? habit.position,
        habit.id,
      );
      const today = localDay(now(), userTimezone(db, req.user.sub));
      return toHabit(find(habit.id, req.householdId, req.user.sub)!, today);
    },
  );

  // XP already earned from a deleted habit stays earned.
  app.delete<{ Params: IdParams }>('/:id', { schema: { tags: ['habits'], params: idParams } }, async (req, reply) => {
    const result = db.prepare('DELETE FROM habits WHERE id = ? AND household_id = ? AND user_id = ?').run(req.params.id, req.householdId, req.user.sub);
    if (Number(result.changes) === 0) return reply.code(404).send({ error: 'Habit not found' });
    return reply.code(204).send();
  });

  /** Today, or a day up to a week back that was missed. Never the future. */
  const checkDay = (day: string, today: string) => {
    const back = dayDiff(day, today);
    return back >= 0 && back <= BACKFILL_DAYS;
  };

  const xpEvents = (who: { householdId: string; userId: string }, before: { xp: number; coins: number }, reason: string): GameEvent[] => {
    const after = balances(db, who);
    const events: GameEvent[] = [];
    if (after.xp !== before.xp || after.coins !== before.coins) {
      events.push({ type: 'xp_gained', userId: who.userId, payload: { reason, xp: after.xp - before.xp, coins: after.coins - before.coins, totalXp: after.xp, totalCoins: after.coins } });
    }
    if (levelFor(after.xp) > levelFor(before.xp)) events.push({ type: 'level_up', userId: who.userId, payload: { from: levelFor(before.xp), to: levelFor(after.xp) } });
    return events;
  };

  app.post<{ Params: IdParams; Body: { day?: string } | undefined }>(
    '/:id/checkins',
    { schema: { tags: ['habits'], params: idParams, body: { type: ['object', 'null'], properties: { day: { type: 'string', pattern: dayPattern } } } } },
    async (req, reply) => {
      const habit = find(req.params.id, req.householdId, req.user.sub);
      if (!habit) return reply.code(404).send({ error: 'Habit not found' });
      const today = localDay(now(), userTimezone(db, req.user.sub));
      const day = req.body?.day ?? today;
      if (!checkDay(day, today)) return reply.code(400).send({ error: `Check-ins can be added for today and the ${BACKFILL_DAYS} days before` });
      const who = { householdId: req.householdId, userId: req.user.sub };
      const events = transaction(db, () => {
        const inserted = db.prepare('INSERT OR IGNORE INTO habit_checkins (habit_id, day, created_at) VALUES (?, ?, ?)').run(habit.id, day, now());
        if (Number(inserted.changes) === 0) return [];
        const before = balances(db, who);
        if (habit.kind === 'good') {
          addLedger(db, who, { reason: 'habit_checkin', refId: `${habit.id}:${day}`, xp: RULES.habitXp, coins: coinsFor(RULES.habitXp) });
        } else {
          // A slip costs what the habit says, but never takes XP or coins below zero.
          const xp = Math.min(habit.penalty, before.xp);
          const coins = Math.min(coinsFor(habit.penalty), Math.max(before.coins, 0));
          if (xp || coins) addLedger(db, who, { reason: 'habit_slip', refId: `${habit.id}:${day}`, xp: -xp, coins: -coins });
        }
        const result = xpEvents(who, before, habit.kind === 'good' ? 'habit_checkin' : 'habit_slip');
        recordEvents(db, req.householdId, result);
        return result;
      });
      return { ...toHabit(habit, today), events: gamificationEnabled(db, who) ? events : [] };
    },
  );

  app.delete<{ Params: CheckinParams }>(
    '/:id/checkins/:day',
    { schema: { tags: ['habits'], params: { type: 'object', properties: { id: { type: 'string' }, day: { type: 'string', pattern: dayPattern } } } } },
    async (req, reply) => {
      const habit = find(req.params.id, req.householdId, req.user.sub);
      if (!habit) return reply.code(404).send({ error: 'Habit not found' });
      const today = localDay(now(), userTimezone(db, req.user.sub));
      if (!checkDay(req.params.day, today)) return reply.code(400).send({ error: 'Only the last week of check-ins can be changed' });
      transaction(db, () => {
        db.prepare('DELETE FROM habit_checkins WHERE habit_id = ? AND day = ?').run(habit.id, req.params.day);
        db.prepare("DELETE FROM xp_ledger WHERE household_id = ? AND user_id = ? AND reason IN ('habit_checkin', 'habit_slip') AND ref_id = ?")
          .run(req.householdId, req.user.sub, `${habit.id}:${req.params.day}`);
      });
      return toHabit(habit, today);
    },
  );
}
