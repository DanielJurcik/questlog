import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerUser, testApp } from './helpers.ts';

type App = Awaited<ReturnType<typeof testApp>>;
type Headers = Record<string, string>;

const futureDue = new Date(Date.now() + 7 * 86_400_000).toISOString();

async function createAndComplete(app: App, headers: Headers, payload: Record<string, unknown>) {
  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload })).json();
  const res = await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers });
  assert.equal(res.statusCode, 200);
  return res.json() as { id: string; events: { type: string; payload: Record<string, unknown> }[] };
}

const me = async (app: App, headers: Headers) => (await app.inject({ url: '/api/gamification/me', headers })).json();

/** Parent household with a child member. The child acts in the parent's household via X-Household-Id. */
async function family(app: App) {
  const parent = await registerUser(app, 'Parent');
  const kid = await registerUser(app, 'Kid');
  const householdId = (await app.inject({ url: '/api/auth/me', headers: parent.headers })).json().activeHouseholdId;
  const added = await app.inject({ method: 'POST', url: '/api/household/members', headers: parent.headers, payload: { email: kid.email, role: 'child' } });
  assert.equal(added.statusCode, 201);
  return {
    parent: { ...parent, headers: { ...parent.headers, 'x-household-id': householdId } },
    kid: { ...kid, id: added.json().userId as string, headers: { ...kid.headers, 'x-household-id': householdId } },
  };
}

test('completing a task awards XP, coins, streak and the first achievement', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);

  const done = await createAndComplete(app, headers, { title: 'Report', difficulty: 'medium', priority: 'high' });
  const types = done.events.map((e) => e.type);
  for (const t of ['task_completed', 'streak_updated', 'achievement_unlocked', 'xp_gained']) assert.ok(types.includes(t), `has ${t}`);

  const profile = await me(app, headers);
  assert.ok(profile.xp >= 60, '50 for the task + 10 for First Steps');
  assert.ok(profile.coins > 0);
  assert.equal(profile.level, 1);
  assert.equal(profile.streak.current, 1);
  assert.ok(profile.achievements.find((a: { id: string }) => a.id === 'first_task').unlockedAt);
  assert.equal(profile.quests.length, 4, '3 daily + 1 weekly');
  await app.close();
});

test('undo and complete again pays the task once, and badges are not paid twice', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const done = await createAndComplete(app, headers, { title: 'Dishes' });
  const xpAfterFirst = (await me(app, headers)).xp;

  await app.inject({ method: 'POST', url: `/api/tasks/${done.id}/uncomplete`, headers });
  assert.ok((await me(app, headers)).xp < xpAfterFirst, 'undo takes the task XP back');
  const again = (await app.inject({ method: 'POST', url: `/api/tasks/${done.id}/complete`, headers })).json();
  assert.ok(!again.events.some((e: { type: string }) => e.type === 'achievement_unlocked'));
  assert.equal((await me(app, headers)).xp, xpAfterFirst);
  await app.close();
});

test('crossing a threshold emits level_up', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const done = await createAndComplete(app, headers, { title: 'Move house', difficulty: 'epic', priority: 'high' });
  const levelUp = done.events.find((e) => e.type === 'level_up');
  assert.deepEqual(levelUp?.payload, { from: 1, to: 2 });
  await app.close();
});

test('quests progress when a matching task is completed', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  // Matches every quest filter except "before noon", which depends on the clock.
  await createAndComplete(app, headers, { title: 'Clean garage', difficulty: 'hard', priority: 'high', tags: ['chores'], dueAt: futureDue });

  const quests = (await me(app, headers)).quests as { title: string; progress: number; period: string }[];
  for (const q of quests.filter((q) => q.title !== 'Complete a task before noon')) {
    assert.equal(q.progress, 1, `${q.title} progressed`);
  }
  await app.close();
});

test('rewards: approval flow, coin deduction and refund on rejection', async () => {
  const app = await testApp();
  const { parent, kid } = await family(app);

  const childCreate = await app.inject({ method: 'POST', url: '/api/rewards', headers: kid.headers, payload: { title: 'X', cost: 1 } });
  assert.equal(childCreate.statusCode, 403);

  const reward = (
    await app.inject({ method: 'POST', url: '/api/rewards', headers: parent.headers, payload: { title: '30 min gaming', cost: 3, requiresApproval: true } })
  ).json();

  const tooPoor = await app.inject({ method: 'POST', url: `/api/rewards/${reward.id}/redeem`, headers: kid.headers });
  assert.equal(tooPoor.statusCode, 400);

  await createAndComplete(app, kid.headers, { title: 'Tidy room', difficulty: 'medium' });
  const coinsBefore = (await me(app, kid.headers)).coins;
  assert.ok(coinsBefore >= 3);

  const redemption = (await app.inject({ method: 'POST', url: `/api/rewards/${reward.id}/redeem`, headers: kid.headers })).json();
  assert.equal(redemption.status, 'pending');
  assert.equal((await me(app, kid.headers)).coins, coinsBefore - 3);

  const kidDecides = await app.inject({ method: 'POST', url: `/api/redemptions/${redemption.id}/approve`, headers: kid.headers });
  assert.equal(kidDecides.statusCode, 403);

  const rejected = (await app.inject({ method: 'POST', url: `/api/redemptions/${redemption.id}/reject`, headers: parent.headers })).json();
  assert.equal(rejected.status, 'rejected');
  assert.equal((await me(app, kid.headers)).coins, coinsBefore, 'refunded');

  const twice = await app.inject({ method: 'POST', url: `/api/redemptions/${redemption.id}/approve`, headers: parent.headers });
  assert.equal(twice.statusCode, 409);
  await app.close();
});

