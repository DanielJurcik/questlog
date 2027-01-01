import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerUser, testApp } from './helpers.ts';

test('API tokens authenticate, are household-scoped, and can be revoked', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);

  const created = await app.inject({ method: 'POST', url: '/api/tokens', headers, payload: { name: 'Home Assistant' } });
  assert.equal(created.statusCode, 201);
  const { id, token } = created.json();
  assert.match(token, /^ql_/);

  const tokenHeaders = { authorization: `Bearer ${token}` };
  assert.equal((await app.inject({ url: '/api/tasks', headers: tokenHeaders })).statusCode, 200);
  const listed = (await app.inject({ url: '/api/tokens', headers })).json();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].token, undefined, 'token value is never listed');
  assert.ok(listed[0].lastUsedAt);

  assert.equal((await app.inject({ method: 'DELETE', url: `/api/tokens/${id}`, headers })).statusCode, 204);
  assert.equal((await app.inject({ url: '/api/tasks', headers: tokenHeaders })).statusCode, 401);
  assert.equal((await app.inject({ url: '/api/tasks', headers: { authorization: 'Bearer ql_nope' } })).statusCode, 401);
  await app.close();
});

test('admin token can complete tasks and redeem rewards on behalf of a member', async () => {
  const app = await testApp();
  const parent = await registerUser(app, 'Parent');
  const kid = await registerUser(app, 'Kid');
  const { userId: kidId } = (
    await app.inject({ method: 'POST', url: '/api/household/members', headers: parent.headers, payload: { email: kid.email, role: 'child' } })
  ).json();
  const { token } = (await app.inject({ method: 'POST', url: '/api/tokens', headers: parent.headers, payload: { name: 'HA' } })).json();
  const ha = { authorization: `Bearer ${token}` };

  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers: ha, payload: { title: 'Trash', difficulty: 'hard' } })).json();
  const done = await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers: ha, payload: { userId: kidId } });
  assert.equal(done.statusCode, 200);
  assert.equal(done.json().completedBy, kidId);

  const summary = (await app.inject({ url: '/api/gamification/household', headers: ha })).json();
  const kidStats = summary.members.find((m: { userId: string }) => m.userId === kidId);
  assert.ok(kidStats.xp > 0, 'kid got the XP');
  assert.equal(kidStats.completedToday, 1);

  const reward = (await app.inject({ method: 'POST', url: '/api/rewards', headers: ha, payload: { title: 'Ice cream', cost: 1 } })).json();
  const redeemed = await app.inject({ method: 'POST', url: `/api/rewards/${reward.id}/redeem`, headers: ha, payload: { userId: kidId } });
  assert.equal(redeemed.statusCode, 201);
  assert.equal(redeemed.json().userId, kidId);
  await app.close();
});

test('children cannot act on behalf of others', async () => {
  const app = await testApp();
  const parent = await registerUser(app, 'Parent');
  const kid = await registerUser(app, 'Kid');
  const me = (await app.inject({ url: '/api/auth/me', headers: parent.headers })).json();
  await app.inject({ method: 'POST', url: '/api/household/members', headers: parent.headers, payload: { email: kid.email, role: 'child' } });
  const kidHeaders = { ...kid.headers, 'x-household-id': me.activeHouseholdId };

  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers: parent.headers, payload: { title: 'X' } })).json();
  const res = await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers: kidHeaders, payload: { userId: me.user.id } });
  assert.equal(res.statusCode, 403);
  await app.close();
});

test('completedAfter returns open tasks plus recent completions', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const a = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Open' } })).json();
  const b = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Done' } })).json();
  await app.inject({ method: 'POST', url: `/api/tasks/${b.id}/complete`, headers });

  const recent = (await app.inject({ url: `/api/tasks?status=all&completedAfter=${new Date(Date.now() - 60_000).toISOString()}`, headers })).json();
  assert.deepEqual(recent.map((t: { id: string }) => t.id).sort(), [a.id, b.id].sort());
  const future = (await app.inject({ url: `/api/tasks?status=all&completedAfter=${new Date(Date.now() + 60_000).toISOString()}`, headers })).json();
  assert.deepEqual(future.map((t: { id: string }) => t.id), [a.id]);
  await app.close();
});
