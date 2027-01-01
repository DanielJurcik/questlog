// Measures the server's memory (Linux only: reads /proc). Starts a throwaway server, records
// resident memory when idle and after a burst of work, then stops it.
//   node scripts/measure-memory.ts [entry] [-- node flags...]
//   node scripts/measure-memory.ts dist/server.js -- --max-semi-space-size=1
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const split = args.indexOf('--');
const entry = (split === -1 ? args[0] : args.slice(0, split)[0]) ?? 'src/server.ts';
const nodeFlags = split === -1 ? [] : args.slice(split + 1);

const dir = mkdtempSync(join(tmpdir(), 'questlog-mem-'));
const port = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${port}/api`;
const child = spawn(process.execPath, [...nodeFlags, entry], {
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATABASE_PATH: join(dir, 'q.db'), LOG: 'false', NODE_ENV: 'production', JWT_SECRET: 'measure-only' },
  stdio: ['ignore', 'ignore', 'inherit'],
});

const memory = () => {
  const status = readFileSync(`/proc/${child.pid}/status`, 'utf8');
  const kb = (key: string) => Number(status.match(new RegExp(`${key}:\\s+(\\d+)`))?.[1] ?? 0);
  return { rssMb: Math.round(kb('VmRSS') / 1024), peakMb: Math.round(kb('VmHWM') / 1024) };
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const call = async (path: string, init: RequestInit = {}, token?: string) => {
  const headers: Record<string, string> = { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const res = await fetch(`${base}${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
};

try {
  for (let i = 0; ; i++) {
    try {
      await call('/health');
      break;
    } catch {
      if (i > 100) throw new Error('server did not start');
      await sleep(100);
    }
  }
  const started = performance.now();
  await sleep(3000);
  const idle = memory();

  const { accessToken: t } = await call('/auth/register', { method: 'POST', body: JSON.stringify({ email: 'm@example.com', password: 'password123', name: 'M' }) });
  for (let i = 0; i < 200; i++) {
    const task = await call('/tasks', { method: 'POST', body: JSON.stringify({ title: `Task ${i}`, difficulty: 'medium', tags: ['chores'] }) }, t);
    if (i % 4 === 0) await call(`/tasks/${task.id}/complete`, { method: 'POST', body: '{}' }, t);
  }
  for (let round = 0; round < 50; round++) {
    await Promise.all([call('/tasks?status=all', {}, t), call('/gamification/me', {}, t), call('/gamification/household', {}, t), call('/lists', {}, t)]);
  }
  await sleep(2000);
  const busy = memory();

  console.log(JSON.stringify({ entry, nodeFlags: nodeFlags.join(' ') || '(none)', idleMb: idle.rssMb, afterWorkMb: busy.rssMb, peakMb: busy.peakMb, workSeconds: Math.round((performance.now() - started - 5000) / 100) / 10 }));
} finally {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
