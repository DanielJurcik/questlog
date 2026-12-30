import type { FastifyInstance } from 'fastify';
import { newId, now } from '../db.ts';
import { publish } from '../events.ts';

interface ListRow { id: string; name: string; color: string | null; position: number; created_at: string }
interface ListBody { name: string; color?: string | null; position?: number }
interface IdParams { id: string }

const toList = (r: ListRow) => ({ id: r.id, name: r.name, color: r.color, position: r.position, createdAt: r.created_at });

const listBodyProps = {
  name: { type: 'string', minLength: 1, maxLength: 100 },
  color: { type: ['string', 'null'], pattern: '^#[0-9a-fA-F]{6}$' },
  position: { type: 'integer' },
} as const;

const idParams = { type: 'object', properties: { id: { type: 'string' } } } as const;

export async function listRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);
  app.addHook('onResponse', async (req, reply) => {
    if (req.method !== 'GET' && reply.statusCode < 400) publish(req.householdId, { type: 'lists_changed' });
  });

  const findList = (id: string, householdId: string) =>
    db.prepare('SELECT * FROM lists WHERE id = ? AND household_id = ?').get(id, householdId) as ListRow | undefined;

  app.get('/', { schema: { tags: ['lists'] } }, async (req) => {
    const rows = db
      .prepare('SELECT * FROM lists WHERE household_id = ? ORDER BY position, created_at')
      .all(req.householdId) as unknown as ListRow[];
    return rows.map(toList);
  });

  app.post<{ Body: ListBody }>(
    '/',
    { schema: { tags: ['lists'], body: { type: 'object', required: ['name'], properties: listBodyProps } } },
    async (req, reply) => {
      const id = newId();
      db.prepare('INSERT INTO lists (id, household_id, name, color, position, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, req.householdId, req.body.name, req.body.color ?? null, req.body.position ?? 0, now());
      return reply.code(201).send(toList(findList(id, req.householdId)!));
    },
  );

  app.patch<{ Params: IdParams; Body: Partial<ListBody> }>(
    '/:id',
    { schema: { tags: ['lists'], params: idParams, body: { type: 'object', properties: listBodyProps } } },
    async (req, reply) => {
      const list = findList(req.params.id, req.householdId);
      if (!list) return reply.code(404).send({ error: 'List not found' });
      const { name = list.name, color = list.color, position = list.position } = req.body;
      db.prepare('UPDATE lists SET name = ?, color = ?, position = ? WHERE id = ?').run(name, color, position, list.id);
      return toList(findList(list.id, req.householdId)!);
    },
  );

  app.delete<{ Params: IdParams }>('/:id', { schema: { tags: ['lists'], params: idParams } }, async (req, reply) => {
    if (req.role === 'child') return reply.code(403).send({ error: 'Children cannot delete lists' });
    const result = db.prepare('DELETE FROM lists WHERE id = ? AND household_id = ?').run(req.params.id, req.householdId);
    if (result.changes === 0) return reply.code(404).send({ error: 'List not found' });
    return reply.code(204).send();
  });
}
