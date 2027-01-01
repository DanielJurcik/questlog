import { forwardRef, useState, type FormEvent } from 'react';
import type { Category, Difficulty, Member, Priority, TaskInput } from '../api/types.ts';
import { formatDue } from '../lib/dates.ts';
import { parseQuickAdd } from '../lib/quickAdd.ts';
import { DifficultyPicker } from './DifficultyPicker.tsx';
import { CategoryPicker } from './CategoryDot.tsx';
import { PriorityPicker } from './Priority.tsx';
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
  const [priority, setPriority] = useState<Priority>('medium');
  const [error, setError] = useState<string | null>(null);

  const parsed = text.trim() ? parseQuickAdd(text) : null;
  const assignee = parsed?.assigneeName
    ? members.find((m) => m.name.toLowerCase().startsWith(parsed.assigneeName!.toLowerCase()))
    : undefined;
  const typedCategory = parsed?.categoryName
    ? categories.find((c) => c.name.toLowerCase().startsWith(parsed.categoryName!.toLowerCase()))
    : undefined;
  // Typed shortcuts (~hard, +Cooking, !high) win over the pickers.
  const effectiveDifficulty = parsed?.difficulty ?? difficulty;
  const effectivePriority = parsed?.priority ?? priority;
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
        priority: effectivePriority,
        ...(parsed.dueAt && { dueAt: parsed.dueAt.toISOString() }),
        ...(assignee && { assigneeId: assignee.userId }),
      });
      setText('');
      setDifficulty('easy');
      setPriority('medium');
      setCategoryId('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const hints = parsed
    ? [
        parsed.dueAt && formatDue(parsed.dueAt.toISOString()),
        ...parsed.tags.map((t) => `#${t}`),
        parsed.assigneeName && (assignee ? `for ${assignee.name}` : `no member called "${parsed.assigneeName}"`),
        parsed.categoryName && !typedCategory && `no category called "${parsed.categoryName}"`,
      ].filter(Boolean)
    : [];

  return (
    <form onSubmit={submit}>
      <div className="field flex items-center gap-2 rounded-full border-2 border-line bg-surface py-1 pr-1 pl-5 focus-within:border-ink">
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
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[17px] outline-none placeholder:text-ink-soft"
        />
        <button
          type="submit"
          disabled={!parsed?.title}
          aria-label="Add task"
          className="flex size-10 items-center justify-center rounded-full bg-moss text-moss-ink disabled:opacity-40"
        >
          <Plus />
        </button>
      </div>

      {/* Options appear once you start typing, so the empty screen stays calm. */}
      {text && (
        <>
          <div className="mt-2">
            <DifficultyPicker value={effectiveDifficulty} onChange={setDifficulty} size="small" showXp />
          </div>
          <div className="mt-2">
            <PriorityPicker value={effectivePriority} onChange={setPriority} size="small" />
          </div>
          {categories.length > 0 && (
            <div className="mt-1">
              <CategoryPicker
                categories={categories}
                value={effectiveCategory?.id ?? null}
                onChange={(id) => setCategoryId(id ?? '')}
                size="small"
              />
            </div>
          )}

          {hints.length > 0 ? (
            <p className="mt-2 px-1 text-[14px] text-ink-soft">{hints.join(', ')}</p>
          ) : (
            <p className="mt-2 px-1 text-[14px] text-ink-soft">Shortcuts: “tomorrow 6pm #home !high ~hard +Garden”</p>
          )}
        </>
      )}
      {error && <p className="mt-2 px-1 text-[14px] font-bold text-berry">{error}</p>}
    </form>
  );
});
