import type { FastifyInstance } from 'fastify';
import { now } from '../db.ts';
import { publish } from '../events.ts';
import type { Role } from '../app.ts';

interface AddMemberBody { email: string; role: Role }

export async function householdRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);

  app.get('/members', { schema: { tags: ['household'] } }, async (req) =>
    db
      .prepare(
        `SELECT u.id AS userId, u.name, m.role FROM memberships m
         JOIN users u ON u.id = m.user_id WHERE m.household_id = ? ORDER BY m.created_at`,
      )
      .all(req.householdId),
  );

  // Adds an already-registered user. (Email invites for new users come later.)
  app.post<{ Body: AddMemberBody }>(
    '/members',
    {
      schema: {
        tags: ['household'],
        body: {
          type: 'object',
          required: ['email', 'role'],
          properties: { email: { type: 'string' }, role: { type: 'string', enum: ['admin', 'member', 'child'] } },
        },
      },
    },
    async (req, reply) => {
      if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can add members' });
      const user = db.prepare('SELECT id, name FROM users WHERE email = ?').get(req.body.email) as { id: string; name: string } | undefined;
      if (!user) return reply.code(404).send({ error: 'No user with that email' });
      const result = db
        .prepare('INSERT OR IGNORE INTO memberships (household_id, user_id, role, created_at) VALUES (?, ?, ?, ?)')
        .run(req.householdId, user.id, req.body.role, now());
      if (Number(result.changes) === 0) return reply.code(409).send({ error: 'Already a member' });
      publish(req.householdId, { type: 'members_changed' });
      return reply.code(201).send({ userId: user.id, name: user.name, role: req.body.role });
    },
  );
}
