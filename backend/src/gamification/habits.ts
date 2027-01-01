import { dayDiff, isoWeekKey } from './time.ts';

/** 'YYYY-MM-DD' plus n days. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * Streaks for one habit. An every-day habit counts days in a row; a habit aimed at n days a week counts
 * weeks in a row that reached n. Today (or this week) still in progress never breaks a streak.
 */
export function habitStreaks(days: string[], targetPerWeek: number, today: string) {
  const set = new Set(days);
  const weekKey = isoWeekKey(today);
  const thisWeek = days.filter((d) => isoWeekKey(d) === weekKey).length;

  if (targetPerWeek >= 7) {
    let current = 0;
    for (let d = set.has(today) ? today : addDays(today, -1); set.has(d); d = addDays(d, -1)) current++;
    let best = 0;
    let run = 0;
    let prev: string | null = null;
    for (const d of [...set].sort()) {
      run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    return { current, best, thisWeek };
  }

  const perWeek = new Map<string, number>();
  for (const d of set) perWeek.set(isoWeekKey(d), (perWeek.get(isoWeekKey(d)) ?? 0) + 1);
  const met = (day: string) => (perWeek.get(isoWeekKey(day)) ?? 0) >= targetPerWeek;
  let current = 0;
  for (let d = met(today) ? today : addDays(today, -7); met(d); d = addDays(d, -7)) current++;
  let best = 0;
  let run = 0;
  let prevWeekStart: string | null = null;
  const weekStarts = [...set].map((d) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7)));
  for (const start of [...new Set(weekStarts)].sort()) {
    if (!met(start)) continue;
    run = prevWeekStart && dayDiff(prevWeekStart, start) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    prevWeekStart = start;
  }
  return { current, best, thisWeek };
}

/**
 * A bad habit's streak: days since the last slip (or since the habit was started, if it never slipped).
 * Best is the longest clean stretch so far.
 */
export function cleanStreaks(slips: string[], startDay: string, today: string) {
  const sorted = [...new Set(slips)].filter((d) => d <= today).sort();
  const last = sorted.at(-1);
  const current = last ? dayDiff(last, today) : dayDiff(startDay, today);
  let best = current;
  let prev = startDay;
  for (const d of sorted) {
    best = Math.max(best, dayDiff(prev, d) - (prev === startDay ? 0 : 1));
    prev = d;
  }
  return { current: Math.max(current, 0), best: Math.max(best, 0) };
}
