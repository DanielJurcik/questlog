import { useState } from 'react';
import { useDataActions } from '../api/queries.ts';

const PHRASE = 'delete everything';

/** Admin tools: fill the household with example data, or wipe it to start over. */
export function DataSettings() {
  const { addSample, deleteAll } = useDataActions();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="mt-10">
      <h2 className="font-display text-[22px] font-bold">Household data</h2>

      <div className="mt-3 flex items-start gap-4 rounded-[24px] bg-surface p-5">
        <div className="flex-1">
          <p className="text-[17px] font-bold">Sample data</p>
          <p className="text-[15px] text-ink-soft">Adds example categories, tasks, three goals with steps, and rewards, so you can try things out. Your own data stays.</p>
        </div>
        <button
          onClick={async () => {
            setError(null);
            try {
              const { tasks } = await addSample.mutateAsync();
              setMessage(`Added ${tasks} sample tasks and steps.`);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
          disabled={addSample.isPending}
          className="shrink-0 rounded-full bg-moss px-4 py-2.5 text-[15px] font-bold text-moss-ink disabled:opacity-50"
        >
          {addSample.isPending ? 'Adding…' : 'Add sample data'}
        </button>
      </div>

      <div className="mt-3 rounded-[24px] border-2 border-berry/40 p-5">
        <div className="flex items-start gap-4">
          <div className="flex-1">
            <p className="text-[17px] font-bold">Remove all data</p>
            <p className="text-[15px] text-ink-soft">
              Deletes every task, goal, list, category and reward, and resets everyone’s XP, coins, streaks, quests and badges. Accounts,
              members and Home Assistant tokens stay. This can’t be undone.
            </p>
          </div>
          {!confirming && (
            <button onClick={() => setConfirming(true)} className="shrink-0 rounded-full border-2 border-berry px-4 py-2 text-[15px] font-bold text-berry">
              Remove all data
            </button>
          )}
        </div>
        {confirming && (
          <form
            className="mt-4 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (typed.trim().toLowerCase() !== PHRASE) return;
              setError(null);
              try {
                await deleteAll.mutateAsync();
                setConfirming(false);
                setTyped('');
                setMessage('All data removed. You’re starting fresh.');
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          >
            <label className="block">
              <span className="mb-1.5 block text-[15px]">
                Type <strong>{PHRASE}</strong> to confirm
              </span>
              <input
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                className="w-full rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-[17px] outline-none focus:border-berry"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={typed.trim().toLowerCase() !== PHRASE || deleteAll.isPending}
                className="rounded-full bg-berry px-5 py-2.5 text-[15px] font-bold text-white disabled:opacity-40"
              >
                {deleteAll.isPending ? 'Removing…' : 'Remove everything'}
              </button>
              <button type="button" onClick={() => (setConfirming(false), setTyped(''))} className="rounded-full px-4 py-2.5 text-[15px] font-bold hover:bg-line/60">
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
      {message && (
        <p role="status" className="mt-3 text-[15px] font-bold">
          {message}
        </p>
      )}
      {error && <p className="mt-3 text-[15px] font-bold text-berry">{error}</p>}
    </section>
  );
}
