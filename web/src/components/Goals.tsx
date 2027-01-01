import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { Category, Task, TaskInput } from '../api/types.ts';
import { useSteps, useTaskActions } from '../api/queries.ts';
import { formatDue } from '../lib/dates.ts';
import { haptics } from '../platform/index.ts';
import { CATEGORY_COLORS, CategoryPicker } from './CategoryDot.tsx';
import { useCelebrations } from './Celebrations.tsx';
import { Check, Close, Plus } from './icons.tsx';

/** A goal without a category still gets a steady color of its own. */
export function goalColor(goal: Task, categories: Category[]): string {
  const category = categories.find((c) => c.id === goal.categoryId);
  if (category?.color) return category.color;
  let h = 0;
  for (const ch of goal.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CATEGORY_COLORS[h % (CATEGORY_COLORS.length - 1)];
}

/** Tall capsule that fills from the bottom with the share of steps done. */
function ProgressCapsule({ done, total }: { done: number; total: number }) {
  const pct = total ? (done / total) * 100 : 0;
  return (
    <span aria-hidden className="relative block h-11 w-5 overflow-hidden rounded-full border-2 border-white/80">
      <span className="absolute inset-x-0 bottom-0 bg-white transition-[height] duration-500" style={{ height: `${pct}%` }} />
    </span>
  );
}

export function GoalCard({
  goal,
  categories,
  onOpen,
  onAddStep,
  wide,
}: {
  wide?: boolean;
  goal: Task;
  categories: Category[];
  onOpen: (goal: Task) => void;
  onAddStep: (goal: Task) => void;
}) {
  const { done, total } = goal.subtasks;
  const category = categories.find((c) => c.id === goal.categoryId);
  const meta = [goal.priority === 'high' && 'High priority', category?.name, goal.dueAt && formatDue(goal.dueAt)].filter(Boolean).join(', ');
  return (
    <li
      className={`goal-card relative flex min-h-[230px] shrink-0 snap-center flex-col overflow-hidden rounded-[32px] p-6 sm:w-auto lg:min-h-[260px] ${wide ? 'w-full sm:col-span-2' : 'w-[84%]'}`}
      style={{ '--c': goalColor(goal, categories) } as CSSProperties}
    >
      <button onClick={() => onOpen(goal)} className="absolute inset-0 rounded-[32px]" aria-label={`Open goal ${goal.title}`} />
      <h3 className="pointer-events-none relative max-w-[14ch] font-display text-[32px] leading-[1.02] font-extrabold tracking-tight text-balance lg:text-[36px]">
        {goal.title}
      </h3>
      {meta && <p className="goal-ink-soft pointer-events-none relative mt-2 text-[15px] font-bold">{meta}</p>}
      <div className="pointer-events-none relative mt-auto flex items-end gap-3 pt-6">
        <ProgressCapsule done={done} total={total} />
        <p className="leading-none">
          <span className="font-display text-[34px] font-extrabold tabular-nums">
            {done}/{total}
          </span>
          <span className="goal-ink-soft mt-1 block text-[15px] font-bold">{total === 1 ? 'step' : 'steps'}</span>
        </p>
      </div>
      <button
        onClick={() => onAddStep(goal)}
        aria-label={`Add a step to ${goal.title}`}
        className="absolute right-5 bottom-5 flex size-14 items-center justify-center rounded-full bg-white/90 text-[#141615] shadow-[0_6px_20px_rgb(0_0_0/0.18)] hover:bg-white"
      >
        <Plus width={26} height={26} />
      </button>
    </li>
  );
}

export function GoalsSection({
  goals,
  categories,
  onOpen,
  onNew,
}: {
  goals: Task[];
  categories: Category[];
  onOpen: (goal: Task, addStep?: boolean) => void;
  onNew: () => void;
}) {
  return (
    <section aria-labelledby="goals-heading" className="mt-8">
      <div className="flex items-baseline justify-between">
        <h2 id="goals-heading" className="font-display text-[22px] font-bold">
          Goals
        </h2>
        <button onClick={onNew} className="rounded-full px-3 py-1.5 text-[15px] font-bold text-ink hover:bg-line/60">
          New goal
        </button>
      </div>
      {goals.length === 0 ? (
        <button
          onClick={onNew}
          className="mt-3 flex w-full items-center gap-4 rounded-[28px] border-2 border-dashed border-line p-5 text-left text-ink-soft hover:border-ink-soft"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface text-ink">
            <Plus />
          </span>
          <span className="text-[16px]">Break something big into steps, like “Get the garden ready for spring”.</span>
        </button>
      ) : (
        <ul className="no-scrollbar -mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0">
          {goals.map((g) => (
            <GoalCard key={g.id} wide={goals.length === 1} goal={g} categories={categories} onOpen={(goal) => onOpen(goal)} onAddStep={(goal) => onOpen(goal, true)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

const inputClass = 'w-full rounded-2xl border-2 border-line bg-surface px-4 py-3 text-[17px] outline-none focus:border-ink';

/** Sheet for one goal: its steps, ticked off here. With no goal, it creates one. */
export function GoalSheet({
  goal,
  categories,
  defaults,
  focusAdd,
  onClose,
  onEditDetails,
}: {
  goal: Task | null;
  categories: Category[];
  defaults: TaskInput;
  focusAdd?: boolean;
  onClose: () => void;
  onEditDetails: (goal: Task) => void;
}) {
  const actions = useTaskActions();
  const { celebrate } = useCelebrations();
  const steps = useSteps(goal?.id ?? null);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [draftSteps, setDraftSteps] = useState<string[]>([]);
  const [stepText, setStepText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const stepRef = useRef<HTMLInputElement>(null);
  useEscape(onClose);

  useEffect(() => {
    if (!goal) titleRef.current?.focus();
    else if (focusAdd) stepRef.current?.focus();
  }, [goal, focusAdd]);

  const list = [...(steps.data ?? [])].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
  const done = list.filter((s) => s.completedAt).length;

  async function addStep(e: FormEvent) {
    e.preventDefault();
    const text = stepText.trim();
    if (!text) return;
    setError(null);
    if (!goal) {
      setDraftSteps((d) => [...d, text]);
      setStepText('');
      return;
    }
    try {
      await actions.create.mutateAsync({ title: text, parentId: goal.id });
      setStepText('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function createGoal() {
    if (!title.trim()) return titleRef.current?.focus();
    setError(null);
    try {
      const created = await actions.create.mutateAsync({ ...defaults, title: title.trim(), difficulty: 'epic', categoryId });
      const pending = [...draftSteps, stepText.trim()].filter(Boolean);
      for (const s of pending) await actions.create.mutateAsync({ title: s, parentId: created.id });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggle(step: Task) {
    setError(null);
    haptics.tap();
    try {
      if (step.completedAt) await actions.reopen.mutateAsync(step.id);
      else celebrate((await actions.complete.mutateAsync(step.id)).events);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const color = goal ? goalColor(goal, categories) : (categories.find((c) => c.id === categoryId)?.color ?? '#141615');

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 lg:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={goal ? goal.title : 'New goal'}
        onClick={(e) => e.stopPropagation()}
        className="sheet-in flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[32px] bg-ground lg:max-w-lg lg:rounded-[32px]"
      >
        <header className="goal-card relative px-6 pt-5 pb-6" style={{ '--c': color } as CSSProperties}>
          <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 rounded-full bg-white/20 p-2 text-white hover:bg-white/30">
            <Close />
          </button>
          {goal ? (
            <>
              <p className="goal-ink-soft text-[15px] font-bold">Goal</p>
              <h2 className="mt-1 max-w-[16ch] font-display text-[32px] leading-[1.02] font-extrabold tracking-tight">{goal.title}</h2>
              <p className="mt-4 font-display text-[20px] font-extrabold tabular-nums">
                {done} of {list.length} steps done
              </p>
              <span className="mt-2 block h-2 overflow-hidden rounded-full bg-white/25" aria-hidden>
                <span className="block h-full rounded-full bg-white transition-[width] duration-500" style={{ width: `${list.length ? (done / list.length) * 100 : 0}%` }} />
              </span>
            </>
          ) : (
            <>
              <h2 className="font-display text-[26px] font-extrabold">New goal</h2>
              <label className="mt-3 block">
                <span className="sr-only">Goal</span>
                <input
                  ref={titleRef}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="What do you want to get done?"
                  className="w-full bg-transparent font-display text-[28px] leading-tight font-extrabold text-white outline-none placeholder:text-white/55"
                />
              </label>
            </>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-5 pt-4 pb-4">
          {!goal && categories.length > 0 && (
            <fieldset className="mb-4 min-w-0">
              <legend className="mb-1 text-[14px] font-bold text-ink-soft">Category</legend>
              <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} size="small" />
            </fieldset>
          )}

          <h3 className="text-[14px] font-bold text-ink-soft">Steps</h3>
          <ul className="mt-1">
            {goal
              ? list.map((s) => (
                  <li key={s.id} className="group flex items-center gap-3 border-b border-line py-2.5">
                    <button
                      onClick={() => toggle(s)}
                      aria-label={s.completedAt ? `Undo ${s.title}` : `Complete ${s.title}`}
                      aria-pressed={!!s.completedAt}
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                        s.completedAt ? 'border-transparent bg-line text-ink' : 'border-ink-soft/50 hover:border-ink'
                      }`}
                    >
                      {s.completedAt && <Check width={16} height={16} />}
                    </button>
                    <span className={`min-w-0 flex-1 text-[17px] ${s.completedAt ? 'text-ink-soft line-through' : ''}`}>{s.title}</span>
                    <button
                      onClick={() => actions.remove.mutate(s.id)}
                      aria-label={`Remove step ${s.title}`}
                      className="rounded-full p-1.5 text-ink-soft opacity-60 hover:bg-line/60 hover:opacity-100"
                    >
                      <Close width={16} height={16} />
                    </button>
                  </li>
                ))
              : draftSteps.map((s, i) => (
                  <li key={i} className="flex items-center gap-3 border-b border-line py-2.5">
                    <span className="size-8 shrink-0 rounded-full border-2 border-ink-soft/40" aria-hidden />
                    <span className="flex-1 text-[17px]">{s}</span>
                    <button
                      onClick={() => setDraftSteps((d) => d.filter((_, j) => j !== i))}
                      aria-label={`Remove step ${s}`}
                      className="rounded-full p-1.5 text-ink-soft hover:bg-line/60"
                    >
                      <Close width={16} height={16} />
                    </button>
                  </li>
                ))}
          </ul>
          <form onSubmit={addStep} className="field mt-3 flex items-center gap-2 rounded-full border-2 border-line bg-surface py-1 pr-1 pl-4">
            <label htmlFor="add-step" className="sr-only">
              Add a step
            </label>
            <input
              id="add-step"
              ref={stepRef}
              value={stepText}
              onChange={(e) => setStepText(e.target.value)}
              placeholder={list.length || draftSteps.length ? 'Add another step' : 'Add the first step'}
              autoComplete="off"
              enterKeyHint="enter"
              className="min-w-0 flex-1 bg-transparent py-2 text-[17px] outline-none placeholder:text-ink-soft"
            />
            <button type="submit" disabled={!stepText.trim()} aria-label="Add step" className="flex size-10 items-center justify-center rounded-full bg-moss text-moss-ink disabled:opacity-30">
              <Plus />
            </button>
          </form>
          {goal && <p className="mt-3 text-[14px] text-ink-soft">Each step earns XP. Finishing the last one completes the goal for its bonus.</p>}
          {error && <p className="mt-3 text-[15px] font-bold text-berry">{error}</p>}
        </div>

        <footer className="flex items-center gap-3 border-t border-line px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {goal ? (
            <>
              <button onClick={() => onEditDetails(goal)} className="rounded-full px-4 py-2.5 text-[15px] font-bold hover:bg-line/60">
                Edit details
              </button>
              <button
                onClick={async () => {
                  if (!confirm(`Delete “${goal.title}” and its ${list.length} steps? This can't be undone.`)) return;
                  await actions.remove.mutateAsync(goal.id);
                  onClose();
                }}
                className="rounded-full px-4 py-2.5 text-[15px] font-bold text-berry hover:bg-berry/10"
              >
                Delete goal
              </button>
            </>
          ) : (
            <button onClick={createGoal} className="ml-auto rounded-full bg-moss px-6 py-3 font-display text-[16px] font-bold text-moss-ink">
              Create goal
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
