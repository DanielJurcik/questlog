import type { Priority } from '../api/types.ts';
import { Flag } from './icons.tsx';

export const PRIORITIES: [Priority, string][] = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];

/** Low, medium or high. High is the one that should stand out, so it turns berry when picked. */
export function PriorityPicker({
  value,
  onChange,
  size = 'normal',
  label = 'Priority',
}: {
  value: Priority;
  onChange: (p: Priority) => void;
  size?: 'small' | 'normal';
  label?: string;
}) {
  const small = size === 'small';
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-full border-2 border-line p-0.5 ${small ? 'w-fit' : 'w-full'}`}>
      {PRIORITIES.map(([v, text]) => {
        const selected = value === v;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={selected}
            key={v}
            onClick={() => onChange(v)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-full font-bold whitespace-nowrap ${small ? 'px-3 py-1 text-[14px]' : 'py-2 text-[15px]'} ${
              selected ? (v === 'high' ? 'bg-berry text-white' : 'bg-moss text-moss-ink') : 'text-ink-soft'
            }`}
          >
            {v !== 'medium' && <Flag width={14} height={14} />}
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** Marks high and low priority; medium is the default and shows nothing. */
export function PriorityFlag({ priority, onDark = false }: { priority: Priority; onDark?: boolean }) {
  if (priority === 'medium') return null;
  const high = priority === 'high';
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-bold ${onDark ? '' : high ? 'text-berry' : 'text-ink-soft'}`}
      title={high ? 'High priority' : 'Low priority'}
    >
      <Flag width={15} height={15} />
      {high ? 'High' : 'Low'}
    </span>
  );
}
