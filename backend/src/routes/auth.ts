import type { FastifyInstance } from 'fastify';
import { newId, now, transaction } from '../db.ts';
import { hashPassword, newOpaqueToken, sha256, verifyPassword } from '../passwords.ts';
import { isValidTimeZone } from '../gamification/time.ts';

const ACCESS_TTL = '15m';
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface RegisterBody { email: string; password: string; name: string; timezone?: string }
interface LoginBody { email: string; password: string }
interface RefreshBody { refreshToken: string }

const tokenResponse = {
  type: 'object',
  properties: {
    accessToken: { type: 'string' },
    refreshToken: { type: 'string' },
    expiresIn: { type: 'integer' },
  },
} as const;

export async function authRoutes(app: FastifyInstance) {
  const { db } = app;

  function issueTokens(userId: string) {
    const refreshToken = newOpaqueToken();
    db.prepare('INSERT INTO refresh_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
      sha256(refreshToken),
      userId,
      new Date(Date.now() + REFRESH_TTL_MS).toISOString(),
    );
    return { accessToken: app.jwt.sign({ sub: userId }, { expiresIn: ACCESS_TTL }), refreshToken, expiresIn: 900 };
  }

  app.post<{ Body: RegisterBody }>(
    '/register',
    {
      schema: {
        tags: ['auth'],
        security: [],
        body: {
          type: 'object',
          required: ['email', 'password', 'name'],
          properties: {
            email: { type: 'string', format: 'email', maxLength: 254 },
            password: { type: 'string', minLength: 8, maxLength: 200 },
            name: { type: 'string', minLength: 1, maxLength: 80 },
            timezone: { type: 'string', maxLength: 64 },
          },
        },
        response: { 201: tokenResponse },
      },
    },
    async (req, reply) => {
      const { email, password, name, timezone = 'UTC' } = req.body;
      if (!isValidTimeZone(timezone)) return reply.code(400).send({ error: 'Unknown timezone' });
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
        return reply.code(409).send({ error: 'Email already registered' });
      }
      const passwordHash = await hashPassword(password);
      const userId = newId();
      const householdId = newId();
      const ts = now();

      // Every new user starts with their own household and an Inbox list.
      transaction(db, () => {
        db.prepare('INSERT INTO users (id, email, name, password_hash, timezone, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(userId, email, name, passwordHash, timezone, ts);
        db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(householdId, `${name}'s household`, ts);
        db.prepare('INSERT INTO memberships (household_id, user_id, role, created_at) VALUES (?, ?, ?, ?)')
          .run(householdId, userId, 'admin', ts);
        db.prepare('INSERT INTO lists (id, household_id, name, position, created_at) VALUES (?, ?, ?, 0, ?)')
          .run(newId(), householdId, 'Inbox', ts);
      });

      return reply.code(201).send(issueTokens(userId));
    },
  );

  app.post<{ Body: LoginBody }>(
    '/login',
    {
      schema: {
        tags: ['auth'],
        security: [],
        body: {
          type: 'object',
          required: ['email', 'password'],
          properties: { email: { type: 'string' }, password: { type: 'string' } },
        },
        response: { 200: tokenResponse },
      },
    },
    async (req, reply) => {
      const user = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(req.body.email) as
        | { id: string; password_hash: string }
        | undefined;
      if (!user || !(await verifyPassword(req.body.password, user.password_hash))) {
        return reply.code(401).send({ error: 'Invalid email or password' });
      }
      return issueTokens(user.id);
    },
  );

  app.post<{ Body: RefreshBody }>(
    '/refresh',
    {
      schema: {
        tags: ['auth'],
        security: [],
        body: { type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } } },
        response: { 200: tokenResponse },
      },
    },
    async (req, reply) => {
      const hash = sha256(req.body.refreshToken);
      const row = db.prepare('SELECT user_id, expires_at FROM refresh_tokens WHERE token_hash = ?').get(hash) as
        | { user_id: string; expires_at: string }
        | undefined;
      // Rotate: a refresh token is single-use.
      db.prepare('DELETE FROM refresh_tokens WHERE token_hash = ?').run(hash);
      if (!row || row.expires_at < now()) return reply.code(401).send({ error: 'Invalid refresh token' });
      return issueTokens(row.user_id);
    },
  );

  app.post<{ Body: RefreshBody }>(
    '/logout',
    {
      schema: {
        tags: ['auth'],
        security: [],
        body: { type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } } },
      },
    },
    async (req, reply) => {
      db.prepare('DELETE FROM refresh_tokens WHERE token_hash = ?').run(sha256(req.body.refreshToken));
      return reply.code(204).send();
    },
  );

  app.get('/me', { onRequest: app.authenticate, schema: { tags: ['auth'] } }, async (req) => {
    const user = db.prepare('SELECT id, email, name, timezone FROM users WHERE id = ?').get(req.user.sub);
    const households = db
      .prepare(
        `SELECT h.id, h.name, m.role FROM households h
         JOIN memberships m ON m.household_id = h.id
         WHERE m.user_id = ? ORDER BY m.created_at`,
      )
      .all(req.user.sub);
    return { user, households, activeHouseholdId: req.householdId };
  });

  // Timezone matters: streaks and daily quests roll over at the user's local midnight.
  app.patch<{ Body: { name?: string; timezone?: string } }>(
    '/me',
    {
      onRequest: app.authenticate,
      schema: {
        tags: ['auth'],
        body: {
          type: 'object',
          properties: { name: { type: 'string', minLength: 1, maxLength: 80 }, timezone: { type: 'string', maxLength: 64 } },
        },
      },
    },
    async (req, reply) => {
      const { name, timezone } = req.body;
      if (timezone !== undefined && !isValidTimeZone(timezone)) return reply.code(400).send({ error: 'Unknown timezone' });
      if (name !== undefined) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, req.user.sub);
      if (timezone !== undefined) db.prepare('UPDATE users SET timezone = ? WHERE id = ?').run(timezone, req.user.sub);
      return db.prepare('SELECT id, email, name, timezone FROM users WHERE id = ?').get(req.user.sub);
    },
  );
}
