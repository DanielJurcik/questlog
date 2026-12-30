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
import { streamRoutes } from './routes/stream.ts';
import { existsSync } from 'node:fs';
import fastifyStatic from '@fastify/static';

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

export async function buildApp(
  config: Pick<Config, 'dbPath' | 'jwtSecret' | 'corsOrigins' | 'logger'> & { webDist?: string | null },
) {
  // forceCloseConnections: live streams would otherwise keep the server from shutting down.
  const app = Fastify({ logger: config.logger, forceCloseConnections: true });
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

  // Everything API lives under /api so the web app can be served from the same origin.
  await app.register(
    async (api) => {
      api.get('/health', { schema: { hide: true } }, async () => ({ ok: true }));
      api.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(listRoutes, { prefix: '/lists' });
      await api.register(taskRoutes, { prefix: '/tasks' });
      await api.register(householdRoutes, { prefix: '/household' });
      await api.register(gamificationRoutes, { prefix: '/gamification' });
      await api.register(rewardRoutes);
      await api.register(streamRoutes);
    },
    { prefix: '/api' },
  );

  // Serve the built web app (single-page app: unknown non-API GETs get index.html).
  if (config.webDist && existsSync(config.webDist)) {
    await app.register(fastifyStatic, { root: config.webDist });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Not found' });
    });
  }

  return app;
}
