import type { FastifyInstance } from 'fastify';
import { awardManual, householdSummary, profile, userTimezone } from '../gamification/engine.ts';

interface EventsQuery { after?: number; limit?: number }
interface SettingsBody { enabled?: boolean; leaderboard?: boolean }
interface AwardBody { userId: string; xp: number; coins?: number; note?: string }

export async function gamificationRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);

  app.get('/me', { schema: { tags: ['gamification'] } }, async (req) =>
    profile(db, { householdId: req.householdId, userId: req.user.sub }),
  );

  app.get('/household', { schema: { tags: ['gamification'] } }, async (req) =>
    householdSummary(db, req.householdId, userTimezone(db, req.user.sub)),
  );

  // Cursor-based feed for polling clients (e.g. Home Assistant): pass the last `seq` you saw as `after`.
  app.get<{ Querystring: EventsQuery }>(
    '/events',
    {
      schema: {
        tags: ['gamification'],
        querystring: {
          type: 'object',
          properties: {
            after: { type: 'integer', minimum: 0, default: 0 },
            limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 },
          },
        },
      },
    },
    async (req) => {
      const rows = db
        .prepare('SELECT seq, user_id, type, payload, created_at FROM domain_events WHERE household_id = ? AND seq > ? ORDER BY seq LIMIT ?')
        .all(req.householdId, req.query.after ?? 0, req.query.limit ?? 100) as {
        seq: number;
        user_id: string | null;
        type: string;
        payload: string;
        created_at: string;
      }[];
      return rows.map((r) => ({ seq: r.seq, userId: r.user_id, type: r.type, payload: JSON.parse(r.payload), createdAt: r.created_at }));
    },
  );

  // Focus mode (enabled=false) hides gamification feedback; XP still accrues silently so turning it back on isn't punishing.
  app.patch<{ Body: SettingsBody }>(
    '/settings',
    {
      schema: {
        tags: ['gamification'],
        body: { type: 'object', properties: { enabled: { type: 'boolean' }, leaderboard: { type: 'boolean' } } },
      },
    },
    async (req) => {
      const { enabled, leaderboard } = req.body;
      if (enabled !== undefined) {
        db.prepare('UPDATE memberships SET gamification_enabled = ? WHERE household_id = ? AND user_id = ?')
          .run(enabled ? 1 : 0, req.householdId, req.user.sub);
      }
      if (leaderboard !== undefined) {
        db.prepare('UPDATE memberships SET leaderboard_opt_in = ? WHERE household_id = ? AND user_id = ?')
          .run(leaderboard ? 1 : 0, req.householdId, req.user.sub);
      }
      return profile(db, { householdId: req.householdId, userId: req.user.sub }).settings;
    },
  );

  app.post<{ Body: AwardBody }>(
    '/award',
    {
      schema: {
        tags: ['gamification'],
        body: {
          type: 'object',
          required: ['userId', 'xp'],
          properties: {
            userId: { type: 'string' },
            xp: { type: 'integer', minimum: -10000, maximum: 10000 },
            coins: { type: 'integer', minimum: -10000, maximum: 10000 },
            note: { type: 'string', maxLength: 200 },
          },
        },
      },
    },
    async (req, reply) => {
      if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can award XP' });
      const member = db.prepare('SELECT 1 FROM memberships WHERE household_id = ? AND user_id = ?').get(req.householdId, req.body.userId);
      if (!member) return reply.code(400).send({ error: 'User is not a household member' });
      const events = awardManual(
        db,
        { householdId: req.householdId, userId: req.body.userId },
        req.body.xp,
        req.body.coins ?? 0,
        req.body.note ?? null,
      );
      return { events };
    },
  );
}
