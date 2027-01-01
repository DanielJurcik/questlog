import type { FastifyInstance } from 'fastify';
import { newId, now, transaction } from '../db.ts';
import { publish } from '../events.ts';
import { gamificationEnabled, onTaskCompleted, type GameEvent } from '../gamification/engine.ts';

type Priority = 'low' | 'medium' | 'high';
type Difficulty = 'easy' | 'medium' | 'hard' | 'epic';

interface TaskRow {
  id: string;
  list_id: string;
  category_id: string | null;
  title: string;
  notes: string;
  due_at: string | null;
  priority: Priority;
  difficulty: Difficulty;
  tags: string;
  assignee_id: string | null;
  position: number;
  completed_at: string | null;
  completed_by: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface TaskBody {
  listId?: string;
  title: string;
  notes?: string;
  dueAt?: string | null;
  priority?: Priority;
  difficulty?: Difficulty;
  categoryId?: string | null;
  tags?: string[];
  assigneeId?: string | null;
  position?: number;
}

interface TaskQuery { listId?: string; categoryId?: string; status?: 'open' | 'completed' | 'all'; assigneeId?: string; completedAfter?: string }
interface IdParams { id: string }

const toTask = (r: TaskRow) => ({
  id: r.id,
  listId: r.list_id,
  categoryId: r.category_id,
  title: r.title,
  notes: r.notes,
  dueAt: r.due_at,
  priority: r.priority,
  difficulty: r.difficulty,
  tags: JSON.parse(r.tags) as string[],
  assigneeId: r.assignee_id,
  position: r.position,
  completedAt: r.completed_at,
  completedBy: r.completed_by,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const taskBodyProps = {
  listId: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  title: { type: 'string', minLength: 1, maxLength: 500 },
  notes: { type: 'string', maxLength: 20000 },
  dueAt: { type: ['string', 'null'], format: 'date-time' },
  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
  difficulty: { type: 'string', enum: ['easy', 'medium', 'hard', 'epic'] },
  tags: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 40 } },
  assigneeId: { type: ['string', 'null'] },
  position: { type: 'integer' },
} as const;

const idParams = { type: 'object', properties: { id: { type: 'string' } } } as const;

// API field -> column. Only these can be changed through PATCH.
const patchableColumns: Record<string, string> = {
  listId: 'list_id',
  categoryId: 'category_id',
  title: 'title',
  notes: 'notes',
  dueAt: 'due_at',
  priority: 'priority',
  difficulty: 'difficulty',
  tags: 'tags',
  assigneeId: 'assignee_id',
  position: 'position',
};

export async function taskRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);
  app.addHook('onResponse', async (req, reply) => {
    if (req.method !== 'GET' && reply.statusCode < 400) publish(req.householdId, { type: 'tasks_changed' });
  });

  const findTask = (id: string, householdId: string) =>
    db.prepare('SELECT * FROM tasks WHERE id = ? AND household_id = ?').get(id, householdId) as TaskRow | undefined;
  const listInHousehold = (listId: string, householdId: string) =>
    !!db.prepare('SELECT 1 FROM lists WHERE id = ? AND household_id = ?').get(listId, householdId);
  const categoryInHousehold = (categoryId: string, householdId: string) =>
    !!db.prepare('SELECT 1 FROM categories WHERE id = ? AND household_id = ?').get(categoryId, householdId);
  const memberOfHousehold = (userId: string, householdId: string) =>
    !!db.prepare('SELECT 1 FROM memberships WHERE user_id = ? AND household_id = ?').get(userId, householdId);

  app.get<{ Querystring: TaskQuery }>(
    '/',
    {
      schema: {
        tags: ['tasks'],
        querystring: {
          type: 'object',
          properties: {
            listId: { type: 'string' },
            categoryId: { type: 'string' },
            status: { type: 'string', enum: ['open', 'completed', 'all'], default: 'open' },
            assigneeId: { type: 'string' },
            completedAfter: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    async (req) => {
      const where = ['household_id = ?'];
      const values: string[] = [req.householdId];
      if (req.query.listId) { where.push('list_id = ?'); values.push(req.query.listId); }
      if (req.query.assigneeId) { where.push('assignee_id = ?'); values.push(req.query.assigneeId); }
      if (req.query.categoryId) { where.push('category_id = ?'); values.push(req.query.categoryId); }
      if (req.query.status === 'open') where.push('completed_at IS NULL');
      if (req.query.status === 'completed') where.push('completed_at IS NOT NULL');
      // Open tasks plus anything completed since this time (used by Home Assistant to show recent completions).
      if (req.query.completedAfter) { where.push('(completed_at IS NULL OR completed_at >= ?)'); values.push(new Date(req.query.completedAfter).toISOString()); }

      const rows = db
        .prepare(`SELECT * FROM tasks WHERE ${where.join(' AND ')} ORDER BY position, created_at`)
        .all(...values) as unknown as TaskRow[];
      return rows.map(toTask);
    },
  );

  app.post<{ Body: TaskBody }>(
    '/',
    { schema: { tags: ['tasks'], body: { type: 'object', required: ['title'], properties: taskBodyProps } } },
    async (req, reply) => {
      const b = req.body;
      const listId =
        b.listId ??
        (db.prepare('SELECT id FROM lists WHERE household_id = ? ORDER BY position, created_at LIMIT 1').get(req.householdId) as
          | { id: string }
          | undefined)?.id;
      if (!listId || !listInHousehold(listId, req.householdId)) return reply.code(400).send({ error: 'Unknown list' });
      if (b.categoryId && !categoryInHousehold(b.categoryId, req.householdId)) return reply.code(400).send({ error: 'Unknown category' });
      if (b.assigneeId && !memberOfHousehold(b.assigneeId, req.householdId)) {
        return reply.code(400).send({ error: 'Assignee is not a household member' });
      }

      const id = newId();
      const ts = now();
      db.prepare(
        `INSERT INTO tasks (id, household_id, list_id, category_id, title, notes, due_at, priority, difficulty, tags,
                            assignee_id, position, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id, req.householdId, listId, b.categoryId ?? null, b.title, b.notes ?? '', b.dueAt ?? null, b.priority ?? 'medium', b.difficulty ?? 'easy',
        JSON.stringify(b.tags ?? []), b.assigneeId ?? null, b.position ?? 0, req.user.sub, ts, ts,
      );
      return reply.code(201).send(toTask(findTask(id, req.householdId)!));
    },
  );

  app.get<{ Params: IdParams }>('/:id', { schema: { tags: ['tasks'], params: idParams } }, async (req, reply) => {
    const task = findTask(req.params.id, req.householdId);
    if (!task) return reply.code(404).send({ error: 'Task not found' });
    return toTask(task);
  });

  app.patch<{ Params: IdParams; Body: Partial<TaskBody> }>(
    '/:id',
    { schema: { tags: ['tasks'], params: idParams, body: { type: 'object', properties: taskBodyProps } } },
    async (req, reply) => {
      const task = findTask(req.params.id, req.householdId);
      if (!task) return reply.code(404).send({ error: 'Task not found' });
      const b = req.body;
      if (b.listId && !listInHousehold(b.listId, req.householdId)) return reply.code(400).send({ error: 'Unknown list' });
      if (b.categoryId && !categoryInHousehold(b.categoryId, req.householdId)) return reply.code(400).send({ error: 'Unknown category' });
      if (b.assigneeId && !memberOfHousehold(b.assigneeId, req.householdId)) {
        return reply.code(400).send({ error: 'Assignee is not a household member' });
      }

      const sets: string[] = [];
      const values: (string | number | null)[] = [];
      for (const [field, column] of Object.entries(patchableColumns)) {
        if (!(field in b)) continue;
        const value = (b as Record<string, unknown>)[field];
        sets.push(`${column} = ?`);
        values.push(field === 'tags' ? JSON.stringify(value) : (value as string | number | null));
      }
      if (sets.length > 0) {
        db.prepare(`UPDATE tasks SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, now(), task.id);
      }
      return toTask(findTask(task.id, req.householdId)!);
    },
  );

  app.delete<{ Params: IdParams }>('/:id', { schema: { tags: ['tasks'], params: idParams } }, async (req, reply) => {
    if (req.role === 'child') return reply.code(403).send({ error: 'Children cannot delete tasks' });
    const result = db.prepare('DELETE FROM tasks WHERE id = ? AND household_id = ?').run(req.params.id, req.householdId);
    if (result.changes === 0) return reply.code(404).send({ error: 'Task not found' });
    return reply.code(204).send();
  });

  // Idempotent: completing an already-completed task changes nothing.
  // Response includes the gamification events (XP, level-up, ...) for UI feedback.
  // Admins (e.g. Home Assistant via an API token) may pass { userId } to credit another member.
  app.post<{ Params: IdParams }>('/:id/complete', { schema: { tags: ['tasks'], params: idParams } }, async (req, reply) => {
    const task = findTask(req.params.id, req.householdId);
    if (!task) return reply.code(404).send({ error: 'Task not found' });
    const onBehalfOf = (req.body as { userId?: unknown } | undefined)?.userId;
    let userId = req.user.sub;
    if (onBehalfOf !== undefined && onBehalfOf !== req.user.sub) {
      if (typeof onBehalfOf !== 'string') return reply.code(400).send({ error: 'userId must be a string' });
      if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can complete tasks for someone else' });
      if (!memberOfHousehold(onBehalfOf, req.householdId)) return reply.code(400).send({ error: 'User is not a household member' });
      userId = onBehalfOf;
    }
    const who = { householdId: req.householdId, userId };
    let events: GameEvent[] = [];
    if (!task.completed_at) {
      const ts = now();
      events = transaction(db, () => {
        db.prepare('UPDATE tasks SET completed_at = ?, completed_by = ?, updated_at = ? WHERE id = ?')
          .run(ts, userId, ts, task.id);
        return onTaskCompleted(db, who, task, ts);
      });
    }
    return { ...toTask(findTask(task.id, req.householdId)!), events: gamificationEnabled(db, who) ? events : [] };
  });

  app.post<{ Params: IdParams }>('/:id/uncomplete', { schema: { tags: ['tasks'], params: idParams } }, async (req, reply) => {
    const task = findTask(req.params.id, req.householdId);
    if (!task) return reply.code(404).send({ error: 'Task not found' });
    db.prepare('UPDATE tasks SET completed_at = NULL, completed_by = NULL, updated_at = ? WHERE id = ?').run(now(), task.id);
    return toTask(findTask(task.id, req.householdId)!);
  });
}
