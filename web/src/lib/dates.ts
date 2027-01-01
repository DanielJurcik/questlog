import type { Task } from '../api/types.ts';

export type Bucket = 'overdue' | 'today' | 'upcoming' | 'someday';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function bucketOf(task: Task, now = new Date()): Bucket {
  if (!task.dueAt) return 'someday';
  const due = new Date(task.dueAt);
  const today = startOfDay(now);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (due < today) return 'overdue';
  if (due < tomorrow) return 'today';
  return 'upcoming';
}

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 } as const;

/** Due date first (soonest), then priority (high first), then manual position, then creation. */
export function byDue(a: Task, b: Task): number {
  if (a.dueAt && b.dueAt && a.dueAt !== b.dueAt) return Date.parse(a.dueAt) - Date.parse(b.dueAt);
  if (a.dueAt && !b.dueAt) return -1;
  if (!a.dueAt && b.dueAt) return 1;
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.position - b.position || a.createdAt.localeCompare(b.createdAt);
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const isEndOfDay = (d: Date) => d.getHours() === 23 && d.getMinutes() === 59;

export function formatDue(iso: string, now = new Date()): string {
  const due = new Date(iso);
  const diff = Math.round((startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000);
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : dayFmt.format(due);
  return isEndOfDay(due) ? day : `${day}, ${timeFmt.format(due)}`;
}

/** For <input type="datetime-local">. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

export const todayEnd = () => {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  return d;
};
