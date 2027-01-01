import { useState, type FormEvent } from 'react';
import type { Category, Habit, HabitKind, Priority, Severity } from '../api/types.ts';
import { useCategories, useHabitActions, useHabits } from '../api/queries.ts';
import { CategoryChip, CategoryPicker, textOn } from '../components/CategoryDot.tsx';
import { useCelebrations } from '../components/Celebrations.tsx';
import { Check, Flame, Leaf, Minus, Plus } from '../components/icons.tsx';
import { haptics } from '../platform/index.ts';
import { PriorityFlag, PriorityPicker } from '../components/Priority.tsx';

const FREQUENCIES: [number, string][] = [
  [7, 'Every day'],
  [5, '5× a week'],
  [3, '3× a week'],
  [1, 'Once a week'],
];
const frequencyLabel = (n: number) => FREQUENCIES.find(([v]) => v === n)?.[1] ?? `${n}× a week`;

/** Matches RULES.badHabitPenalty on the server. */
const SEVERITIES: [Severity, string, number][] = [
  ['small', 'Small', 5],
  ['medium', 'Medium', 15],
  ['large', 'Large', 30],
];

const parseDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (day: string, n: number) => {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
const longFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function streakText(h: Habit, n = h.streak.current) {
  if (h.kind === 'bad') return `${plural(n, 'day', 'days')} clean`;
  return h.targetPerWeek >= 7 ? plural(n, 'day', 'days') : plural(n, 'week', 'weeks');
}

/** 12 weeks of check-ins (or slips), a column per week, Monday at the top. */
function Heatmap({ habit, color }: { habit: Habit; color: string }) {
  const done = new Set(habit.checkins);
  const todayDate = parseDay(habit.today);
  const monday = addDays(habit.today, -((todayDate.getDay() + 6) % 7) - 7 * 11);
  const weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(monday, w * 7 + d)));
  const bad = habit.kind === 'bad';
  return (
    <div className="mt-4">
      <div className="flex gap-1" role="img" aria-label={`${habit.checkins.length} ${bad ? 'slips' : 'check-ins'} in the last 12 weeks`}>
        {weeks.map((week, w) => (
          <div key={w} className="flex flex-1 flex-col gap-1">
            {week.map((day) => (
              <span
                key={day}
                title={day}
                className="aspect-square rounded-[5px]"
                style={{ background: day > habit.today ? 'transparent' : done.has(day) ? color : 'var(--line)' }}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[13px] text-ink-soft">
        {bad
          ? `Last 12 weeks. ${plural(habit.total, 'slip', 'slips')} in all, longest clean stretch ${plural(habit.streak.best, 'day', 'days')}.`
          : `Last 12 weeks. ${habit.total} check-ins in all, best streak ${streakText(habit, habit.streak.best)}.`}
      </p>
    </div>
  );
}

/** A good habit's own level, on the same curve and titles as skills. */
function HabitLevel({ level, color }: { level: NonNullable<Habit['level']>; color: string }) {
  const pct = Math.min(level.xpIntoLevel / (level.xpForNextLevel || 1), 1) * 100;
  return (
    <div className="mt-3 flex items-center gap-3">
      <p className="shrink-0 text-[14px]">
        <span className="font-display font-extrabold">Level {level.level}</span> <span className="text-ink-soft">{level.title}</span>
      </p>
      <span
        className="h-2 flex-1 overflow-hidden rounded-full"
        style={{ background: `color-mix(in oklab, ${color} 16%, var(--line))` }}
        role="progressbar"
        aria-label="Habit level progress"
        aria-valuemin={0}
        aria-valuemax={level.xpForNextLevel}
        aria-valuenow={level.xpIntoLevel}
      >
        <span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${pct}%`, background: color }} />
      </span>
    </div>
  );
}

function HabitCard({ habit, categories }: { habit: Habit; categories: Category[] }) {
  const actions = useHabitActions();
  const { celebrate } = useCelebrations();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bad = habit.kind === 'bad';
  const category = categories.find((c) => c.id === habit.categoryId);
  const color = bad ? 'var(--berry)' : (category?.color ?? 'var(--ink)');
  const onColor = bad ? '#fff' : category?.color ? textOn(category.color) : 'var(--surface)';
  const done = new Set(habit.checkins);
  const week = Array.from({ length: 7 }, (_, i) => addDays(habit.today, i - 6));
  const weekly = !bad && habit.targetPerWeek < 7;

  async function toggle(day: string) {
    setError(null);
    setNotice(null);
    haptics.tap();
    try {
      if (done.has(day)) {
        await actions.uncheck.mutateAsync({ id: habit.id, day });
        if (bad) setNotice('Slip removed. XP and coins given back.');
      } else {
        const res = await actions.check.mutateAsync({ id: habit.id, day });
        celebrate(res.events);
        if (bad) {
          const lost = res.events.find((e) => e.type === 'xp_gained')?.payload;
          const xp = Math.abs(Number(lost?.xp ?? 0));
          const coins = Math.abs(Number(lost?.coins ?? 0));
          setNotice(lost ? `−${xp} XP, −${plural(coins, 'coin', 'coins')}. Tomorrow is a fresh start.` : 'Slip noted. You had no XP or coins left to lose.');
        }
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const label = bad
    ? habit.doneToday
      ? `Remove today's slip for ${habit.title}`
      : `I slipped on ${habit.title} today`
    : habit.doneToday
      ? `Undo ${habit.title} for today`
      : `Done ${habit.title} today`;

  return (
    <li className={`rounded-[28px] p-5 ${bad ? 'border-2 border-berry/25 bg-surface' : 'bg-surface'}`}>
      <div className="flex items-start gap-4">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block font-display text-[21px] leading-tight font-bold">{habit.title}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-soft">
            <PriorityFlag priority={habit.priority} />
            {category && <CategoryChip category={category} />}
            {bad ? (
              <span>
                Each slip costs {habit.penalty!.xp} XP and {plural(habit.penalty!.coins, 'coin', 'coins')}
              </span>
            ) : (
              <span>{frequencyLabel(habit.targetPerWeek)}</span>
            )}
            <span
              className={`flex items-center gap-0.5 font-bold ${bad ? 'text-ink' : habit.streak.current ? 'text-berry' : ''}`}
              title={bad ? `Longest clean stretch: ${habit.streak.best} days` : `Best streak: ${habit.streak.best}`}
            >
              {bad ? <Leaf width={16} height={16} /> : <Flame width={16} height={16} />}
              <span className="tabular-nums">{streakText(habit)}</span>
            </span>
            {weekly && (
              <span className="font-bold text-ink tabular-nums">
                {Math.min(habit.streak.thisWeek, habit.targetPerWeek)} of {habit.targetPerWeek} this week
              </span>
            )}
          </span>
        </button>
        <button
          onClick={() => toggle(habit.today)}
          aria-pressed={habit.doneToday}
          aria-label={label}
          title={bad ? 'Log a slip' : undefined}
          className={`flex size-14 shrink-0 items-center justify-center rounded-full border-[2.5px] transition-colors ${
            habit.doneToday ? 'border-transparent' : bad ? 'border-berry/40 text-berry hover:border-berry' : 'border-line text-ink-soft hover:border-ink'
          }`}
          style={habit.doneToday ? { background: color, color: onColor } : undefined}
        >
          {bad ? <Minus width={26} height={26} /> : <Check width={26} height={26} className={habit.doneToday ? '' : 'opacity-40'} />}
        </button>
      </div>

      {habit.level && <HabitLevel level={habit.level} color={color} />}

      <ol className="mt-4 grid grid-cols-7 gap-1.5" aria-label={bad ? 'Slips in the last 7 days' : 'Last 7 days'}>
        {week.map((day) => {
          const isDone = done.has(day);
          return (
            <li key={day} className="flex flex-col items-center gap-1">
              <span className={`text-[12px] font-bold ${day === habit.today ? 'text-ink' : 'text-ink-soft'}`} aria-hidden>
                {weekdayFmt.format(parseDay(day))}
              </span>
              <button
                onClick={() => toggle(day)}
                aria-pressed={isDone}
                aria-label={`${longFmt.format(parseDay(day))}: ${bad ? (isDone ? 'slipped' : 'clean') : isDone ? 'done' : 'not done'}`}
                className={`flex aspect-square w-full max-w-10 items-center justify-center rounded-full border-2 transition-colors ${
                  isDone ? 'border-transparent' : day === habit.today ? 'border-ink-soft' : 'border-line hover:border-ink-soft'
                }`}
                style={isDone ? { background: color, color: onColor } : undefined}
              >
                {bad && isDone && <Minus width={16} height={16} />}
              </button>
            </li>
          );
        })}
      </ol>
      {notice && (
        <p role="status" className="mt-3 text-[14px] font-bold">
          {notice}
        </p>
      )}
      {error && <p className="mt-3 text-[14px] font-bold text-berry">{error}</p>}

      {open && (
        <>
          <Heatmap habit={habit} color={color} />
          <HabitEditor habit={habit} categories={categories} onDone={() => setOpen(false)} />
        </>
      )}
    </li>
  );
}

function HabitEditor({ habit, categories, onDone }: { habit: Habit; categories: Category[]; onDone: () => void }) {
  const actions = useHabitActions();
  const [title, setTitle] = useState(habit.title);
  const [target, setTarget] = useState(habit.targetPerWeek);
  const [severity, setSeverity] = useState<Severity>(habit.penalty?.severity ?? 'medium');
  const [categoryId, setCategoryId] = useState<string | null>(habit.categoryId);
  const [priority, setPriority] = useState<Priority>(habit.priority);
  const bad = habit.kind === 'bad';
  return (
    <form
      className="mt-5 space-y-3 border-t border-line pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        await actions.update.mutateAsync({
          id: habit.id,
          title: title.trim() || habit.title,
          categoryId,
          priority,
          ...(bad ? { severity } : { targetPerWeek: target }),
        });
        onDone();
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Name</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-2xl border-2 border-line bg-ground px-4 py-2.5 text-[17px] outline-none focus:border-ink" />
      </label>
      {bad ? <SeverityPicker value={severity} onChange={setSeverity} /> : <FrequencyPicker value={target} onChange={setTarget} />}
      <div>
        <p className="mb-1.5 text-[14px] font-bold text-ink-soft">Priority (high ones are listed first)</p>
        <PriorityPicker value={priority} onChange={setPriority} size="small" />
      </div>
      {categories.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-1 text-[14px] font-bold text-ink-soft">Category</legend>
          <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} size="small" />
        </fieldset>
      )}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => confirm(`Delete “${habit.title}” and its history? XP already earned or lost stays that way.`) && actions.remove.mutate(habit.id)}
          className="rounded-full px-4 py-2.5 text-[15px] font-bold text-berry hover:bg-berry/10"
        >
          Delete habit
        </button>
        <button type="submit" className="ml-auto rounded-full bg-moss px-5 py-2.5 text-[15px] font-bold text-moss-ink">
          Save
        </button>
      </div>
    </form>
  );
}

function Pills<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([v, text]) => (
        <button
          type="button"
          role="radio"
          aria-checked={value === v}
          key={v}
          onClick={() => onChange(v)}
          className={`rounded-full border-2 px-3.5 py-1.5 text-[14px] font-bold ${value === v ? 'border-transparent bg-moss text-moss-ink' : 'border-line text-ink-soft hover:border-ink-soft'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const FrequencyPicker = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => (
  <Pills label="How often" value={value} options={FREQUENCIES} onChange={onChange} />
);

const SeverityPicker = ({ value, onChange }: { value: Severity; onChange: (s: Severity) => void }) => (
  <div>
    <p className="mb-1.5 text-[14px] font-bold text-ink-soft">Cost of a slip</p>
    <Pills label="Cost of a slip" value={value} options={SEVERITIES.map(([v, text, xp]) => [v, `${text}, −${xp} XP`] as [Severity, string])} onChange={onChange} />
  </div>
);

function NewHabit({ categories }: { categories: Category[] }) {
  const actions = useHabitActions();
  const [kind, setKind] = useState<HabitKind>('good');
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState(7);
  const [severity, setSeverity] = useState<Severity>('medium');
  const [priority, setPriority] = useState<Priority>('medium');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    try {
      await actions.create.mutateAsync({ title: title.trim(), kind, priority, targetPerWeek: target, categoryId, ...(kind === 'bad' && { severity }) });
      setTitle('');
      setPriority('medium');
      setTarget(7);
      setCategoryId(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5">
      <div role="radiogroup" aria-label="Kind of habit" className="mb-3 inline-flex rounded-full border-2 border-line p-0.5">
        {(
          [
            ['good', 'Build a habit'],
            ['bad', 'Break a habit'],
          ] as [HabitKind, string][]
        ).map(([v, text]) => (
          <button
            type="button"
            role="radio"
            aria-checked={kind === v}
            key={v}
            onClick={() => setKind(v)}
            className={`rounded-full px-4 py-1.5 text-[15px] font-bold ${kind === v ? (v === 'bad' ? 'bg-berry text-white' : 'bg-moss text-moss-ink') : 'text-ink-soft'}`}
          >
            {text}
          </button>
        ))}
      </div>
      <div className="field flex items-center gap-2 rounded-full border-2 border-line bg-surface py-1 pr-1 pl-5 focus-within:border-ink">
        <label htmlFor="new-habit" className="sr-only">
          {kind === 'good' ? 'Habit to build' : 'Habit to break'}
        </label>
        <input
          id="new-habit"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === 'good' ? 'Start a habit, like “Walk 20 minutes”' : 'Quit something, like “Snacking after 9pm”'}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] outline-none placeholder:text-ink-soft"
        />
        <button
          type="submit"
          disabled={!title.trim()}
          aria-label="Add habit"
          className={`flex size-11 items-center justify-center rounded-full disabled:opacity-40 ${kind === 'bad' ? 'bg-berry text-white' : 'bg-moss text-moss-ink'}`}
        >
          <Plus />
        </button>
      </div>
      {title && (
        <div className="mt-3 space-y-2">
          {kind === 'good' ? <FrequencyPicker value={target} onChange={setTarget} /> : <SeverityPicker value={severity} onChange={setSeverity} />}
          <PriorityPicker value={priority} onChange={setPriority} size="small" />
          {categories.length > 0 && <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} size="small" />}
        </div>
      )}
      {error && <p className="mt-2 text-[14px] font-bold text-berry">{error}</p>}
    </form>
  );
}

export function HabitsScreen() {
  const habits = useHabits();
  const categories = useCategories().data ?? [];
  const list = habits.data ?? [];
  const good = list.filter((h) => h.kind === 'good');
  const bad = list.filter((h) => h.kind === 'bad');
  const dueToday = good.filter((h) => h.targetPerWeek >= 7 || h.streak.thisWeek < h.targetPerWeek || h.doneToday);
  const doneToday = good.filter((h) => h.doneToday).length;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <header className="lg:mt-2">
        <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">Habits</h1>
        {good.length > 0 && (
          <p className="mt-2 text-[15px] text-ink-soft">
            {doneToday === 0 ? 'Nothing checked off today yet.' : `${doneToday} of ${dueToday.length} done today.`} Each check-in earns 10 XP.
          </p>
        )}
      </header>

      <NewHabit categories={categories} />

      {habits.isLoading ? (
        <p className="mt-10 text-ink-soft">Loading habits…</p>
      ) : habits.isError ? (
        <p className="mt-10 font-bold text-berry">Couldn't load habits: {habits.error.message}</p>
      ) : list.length === 0 ? (
        <div className="mt-10 max-w-md text-[17px] text-ink-soft">
          <p>Build habits you want to repeat, every day or a few times a week: each check-in earns XP and levels the habit up.</p>
          <p className="mt-2">Or break a bad one: log a slip when it happens and it costs XP and coins. Missed a day? You can fill in the last week.</p>
        </div>
      ) : (
        <>
          {good.length > 0 && (
            <section aria-labelledby="building" className="mt-6">
              {bad.length > 0 && (
                <h2 id="building" className="mb-3 font-display text-[22px] font-bold">
                  Building
                </h2>
              )}
              <ul className="space-y-3">
                {good.map((h) => (
                  <HabitCard key={h.id} habit={h} categories={categories} />
                ))}
              </ul>
            </section>
          )}
          {bad.length > 0 && (
            <section aria-labelledby="breaking" className="mt-8">
              <h2 id="breaking" className="font-display text-[22px] font-bold">
                Breaking
              </h2>
              <p className="mt-1 mb-3 text-[15px] text-ink-soft">Log a slip when it happens. It costs XP and coins, never below zero.</p>
              <ul className="space-y-3">
                {bad.map((h) => (
                  <HabitCard key={h.id} habit={h} categories={categories} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
