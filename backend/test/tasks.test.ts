import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerUser, testApp } from './helpers.ts';

test('task lifecycle: create, list, update, complete, delete', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);

  const created = await app.inject({
    method: 'POST',
    url: '/api/tasks',
    headers,
    payload: { title: 'Take out trash', priority: 'high', difficulty: 'medium', tags: ['chores'], dueAt: '2027-01-05T20:00:00.000Z' },
  });
  assert.equal(created.statusCode, 201);
  const task = created.json();
  assert.equal(task.title, 'Take out trash');
  assert.deepEqual(task.tags, ['chores']);
  assert.ok(task.listId, 'defaults to the first list');

  const patched = await app.inject({ method: 'PATCH', url: `/api/tasks/${task.id}`, headers, payload: { title: 'Trash + recycling', dueAt: null } });
  assert.equal(patched.json().title, 'Trash + recycling');
  assert.equal(patched.json().dueAt, null);
  assert.equal(patched.json().priority, 'high', 'untouched fields keep their value');

  const done = await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers });
  assert.ok(done.json().completedAt);

  const again = await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers });
  assert.equal(again.json().completedAt, done.json().completedAt, 'completing twice is a no-op');

  const open = await app.inject({ url: '/api/tasks', headers });
  assert.equal(open.json().length, 0);
  const completed = await app.inject({ url: '/api/tasks?status=completed', headers });
  assert.equal(completed.json().length, 1);

  const deleted = await app.inject({ method: 'DELETE', url: `/api/tasks/${task.id}`, headers });
  assert.equal(deleted.statusCode, 204);
  const gone = await app.inject({ url: `/api/tasks/${task.id}`, headers });
  assert.equal(gone.statusCode, 404);
  await app.close();
});

test('households are isolated from each other', async () => {
  const app = await testApp();
  const alice = await registerUser(app, 'Alice');
  const bob = await registerUser(app, 'Bob');

  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers: alice.headers, payload: { title: 'Secret' } })).json();
  const aliceLists = (await app.inject({ url: '/api/lists', headers: alice.headers })).json();

  assert.equal((await app.inject({ url: `/api/tasks/${task.id}`, headers: bob.headers })).statusCode, 404);
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/tasks/${task.id}`, headers: bob.headers })).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/tasks?status=all', headers: bob.headers })).json().length, 0);

  const intoAliceList = await app.inject({
    method: 'POST',
    url: '/api/tasks',
    headers: bob.headers,
    payload: { title: 'Sneaky', listId: aliceLists[0].id },
  });
  assert.equal(intoAliceList.statusCode, 400);

  const foreignHousehold = await app.inject({
    url: '/api/tasks',
    headers: { ...bob.headers, 'x-household-id': (await app.inject({ url: '/api/auth/me', headers: alice.headers })).json().activeHouseholdId },
  });
  assert.equal(foreignHousehold.statusCode, 403);
  await app.close();
});

test('cannot assign a task to someone outside the household', async () => {
  const app = await testApp();
  const alice = await registerUser(app, 'Alice');
  const bob = await registerUser(app, 'Bob');
  const bobId = (await app.inject({ url: '/api/auth/me', headers: bob.headers })).json().user.id;

  const res = await app.inject({ method: 'POST', url: '/api/tasks', headers: alice.headers, payload: { title: 'X', assigneeId: bobId } });
  assert.equal(res.statusCode, 400);
  await app.close();
});

test('validation rejects bad input', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const res = await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: '', priority: 'urgent' } });
  assert.equal(res.statusCode, 400);
  await app.close();
});

test('lists: create, rename, delete cascades to tasks', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);

  const list = (await app.inject({ method: 'POST', url: '/api/lists', headers, payload: { name: 'Chores', color: '#22aa66' } })).json();
  const renamed = await app.inject({ method: 'PATCH', url: `/api/lists/${list.id}`, headers, payload: { name: 'House chores' } });
  assert.equal(renamed.json().name, 'House chores');
  assert.equal(renamed.json().color, '#22aa66');

  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Vacuum', listId: list.id } })).json();
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/lists/${list.id}`, headers })).statusCode, 204);
  assert.equal((await app.inject({ url: `/api/tasks/${task.id}`, headers })).statusCode, 404);
  await app.close();
});
