import type { DatabaseSync } from 'node:sqlite';
import { newId, now } from '../db.ts';

type Difficulty = 'easy' | 'medium' | 'hard' | 'epic';

interface SampleTask {
  title: string;
  category?: string;
  difficulty?: Difficulty;
  priority?: 'low' | 'medium' | 'high';
  dueInDays?: number;
  tags?: string[];
  steps?: SampleTask[];
}

const CATEGORIES: [string, string][] = [
  ['Cleaning', '#2f6fb0'],
  ['Cooking', '#d9742b'],
  ['Garden', '#3e6b4f'],
  ['Errands', '#8a5cc2'],
  ['Life admin', '#b8325a'],
  ['Fitness', '#2a9d8f'],
];

const TASKS: SampleTask[] = [
  {
    title: 'Get the garden ready for spring',
    category: 'Garden',
    difficulty: 'epic',
    dueInDays: 21,
    steps: [
      { title: 'Rake the leaves off the lawn' },
      { title: 'Buy seeds and compost', category: 'Errands' },
      { title: 'Dig over the vegetable beds', difficulty: 'hard' },
      { title: 'Fix the wobbly fence panel', difficulty: 'medium' },
      { title: 'Plant the tomatoes and herbs' },
    ],
  },
  {
    title: 'Plan the summer trip',
    category: 'Life admin',
    difficulty: 'epic',
    dueInDays: 30,
    steps: [
      { title: 'Pick dates that work for everyone' },
      { title: 'Book the flights', difficulty: 'medium', priority: 'high' },
      { title: 'Find a place to stay', difficulty: 'medium' },
      { title: 'Renew the kids’ passports', difficulty: 'hard', priority: 'high' },
    ],
  },
  {
    title: 'Deep clean the kitchen',
    category: 'Cleaning',
    difficulty: 'hard',
    dueInDays: 5,
    steps: [
      { title: 'Empty and wipe the fridge' },
      { title: 'Descale the kettle' },
      { title: 'Clean the oven', difficulty: 'medium' },
    ],
  },
  { title: 'Take out the recycling', category: 'Cleaning', dueInDays: 0, tags: ['weekly'] },
  { title: 'Cook a big batch of soup', category: 'Cooking', difficulty: 'medium', dueInDays: 1 },
  { title: 'Reply to the school email', category: 'Life admin', priority: 'high', dueInDays: 0 },
  { title: 'Pick up the dry cleaning', category: 'Errands', dueInDays: 2 },
  { title: 'Go for a 5 km run', category: 'Fitness', difficulty: 'medium', dueInDays: 1 },
  { title: 'Water the house plants', category: 'Garden', dueInDays: -1, tags: ['weekly'] },
  { title: 'Vacuum the stairs', category: 'Cleaning' },
];

const REWARDS: [string, number, boolean][] = [
  ['Pick the movie tonight', 30, false],
  ['Breakfast in bed', 80, true],
  ['Skip one chore', 50, true],
];

/** Fills a household with example categories, goals, tasks and rewards. Existing data is left alone. */
export function addSampleData(db: DatabaseSync, householdId: string, userId: string): { tasks: number } {
  const ts = now();
  const categoryIds = new Map<string, string>();
  const existing = db.prepare('SELECT id, name FROM categories WHERE household_id = ?').all(householdId) as { id: string; name: string }[];
  for (const c of existing) categoryIds.set(c.name.toLowerCase(), c.id);
  let position = (db.prepare('SELECT COUNT(*) AS n FROM categories WHERE household_id = ?').get(householdId) as { n: number }).n;
  for (const [name, color] of CATEGORIES) {
    if (categoryIds.has(name.toLowerCase())) continue;
    const id = newId();
    db.prepare('INSERT INTO categories (id, household_id, name, color, position, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, householdId, name, color, position++, ts);
    categoryIds.set(name.toLowerCase(), id);
  }

  const listId = (db.prepare('SELECT id FROM lists WHERE household_id = ? ORDER BY position, created_at LIMIT 1').get(householdId) as { id: string }).id;
  const insert = db.prepare(
    `INSERT INTO tasks (id, household_id, list_id, parent_id, category_id, title, due_at, priority, difficulty, tags, position, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const dueAt = (days: number | undefined) => {
    if (days === undefined) return null;
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(20, 0, 0, 0);
    return d.toISOString();
  };
  let count = 0;
  const add = (t: SampleTask, parentId: string | null, parentCategory: string | undefined, pos: number) => {
    const id = newId();
    const category = t.category ?? parentCategory;
    insert.run(
      id, householdId, listId, parentId, category ? categoryIds.get(category.toLowerCase()) ?? null : null, t.title, dueAt(t.dueInDays),
      t.priority ?? 'medium', t.difficulty ?? 'easy', JSON.stringify(t.tags ?? []), pos, userId, ts, ts,
    );
    count++;
    t.steps?.forEach((s, i) => add(s, id, category, i));
  };
  TASKS.forEach((t, i) => add(t, null, undefined, i));

  const haveRewards = new Set(
    (db.prepare('SELECT title FROM rewards WHERE household_id = ? AND archived_at IS NULL').all(householdId) as { title: string }[]).map((r) => r.title),
  );
  for (const [title, cost, approval] of REWARDS) {
    if (haveRewards.has(title)) continue;
    db.prepare('INSERT INTO rewards (id, household_id, title, cost, requires_approval, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(newId(), householdId, title, cost, approval ? 1 : 0, userId, ts);
  }
  return { tasks: count };
}

/**
 * Deletes everything the household has made: tasks, lists, categories, rewards, and everyone's XP, coins,
 * streaks, quests and badges. Accounts, members and API tokens stay, so people stay signed in and Home Assistant
 * keeps working. Leaves one empty list.
 */
export function deleteAllData(db: DatabaseSync, householdId: string): void {
  for (const table of ['redemptions', 'rewards', 'tasks', 'lists', 'categories', 'xp_ledger', 'streaks', 'quests', 'user_achievements', 'domain_events']) {
    db.prepare(`DELETE FROM ${table} WHERE household_id = ?`).run(householdId);
  }
  db.prepare('INSERT INTO lists (id, household_id, name, position, created_at) VALUES (?, ?, ?, 0, ?)').run(newId(), householdId, 'Inbox', now());
}
