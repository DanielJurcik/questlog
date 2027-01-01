import type { FastifyInstance } from 'fastify';
import { newId, now } from '../db.ts';
import { publish } from '../events.ts';

interface CategoryRow { id: string; name: string; color: string | null; icon: string | null; position: number; created_at: string }
interface CategoryBody { name: string; color?: string | null; icon?: string | null; position?: number }
interface IdParams { id: string }

const toCategory = (r: CategoryRow) => ({ id: r.id, name: r.name, color: r.color, icon: r.icon, position: r.position, createdAt: r.created_at });

const props = {
  name: { type: 'string', minLength: 1, maxLength: 40 },
  color: { type: ['string', 'null'], pattern: '^#[0-9a-fA-F]{6}$' },
  icon: { type: ['string', 'null'], maxLength: 40 },
  position: { type: 'integer' },
} as const;
const idParams = { type: 'object', properties: { id: { type: 'string' } } } as const;

/**
 * Task categories, each one a skill members level up in. Households start with none.
 * Admins and members manage them; children can use them but not change them.
 */
export async function categoryRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);
  app.addHook('onResponse', async (req, reply) => {
    if (req.method !== 'GET' && reply.statusCode < 400) publish(req.householdId, { type: 'categories_changed' });
  });

  const find = (id: string, householdId: string) =>
    db.prepare('SELECT * FROM categories WHERE id = ? AND household_id = ?').get(id, householdId) as CategoryRow | undefined;
  const nameTaken = (name: string, householdId: string, exceptId = '') =>
    !!db.prepare('SELECT 1 FROM categories WHERE household_id = ? AND name = ? COLLATE NOCASE AND id != ?').get(householdId, name, exceptId);

  app.get('/', { schema: { tags: ['categories'] } }, async (req) =>
    (db.prepare('SELECT * FROM categories WHERE household_id = ? ORDER BY position, name').all(req.householdId) as unknown as CategoryRow[]).map(toCategory),
  );

  app.post<{ Body: CategoryBody }>(
    '/',
    { schema: { tags: ['categories'], body: { type: 'object', required: ['name'], properties: props } } },
    async (req, reply) => {
      if (req.role === 'child') return reply.code(403).send({ error: 'Children cannot create categories' });
      const name = req.body.name.trim();
      if (nameTaken(name, req.householdId)) return reply.code(409).send({ error: `There's already a category called ${name}` });
      const id = newId();
      const position =
        req.body.position ??
        (db.prepare('SELECT COALESCE(MAX(position) + 1, 0) AS p FROM categories WHERE household_id = ?').get(req.householdId) as { p: number }).p;
      db.prepare('INSERT INTO categories (id, household_id, name, color, icon, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, req.householdId, name, req.body.color ?? null, req.body.icon ?? null, position, now());
      return reply.code(201).send(toCategory(find(id, req.householdId)!));
    },
  );

  app.patch<{ Params: IdParams; Body: Partial<CategoryBody> }>(
    '/:id',
    { schema: { tags: ['categories'], params: idParams, body: { type: 'object', properties: props } } },
    async (req, reply) => {
      if (req.role === 'child') return reply.code(403).send({ error: 'Children cannot edit categories' });
      const c = find(req.params.id, req.householdId);
      if (!c) return reply.code(404).send({ error: 'Category not found' });
      const name = req.body.name?.trim() ?? c.name;
      if (nameTaken(name, req.householdId, c.id)) return reply.code(409).send({ error: `There's already a category called ${name}` });
      const { color = c.color, icon = c.icon, position = c.position } = req.body;
      db.prepare('UPDATE categories SET name = ?, color = ?, icon = ?, position = ? WHERE id = ?').run(name, color, icon, position, c.id);
      return toCategory(find(c.id, req.householdId)!);
    },
  );

  // Tasks in the category become uncategorized; skill XP already earned stays in the history.
  app.delete<{ Params: IdParams }>('/:id', { schema: { tags: ['categories'], params: idParams } }, async (req, reply) => {
    if (req.role === 'child') return reply.code(403).send({ error: 'Children cannot delete categories' });
    const result = db.prepare('DELETE FROM categories WHERE id = ? AND household_id = ?').run(req.params.id, req.householdId);
    if (Number(result.changes) === 0) return reply.code(404).send({ error: 'Category not found' });
    publish(req.householdId, { type: 'tasks_changed' });
    return reply.code(204).send();
  });
}