test('rewards without approval are granted immediately', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const reward = (await app.inject({ method: 'POST', url: '/api/rewards', headers, payload: { title: 'Coffee', cost: 1 } })).json();
  await createAndComplete(app, headers, { title: 'Anything' });
  const redemption = (await app.inject({ method: 'POST', url: `/api/rewards/${reward.id}/redeem`, headers })).json();
  assert.equal(redemption.status, 'approved');
  await app.close();
});

test('household leaderboard ranks opted-in members and counts help', async () => {
  const app = await testApp();
  const { parent, kid } = await family(app);

  // Parent creates the chore, kid does it: counts as helping.
  const chore = (await app.inject({ method: 'POST', url: '/api/tasks', headers: parent.headers, payload: { title: 'Feed the cat', difficulty: 'medium' } })).json();
  await app.inject({ method: 'POST', url: `/api/tasks/${chore.id}/complete`, headers: kid.headers });

  let board = (await app.inject({ url: '/api/gamification/household', headers: parent.headers })).json();
  const kidStats = board.members.find((m: { userId: string }) => m.userId === kid.id);
  assert.equal(kidStats.rank, 1);
  assert.equal(kidStats.helpedOthers, 1);
  assert.ok(kidStats.weekXp > 0);
  assert.equal(kidStats.streak, 1);

  await app.inject({ method: 'PATCH', url: '/api/gamification/settings', headers: kid.headers, payload: { leaderboard: false } });
  board = (await app.inject({ url: '/api/gamification/household', headers: parent.headers })).json();
  assert.equal(board.members.find((m: { userId: string }) => m.userId === kid.id).rank, null);
  await app.close();
});

test('focus mode hides events but XP still accrues', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const settings = (await app.inject({ method: 'PATCH', url: '/api/gamification/settings', headers, payload: { enabled: false } })).json();
  assert.equal(settings.enabled, false);

  const done = await createAndComplete(app, headers, { title: 'Quiet task' });
  assert.deepEqual(done.events, []);
  assert.ok((await me(app, headers)).xp > 0);
  await app.close();
});

test('admins can award bonus XP, others cannot', async () => {
  const app = await testApp();
  const { parent, kid } = await family(app);

  const res = await app.inject({ method: 'POST', url: '/api/gamification/award', headers: parent.headers, payload: { userId: kid.id, xp: 150, coins: 5, note: 'Helped grandma' } });
  assert.equal(res.statusCode, 200);
  assert.ok(res.json().events.some((e: { type: string }) => e.type === 'level_up'));
  assert.equal((await me(app, kid.headers)).level, 2);

  const kidAward = await app.inject({ method: 'POST', url: '/api/gamification/award', headers: kid.headers, payload: { userId: kid.id, xp: 9999 } });
  assert.equal(kidAward.statusCode, 403);
  await app.close();
});

test('event feed is cursor-based and household-scoped', async () => {
  const app = await testApp();
  const alice = await registerUser(app, 'Alice');
  const bob = await registerUser(app, 'Bob');
  await createAndComplete(app, alice.headers, { title: 'A' });

  const events = (await app.inject({ url: '/api/gamification/events', headers: alice.headers })).json();
  assert.ok(events.length > 0);
  assert.equal(events[0].type, 'task_completed');
  const lastSeq = events.at(-1).seq;
  assert.deepEqual((await app.inject({ url: `/api/gamification/events?after=${lastSeq}`, headers: alice.headers })).json(), []);
  assert.deepEqual((await app.inject({ url: '/api/gamification/events', headers: bob.headers })).json(), []);
  await app.close();
});

test('inbox zero unlocks when the last open task is cleared, after 5 completions', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const unlockedAfter = async () =>
    (await me(app, headers)).achievements.find((a: { id: string }) => a.id === 'inbox_zero').unlockedAt;

  await createAndComplete(app, headers, { title: 'Only task' });
  assert.equal(await unlockedAfter(), null, 'not on the very first task');

  for (let i = 0; i < 3; i++) await createAndComplete(app, headers, { title: `Task ${i}` });
  const open = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Still open' } })).json();
  await createAndComplete(app, headers, { title: 'Fifth' });
  assert.equal(await unlockedAfter(), null, 'one task still open');

  const last = (await app.inject({ method: 'POST', url: `/api/tasks/${open.id}/complete`, headers })).json();
  assert.ok(last.events.some((e: { type: string; payload: { achievementId?: string } }) => e.payload.achievementId === 'inbox_zero'));
  await app.close();
});

test('timezone is validated', async () => {
  const app = await testApp();
  const bad = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'tz@example.com', password: 'password123', name: 'T', timezone: 'Mars/Olympus' } });
  assert.equal(bad.statusCode, 400);

  const { headers } = await registerUser(app);
  const ok = await app.inject({ method: 'PATCH', url: '/api/auth/me', headers, payload: { timezone: 'Europe/Bratislava' } });
  assert.equal(ok.json().timezone, 'Europe/Bratislava');
  await app.close();
});
