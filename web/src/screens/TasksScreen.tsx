import { useEffect, useMemo, useRef, useState } from 'react';
import type { List, Member, Task } from '../api/types.ts';
import { useCategories, useListActions, useMe, useOpenTasks, useTaskActions } from '../api/queries.ts';
import { bucketOf, byDue, todayEnd, type Bucket } from '../lib/dates.ts';
import { hrefFor, navigate, type Route } from '../lib/route.ts';
import { useCelebrations } from '../components/Celebrations.tsx';
import { QuickAdd } from '../components/QuickAdd.tsx';
import { TaskRow } from '../components/TaskRow.tsx';
import { TaskSheet } from '../components/TaskSheet.tsx';
import { Search } from '../components/icons.tsx';
import { GoalSheet, GoalsSection } from '../components/Goals.tsx';
import { History } from '../components/History.tsx';

type TasksRoute = Extract<Route, { screen: 'tasks' }>;

const SMART_VIEWS = [
  ['today', 'Today'],
  ['upcoming', 'Upcoming'],
  ['overdue', 'Overdue'],
  ['all', 'All open'],
  ['done', 'History'],
] as const;

const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

const isGoal = (t: Task) => t.subtasks.total > 0 && !t.parentId;

function inView(route: TasksRoute, task: Task): boolean {
  if (isGoal(task)) return false;
  const bucket: Bucket = bucketOf(task);
  // Steps live in their goal card; they join the list only when they are due.
  if (task.parentId && (route.view === 'all' || route.view === 'list' || bucket === 'someday')) return false;
  switch (route.view) {
    case 'today':
      return bucket === 'today' || bucket === 'overdue';
    case 'upcoming':
      return bucket === 'upcoming';
    case 'overdue':
      return bucket === 'overdue';
    case 'list':
      return task.listId === route.listId;
    default:
      return true;
  }
}

