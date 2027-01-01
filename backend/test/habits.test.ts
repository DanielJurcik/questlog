import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, habitStreaks } from '../src/gamification/habits.ts';
import { registerUser, testApp } from './helpers.ts';

test('every-day streak counts days in a row, and today in progress does not break it', () => {
  const today = '2027-01-14';
  const days = ['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'];
  assert.equal(habitStreaks(days, 7, today).current, 4, 'not done today yet: still 4');
  assert.equal(habitStreaks([...days, today], 7, today).current, 5);
  assert.equal(habitStreaks(['2027-01-11', '2027-01-12'], 7, today).current, 0, 'missed yesterday');
  assert.equal(habitStreaks(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-13'], 7, today).best, 3);
});

test('weekly streak counts weeks that reached the target', () => {
  // 2027-01-14 is a Thursday. Weeks start on Monday.
  const today = '2027-01-14';
  const lastWeek = ['2027-01-04', '2027-01-06', '2027-01-08'];
  const weekBefore = ['2026-12-28', '2026-12-30', '2027-01-01'];
  assert.equal(habitStreaks([...weekBefore, ...lastWeek], 3, today).current, 2, 'this week still in progress');
  assert.equal(habitStreaks([...weekBefore, ...lastWeek, '2027-01-11', '2027-01-12', '2027-01-13'], 3, today).current, 3);
  assert.equal(habitStreaks(weekBefore, 3, today).current, 0, 'last week missed');
  assert.equal(habitStreaks([...weekBefore, ...lastWeek], 3, today).best, 2);
  assert.equal(habitStreaks(['2027-01-11'], 3, today).thisWeek, 1);
});

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
});

test('checking in pays XP once a day, feeds the skill, and unchecking takes it back', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const cat = (await app.inject({ method: 'POST', url: '/api/categories', headers, payload: { name: 'Fitness' } })).json();
  const habit = (await app.inject({ method: 'POST', url: '/api/habits', headers, payload: { title: 'Stretch', categoryId: cat.id } })).json();
  assert.equal(habit.targetPerWeek, 7);
  assert.equal(habit.doneToday, false);

  const checked = (await app.inject({ method: 'POST', url: `/api/habits/${habit.id}/checkins`, headers })).json();
  assert.equal(checked.doneToday, true);
  assert.equal(checked.streak.current, 1);
  assert.equal(checked.events[0].payload.xp, 10);
  const again = (await app.inject({ method: 'POST', url: `/api/habits/${habit.id}/checkins`, headers })).json();
  assert.deepEqual(again.events, [], 'a day pays once');

  let me = (await app.inject({ url: '/api/gamification/me', headers })).json();
  assert.equal(me.xp, 10);
  assert.equal(me.skills.find((s: { categoryId: string }) => s.categoryId === cat.id).xp, 10);

  const yesterday = addDays(checked.today, -1);
  assert.equal((await app.inject({ method: 'POST', url: `/api/habits/${habit.id}/checkins`, headers, payload: { day: yesterday } })).json().streak.current, 2);
  const tooOld = await app.inject({ method: 'POST', url: `/api/habits/${habit.id}/checkins`, headers, payload: { day: addDays(checked.today, -10) } });
  assert.equal(tooOld.statusCode, 400);
  const future = await app.inject({ method: 'POST', url: `/api/habits/${habit.id}/checkins`, headers, payload: { day: addDays(checked.today, 1) } });
  assert.equal(future.statusCode, 400);

  const unchecked = (await app.inject({ method: 'DELETE', url: `/api/habits/${habit.id}/checkins/${checked.today}`, headers })).json();
  assert.equal(unchecked.doneToday, false);
  me = (await app.inject({ url: '/api/gamification/me', headers })).json();
  assert.equal(me.xp, 10, 'only yesterday’s check-in is left');
  await app.close();
});

test('habits are personal', async () => {
  const app = await testApp();
  const dana = await registerUser(app, 'Dana');
  const milo = await registerUser(app, 'Milo');
  const householdId = (await app.inject({ url: '/api/auth/me', headers: dana.headers })).json().activeHouseholdId;
  await app.inject({ method: 'POST', url: '/api/household/members', headers: dana.headers, payload: { email: milo.email, role: 'child' } });
  const miloHeaders = { ...milo.headers, 'x-household-id': householdId };

  const habit = (await app.inject({ method: 'POST', url: '/api/habits', headers: dana.headers, payload: { title: 'Run', targetPerWeek: 3 } })).json();
  assert.equal((await app.inject({ url: '/api/habits', headers: miloHeaders })).json().length, 0);
  assert.equal((await app.inject({ method: 'POST', url: `/api/habits/${habit.id}/checkins`, headers: miloHeaders })).statusCode, 404);
  await app.close();
});
