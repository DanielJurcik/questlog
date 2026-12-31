import type { FastifyInstance } from 'fastify';
import { newId, now, transaction } from '../db.ts';
import { addLedger, balances, recordEvents } from '../gamification/engine.ts';
import { publish } from '../events.ts';

interface RewardRow {
  id: string;
  title: string;
  cost: number;
  requires_approval: number;
  created_at: string;
}
interface RedemptionRow {
  id: string;
  reward_id: string;
  user_id: string;
  title: string;
  cost: number;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
}
interface RewardBody { title: string; cost: number; requiresApproval?: boolean }
interface IdParams { id: string }

const toReward = (r: RewardRow) => ({ id: r.id, title: r.title, cost: r.cost, requiresApproval: r.requires_approval === 1, createdAt: r.created_at });
const toRedemption = (r: RedemptionRow) => ({
  id: r.id,
  rewardId: r.reward_id,
  userId: r.user_id,
  title: r.title,
  cost: r.cost,
  status: r.status,
  createdAt: r.created_at,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
});

const rewardProps = {
  title: { type: 'string', minLength: 1, maxLength: 200 },
  cost: { type: 'integer', minimum: 1, maximum: 1_000_000 },
  requiresApproval: { type: 'boolean' },
} as const;
const idParams = { type: 'object', properties: { id: { type: 'string' } } } as const;

