import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { GameEvent } from '../api/types.ts';
import { useMe, useProfile } from '../api/queries.ts';
import { haptics } from '../platform/index.ts';
import { Patch } from './Patch.tsx';

interface Toast {
  id: number;
  title: string;
  detail?: string;
}

interface CelebrationApi {
  celebrate: (events: GameEvent[]) => void;
  /** Most recent XP gain, for the HUD's "+15" pop. `key` changes on every gain. */
  xpBurst: { amount: number; key: number } | null;
}

const Ctx = createContext<CelebrationApi>({ celebrate: () => {}, xpBurst: null });
export const useCelebrations = () => useContext(Ctx);

let nextId = 1;

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const me = useMe().data;
  const enabled = useProfile().data?.settings.enabled ?? true;
  const seen = useRef(new Set<number>());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [levelUp, setLevelUp] = useState<number | null>(null);
  const [xpBurst, setXpBurst] = useState<CelebrationApi['xpBurst']>(null);

  const toast = useCallback((title: string, detail?: string) => {
    const id = nextId++;
    setToasts((t) => [...t.slice(-2), { id, title, detail }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const celebrate = useCallback(
    (events: GameEvent[]) => {
      if (!enabled) return;
      for (const e of events) {
        // The same event arrives both in the API response and on the live stream.
        if (e.seq !== undefined) {
          if (seen.current.has(e.seq)) continue;
          seen.current.add(e.seq);
        }
        const mine = !me || e.userId === me.user.id;
        const p = e.payload;
        switch (e.type) {
          case 'xp_gained':
            if (mine && Number(p.xp) > 0) setXpBurst({ amount: Number(p.xp), key: nextId++ });
            break;
          case 'level_up':
            if (mine) {
              setLevelUp(Number(p.to));
              haptics.success();
            }
            break;
          case 'achievement_unlocked':
            if (mine) toast(`Badge earned: ${p.name}`, `${p.description}. +${p.xp} XP`);
            break;
          case 'skill_level_up': {
            if (!mine) break;
            const newTitle = p.previousTitle !== p.title;
            toast(`${p.category} is now level ${p.to}`, newTitle ? `New title: ${p.title}` : `${p.title}. Keep going.`);
            break;
          }
          case 'quest_completed':
            if (mine) toast(`Quest complete: ${p.title}`, `+${p.xp} XP`);
            break;
          case 'streak_updated':
            if (mine && p.freezeEarned) toast('You earned a streak freeze', 'It covers one missed day automatically.');
            if (mine && Number(p.freezesUsed) > 0) toast('A streak freeze kept your streak going');
            break;
          case 'streak_broken':
            if (mine) toast('New streak started', `Your last one ran ${p.previous} days. Day 1 starts now.`);
            break;
          case 'reward_approved':
            if (mine) toast(`Reward approved: ${p.title}`, 'Enjoy it.');
            break;
          case 'reward_rejected':
            if (mine) toast(`Reward declined: ${p.title}`, `${p.cost} coins were returned to you.`);
            break;
        }
      }
    },
    [enabled, me, toast],
  );

  return (
    <Ctx.Provider value={{ celebrate, xpBurst }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:px-6"
      >
        {toasts.map((t) => (
          <div key={t.id} className="toast-in pointer-events-auto w-full max-w-sm rounded-2xl bg-ink px-4 py-3 text-ground shadow-[0_8px_24px_-12px_rgb(0_0_0/.5)]">
            <p className="font-display text-[15px] font-bold">{t.title}</p>
            {t.detail && <p className="mt-0.5 text-[14px] opacity-80">{t.detail}</p>}
          </div>
        ))}
      </div>
      {levelUp !== null && <LevelUp level={levelUp} onClose={() => setLevelUp(null)} />}
    </Ctx.Provider>
  );
}

function LevelUp({ level, onClose }: { level: number; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="levelup-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="levelup-card flex flex-col items-center text-center" onClick={(e) => e.stopPropagation()}>
        <div className="levelup-patch">
          <Patch level={level} progress={1} size={200} />
        </div>
        <h2 id="levelup-title" className="mt-6 font-display text-[44px] leading-none font-extrabold tracking-tight text-ground">
          Level {level}
        </h2>
        <p className="mt-3 max-w-xs text-[17px] text-ground/85">New patch stitched. Every task from here counts toward level {level + 1}.</p>
        <button
          ref={button}
          onClick={onClose}
          className="mt-8 rounded-full bg-marigold px-7 py-3 font-display text-[17px] font-bold text-marigold-ink"
        >
          Keep going
        </button>
      </div>
    </div>
  );
}
