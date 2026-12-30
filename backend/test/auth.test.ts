import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerUser, testApp } from './helpers.ts';

test('register creates a household with an Inbox list', async () => {
  const app = await testApp();
  const user = await registerUser(app, 'Dana');

  const me = await app.inject({ url: '/api/auth/me', headers: user.headers });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().user.name, 'Dana');
  assert.equal(me.json().households[0].role, 'admin');

  const lists = await app.inject({ url: '/api/lists', headers: user.headers });
  assert.deepEqual(lists.json().map((l: { name: string }) => l.name), ['Inbox']);
  await app.close();
});

test('duplicate email is rejected', async () => {
  const app = await testApp();
  const user = await registerUser(app);
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { email: user.email.toUpperCase(), password: 'another pass', name: 'X' },
  });
  assert.equal(res.statusCode, 409);
  await app.close();
});

test('login checks the password', async () => {
  const app = await testApp();
  const user = await registerUser(app);

  const bad = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: user.email, password: 'wrong pass' } });
  assert.equal(bad.statusCode, 401);

  const good = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: user.email, password: 'correct horse' } });
  assert.equal(good.statusCode, 200);
  assert.ok(good.json().accessToken);
  await app.close();
});

test('refresh tokens rotate and are single-use', async () => {
  const app = await testApp();
  const user = await registerUser(app);

  const first = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: user.refreshToken } });
  assert.equal(first.statusCode, 200);
  assert.notEqual(first.json().refreshToken, user.refreshToken);

  const reused = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: user.refreshToken } });
  assert.equal(reused.statusCode, 401);
  await app.close();
});

test('protected routes require a token', async () => {
  const app = await testApp();
  const res = await app.inject({ url: '/api/tasks' });
  assert.equal(res.statusCode, 401);
  await app.close();
});

test('openapi spec is served', async () => {
  const app = await testApp();
  const res = await app.inject({ url: '/api/openapi.json' });
  assert.equal(res.statusCode, 200);
  assert.ok(res.json().paths['/api/tasks/']);
  await app.close();
});
