import type { FastifyInstance } from 'fastify';
import { newId, now } from '../db.ts';
import { newOpaqueToken, sha256 } from '../passwords.ts';

interface TokenRow { id: string; name: string; user_id: string; created_at: string; last_used_at: string | null }

/**
 * Long-lived API tokens for integrations such as Home Assistant.
 * A token acts as the member who created it, in the household it was created in.
 * The token value is shown once, at creation; only its hash is stored.
 */
export async function tokenRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);

  app.get('/', { schema: { tags: ['tokens'] } }, async (req) => {
    const rows = db
      .prepare('SELECT id, name, user_id, created_at, last_used_at FROM api_tokens WHERE household_id = ? AND user_id = ? ORDER BY created_at')
      .all(req.householdId, req.user.sub) as unknown as TokenRow[];
    return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at }));
  });

  app.post<{ Body: { name: string } }>(
    '/',
    {
      schema: {
        tags: ['tokens'],
        body: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 80 } } },
      },
    },
    async (req, reply) => {
      const token = `ql_${newOpaqueToken()}`;
      const id = newId();
      const createdAt = now();
      db.prepare('INSERT INTO api_tokens (id, household_id, user_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, req.householdId, req.user.sub, req.body.name, sha256(token), createdAt);
      return reply.code(201).send({ id, name: req.body.name, createdAt, token });
    },
  );

  app.delete<{ Params: { id: string } }>('/:id', { schema: { tags: ['tokens'] } }, async (req, reply) => {
    const result = db
      .prepare('DELETE FROM api_tokens WHERE id = ? AND household_id = ? AND user_id = ?')
      .run(req.params.id, req.householdId, req.user.sub);
    if (Number(result.changes) === 0) return reply.code(404).send({ error: 'Token not found' });
    return reply.code(204).send();
  });
}
