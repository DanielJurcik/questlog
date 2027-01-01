import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerUser, testApp } from './helpers.ts';

type App = Awaited<ReturnType<typeof testApp>>;
const xpOf = async (app: App, headers: Record<string, string>) => (await app.inject({ url: '/api/gamification/me', headers })).json().xp as number;

test('a goal tracks its steps and completes with the last one', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const goal = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Garden', difficulty: 'epic' } })).json();
  const a = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Rake', parentId: goal.id } })).json();
  const b = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Plant', parentId: goal.id } })).json();
  assert.equal(a.parentId, goal.id);
  assert.equal(a.listId, goal.listId, 'steps live in the goal’s list');

  const nested = await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Deeper', parentId: a.id } });
  assert.equal(nested.statusCode, 400, 'only one level of steps');

  await app.inject({ method: 'POST', url: `/api/tasks/${a.id}/complete`, headers });
  let g = (await app.inject({ url: `/api/tasks/${goal.id}`, headers })).json();
  assert.deepEqual(g.subtasks, { total: 2, done: 1 });
  assert.equal(g.completedAt, null);

  const last = (await app.inject({ method: 'POST', url: `/api/tasks/${b.id}/complete`, headers })).json();
  assert.ok(last.events.some((e: { type: string; payload: { taskId?: string } }) => e.type === 'task_completed' && e.payload.taskId === goal.id));
  g = (await app.inject({ url: `/api/tasks/${goal.id}`, headers })).json();
  assert.ok(g.completedAt, 'finishing the last step finishes the goal');

  const steps = (await app.inject({ url: `/api/tasks?parentId=${goal.id}&status=all`, headers })).json();
  assert.equal(steps.length, 2);

  await app.inject({ method: 'POST', url: `/api/tasks/${b.id}/uncomplete`, headers });
  g = (await app.inject({ url: `/api/tasks/${goal.id}`, headers })).json();
  assert.equal(g.completedAt, null, 'reopening a step reopens its goal');

  await app.inject({ method: 'DELETE', url: `/api/tasks/${goal.id}`, headers });
  assert.equal((await app.inject({ url: `/api/tasks/${a.id}`, headers })).statusCode, 404, 'steps go with their goal');
  await app.close();
});

test('undo takes back the XP, and completing again pays again', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Dishes', difficulty: 'medium' } })).json();

  await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers });
  const earned = await xpOf(app, headers);
  assert.ok(earned > 0);

  const history = (await app.inject({ url: '/api/tasks/history', headers })).json();
  assert.equal(history.length, 1);
  assert.equal(history[0].title, 'Dishes');
  assert.equal(history[0].xp, 38, 'medium (25) × medium priority (1.5)');
  assert.equal(history[0].completedByName, 'Alex');

  const undone = (await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/uncomplete`, headers })).json();
  assert.equal(undone.completedAt, null);
  assert.equal(undone.events[0].type, 'task_uncompleted');
  assert.equal(await xpOf(app, headers), earned - 38, 'the first-task badge stays earned');
  assert.equal((await app.inject({ url: '/api/tasks/history', headers })).json().length, 0);

  await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers });
  assert.equal(await xpOf(app, headers), earned);
  await app.close();
});

test('only the person credited or an admin can undo', async () => {
  const app = await testApp();
  const admin = await registerUser(app, 'Dana');
  const kid = await registerUser(app, 'Milo');
  const other = await registerUser(app, 'Sam');
  const householdId = (await app.inject({ url: '/api/auth/me', headers: admin.headers })).json().activeHouseholdId;
  for (const [u, role] of [[kid, 'child'], [other, 'member']] as const) {
    await app.inject({ method: 'POST', url: '/api/household/members', headers: admin.headers, payload: { email: u.email, role } });
  }
  const h = (u: typeof kid) => ({ ...u.headers, 'x-household-id': householdId });

  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers: admin.headers, payload: { title: 'Feed cat' } })).json();
  await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers: h(kid) });
  const kidXp = await xpOf(app, h(kid));
  assert.equal((await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/uncomplete`, headers: h(other) })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/uncomplete`, headers: admin.headers })).statusCode, 200);
  assert.equal(await xpOf(app, h(kid)), kidXp - 15, 'the child who was credited loses the task XP');
  await app.close();
});

test('sample data fills a household and delete-all empties it', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const added = await app.inject({ method: 'POST', url: '/api/household/sample-data', headers });
  assert.equal(added.statusCode, 201);
  const tasks = (await app.inject({ url: '/api/tasks', headers })).json();
  await app.inject({ method: 'POST', url: '/api/household/sample-data', headers });
  assert.equal((await app.inject({ url: '/api/tasks', headers })).json().length, tasks.length, 'adding twice does not duplicate');
  assert.ok(tasks.some((t: { subtasks: { total: number } }) => t.subtasks.total >= 3), 'includes goals with steps');
  assert.ok((await app.inject({ url: '/api/categories', headers })).json().length >= 6);
  const habits = (await app.inject({ url: '/api/habits', headers })).json();
  assert.equal(habits.length, 4);
  assert.ok(habits.some((h: { kind: string }) => h.kind === 'bad'), 'includes a bad habit');
  assert.ok(habits.some((h: { streak: { best: number } }) => h.streak.best > 1), 'sample habits come with some history');

  await app.inject({ method: 'POST', url: `/api/tasks/${tasks[0].id}/complete`, headers });
  assert.equal((await app.inject({ method: 'POST', url: '/api/household/delete-all-data', headers, payload: { confirm: 'yes' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/api/household/delete-all-data', headers, payload: { confirm: 'delete everything' } })).statusCode, 204);

  assert.equal((await app.inject({ url: '/api/tasks?status=all', headers })).json().length, 0);
  assert.equal((await app.inject({ url: '/api/categories', headers })).json().length, 0);
  assert.equal((await app.inject({ url: '/api/habits', headers })).json().length, 0);
  assert.equal((await app.inject({ url: '/api/lists', headers })).json().length, 1, 'one empty list is left');
  assert.equal(await xpOf(app, headers), 0);
  assert.equal((await app.inject({ url: '/api/auth/me', headers })).statusCode, 200, 'still signed in');
  await app.close();
});
