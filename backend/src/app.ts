import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import swagger from '@fastify/swagger';
import type { DatabaseSync } from 'node:sqlite';
import type { Config } from './config.ts';
import { openDb } from './db.ts';
import { authRoutes } from './routes/auth.ts';
import { listRoutes } from './routes/lists.ts';
import { taskRoutes } from './routes/tasks.ts';
import { gamificationRoutes } from './routes/gamification.ts';
import { rewardRoutes } from './routes/rewards.ts';
import { householdRoutes } from './routes/household.ts';

export type Role = 'admin' | 'member' | 'child';

declare module 'fastify' {
  interface FastifyInstance {
    db: DatabaseSync;
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
  interface FastifyRequest {
    householdId: string;
    role: Role;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string };
    user: { sub: string };
  }
}

export async function buildApp(config: Pick<Config, 'dbPath' | 'jwtSecret' | 'corsOrigins' | 'logger'>) {
  const app = Fastify({ logger: config.logger });
  const db = openDb(config.dbPath);

  app.decorate('db', db);
  app.addHook('onClose', async () => db.close());

  await app.register(cors, { origin: config.corsOrigins });
  await app.register(jwt, { secret: config.jwtSecret });
  await app.register(swagger, {
    openapi: {
      info: { title: 'QuestLog API', version: '0.1.0' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
      security: [{ bearer: [] }],
    },
  });

  app.decorateRequest('householdId', '');
  app.decorateRequest('role', 'member');

  // Verifies the bearer token and resolves the active household
  // (X-Household-Id header, or the user's first household).
  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    await req.jwtVerify();
    const requested = req.headers['x-household-id'];
    const membership = (
      typeof requested === 'string'
        ? db
            .prepare('SELECT household_id, role FROM memberships WHERE user_id = ? AND household_id = ?')
            .get(req.user.sub, requested)
        : db
            .prepare('SELECT household_id, role FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1')
            .get(req.user.sub)
    ) as { household_id: string; role: Role } | undefined;

    if (!membership) return reply.code(403).send({ error: 'Not a member of this household' });
    req.householdId = membership.household_id;
    req.role = membership.role;
  });

  app.get('/health', { schema: { hide: true } }, async () => ({ ok: true }));
  app.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(listRoutes, { prefix: '/lists' });
  await app.register(taskRoutes, { prefix: '/tasks' });
  await app.register(householdRoutes, { prefix: '/household' });
  await app.register(gamificationRoutes, { prefix: '/gamification' });
  await app.register(rewardRoutes);

  return app;
}
