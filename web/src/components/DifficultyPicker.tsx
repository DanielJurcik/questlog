import type { Difficulty } from '../api/types.ts';

export const DIFFICULTIES: { value: Difficulty; label: string; xp: number }[] = [
  { value: 'easy', label: 'Easy', xp: 10 },
  { value: 'medium', label: 'Medium', xp: 25 },
  { value: 'hard', label: 'Hard', xp: 50 },
  { value: 'epic', label: 'Epic', xp: 100 },
];

export const difficultyLabel = (d: Difficulty) => DIFFICULTIES.find((x) => x.value === d)!.label;

/** One control for how hard (and how big) a task is; it sets the task's base XP. */
export function DifficultyPicker({
  value,
  onChange,
  size = 'normal',
  showXp = false,
}: {
  value: Difficulty;
  onChange: (d: Difficulty) => void;
  size?: 'small' | 'normal';
  showXp?: boolean;
}) {
  const small = size === 'small';
  return (
    <div role="radiogroup" aria-label="Difficulty" className={`flex rounded-full border-2 border-line p-0.5 ${small ? '' : 'w-full'}`}>
      {DIFFICULTIES.map((d) => {
        const selected = value === d.value;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={selected}
            key={d.value}
            onClick={() => onChange(d.value)}
            className={`flex-1 rounded-full font-bold whitespace-nowrap ${small ? 'px-2.5 py-1 text-[14px]' : 'py-2 text-[15px]'} ${
              selected ? 'bg-moss text-moss-ink' : 'text-ink-soft'
            }`}
          >
            {d.label}
            {showXp && <span className={`ml-1 font-normal ${selected ? 'opacity-80' : 'opacity-70'}`}>{d.xp}</span>}
          </button>
        );
      })}
    </div>
  );
}
