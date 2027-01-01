import { useRef, useState, type PointerEvent } from 'react';
import type { Category, Member, Task } from '../api/types.ts';
import { CategoryChip } from './CategoryDot.tsx';
import { difficultyLabel } from './DifficultyPicker.tsx';
import { PriorityFlag } from './Priority.tsx';
import { formatDue } from '../lib/dates.ts';
import { haptics } from '../platform/index.ts';
import { Check } from './icons.tsx';

const SWIPE = 84;

export function TaskRow({
  task,
  done,
  members,
  categories,
  onToggle,
  onOpen,
  goalTitle,
}: {
  /** Set when this task is a step of a goal. */
  goalTitle?: string;
  task: Task;
  done: boolean;
  members: Member[];
  categories: Category[];
  onToggle: (task: Task) => void;
  onOpen: (task: Task) => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dx, setDx] = useState(0);
  const overdue = !done && task.dueAt !== null && Date.parse(task.dueAt) < Date.now();
  const assignee = task.assigneeId ? members.find((m) => m.userId === task.assigneeId) : undefined;
  const category = task.categoryId ? categories.find((c) => c.id === task.categoryId) : undefined;

  // Touch swipe: right completes, left opens details. Mouse users get the checkbox and click.
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') start.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!start.current) return;
    const x = e.clientX - start.current.x;
    if (Math.abs(x) > 10 && Math.abs(x) > Math.abs(e.clientY - start.current.y)) setDx(Math.max(-120, Math.min(120, x)));
  };
  const onPointerEnd = () => {
    if (dx > SWIPE && !done) onToggle(task);
    else if (dx < -SWIPE) onOpen(task);
    start.current = null;
    setDx(0);
  };

  return (
    <li className={`task-row relative overflow-hidden ${done ? 'task-leaving' : ''}`}>
      <div aria-hidden className="absolute inset-0 flex items-center justify-between px-5 text-[15px] font-bold">
        <span className={`text-ink transition-opacity ${dx > 20 ? 'opacity-100' : 'opacity-0'}`}>Complete</span>
        <span className={`text-ink-soft transition-opacity ${dx < -20 ? 'opacity-100' : 'opacity-0'}`}>Details</span>
      </div>
      <div
        className="relative flex min-h-[56px] touch-pan-y items-start gap-3 bg-ground py-3 pr-2"
        style={{ transform: `translateX(${dx}px)`, transition: start.current ? 'none' : 'transform 200ms ease' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <button
          onClick={() => {
            haptics.tap();
            onToggle(task);
          }}
          aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
          aria-pressed={done}
          className={`check-box mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
            done ? 'border-transparent bg-line text-ink' : task.priority === 'high' ? 'border-berry' : 'border-ink-soft/60'
          }`}
        >
          {done && <Check width={16} height={16} />}
        </button>
        <button onClick={() => onOpen(task)} className="min-w-0 flex-1 text-left">
          <span className={`block text-[17px] leading-snug ${done ? 'text-ink-soft line-through decoration-ink-soft/60' : ''}`}>
            {task.title}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-soft">
            <PriorityFlag priority={task.priority} />
            {goalTitle && <span className="font-bold text-ink">{goalTitle}</span>}
            {category && <CategoryChip category={category} />}
            {task.dueAt && <span className={overdue ? 'font-bold text-berry' : ''}>{formatDue(task.dueAt)}</span>}
            {task.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
            {assignee && <span>{assignee.name}</span>}
            {task.difficulty !== 'easy' && <span title="Difficulty">{difficultyLabel(task.difficulty)}</span>}
          </span>
        </button>
      </div>
    </li>
  );
}
