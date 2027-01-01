import type { Skill } from '../api/types.ts';
import { CategoryDot } from './CategoryDot.tsx';

/** Per-category skill levels. Completed tasks in a category feed its skill with the same XP. */
export function SkillsSection({ skills }: { skills: Skill[] }) {
  return (
    <section className="mt-8">
      <h2 className="font-display text-[22px] font-bold">Skills</h2>
      {skills.length === 0 ? (
        <p className="mt-2 max-w-md text-[17px] text-ink-soft">
          Skills come from task categories. Create categories like Cooking or Fitness in{' '}
          <a href="#/settings" className="font-bold text-moss underline">
            Settings
          </a>
          , then pick one when you add a task.
        </p>
      ) : (
        <ul className="divide-y-2 divide-line/70">
          {skills.map((s) => {
            const pct = Math.min(s.xpIntoLevel / (s.xpForNextLevel || 1), 1) * 100;
            return (
              <li key={s.categoryId} className="py-4">
                <div className="flex items-baseline justify-between gap-4">
                  <p className="flex items-center gap-2 text-[17px] font-bold">
                    <CategoryDot color={s.color} />
                    {s.name}
                  </p>
                  <p className="shrink-0 text-[15px]">
                    <span className="font-display font-extrabold">Level {s.level}</span>{' '}
                    <span className="text-ink-soft">{s.title}</span>
                  </p>
                </div>
                <div
                  className="mt-2 h-2.5 overflow-hidden rounded-full"
                  style={{ background: `color-mix(in oklab, ${s.color ?? 'var(--marigold)'} 18%, var(--line))` }}
                  role="progressbar"
                  aria-label={`${s.name} skill progress`}
                  aria-valuemin={0}
                  aria-valuemax={s.xpForNextLevel}
                  aria-valuenow={s.xpIntoLevel}
                >
                  <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${pct}%`, background: s.color ?? 'var(--marigold)' }} />
                </div>
                <p className="mt-1 text-[13px] text-ink-soft tabular-nums">
                  {s.xp === 0 ? 'No XP yet' : `${s.xpIntoLevel} of ${s.xpForNextLevel} XP to level ${s.level + 1}`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
