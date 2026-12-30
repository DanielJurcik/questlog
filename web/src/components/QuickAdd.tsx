import { forwardRef, useState, type FormEvent } from 'react';
import type { Member, TaskInput } from '../api/types.ts';
import { formatDue } from '../lib/dates.ts';
import { parseQuickAdd } from '../lib/quickAdd.ts';
import { Plus } from './icons.tsx';

export const QuickAdd = forwardRef<
  HTMLInputElement,
  { members: Member[]; onAdd: (input: TaskInput) => Promise<unknown>; defaults: TaskInput; placeholder?: string }
>(function QuickAdd({ members, onAdd, defaults, placeholder = 'Add a task' }, ref) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const parsed = text.trim() ? parseQuickAdd(text) : null;
  const assignee = parsed?.assigneeName
    ? members.find((m) => m.name.toLowerCase().startsWith(parsed.assigneeName!.toLowerCase()))
    : undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!parsed?.title) return;
    setError(null);
    try {
      await onAdd({
        ...defaults,
        title: parsed.title,
        tags: parsed.tags,
        ...(parsed.priority && { priority: parsed.priority }),
        ...(parsed.effort && { effort: parsed.effort }),
        ...(parsed.dueAt && { dueAt: parsed.dueAt.toISOString() }),
        ...(assignee && { assigneeId: assignee.userId }),
      });
      setText('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const hints = parsed
    ? [
        parsed.dueAt && formatDue(parsed.dueAt.toISOString()),
        parsed.priority && `${parsed.priority} priority`,
        parsed.effort && `size ${parsed.effort}`,
        ...parsed.tags.map((t) => `#${t}`),
        parsed.assigneeName && (assignee ? `for ${assignee.name}` : `no member called "${parsed.assigneeName}"`),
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
      {hints.length > 0 && <p className="mt-2 px-1 text-[14px] text-ink-soft">{hints.join(', ')}</p>}
      {!parsed && !error && (
        <p className="mt-2 px-1 text-[14px] text-ink-soft">
          Try “Water plants tomorrow 6pm #home !high ~M”
        </p>
      )}
      {error && <p className="mt-2 px-1 text-[14px] font-bold text-berry">{error}</p>}
    </form>
  );
});
