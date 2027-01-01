import { useProfile } from '../api/queries.ts';
import type { Quest } from '../api/types.ts';
import { Patch } from '../components/Patch.tsx';
import { Flame } from '../components/icons.tsx';
import { SkillsSection } from '../components/SkillsSection.tsx';

function QuestRow({ quest }: { quest: Quest }) {
  const done = quest.completedAt !== null;
  const pct = Math.min(quest.progress / quest.target, 1) * 100;
  return (
    <li className="py-4">
      <div className="flex items-baseline justify-between gap-4">
        <p className={`text-[17px] ${done ? 'text-ink-soft line-through decoration-moss/60' : ''}`}>{quest.title}</p>
        <p className="shrink-0 text-[14px] font-bold text-ink-soft tabular-nums">
          {done ? `+${quest.xp} XP earned` : `${quest.progress} of ${quest.target}, +${quest.xp} XP`}
        </p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={quest.target} aria-valuenow={quest.progress} aria-label={quest.title}>
        <div className={`h-full rounded-full transition-[width] duration-700 ${done ? 'bg-moss' : 'bg-marigold'}`} style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}

export function QuestsScreen() {
  const { data: profile, isLoading, error } = useProfile();
  if (isLoading) return <p className="text-ink-soft">Loading quests…</p>;
  if (error || !profile) return <p className="font-bold text-berry">Couldn't load your progress: {error?.message}</p>;

  if (!profile.settings.enabled) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-[34px] font-extrabold tracking-tight">Quests</h1>
        <p className="mt-4 max-w-md text-[17px] text-ink-soft">
          Focus mode is on, so quests, XP and badges are hidden. Your progress still counts in the background. Turn focus mode off in Settings to see it.
        </p>
      </div>
    );
  }

  const daily = profile.quests.filter((q) => q.period === 'day');
  const weekly = profile.quests.filter((q) => q.period === 'week');
  const earned = profile.achievements.filter((a) => a.unlockedAt).length;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">Quests</h1>

      <section className="mt-6 flex items-center gap-5 rounded-3xl bg-surface p-5">
        <Patch level={profile.level} progress={profile.xpIntoLevel / profile.xpForNextLevel} size={96} />
        <div>
          <p className="font-display text-[24px] font-extrabold">Level {profile.level}</p>
          <p className="text-[15px] text-ink-soft tabular-nums">
            {profile.xp} XP total, {profile.xpForNextLevel - profile.xpIntoLevel} to the next level
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-[15px] font-bold text-berry">
            <Flame />
            {profile.streak.current === 0
              ? 'Finish a task today to start a streak'
              : `${profile.streak.current}-day streak (best ${profile.streak.longest})`}
          </p>
        </div>
      </section>

      <SkillsSection skills={profile.skills} />

      <section className="mt-8">
        <h2 className="font-display text-[22px] font-bold">Today</h2>
        <ul className="divide-y-2 divide-line/70">{daily.map((q) => <QuestRow key={q.id} quest={q} />)}</ul>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-[22px] font-bold">This week</h2>
        <ul className="divide-y-2 divide-line/70">{weekly.map((q) => <QuestRow key={q.id} quest={q} />)}</ul>
      </section>

      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[22px] font-bold">Badges</h2>
          <p className="text-[15px] text-ink-soft tabular-nums">
            {earned} of {profile.achievements.length} earned
          </p>
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
          {profile.achievements.map((a) => (
            <li key={a.id} className="flex flex-col items-center text-center">
              <Patch level={a.unlockedAt ? '✓' : `${a.progress}/${a.target}`} muted={!a.unlockedAt} size={72} />
              <p className={`mt-2 font-display text-[16px] font-bold ${a.unlockedAt ? '' : 'text-ink-soft'}`}>{a.name}</p>
              <p className="mt-0.5 text-[14px] text-ink-soft">{a.description}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
