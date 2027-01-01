import { useState, type FormEvent } from 'react';
import { useMe, useMembers, useProfile, useRedemptions, useRewardActions, useRewards } from '../api/queries.ts';
import { Coin } from '../components/icons.tsx';

const statusText = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Declined, coins returned' };

export function RewardsScreen() {
  const me = useMe().data;
  const profile = useProfile().data;
  const rewards = useRewards();
  const redemptions = useRedemptions().data ?? [];
  const members = useMembers().data ?? [];
  const actions = useRewardActions();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({ title: '', cost: '50', requiresApproval: true });

  const role = me?.households.find((h) => h.id === me.activeHouseholdId)?.role;
  const isAdmin = role === 'admin';
  const coins = profile?.coins ?? 0;
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name ?? 'Someone';
  const pending = redemptions.filter((r) => r.status === 'pending');

  const run = (p: Promise<unknown>) => p.catch((e: Error) => setError(e.message));

  async function addReward(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const cost = Number(draft.cost);
    if (!draft.title.trim() || !Number.isInteger(cost) || cost < 1) return setError('Give the reward a name and a whole-number price.');
    await run(actions.create.mutateAsync({ title: draft.title.trim(), cost, requiresApproval: draft.requiresApproval }));
    setDraft((d) => ({ ...d, title: '' }));
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-end justify-between gap-4">
        <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">Rewards</h1>
        <p className="flex items-center gap-1.5 font-display text-[22px] font-extrabold tabular-nums">
          <Coin width={26} height={26} />
          {coins}
          <span className="sr-only">coins</span>
        </p>
      </div>
      <p className="mt-2 max-w-md text-[15px] text-ink-soft">Every task you finish earns coins. Spend them here on rewards your household agreed on.</p>

      {error && <p className="mt-4 font-bold text-berry">{error}</p>}

      {isAdmin && pending.length > 0 && (
        <section className="mt-8 rounded-3xl border-2 border-marigold p-5">
          <h2 className="font-display text-[20px] font-bold">Waiting for your approval</h2>
          <ul className="mt-2 divide-y-2 divide-line/70">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <p className="flex-1 text-[17px]">
                  <span className="font-bold">{nameOf(r.userId)}</span> wants {r.title} ({r.cost} coins)
                </p>
                <button onClick={() => run(actions.decide.mutateAsync({ id: r.id, decision: 'reject' }))} className="rounded-xl px-3 py-2 font-bold text-ink-soft hover:bg-line/60">
                  Decline
                </button>
                <button onClick={() => run(actions.decide.mutateAsync({ id: r.id, decision: 'approve' }))} className="rounded-xl bg-moss px-4 py-2 font-bold text-moss-ink">
                  Approve
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        {rewards.isLoading ? (
          <p className="text-ink-soft">Loading rewards…</p>
        ) : (rewards.data ?? []).length === 0 ? (
          <p className="text-[17px] text-ink-soft">
            {isAdmin ? 'No rewards yet. Add the first one below, like “30 minutes of gaming”.' : 'No rewards yet. Ask a household admin to add some.'}
          </p>
        ) : (
          <ul className="divide-y-2 divide-line/70">
            {rewards.data!.map((r) => {
              const short = r.cost - coins;
              return (
                <li key={r.id} className="flex items-center gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-bold">{r.title}</p>
                    <p className="flex items-center gap-1 text-[14px] text-ink-soft">
                      <Coin width={16} height={16} /> {r.cost}
                      {r.requiresApproval && <span className="ml-2">Needs approval</span>}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => confirm(`Remove “${r.title}” from the shop?`) && run(actions.archive.mutateAsync(r.id))}
                      className="text-[14px] font-bold text-ink-soft hover:text-berry"
                    >
                      Remove
                    </button>
                  )}
                  <button
                    disabled={short > 0}
                    onClick={() => confirm(`Spend ${r.cost} coins on “${r.title}”?`) && run(actions.redeem.mutateAsync(r.id))}
                    className="rounded-xl bg-marigold px-4 py-2 font-display font-bold text-marigold-ink disabled:bg-line disabled:text-ink-soft"
                  >
                    {short > 0 ? `${short} more` : 'Redeem'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {isAdmin && (
        <form onSubmit={addReward} className="mt-8 rounded-3xl bg-surface p-5">
          <h2 className="font-display text-[20px] font-bold">Add a reward</h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="30 minutes of gaming"
              aria-label="Reward name"
              className="min-w-48 flex-1 rounded-xl border-2 border-line bg-ground px-3 py-2.5 text-[17px] outline-none focus:border-moss"
            />
            <label className="field flex items-center gap-2 rounded-xl border-2 border-line bg-ground px-3 focus-within:border-moss">
              <Coin width={18} height={18} />
              <span className="sr-only">Price in coins</span>
              <input
                value={draft.cost}
                onChange={(e) => setDraft({ ...draft, cost: e.target.value })}
                inputMode="numeric"
                className="w-16 bg-transparent py-2.5 text-[17px] outline-none"
              />
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-[15px]">
            <input
              type="checkbox"
              checked={draft.requiresApproval}
              onChange={(e) => setDraft({ ...draft, requiresApproval: e.target.checked })}
              className="size-5 accent-[var(--moss)]"
            />
            An admin approves each redemption
          </label>
          <button type="submit" className="mt-4 rounded-xl bg-moss px-5 py-2.5 font-display font-bold text-moss-ink">
            Add reward
          </button>
        </form>
      )}

      {redemptions.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-[20px] font-bold">History</h2>
          <ul className="mt-2 divide-y-2 divide-line/70">
            {redemptions.map((r) => (
              <li key={r.id} className="flex justify-between gap-4 py-3 text-[15px]">
                <span>
                  {nameOf(r.userId)}: {r.title}
                </span>
                <span className={r.status === 'pending' ? 'font-bold' : 'text-ink-soft'}>{statusText[r.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
