import { useState } from 'react';
import type { HistoryEntry } from '../api/types.ts';
import { useHistory, useMe, useTaskActions } from '../api/queries.ts';
import { Check } from './icons.tsx';

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return dayFmt.format(d);
}

/** Everything the household completed, newest first, grouped by day. Each entry can be undone. */
export function History({ query, isAdmin }: { query: string; isAdmin: boolean }) {
  const history = useHistory();
  const me = useMe().data;
  const { reopen } = useTaskActions();
  const [error, setError] = useState<string | null>(null);
  const [undone, setUndone] = useState<string | null>(null);

  if (history.isLoading) return <p className="mt-10 text-ink-soft">Loading history…</p>;
  if (history.isError) return <p className="mt-10 font-bold text-berry">Couldn't load history: {history.error.message}</p>;

  const q = query.trim().toLowerCase();
  const entries = (history.data ?? []).filter((e) => !q || e.title.toLowerCase().includes(q));
  if (entries.length === 0) {
    return <p className="mt-10 max-w-sm text-[17px] text-ink-soft">{q ? `Nothing completed matches “${query}”.` : 'Completed tasks show up here, and you can undo any of them.'}</p>;
  }

  const groups: [string, HistoryEntry[]][] = [];
  for (const e of entries) {
    const label = dayLabel(e.completedAt!);
    const last = groups.at(-1);
    if (last && last[0] === label) last[1].push(e);
    else groups.push([label, [e]]);
  }

  async function undo(e: HistoryEntry) {
    setError(null);
    try {
      await reopen.mutateAsync(e.id);
      setUndone(e.xp ? `Reopened “${e.title}”. ${e.xp} XP taken back.` : `Reopened “${e.title}”.`);
      setTimeout(() => setUndone(null), 4000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="mt-4">
      {undone && (
        <p role="status" className="mb-2 rounded-2xl bg-surface px-4 py-3 text-[15px] font-bold">
          {undone}
        </p>
      )}
      {error && <p className="mb-2 text-[15px] font-bold text-berry">{error}</p>}
      {groups.map(([label, items]) => (
        <section key={label} className="mt-5 first:mt-2">
          <h2 className="text-[14px] font-bold text-ink-soft">
            {label} <span className="font-normal">({items.length})</span>
          </h2>
          <ul className="mt-1">
            {items.map((e) => {
              const canUndo = isAdmin || e.completedBy === me?.user.id;
              return (
                <li key={e.id} className="flex items-center gap-3 border-b border-line py-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-line text-ink" aria-hidden>
                    <Check width={16} height={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] leading-snug">{e.title}</span>
                    <span className="mt-0.5 block text-[14px] text-ink-soft">
                      {[e.parentTitle && `Step of ${e.parentTitle}`, e.completedByName, timeFmt.format(new Date(e.completedAt!))].filter(Boolean).join(', ')}
                      {e.xp > 0 && <span className="ml-2 rounded-full bg-marigold/25 px-1.5 font-bold text-ink">+{e.xp} XP</span>}
                    </span>
                  </span>
                  {canUndo && (
                    <button
                      onClick={() => undo(e)}
                      disabled={reopen.isPending}
                      className="shrink-0 rounded-full border-2 border-line px-3.5 py-1.5 text-[14px] font-bold hover:border-ink disabled:opacity-50"
                    >
                      Undo
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