export function ViewNav({ route, lists, counts }: { route: Route; lists: List[]; counts: { overdue: number; today: number } }) {
  const listActions = useListActions();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const isActive = (r: Route) => hrefFor(r) === hrefFor(route);

  const item = (r: TasksRoute, label: string, badge?: number) => (
    <a
      key={hrefFor(r)}
      href={hrefFor(r)}
      aria-current={isActive(r) ? 'page' : undefined}
      className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-[15px] font-bold whitespace-nowrap lg:rounded-xl lg:px-3 lg:py-2 ${
        isActive(r) ? 'bg-ink text-ground' : 'text-ink-soft hover:bg-line/60'
      }`}
    >
      {label}
      {badge ? (
        <span className={`rounded-full px-1.5 text-[12px] tabular-nums ${label === 'Overdue' ? 'bg-berry text-white' : 'bg-line text-ink'}`}>
          {badge}
        </span>
      ) : null}
    </a>
  );

  return (
    <nav aria-label="Task lists" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
      {SMART_VIEWS.map(([view, label]) =>
        item({ screen: 'tasks', view }, label, view === 'overdue' ? counts.overdue : view === 'today' ? counts.today : undefined),
      )}
      <span aria-hidden className="mx-1 w-0.5 shrink-0 self-stretch bg-line lg:mx-3 lg:my-2 lg:h-0.5 lg:w-auto" />
      {lists.map((l) => item({ screen: 'tasks', view: 'list', listId: l.id }, l.name))}
      {adding ? (
        <form
          className="shrink-0"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return setAdding(false);
            const list = await listActions.create.mutateAsync(name.trim());
            setName('');
            setAdding(false);
            navigate({ screen: 'tasks', view: 'list', listId: list.id });
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => !name && setAdding(false)}
            placeholder="List name"
            aria-label="New list name"
            className="w-36 rounded-full border-2 border-moss bg-surface px-3 py-1 text-[15px] outline-none lg:w-full lg:rounded-xl"
          />
        </form>
      ) : (
        <button onClick={() => setAdding(true)} className="shrink-0 rounded-full px-3.5 py-1.5 text-left text-[15px] font-bold text-moss lg:rounded-xl lg:px-3">
          New list
        </button>
      )}
    </nav>
  );
}

export function useTaskCounts() {
  const open = useOpenTasks().data ?? [];
  return useMemo(() => {
    let overdue = 0;
    let today = 0;
    for (const t of open) {
      const b = bucketOf(t);
      if (b === 'overdue') overdue++;
      if (b === 'today') today++;
    }
    return { overdue, today };
  }, [open]);
}

export function TasksScreen({ route, lists, members }: { route: TasksRoute; lists: List[]; members: Member[] }) {
  const open = useOpenTasks();
  const me = useMe().data;
  const isAdmin = me?.households.find((h) => h.id === me.activeHouseholdId)?.role === 'admin';
  const categories = useCategories().data ?? [];
  const actions = useTaskActions();
  const listActions = useListActions();
  const { celebrate } = useCelebrations();
  const counts = useTaskCounts();
  const [lingering, setLingering] = useState<Record<string, Task>>({});
  const [selected, setSelected] = useState<Task | null>(null);
  // undefined: closed, null: creating a new goal.
  const [goalSheet, setGoalSheet] = useState<{ goal: Task | null; addStep?: boolean } | undefined>();
  const [justDone, setJustDone] = useState<Task | null>(null);
  const justDoneTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const list = route.view === 'list' ? lists.find((l) => l.id === route.listId) : undefined;
  const title = list?.name ?? SMART_VIEWS.find(([v]) => v === route.view)?.[1] ?? 'Tasks';

  // Keyboard: n = new task, / = search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'n') {
        e.preventDefault();
        addRef.current?.focus();
      } else if (e.key === '/') {
        e.preventDefault();
        setSearching(true);
        setTimeout(() => searchRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (t: Task) => !q || t.title.toLowerCase().includes(q) || t.tags.some((tag) => tag.includes(q.replace(/^#/, '')));
    const byId = new Map((open.data ?? []).map((t) => [t.id, t]));
    for (const t of Object.values(lingering)) if (!byId.has(t.id)) byId.set(t.id, t);
    return [...byId.values()].filter((t) => (searching && q ? true : inView(route, t)) && matches(t)).sort(byDue);
  }, [open.data, lingering, route, query, searching]);

  const goalsById = useMemo(() => new Map((open.data ?? []).filter(isGoal).map((g) => [g.id, g])), [open.data]);
  const goals = useMemo(
    () =>
      [...goalsById.values()]
        .filter((g) => route.view !== 'list' || g.listId === route.listId)
        .filter((g) => !query.trim() || g.title.toLowerCase().includes(query.trim().toLowerCase()))
        .sort(byDue),
    [goalsById, route, query],
  );
  const showGoals = route.view === 'today' || route.view === 'all' || route.view === 'list';

  async function toggle(task: Task) {
    setError(null);
    if (lingering[task.id]) return;
    if (task.completedAt) {
      await actions.reopen.mutateAsync(task.id).catch((e: Error) => setError(e.message));
      return;
    }
    // Keep the row on screen briefly so the check lands before it leaves.
    setLingering((l) => ({ ...l, [task.id]: task }));
    setTimeout(() => setLingering(({ [task.id]: _, ...rest }) => rest), 1400);
    try {
      const res = await actions.complete.mutateAsync(task.id);
      celebrate(res.events);
      setJustDone(task);
      clearTimeout(justDoneTimer.current);
      justDoneTimer.current = setTimeout(() => setJustDone(null), 6000);
    } catch (e) {
      setLingering(({ [task.id]: _, ...rest }) => rest);
      setError((e as Error).message);
    }
  }

  const defaults =
    route.view === 'list' ? { listId: route.listId } : route.view === 'today' ? { dueAt: todayEnd().toISOString() } : {};

  async function undoJustDone() {
    if (!justDone) return;
    const task = justDone;
    setJustDone(null);
    await actions.reopen.mutateAsync(task.id).catch((e: Error) => setError(e.message));
  }

  const empty = {
    today: 'Nothing due today. Add a task above, or pull one forward from Upcoming.',
    upcoming: 'Nothing scheduled yet. Add a date like “fri” or “in 3 days” when you create a task.',
    overdue: 'Nothing overdue.',
    all: 'No open tasks. Add one above.',
    done: '',
    list: 'This list is empty. Add the first task above.',
  }[route.view];

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="lg:hidden">
        <ViewNav route={route} lists={lists} counts={counts} />
      </div>

      <header className="mt-5 flex items-end justify-between gap-3 lg:mt-2">
        <div>
          <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">{searching && query ? 'Search' : title}</h1>
          {route.view === 'today' && !query && <p className="mt-2 text-[15px] text-ink-soft">{longDate.format(new Date())}</p>}
        </div>
        <button
          onClick={() => {
            setSearching((s) => !s);
            setQuery('');
            setTimeout(() => searchRef.current?.focus());
          }}
          aria-label="Search tasks"
          aria-expanded={searching}
          className="rounded-full p-2.5 text-ink-soft hover:bg-line/60"
        >
          <Search />
        </button>
      </header>

      {searching && (
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (setSearching(false), setQuery(''))}
          placeholder="Search all open tasks"
          aria-label="Search all open tasks"
          className="mt-4 w-full rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-[17px] outline-none focus:border-moss"
        />
      )}

      {route.view !== 'done' && (
        <div className="mt-5">
          <QuickAdd
            ref={addRef}
            members={members}
            categories={categories}
            defaults={defaults}
            placeholder={list ? `Add to ${list.name}` : route.view === 'today' ? 'Add a task for today' : 'Add a task'}
            onAdd={(input) => actions.create.mutateAsync(input)}
          />
        </div>
      )}

      {error && <p className="mt-4 text-[15px] font-bold text-berry">{error}</p>}

      {showGoals && !open.isLoading && !(searching && query && goals.length === 0) && (
        <GoalsSection
          goals={goals}
          categories={categories}
          onOpen={(goal, addStep) => setGoalSheet({ goal, addStep })}
          onNew={() => setGoalSheet({ goal: null })}
        />
      )}

      {showGoals && tasks.length > 0 && <h2 className="mt-8 font-display text-[22px] font-bold">Tasks</h2>}

      {route.view === 'done' ? (
        <History query={query} isAdmin={isAdmin} />
      ) : open.isLoading ? (
        <p className="mt-10 text-ink-soft">Loading tasks…</p>
      ) : open.isError ? (
        <p className="mt-10 font-bold text-berry">Couldn't load tasks: {open.error.message}. Check your connection and reload.</p>
      ) : tasks.length === 0 ? (
        <p className="mt-8 max-w-sm text-[17px] text-ink-soft">{query ? `No tasks match “${query}”.` : empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {tasks.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              done={!!lingering[t.id] || !!t.completedAt}
              members={members}
              categories={categories}
              onToggle={toggle}
              onOpen={setSelected}
              goalTitle={t.parentId ? goalsById.get(t.parentId)?.title : undefined}
            />
          ))}
        </ul>
      )}

      {list && (
        <div className="mt-10 flex gap-4 text-[14px]">
          <button
            className="font-bold text-ink-soft hover:text-ink"
            onClick={() => {
              const name = prompt('Rename list', list.name)?.trim();
              if (name) listActions.rename.mutate({ id: list.id, name });
            }}
          >
            Rename list
          </button>
          {lists.length > 1 && (
            <button
              className="font-bold text-berry"
              onClick={async () => {
                if (!confirm(`Delete “${list.name}” and all its tasks? This can't be undone.`)) return;
                await listActions.remove.mutateAsync(list.id);
                navigate({ screen: 'tasks', view: 'today' });
              }}
            >
              Delete list
            </button>
          )}
        </div>
      )}

      {justDone && (
        <div role="status" className="toast-in fixed inset-x-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-3 rounded-full bg-ink py-2 pr-2 pl-5 text-ground shadow-lg lg:bottom-8">
          <span className="min-w-0 flex-1 truncate text-[15px]">Completed “{justDone.title}”</span>
          <button onClick={undoJustDone} className="shrink-0 rounded-full bg-ground/15 px-4 py-2 text-[15px] font-bold hover:bg-ground/25">
            Undo
          </button>
        </div>
      )}

      {selected && (
        <TaskSheet
          task={selected}
          lists={lists}
          members={members}
          categories={categories}
          onClose={() => setSelected(null)}
          onAddSteps={(task) => {
            setSelected(null);
            setGoalSheet({ goal: task, addStep: true });
          }}
        />
      )}
      {goalSheet && (
        <GoalSheet
          goal={goalSheet.goal && (goalsById.get(goalSheet.goal.id) ?? goalSheet.goal)}
          focusAdd={goalSheet.addStep}
          categories={categories}
          defaults={defaults}
          onClose={() => setGoalSheet(undefined)}
          onEditDetails={(goal) => {
            setGoalSheet(undefined);
            setSelected(goal);
          }}
        />
      )}
    </div>
  );
}
