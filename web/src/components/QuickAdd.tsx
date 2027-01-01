import { forwardRef, useState, type FormEvent } from 'react';
import type { Category, Difficulty, Member, TaskInput } from '../api/types.ts';
import { formatDue } from '../lib/dates.ts';
import { parseQuickAdd } from '../lib/quickAdd.ts';
import { DifficultyPicker } from './DifficultyPicker.tsx';
import { CategoryDot } from './CategoryDot.tsx';
import { Plus } from './icons.tsx';

export const QuickAdd = forwardRef<
  HTMLInputElement,
  {
    members: Member[];
    categories: Category[];
    onAdd: (input: TaskInput) => Promise<unknown>;
    defaults: TaskInput;
    placeholder?: string;
  }
>(function QuickAdd({ members, categories, onAdd, defaults, placeholder = 'Add a task' }, ref) {
  const [text, setText] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [categoryId, setCategoryId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const parsed = text.trim() ? parseQuickAdd(text) : null;
  const assignee = parsed?.assigneeName
    ? members.find((m) => m.name.toLowerCase().startsWith(parsed.assigneeName!.toLowerCase()))
    : undefined;
  const typedCategory = parsed?.categoryName
    ? categories.find((c) => c.name.toLowerCase().startsWith(parsed.categoryName!.toLowerCase()))
    : undefined;
  // Typed shortcuts (~hard, +Cooking) win over the pickers.
  const effectiveDifficulty = parsed?.difficulty ?? difficulty;
  const effectiveCategory = typedCategory ?? categories.find((c) => c.id === categoryId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!parsed?.title) return;
    setError(null);
    try {
      await onAdd({
        ...defaults,
        title: parsed.title,
        tags: parsed.tags,
        difficulty: effectiveDifficulty,
        ...(effectiveCategory && { categoryId: effectiveCategory.id }),
        ...(parsed.priority && { priority: parsed.priority }),
        ...(parsed.dueAt && { dueAt: parsed.dueAt.toISOString() }),
        ...(assignee && { assigneeId: assignee.userId }),
      });
      setText('');
      setDifficulty('easy');
      setCategoryId('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const hints = parsed
    ? [
        parsed.dueAt && formatDue(parsed.dueAt.toISOString()),
        parsed.priority && `${parsed.priority} priority`,
        ...parsed.tags.map((t) => `#${t}`),
        parsed.assigneeName && (assignee ? `for ${assignee.name}` : `no member called "${parsed.assigneeName}"`),
        parsed.categoryName && !typedCategory && `no category called "${parsed.categoryName}"`,
      ].filter(Boolean)
    : [];

  return (
    <form onSubmit={submit}>
      <div className="flex items-center gap-2 rounded-2xl border-2 border-line bg-surface pr-1.5 pl-4 focus-within:border-moss">
        <label htmlFor="quick-add" className="sr-only">
          Add a task
        </label>
        <input
          id="quick-add"
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="done"
          className="min-w-0 flex-1 bg-transparent py-3 text-[17px] outline-none placeholder:text-ink-soft"
        />
        <button
          type="submit"
          disabled={!parsed?.title}
          aria-label="Add task"
          className="flex size-10 items-center justify-center rounded-xl bg-moss text-moss-ink disabled:opacity-40"
        >
          <Plus />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <DifficultyPicker value={effectiveDifficulty} onChange={setDifficulty} size="small" showXp />
        {categories.length > 0 && (
          <label className="flex items-center gap-1.5 rounded-xl border-2 border-line bg-surface py-1 pr-1 pl-2.5 focus-within:border-moss">
            <CategoryDot color={effectiveCategory?.color ?? null} />
            <span className="sr-only">Category</span>
            <select
              value={effectiveCategory?.id ?? ''}
              onChange={(e) => setCategoryId(e.target.value)}
              className="max-w-40 bg-transparent py-0.5 text-[14px] font-bold outline-none"
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {hints.length > 0 && <p className="mt-2 px-1 text-[14px] text-ink-soft">{hints.join(', ')}</p>}
      {!parsed && !error && (
        <p className="mt-2 px-1 text-[14px] text-ink-soft">Try “Water plants tomorrow 6pm #home !high ~hard +Garden”</p>
      )}
      {error && <p className="mt-2 px-1 text-[14px] font-bold text-berry">{error}</p>}
    </form>
  );
});
