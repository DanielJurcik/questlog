import { useProfile } from '../api/queries.ts';
import { useCelebrations } from './Celebrations.tsx';
import { Coin, Flame } from './icons.tsx';
import { Patch } from './Patch.tsx';

/** Level patch + XP bar + streak + coins. Hidden entirely in focus mode. */
export function Hud({ layout }: { layout: 'bar' | 'rail' }) {
  const profile = useProfile().data;
  const { xpBurst } = useCelebrations();
  if (!profile || !profile.settings.enabled) return null;

  const progress = profile.xpIntoLevel / profile.xpForNextLevel;
  const stats = (
    <div className="flex items-center gap-3 text-[15px] font-bold">
      <span className="flex items-center gap-1 text-berry" title={`Longest streak: ${profile.streak.longest} days`}>
        <Flame />
        <span className="tabular-nums">{profile.streak.current}</span>
        <span className="sr-only">day streak</span>
        {profile.streak.freezes > 0 && (
          <span className="ml-0.5 rounded-full border border-line px-1.5 text-[12px] font-bold text-ink-soft" title="Each freeze covers one missed day">
            {profile.streak.freezes} {profile.streak.freezes === 1 ? 'freeze' : 'freezes'}
          </span>
        )}
      </span>
      <span className="flex items-center gap-1 text-ink">
        <Coin />
        <span className="tabular-nums">{profile.coins}</span>
        <span className="sr-only">coins</span>
      </span>
    </div>
  );

  return (
    <a href="#/quests" className={`relative flex items-center gap-3 ${layout === 'rail' ? 'rounded-2xl bg-surface p-3' : ''}`}>
      <span className="relative shrink-0">
        <Patch level={profile.level} progress={progress} size={layout === 'rail' ? 60 : 46} />
        {xpBurst && (
          <span
            key={xpBurst.key}
            className="xp-burst absolute -top-2 left-1/2 rounded-full bg-marigold px-2 py-0.5 font-display text-[13px] font-extrabold whitespace-nowrap text-marigold-ink"
          >
            +{xpBurst.amount} XP
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-display text-[17px] font-bold">Level {profile.level}</span>
          {layout === 'bar' && stats}
        </span>
        <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-line" aria-hidden>
          <span
            className="block h-full rounded-full bg-marigold transition-[width] duration-700"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </span>
        <span className="mt-1 block text-[13px] text-ink-soft tabular-nums">
          {profile.xpIntoLevel} of {profile.xpForNextLevel} XP to level {profile.level + 1}
        </span>
        {layout === 'rail' && <span className="mt-2 block">{stats}</span>}
      </span>
    </a>
  );
}
