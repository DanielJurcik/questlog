import { useState, type FormEvent } from 'react';
import { useAccountActions, useHousehold, useMe } from '../api/queries.ts';
import type { Role } from '../api/types.ts';
import { Patch } from '../components/Patch.tsx';
import { Flame } from '../components/icons.tsx';

const roleText: Record<Role, string> = { admin: 'Admin', member: 'Member', child: 'Child' };

export function FamilyScreen() {
  const me = useMe().data;
  const household = useHousehold();
  const { addMember } = useAccountActions();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const active = me?.households.find((h) => h.id === me.activeHouseholdId);
  const members = household.data?.members ?? [];
  const ranked = members.filter((m) => m.rank !== null).sort((a, b) => a.rank! - b.rank!);
  const unranked = members.filter((m) => m.rank === null);

  async function add(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      const member = await addMember.mutateAsync({ email: email.trim(), role });
      setMessage({ ok: true, text: `${member.name} joined ${active?.name}.` });
      setEmail('');
    } catch (err) {
      const text = (err as Error).message === 'No user with that email'
        ? 'Nobody has signed up with that email yet. Ask them to create an account first, then add them here.'
        : (err as Error).message;
      setMessage({ ok: false, text });
    }
  }

  const row = (m: (typeof members)[number]) => (
    <li key={m.userId} className="flex items-center gap-4 py-4">
      <span className="w-6 text-center font-display text-[20px] font-extrabold text-ink-soft tabular-nums">{m.rank ?? ''}</span>
      <Patch level={m.level} size={44} />
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-bold">
          {m.name}
          {m.userId === me?.user.id && <span className="font-normal text-ink-soft"> (you)</span>}
        </p>
        <p className="text-[14px] text-ink-soft">
          {roleText[m.role]}
          {m.helpedOthers > 0 && `, helped with ${m.helpedOthers} ${m.helpedOthers === 1 ? 'task' : 'tasks'} this week`}
        </p>
        {m.skills.length > 0 && (
          <p className="text-[14px] text-ink-soft">
            {[...m.skills]
              .sort((a, b) => b.xp - a.xp)
              .slice(0, 2)
              .map((s) => `${s.name} ${s.level} (${s.title})`)
              .join(', ')}
          </p>
        )}
      </div>
      <div className="text-right">
        <p className="font-display text-[18px] font-extrabold tabular-nums">{m.weekXp} XP</p>
        {m.streak > 0 && (
          <p className="flex items-center justify-end gap-1 text-[14px] font-bold text-berry">
            <Flame width={16} height={16} />
            {m.streak}
          </p>
        )}
      </div>
    </li>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">{active?.name ?? 'Household'}</h1>
      <p className="mt-2 text-[15px] text-ink-soft">This week's XP. The board resets every Monday.</p>

      {household.isLoading ? (
        <p className="mt-8 text-ink-soft">Loading…</p>
      ) : (
        <>
          <ul className="mt-4 divide-y-2 divide-line/70">{ranked.map(row)}</ul>
          {unranked.length > 0 && (
            <>
              <h2 className="mt-8 font-display text-[18px] font-bold text-ink-soft">Not on the leaderboard</h2>
              <ul className="divide-y-2 divide-line/70">{unranked.map(row)}</ul>
            </>
          )}
          {members.length === 1 && (
            <p className="mt-6 max-w-md text-[17px] text-ink-soft">It's just you for now. Add family or housemates to share lists and chores.</p>
          )}
        </>
      )}

      {active?.role === 'admin' && (
        <form onSubmit={add} className="mt-10 rounded-3xl bg-surface p-5">
          <h2 className="font-display text-[20px] font-bold">Add someone to {active.name}</h2>
          <p className="mt-1 text-[15px] text-ink-soft">They need a QuestLog account on this server first.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="their@email.com"
              aria-label="Their email"
              className="min-w-56 flex-1 rounded-xl border-2 border-line bg-ground px-3 py-2.5 text-[17px] outline-none focus:border-moss"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              aria-label="Role"
              className="rounded-xl border-2 border-line bg-ground px-3 py-2.5 text-[17px]"
            >
              <option value="member">Member</option>
              <option value="child">Child</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="rounded-xl bg-moss px-5 py-2.5 font-display font-bold text-moss-ink">
              Add to household
            </button>
          </div>
          <p className="mt-3 text-[14px] text-ink-soft">Children can complete tasks and redeem rewards, but can't delete tasks or approve rewards.</p>
          {message && <p className={`mt-3 text-[15px] font-bold ${message.ok ? 'text-moss' : 'text-berry'}`}>{message.text}</p>}
        </form>
      )}
    </div>
  );
}
