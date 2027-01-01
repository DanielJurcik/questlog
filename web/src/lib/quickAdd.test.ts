import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAdd } from './quickAdd.ts';

// Wednesday 30 Dec 2026, 10:00 local time
const now = new Date(2026, 11, 30, 10, 0);
const local = (d?: Date) => d && `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

test('plain title', () => {
  assert.deepEqual(parseQuickAdd('Buy milk', now), { title: 'Buy milk', tags: [], priority: undefined, difficulty: undefined, assigneeName: undefined, categoryName: undefined, dueAt: undefined });
});

test('everything at once', () => {
  const p = parseQuickAdd('Take out trash tomorrow 8pm #chores !high ~M @Kid +Cleaning', now);
  assert.equal(p.title, 'Take out trash');
  assert.deepEqual(p.tags, ['chores']);
  assert.equal(p.priority, 'high');
  assert.equal(p.difficulty, 'medium', 'old size code still works');
  assert.equal(p.assigneeName, 'Kid');
  assert.equal(p.categoryName, 'Cleaning');
  assert.equal(local(p.dueAt), '2026-12-31 20:00');
});

test('day without time is due at end of day', () => {
  assert.equal(local(parseQuickAdd('Pay rent today', now).dueAt), '2026-12-30 23:59');
  assert.equal(local(parseQuickAdd('Call mum fri', now).dueAt), '2027-1-1 23:59');
  assert.equal(local(parseQuickAdd('Gym wednesday', now).dueAt), '2027-1-6 23:59', 'same weekday means next week');
  assert.equal(local(parseQuickAdd('Dentist in 3 days', now).dueAt), '2027-1-2 23:59');
});

test('bare time rolls over to tomorrow once passed', () => {
  assert.equal(local(parseQuickAdd('Standup 9:30am', now).dueAt), '2026-12-31 9:30');
  assert.equal(local(parseQuickAdd('Cook 18:00', now).dueAt), '2026-12-30 18:00');
  assert.equal(local(parseQuickAdd('Movie tonight', now).dueAt), '2026-12-30 20:00');
});

test('does not eat words that merely contain keywords', () => {
  const p = parseQuickAdd('Fix Monday report formatting', now);
  assert.equal(p.title, 'Fix report formatting');
  assert.equal(parseQuickAdd('Email sunny@example.com', now).title, 'Email sunny@example.com');
  assert.equal(parseQuickAdd('Plan saturdays', now).title, 'Plan saturdays');
});

test('low priority and epic difficulty (old ~xl code)', () => {
  const p = parseQuickAdd('Sort garage !low ~xl #home #weekend', now);
  assert.equal(p.priority, 'low');
  assert.equal(p.difficulty, 'epic');
  assert.deepEqual(p.tags, ['home', 'weekend']);
});

test('difficulty words and short forms', () => {
  assert.equal(parseQuickAdd('Run 10k ~hard', now).difficulty, 'hard');
  assert.equal(parseQuickAdd('Marathon ~epic', now).difficulty, 'epic');
  assert.equal(parseQuickAdd('Dishes ~e', now).difficulty, 'easy');
  assert.equal(parseQuickAdd('Cook dinner ~med +Cooking', now).difficulty, 'medium');
  assert.equal(parseQuickAdd('Cook dinner ~med +Cooking', now).title, 'Cook dinner');
  assert.equal(parseQuickAdd('Learn C++ basics', now).categoryName, undefined, 'a plus inside a word is not a category');
});
