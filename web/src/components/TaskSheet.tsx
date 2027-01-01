import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Category, List, Member, Priority, Task } from '../api/types.ts';
import { DifficultyPicker } from './DifficultyPicker.tsx';
import { CategoryPicker } from './CategoryDot.tsx';
import { useTaskActions } from '../api/queries.ts';
import { fromLocalInput, toLocalInput } from '../lib/dates.ts';
import { Close } from './icons.tsx';

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] font-bold text-ink-soft">{label}</legend>
      <div className="flex rounded-full border-2 border-line p-0.5">
        {options.map(([v, text]) => (
          <button
            type="button"
            key={v}
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`flex-1 rounded-full py-2 text-[15px] font-bold ${value === v ? 'bg-moss text-moss-ink' : 'text-ink-soft'}`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">{label}</span>
    {children}
  </label>
);

const inputClass = 'w-full rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-[17px] outline-none focus:border-moss';

export function TaskSheet({
  task,
  lists,
  members,
  categories,
  onClose,
  onAddSteps,
}: {
  /** Open the goal view to break this task into steps. */
  onAddSteps?: (task: Task) => void;
  task: Task;
  lists: List[];
  members: Member[];
  categories: Category[];
  onClose: () => void;
}) {
  const actions = useTaskActions();
  const [draft, setDraft] = useState({
    title: task.title,
    notes: task.notes,
    due: toLocalInput(task.dueAt),
    priority: task.priority,
    difficulty: task.difficulty,
    categoryId: task.categoryId ?? '',
    tags: task.tags.join(', '),
    listId: task.listId,
    assigneeId: task.assigneeId ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((d) => ({ ...d, [key]: value }));

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await actions.update.mutateAsync({
        id: task.id,
        title: draft.title.trim() || task.title,
        notes: draft.notes,
        dueAt: fromLocalInput(draft.due),
        priority: draft.priority,
        difficulty: draft.difficulty,
        categoryId: draft.categoryId || null,
        tags: draft.tags.split(',').map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean),
        listId: draft.listId,
        assigneeId: draft.assigneeId || null,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove() {
    if (!confirm(`Delete “${task.title}”? This can't be undone.`)) return;
    try {
      await actions.remove.mutateAsync(task.id);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 lg:items-stretch lg:justify-end" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        className="sheet-in flex max-h-[92dvh] w-full flex-col rounded-t-[32px] bg-ground lg:max-h-none lg:max-w-md lg:rounded-none lg:border-l lg:border-line"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="font-display text-[20px] font-bold">{task.subtasks.total > 0 ? 'Goal details' : task.parentId ? 'Step details' : 'Task details'}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-ink-soft hover:bg-line/50">
            <Close />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-4">
          <Field label="Title">
            <input ref={titleRef} value={draft.title} onChange={(e) => set('title', e.target.value)} className={inputClass} />
          </Field>
          <Field label="Due">
            <input type="datetime-local" value={draft.due} onChange={(e) => set('due', e.target.value)} className={inputClass} />
          </Field>
          <Segmented<Priority>
            label="Priority"
            value={draft.priority}
            options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]}
            onChange={(v) => set('priority', v)}
          />
          <fieldset>
            <legend className="mb-1.5 text-[14px] font-bold text-ink-soft">Difficulty (harder earns more XP)</legend>
            <DifficultyPicker value={draft.difficulty} onChange={(v) => set('difficulty', v)} showXp />
          </fieldset>
          {categories.length > 0 && (
            <fieldset className="min-w-0">
              <legend className="mb-1 text-[14px] font-bold text-ink-soft">Category (its skill gets this task's XP too)</legend>
              <CategoryPicker categories={categories} value={draft.categoryId || null} onChange={(id) => set('categoryId', id ?? '')} />
            </fieldset>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="List">
              <select value={draft.listId} onChange={(e) => set('listId', e.target.value)} className={inputClass}>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Assigned to">
              <select value={draft.assigneeId} onChange={(e) => set('assigneeId', e.target.value)} className={inputClass}>
                <option value="">Nobody</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Tags, separated by commas">
            <input value={draft.tags} onChange={(e) => set('tags', e.target.value)} placeholder="chores, home" className={inputClass} />
          </Field>
          {onAddSteps && !task.parentId && task.subtasks.total === 0 && (
            <button type="button" onClick={() => onAddSteps(task)} className="w-full rounded-2xl border-2 border-dashed border-line px-4 py-3 text-left text-[15px] font-bold hover:border-ink-soft">
              Break into steps
              <span className="block font-normal text-ink-soft">It becomes a goal card, and each step earns XP.</span>
            </button>
          )}
          <Field label="Notes">
            <textarea value={draft.notes} onChange={(e) => set('notes', e.target.value)} rows={4} className={inputClass} />
          </Field>
          {error && <p className="text-[15px] font-bold text-berry">{error}</p>}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={remove} className="rounded-full px-4 py-2.5 text-[15px] font-bold text-berry hover:bg-berry/10">
            Delete task
          </button>
          <button type="submit" className="ml-auto rounded-full bg-moss px-5 py-2.5 font-display text-[16px] font-bold text-moss-ink">
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}
