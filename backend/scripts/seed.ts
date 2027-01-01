// Creates a demo household for local development.
//   DATABASE_PATH=./questlog.db npm run seed -w backend
// Demo logins (local development only):
//   dana@questlog.test / questlog-demo  (admin)
//   milo@questlog.test / questlog-demo  (child)
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';

const PASSWORD = 'questlog-demo';
const app = await buildApp({ ...loadConfig(), logger: false, webDist: null });

async function call<T = any>(method: string, url: string, token?: string, payload?: unknown, household?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (household) headers['x-household-id'] = household;
  const res = await app.inject({ method: method as 'GET', url: `/api${url}`, headers, payload: payload as object });
  if (res.statusCode >= 400) throw new Error(`${method} ${url}: ${res.body}`);
  return res.body ? res.json() : (undefined as T);
}

async function account(name: string, email: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, password: PASSWORD, name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
  if (res.statusCode === 409) {
    console.log(`${email} already exists, skipping seed.`);
    await app.close();
    process.exit(0);
  }
  return res.json().accessToken as string;
}

const dana = await account('Dana', 'dana@questlog.test');
const milo = await account('Milo', 'milo@questlog.test');
const me = await call('GET', '/auth/me', dana);
const hh = me.activeHouseholdId as string;
const { userId: miloId } = await call('POST', '/household/members', dana, { email: 'milo@questlog.test', role: 'child' });

const inbox = (await call('GET', '/lists', dana))[0];
const chores = await call('POST', '/lists', dana, { name: 'Chores' });
const groceries = await call('POST', '/lists', dana, { name: 'Groceries' });
const cleaning = await call('POST', '/categories', dana, { name: 'Cleaning', color: '#3e6b4f' });
const cooking = await call('POST', '/categories', dana, { name: 'Cooking', color: '#b8325a' });
const admin = await call('POST', '/categories', dana, { name: 'Life admin', color: '#f2b233' });

const at = (days: number, hour = 23, minute = 59) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

const tasks = [
  { listId: inbox.id, categoryId: admin.id, title: 'Book dentist appointment', dueAt: at(0), priority: 'high' },
  { listId: inbox.id, title: 'Reply to school email', dueAt: at(0, 18, 0) },
  { listId: inbox.id, categoryId: admin.id, title: 'Renew car insurance', dueAt: at(-1), priority: 'high', difficulty: 'medium' },
  { listId: inbox.id, title: 'Plan weekend trip', dueAt: at(4), difficulty: 'hard', tags: ['family'] },
  { listId: chores.id, title: 'Take out the recycling', dueAt: at(0, 20, 0), tags: ['chores'], assigneeId: miloId },
  { listId: chores.id, categoryId: cleaning.id, title: 'Vacuum the living room', dueAt: at(1), tags: ['chores'], difficulty: 'medium', assigneeId: miloId },
  { listId: chores.id, categoryId: cleaning.id, title: 'Clean the bathroom', dueAt: at(2), tags: ['chores'], difficulty: 'hard' },
  { listId: chores.id, title: 'Water the plants', tags: ['chores'] },
  { listId: groceries.id, categoryId: cooking.id, title: 'Oat milk' },
  { listId: groceries.id, title: 'Apples' },
];
for (const t of tasks) await call('POST', '/tasks', dana, t);

// Some history so XP, quests and the leaderboard have something to show.
for (const title of ['Pay electricity bill', 'Sort laundry']) {
  const t = await call('POST', '/tasks', dana, { title, categoryId: title === 'Sort laundry' ? cleaning.id : admin.id, difficulty: 'medium', priority: 'high' });
  await call('POST', `/tasks/${t.id}/complete`, dana);
}
for (const title of ['Feed the cat', 'Tidy bedroom', 'Set the table']) {
  const t = await call('POST', '/tasks', dana, { title, categoryId: cleaning.id, listId: chores.id, tags: ['chores'], difficulty: 'medium', assigneeId: miloId });
  await call('POST', `/tasks/${t.id}/complete`, milo, undefined, hh);
}

await call('POST', '/rewards', dana, { title: '30 minutes of gaming', cost: 15, requiresApproval: true });
await call('POST', '/rewards', dana, { title: 'Pick Friday dinner', cost: 40, requiresApproval: false });
await call('POST', '/rewards', dana, { title: 'Stay up 30 minutes later', cost: 25, requiresApproval: true });

console.log('Seeded demo household. Sign in as dana@questlog.test or milo@questlog.test (password: questlog-demo).');
await app.close();
