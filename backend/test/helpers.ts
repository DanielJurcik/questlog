import { buildApp } from '../src/app.ts';

export async function testApp() {
  return buildApp({ dbPath: ':memory:', jwtSecret: 'test-secret', corsOrigins: true, logger: false });
}

type App = Awaited<ReturnType<typeof testApp>>;

let counter = 0;

/** Registers a fresh user and returns auth headers for them. */
export async function registerUser(app: App, name = 'Alex') {
  const email = `user${++counter}@example.com`;
  const res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, password: 'correct horse', name } });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.body}`);
  const tokens = res.json() as { accessToken: string; refreshToken: string };
  return { email, ...tokens, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}