export async function rewardRoutes(app: FastifyInstance) {
  const { db } = app;
  app.addHook('onRequest', app.authenticate);
  app.addHook('onResponse', async (req, reply) => {
    if (req.method !== 'GET' && reply.statusCode < 400) publish(req.householdId, { type: 'rewards_changed' });
  });

  const findReward = (id: string, householdId: string) =>
    db.prepare('SELECT * FROM rewards WHERE id = ? AND household_id = ? AND archived_at IS NULL').get(id, householdId) as RewardRow | undefined;
  const findRedemption = (id: string, householdId: string) =>
    db.prepare('SELECT * FROM redemptions WHERE id = ? AND household_id = ?').get(id, householdId) as RedemptionRow | undefined;

  app.get('/rewards', { schema: { tags: ['rewards'] } }, async (req) => {
    const rows = db
      .prepare('SELECT * FROM rewards WHERE household_id = ? AND archived_at IS NULL ORDER BY cost, title')
      .all(req.householdId) as unknown as RewardRow[];
    return rows.map(toReward);
  });

  app.post<{ Body: RewardBody }>(
    '/rewards',
    { schema: { tags: ['rewards'], body: { type: 'object', required: ['title', 'cost'], properties: rewardProps } } },
    async (req, reply) => {
      if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can create rewards' });
      const id = newId();
      db.prepare('INSERT INTO rewards (id, household_id, title, cost, requires_approval, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, req.householdId, req.body.title, req.body.cost, req.body.requiresApproval ? 1 : 0, req.user.sub, now());
      return reply.code(201).send(toReward(findReward(id, req.householdId)!));
    },
  );

  app.patch<{ Params: IdParams; Body: Partial<RewardBody> }>(
    '/rewards/:id',
    { schema: { tags: ['rewards'], params: idParams, body: { type: 'object', properties: rewardProps } } },
    async (req, reply) => {
      if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can edit rewards' });
      const reward = findReward(req.params.id, req.householdId);
      if (!reward) return reply.code(404).send({ error: 'Reward not found' });
      const { title = reward.title, cost = reward.cost, requiresApproval = reward.requires_approval === 1 } = req.body;
      db.prepare('UPDATE rewards SET title = ?, cost = ?, requires_approval = ? WHERE id = ?').run(title, cost, requiresApproval ? 1 : 0, reward.id);
      return toReward(findReward(reward.id, req.householdId)!);
    },
  );

  // Archive rather than delete, so past redemptions keep their reward.
  app.delete<{ Params: IdParams }>('/rewards/:id', { schema: { tags: ['rewards'], params: idParams } }, async (req, reply) => {
    if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can delete rewards' });
    const result = db
      .prepare('UPDATE rewards SET archived_at = ? WHERE id = ? AND household_id = ? AND archived_at IS NULL')
      .run(now(), req.params.id, req.householdId);
    if (Number(result.changes) === 0) return reply.code(404).send({ error: 'Reward not found' });
    return reply.code(204).send();
  });

  // Coins are taken immediately; a rejected redemption refunds them.
  app.post<{ Params: IdParams }>('/rewards/:id/redeem', { schema: { tags: ['rewards'], params: idParams } }, async (req, reply) => {
    const reward = findReward(req.params.id, req.householdId);
    if (!reward) return reply.code(404).send({ error: 'Reward not found' });
    // Admins may redeem on behalf of another member (e.g. from Home Assistant).
    const onBehalfOf = (req.body as { userId?: unknown } | undefined)?.userId;
    let userId = req.user.sub;
    if (onBehalfOf !== undefined && onBehalfOf !== req.user.sub) {
      if (typeof onBehalfOf !== 'string') return reply.code(400).send({ error: 'userId must be a string' });
      if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can redeem for someone else' });
      const member = db.prepare('SELECT 1 FROM memberships WHERE household_id = ? AND user_id = ?').get(req.householdId, onBehalfOf);
      if (!member) return reply.code(400).send({ error: 'User is not a household member' });
      userId = onBehalfOf;
    }
    const who = { householdId: req.householdId, userId };

    const redemption = transaction(db, () => {
      if (balances(db, who).coins < reward.cost) return null;
      const id = newId();
      const status = reward.requires_approval ? 'pending' : 'approved';
      const ts = now();
      db.prepare('INSERT INTO redemptions (id, household_id, reward_id, user_id, title, cost, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, req.householdId, reward.id, userId, reward.title, reward.cost, status, ts);
      addLedger(db, who, { reason: 'reward_redeemed', refId: id, coins: -reward.cost, at: ts });
      const row = findRedemption(id, req.householdId)!;
      recordEvents(db, req.householdId, [{ type: 'reward_redeemed', userId: userId, payload: toRedemption(row) }]);
      return row;
    });

    if (!redemption) return reply.code(400).send({ error: 'Not enough coins' });
    return reply.code(201).send(toRedemption(redemption));
  });

  app.get<{ Querystring: { status?: RedemptionRow['status'] } }>(
    '/redemptions',
    {
      schema: {
        tags: ['rewards'],
        querystring: { type: 'object', properties: { status: { type: 'string', enum: ['pending', 'approved', 'rejected'] } } },
      },
    },
    async (req) => {
      const rows = (
        req.query.status
          ? db.prepare('SELECT * FROM redemptions WHERE household_id = ? AND status = ? ORDER BY created_at DESC').all(req.householdId, req.query.status)
          : db.prepare('SELECT * FROM redemptions WHERE household_id = ? ORDER BY created_at DESC').all(req.householdId)
      ) as unknown as RedemptionRow[];
      return rows.map(toRedemption);
    },
  );

  for (const decision of ['approve', 'reject'] as const) {
    app.post<{ Params: IdParams }>(`/redemptions/:id/${decision}`, { schema: { tags: ['rewards'], params: idParams } }, async (req, reply) => {
      if (req.role !== 'admin') return reply.code(403).send({ error: 'Only admins can decide redemptions' });
      const redemption = findRedemption(req.params.id, req.householdId);
      if (!redemption) return reply.code(404).send({ error: 'Redemption not found' });
      if (redemption.status !== 'pending') return reply.code(409).send({ error: `Redemption is already ${redemption.status}` });

      const status = decision === 'approve' ? 'approved' : 'rejected';
      const updated = transaction(db, () => {
        const ts = now();
        db.prepare('UPDATE redemptions SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?').run(status, req.user.sub, ts, redemption.id);
        if (status === 'rejected') {
          addLedger(db, { householdId: req.householdId, userId: redemption.user_id }, { reason: 'reward_refunded', refId: redemption.id, coins: redemption.cost, at: ts });
        }
        const row = findRedemption(redemption.id, req.householdId)!;
        recordEvents(db, req.householdId, [{ type: `reward_${status}`, userId: redemption.user_id, payload: toRedemption(row) }]);
        return row;
      });
      return toRedemption(updated);
    });
  }
}
