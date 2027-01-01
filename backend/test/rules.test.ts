import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceStreak, effectiveStreak, emptyStreak, levelFor, levelProgress, taskXp, xpForLevel } from '../src/gamification/rules.ts';
import { dayDiff, isoWeekKey, localDay, localHour } from '../src/gamification/time.ts';
import { questMatches } from '../src/gamification/engine.ts';

test('task XP scales with difficulty, priority and on-time bonus', () => {
  assert.deepEqual(taskXp({ difficulty: 'easy', priority: 'medium', due_at: null }, '2026-12-30T10:00:00Z'), { xp: 15, coins: 2, onTime: false });
  assert.deepEqual(taskXp({ difficulty: 'epic', priority: 'high', due_at: '2026-12-31T00:00:00Z' }, '2026-12-30T10:00:00Z'), {
    xp: 240,
    coins: 24,
    onTime: true,
  });
  assert.equal(taskXp({ difficulty: 'easy', priority: 'low', due_at: '2026-12-29T00:00:00Z' }, '2026-12-30T10:00:00Z').xp, 10, 'late: no bonus');
  assert.equal(taskXp({ difficulty: 'easy', priority: 'low', due_at: '2026-12-30T11:00:00+01:00' }, '2026-12-30T10:00:00Z').onTime, true, 'offsets');
});

test('level curve', () => {
  assert.equal(xpForLevel(1), 0);
  assert.equal(xpForLevel(2), 100);
  assert.equal(xpForLevel(3), 283);
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(99), 1);
  assert.equal(levelFor(100), 2);
  assert.equal(levelFor(282), 2);
  assert.equal(levelFor(283), 3);
  assert.equal(levelFor(-50), 1);
  assert.deepEqual(levelProgress(150), { level: 2, xpIntoLevel: 50, xpForNextLevel: 183 });
});

test('streak: first day, same day, next day', () => {
  const day1 = advanceStreak(emptyStreak, '2026-12-01');
  assert.equal(day1.next.current, 1);
  assert.equal(day1.broke, false);

  const sameDay = advanceStreak(day1.next, '2026-12-01');
  assert.equal(sameDay.changed, false);

  const day2 = advanceStreak(day1.next, '2026-12-02');
  assert.equal(day2.next.current, 2);
  assert.equal(day2.next.longest, 2);
});

test('streak: missing a day breaks it without freezes, a freeze saves it', () => {
  const s = { current: 5, longest: 5, lastDay: '2026-12-01', freezes: 0 };
  const broken = advanceStreak(s, '2026-12-03');
  assert.equal(broken.broke, true);
  assert.equal(broken.next.current, 1);
  assert.equal(broken.next.longest, 5);

  const saved = advanceStreak({ ...s, freezes: 1 }, '2026-12-03');
  assert.equal(saved.broke, false);
  assert.equal(saved.freezesUsed, 1);
  assert.equal(saved.next.current, 6);
  assert.equal(saved.next.freezes, 0);

  const tooLong = advanceStreak({ ...s, freezes: 1 }, '2026-12-04');
  assert.equal(tooLong.broke, true, 'two missed days need two freezes');
});

test('streak: a freeze is earned every 7 days, capped', () => {
  const earned = advanceStreak({ current: 6, longest: 6, lastDay: '2026-12-06', freezes: 0 }, '2026-12-07');
  assert.equal(earned.freezeEarned, true);
  assert.equal(earned.next.freezes, 1);

  const capped = advanceStreak({ current: 13, longest: 13, lastDay: '2026-12-13', freezes: 3 }, '2026-12-14');
  assert.equal(capped.freezeEarned, false);
  assert.equal(capped.next.freezes, 3);
});

test('effective streak lapses only once freezes cannot cover the gap', () => {
  const s = { current: 4, longest: 4, lastDay: '2026-12-10', freezes: 1 };
  assert.equal(effectiveStreak(s, '2026-12-10'), 4);
  assert.equal(effectiveStreak(s, '2026-12-11'), 4, 'today still open');
  assert.equal(effectiveStreak(s, '2026-12-12'), 4, 'one missed day, one freeze');
  assert.equal(effectiveStreak(s, '2026-12-13'), 0);
  assert.equal(effectiveStreak(emptyStreak, '2026-12-13'), 0);
});

test('time helpers respect the timezone', () => {
  assert.equal(localDay('2026-12-31T23:30:00Z', 'Europe/Bratislava'), '2027-01-01');
  assert.equal(localDay('2026-12-31T23:30:00Z', 'UTC'), '2026-12-31');
  assert.equal(localHour('2026-06-15T06:30:00Z', 'Europe/Bratislava'), 8, 'summer time is UTC+2');
  assert.equal(dayDiff('2026-02-27', '2026-03-02'), 3);
  assert.equal(isoWeekKey('2026-12-31'), '2026-W53');
  assert.equal(isoWeekKey('2027-01-03'), '2026-W53');
  assert.equal(isoWeekKey('2027-01-04'), '2027-W01');
});

test('quest filters', () => {
  const task = { priority: 'high' as const, difficulty: 'hard' as const, due_at: '2026-12-30T12:00:00Z', tags: ['chores'] };
  const at = '2026-12-30T08:00:00Z';
  assert.equal(questMatches({}, task, at, 'UTC'), true);
  assert.equal(questMatches({ priority: 'high' }, task, at, 'UTC'), true);
  assert.equal(questMatches({ priority: 'low' }, task, at, 'UTC'), false);
  assert.equal(questMatches({ difficulties: ['hard', 'epic'] }, task, at, 'UTC'), true);
  assert.equal(questMatches({ tag: 'chores' }, task, at, 'UTC'), true);
  assert.equal(questMatches({ tag: 'work' }, task, at, 'UTC'), false);
  assert.equal(questMatches({ onTime: true }, task, at, 'UTC'), true);
  assert.equal(questMatches({ onTime: true }, { ...task, due_at: null }, at, 'UTC'), false);
  assert.equal(questMatches({ beforeHour: 12 }, task, at, 'UTC'), true);
  assert.equal(questMatches({ beforeHour: 12 }, task, at, 'Asia/Tokyo'), false, '17:00 in Tokyo');
});
