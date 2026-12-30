// Parses quick-add text like: "Take out trash tomorrow 8pm #chores !high ~M @Kid"
import type { Effort, Priority } from '../api/types.ts';

export interface ParsedTask {
  title: string;
  tags: string[];
  priority?: Priority;
  effort?: Effort;
  assigneeName?: string;
  dueAt?: Date;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const PRIORITIES: Record<string, Priority> = { high: 'high', h: 'high', '!': 'high', medium: 'medium', med: 'medium', m: 'medium', low: 'low', l: 'low' };

const endOfDay = (d: Date) => {
  const out = new Date(d);
  out.setHours(23, 59, 0, 0);
  return out;
};
const addDays = (d: Date, n: number) => {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
};

export function parseQuickAdd(input: string, now: Date = new Date()): ParsedTask {
  let text = ` ${input} `;
  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = text.match(re);
    if (m) text = text.replace(m[0], ' ');
    return m;
  };

  const tags: string[] = [];
  for (let m = take(/\s#([\p{L}\p{N}_-]+)/u); m; m = take(/\s#([\p{L}\p{N}_-]+)/u)) tags.push(m[1].toLowerCase());

  const pr = take(/\s!(high|h|medium|med|m|low|l|!)(?=\s)/i);
  const effort = take(/\s~(xl|s|m|l)(?=\s)/i);
  const who = take(/\s@([\p{L}\p{N}_-]+)/u);

  // Time: "8pm", "8:30 am", "at 20:00"
  let hours: number | undefined;
  let minutes = 0;
  const ampm = take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s)/i);
  if (ampm) {
    hours = (Number(ampm[1]) % 12) + (ampm[3].toLowerCase() === 'pm' ? 12 : 0);
    minutes = Number(ampm[2] ?? 0);
  } else {
    const h24 = take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/);
    if (h24) {
      hours = Number(h24[1]);
      minutes = Number(h24[2]);
    }
  }

  // Day: today / tonight / tomorrow / weekday / "in N days"
  let day: Date | undefined;
  const dayWord = take(/\s(today|tonight|tomorrow|tmrw|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)(?=\s)/i);
  if (dayWord) {
    const w = dayWord[1].toLowerCase();
    if (w === 'today') day = now;
    else if (w === 'tonight') {
      day = now;
      hours ??= 20;
    } else if (w === 'tomorrow' || w === 'tmrw') day = addDays(now, 1);
    else {
      const target = WEEKDAYS.findIndex((d) => d.startsWith(w.slice(0, 3)));
      day = addDays(now, (target - now.getDay() + 7) % 7 || 7); // next occurrence, never today
    }
  } else {
    const inDays = take(/\sin\s+(\d{1,3})\s+days?(?=\s)/i);
    if (inDays) day = addDays(now, Number(inDays[1]));
  }

  let dueAt: Date | undefined;
  if (day || hours !== undefined) {
    dueAt = endOfDay(day ?? now);
    if (hours !== undefined) {
      dueAt.setHours(hours, minutes, 0, 0);
      // A bare time that already passed today means tomorrow.
      if (!day && dueAt <= now) dueAt = addDays(dueAt, 1);
    }
  }

  return {
    title: text.replace(/\s+/g, ' ').trim(),
    tags,
    priority: pr ? PRIORITIES[pr[1].toLowerCase()] : undefined,
    effort: effort ? (effort[1].toUpperCase() as Effort) : undefined,
    assigneeName: who?.[1],
    dueAt,
  };
}
