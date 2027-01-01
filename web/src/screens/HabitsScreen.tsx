import { useState, type CSSProperties, type FormEvent } from 'react';
import type { Category, Habit } from '../api/types.ts';
import { useCategories, useHabitActions, useHabits } from '../api/queries.ts';
import { CategoryChip, CategoryPicker, textOn } from '../components/CategoryDot.tsx';
import { useCelebrations } from '../components/Celebrations.tsx';
import { Check, Flame, Plus } from '../components/icons.tsx';
import { haptics } from '../platform/index.ts';

const FREQUENCIES: [number, string][] = [
  [7, 'Every day'],
  [5, '5× a week'],
  [3, '3× a week'],
  [1, 'Once a week'],
];
const frequencyLabel = (n: number) => FREQUENCIES.find(([v]) => v === n)?.[1] ?? `${n}× a week`;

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

function streakText(h: Habit, n = h.streak.current) {
  if (h.targetPerWeek >= 7) return `${n} ${n === 1 ? 'day' : 'days'}`;
  return `${n} ${n === 1 ? 'week' : 'weeks'}`;
}

/** 12 weeks of check-ins, a column per week, Monday at the top. */
function Heatmap({ habit, color }: { habit: Habit; color: string }) {
  const done = new Set(habit.checkins);
  const todayDate = parseDay(habit.today);
  const monday = addDays(habit.today, -((todayDate.getDay() + 6) % 7) - 7 * 11);
  const weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(monday, w * 7 + d)));
  return (
    <div className="mt-4">
      <div className="flex gap-1" role="img" aria-label={`${habit.checkins.length} check-ins in the last 12 weeks`}>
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
        Last 12 weeks. {habit.total} check-ins in all, best streak {streakText(habit, habit.streak.best)}.
      </p>
    </div>
  );
}

function HabitCard({ habit, categories }: { habit: Habit; categories: Category[] }) {
  const actions = useHabitActions();
  const { celebrate } = useCelebrations();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const category = categories.find((c) => c.id === habit.categoryId);
  const color = category?.color ?? 'var(--ink)';
  const onColor = category?.color ? textOn(category.color) : 'var(--surface)';
  const done = new Set(habit.checkins);
  const week = Array.from({ length: 7 }, (_, i) => addDays(habit.today, i - 6));
  const weekly = habit.targetPerWeek < 7;

  async function toggle(day: string) {
    setError(null);
    haptics.tap();
    try {
      if (done.has(day)) await actions.uncheck.mutateAsync({ id: habit.id, day });
      else celebrate((await actions.check.mutateAsync({ id: habit.id, day })).events);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <li className="rounded-[28px] bg-surface p-5" style={{ '--habit': color } as CSSProperties}>
      <div className="flex items-start gap-4">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block font-display text-[21px] leading-tight font-bold">{habit.title}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-soft">
            {category && <CategoryChip category={category} />}
            <span>{frequencyLabel(habit.targetPerWeek)}</span>
            <span className={`flex items-center gap-0.5 font-bold ${habit.streak.current ? 'text-berry' : ''}`} title={`Best streak: ${habit.streak.best}`}>
              <Flame width={16} height={16} />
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
          aria-label={habit.doneToday ? `Undo ${habit.title} for today` : `Done ${habit.title} today`}
          className={`flex size-14 shrink-0 items-center justify-center rounded-full border-[2.5px] transition-colors ${
            habit.doneToday ? 'border-transparent' : 'border-line text-ink-soft hover:border-ink'
          }`}
          style={habit.doneToday ? { background: color, color: onColor } : undefined}
        >
          <Check width={26} height={26} className={habit.doneToday ? '' : 'opacity-40'} />
        </button>
      </div>

      <ol className="mt-4 grid grid-cols-7 gap-1.5" aria-label="Last 7 days">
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
                aria-label={`${longFmt.format(parseDay(day))}: ${isDone ? 'done' : 'not done'}`}
                className={`aspect-square w-full max-w-10 rounded-full border-2 transition-colors ${
                  isDone ? 'border-transparent' : day === habit.today ? 'border-ink-soft' : 'border-line hover:border-ink-soft'
                }`}
                style={isDone ? { background: color } : undefined}
              />
            </li>
          );
        })}
      </ol>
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
  const [categoryId, setCategoryId] = useState<string | null>(habit.categoryId);
  return (
    <form
      className="mt-5 space-y-3 border-t border-line pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        await actions.update.mutateAsync({ id: habit.id, title: title.trim() || habit.title, targetPerWeek: target, categoryId });
        onDone();
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Name</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-2xl border-2 border-line bg-ground px-4 py-2.5 text-[17px] outline-none focus:border-ink" />
      </label>
      <FrequencyPicker value={target} onChange={setTarget} />
      {categories.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-1 text-[14px] font-bold text-ink-soft">Category (its skill gets the XP too)</legend>
          <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} size="small" />
        </fieldset>
      )}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => confirm(`Delete “${habit.title}” and its history? XP you earned stays.`) && actions.remove.mutate(habit.id)}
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

function FrequencyPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div role="radiogroup" aria-label="How often" className="flex flex-wrap gap-1.5">
      {FREQUENCIES.map(([n, label]) => (
        <button
          type="button"
          role="radio"
          aria-checked={value === n}
          key={n}
          onClick={() => onChange(n)}
          className={`rounded-full border-2 px-3.5 py-1.5 text-[14px] font-bold ${value === n ? 'border-transparent bg-moss text-moss-ink' : 'border-line text-ink-soft hover:border-ink-soft'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function NewHabit({ categories }: { categories: Category[] }) {
  const actions = useHabitActions();
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState(7);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    try {
      await actions.create.mutateAsync({ title: title.trim(), targetPerWeek: target, categoryId });
      setTitle('');
      setTarget(7);
      setCategoryId(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5">
      <div className="field flex items-center gap-2 rounded-full border-2 border-line bg-surface py-1 pr-1 pl-5 focus-within:border-ink">
        <label htmlFor="new-habit" className="sr-only">
          New habit
        </label>
        <input
          id="new-habit"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Start a habit, like “Walk 20 minutes”"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] outline-none placeholder:text-ink-soft"
        />
        <button type="submit" disabled={!title.trim()} aria-label="Add habit" className="flex size-11 items-center justify-center rounded-full bg-moss text-moss-ink disabled:opacity-40">
          <Plus />
        </button>
      </div>
      {title && (
        <div className="mt-3 space-y-2">
          <FrequencyPicker value={target} onChange={setTarget} />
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
  const dueToday = list.filter((h) => h.targetPerWeek >= 7 || h.streak.thisWeek < h.targetPerWeek || h.doneToday);
  const doneToday = list.filter((h) => h.doneToday).length;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <header className="lg:mt-2">
        <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">Habits</h1>
        {list.length > 0 && (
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
          <p>Habits are things you repeat: every day, or a few times a week. Check one off to keep its streak going.</p>
          <p className="mt-2">Missed a day? You can fill in the last week afterwards.</p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {list.map((h) => (
            <HabitCard key={h.id} habit={h} categories={categories} />
          ))}
        </ul>
      )}
    </div>
  );
}
