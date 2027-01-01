import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerUser, testApp } from './helpers.ts';
import { skillLevelFor, skillProgress, skillTitle, xpForSkillLevel } from '../src/gamification/rules.ts';

type App = Awaited<ReturnType<typeof testApp>>;
type Headers = Record<string, string>;

const createCategory = async (app: App, headers: Headers, name: string) =>
  app.inject({ method: 'POST', url: '/api/categories', headers, payload: { name, color: '#3e6b4f' } });

async function completeIn(app: App, headers: Headers, categoryId: string | null, payload: Record<string, unknown> = {}) {
  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Task', categoryId, ...payload } })).json();
  return (await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers })).json() as {
    categoryId: string | null;
    events: { type: string; payload: Record<string, unknown> }[];
  };
}

const profile = async (app: App, headers: Headers) => (await app.inject({ url: '/api/gamification/me', headers })).json();

test('skill curve and titles', () => {
  assert.equal(xpForSkillLevel(1), 0);
  assert.equal(xpForSkillLevel(2), 50);
  assert.equal(skillLevelFor(49), 1);
  assert.equal(skillLevelFor(50), 2);
  assert.equal(skillTitle(1), 'Novice');
  assert.equal(skillTitle(3), 'Apprentice');
  assert.equal(skillTitle(5), 'Adept');
  assert.equal(skillTitle(8), 'Expert');
  assert.equal(skillTitle(12), 'Master');
  assert.equal(skillTitle(40), 'Master');
  assert.deepEqual(skillProgress(60), { level: 2, title: 'Novice', xpIntoLevel: 10, xpForNextLevel: xpForSkillLevel(3) - 50 });
});

test('households start with no categories; admins create them, names are unique', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  assert.deepEqual((await app.inject({ url: '/api/categories', headers })).json(), []);

  const created = await createCategory(app, headers, 'Cooking');
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().name, 'Cooking');
  assert.equal((await createCategory(app, headers, 'cooking')).statusCode, 409, 'case-insensitive duplicate');
  await createCategory(app, headers, 'Fitness');
  assert.deepEqual((await app.inject({ url: '/api/categories', headers })).json().map((c: { name: string }) => c.name), ['Cooking', 'Fitness']);

  const renamed = await app.inject({ method: 'PATCH', url: `/api/categories/${created.json().id}`, headers, payload: { name: 'Kitchen' } });
  assert.equal(renamed.json().name, 'Kitchen');
  await app.close();
});

test("children can't manage categories", async () => {
  const app = await testApp();
  const parent = await registerUser(app, 'Parent');
  const kid = await registerUser(app, 'Kid');
  const householdId = (await app.inject({ url: '/api/auth/me', headers: parent.headers })).json().activeHouseholdId;
  await app.inject({ method: 'POST', url: '/api/household/members', headers: parent.headers, payload: { email: kid.email, role: 'child' } });
  const res = await createCategory(app, { ...kid.headers, 'x-household-id': householdId }, 'Gaming');
  assert.equal(res.statusCode, 403);
  await app.close();
});

test("task XP also levels up the task's category skill", async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const cooking = (await createCategory(app, headers, 'Cooking')).json();
  await createCategory(app, headers, 'Fitness');

  // medium difficulty × high priority = 50 XP: exactly skill level 2
  const done = await completeIn(app, headers, cooking.id, { difficulty: 'medium', priority: 'high' });
  assert.equal(done.categoryId, cooking.id);
  const completed = done.events.find((e) => e.type === 'task_completed');
  assert.equal(completed?.payload.category, 'Cooking');
  const levelUp = done.events.find((e) => e.type === 'skill_level_up');
  assert.deepEqual(levelUp?.payload, { categoryId: cooking.id, category: 'Cooking', from: 1, to: 2, title: 'Novice', previousTitle: 'Novice' });

  const skills = (await profile(app, headers)).skills as { name: string; xp: number; level: number; title: string }[];
  assert.deepEqual(
    skills.map((s) => [s.name, s.xp, s.level]),
    [
      ['Cooking', 50, 2],
      ['Fitness', 0, 1],
    ],
  );

  // Uncategorized tasks still give overall XP, but no skill XP.
  const before = (await profile(app, headers)).xp;
  await completeIn(app, headers, null, { difficulty: 'hard' });
  const after = await profile(app, headers);
  assert.ok(after.xp > before);
  assert.equal(after.skills.find((s: { name: string }) => s.name === 'Cooking').xp, 50);
  await app.close();
});

test('reaching Adept in a skill unlocks the Specialist badge', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const fitness = (await createCategory(app, headers, 'Fitness')).json();
  // epic × high = 200 XP each; Adept (level 5) needs 348
  await completeIn(app, headers, fitness.id, { difficulty: 'epic', priority: 'high' });
  const second = await completeIn(app, headers, fitness.id, { difficulty: 'epic', priority: 'high' });
  assert.ok(second.events.some((e) => e.type === 'achievement_unlocked' && e.payload.achievementId === 'skill_adept'));
  const p = await profile(app, headers);
  assert.equal(p.skills[0].title, 'Adept');
  await app.close();
});

test('categories belong to one household', async () => {
  const app = await testApp();
  const alice = await registerUser(app, 'Alice');
  const bob = await registerUser(app, 'Bob');
  const alicesCategory = (await createCategory(app, alice.headers, 'Secret')).json();
  const res = await app.inject({ method: 'POST', url: '/api/tasks', headers: bob.headers, payload: { title: 'X', categoryId: alicesCategory.id } });
  assert.equal(res.statusCode, 400);
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/categories/${alicesCategory.id}`, headers: bob.headers })).statusCode, 404);
  await app.close();
});

test('deleting a category uncategorizes its tasks', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const garden = (await createCategory(app, headers, 'Garden')).json();
  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Mow', categoryId: garden.id } })).json();
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/categories/${garden.id}`, headers })).statusCode, 204);
  assert.equal((await app.inject({ url: `/api/tasks/${task.id}`, headers })).json().categoryId, null);
  await app.close();
});

test('household summary lists each member’s skills', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const cooking = (await createCategory(app, headers, 'Cooking')).json();
  await createCategory(app, headers, 'Unused');
  await completeIn(app, headers, cooking.id, { difficulty: 'medium' });
  const member = (await app.inject({ url: '/api/gamification/household', headers })).json().members[0];
  assert.deepEqual(member.skills.map((s: { name: string }) => s.name), ['Cooking'], 'only skills with XP');
  await app.close();
});
