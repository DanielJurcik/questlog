import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getSession, subscribeSession } from './api/client.ts';
import { useLists, useMembers, useProfile } from './api/queries.ts';
import { CelebrationProvider, useCelebrations } from './components/Celebrations.tsx';
import { Hud } from './components/Hud.tsx';
import { Compass, Gear, Gift, ListIcon, People, Repeat } from './components/icons.tsx';
import { useRoute, type Route } from './lib/route.ts';
import { useLiveUpdates } from './realtime.ts';
import { AuthScreen } from './screens/AuthScreen.tsx';
import { FamilyScreen } from './screens/FamilyScreen.tsx';
import { HabitsScreen } from './screens/HabitsScreen.tsx';
import { QuestsScreen } from './screens/QuestsScreen.tsx';
import { RewardsScreen } from './screens/RewardsScreen.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { TasksScreen, ViewNav, useTaskCounts } from './screens/TasksScreen.tsx';

export function App() {
  const session = useSyncExternalStore(subscribeSession, getSession);
  const qc = useQueryClient();
  useEffect(() => {
    if (!session) qc.clear();
  }, [session, qc]);

  if (!session) return <AuthScreen />;
  return (
    <CelebrationProvider>
      <Shell />
    </CelebrationProvider>
  );
}

const TABS: { screen: Route['screen']; label: string; href: string; icon: ReactNode }[] = [
  { screen: 'tasks', label: 'Tasks', href: '#/tasks/today', icon: <ListIcon /> },
  { screen: 'habits', label: 'Habits', href: '#/habits', icon: <Repeat /> },
  { screen: 'quests', label: 'Quests', href: '#/quests', icon: <Compass /> },
  { screen: 'rewards', label: 'Rewards', href: '#/rewards', icon: <Gift /> },
  { screen: 'family', label: 'Family', href: '#/family', icon: <People /> },
];

function Shell() {
  const route = useRoute();
  const { celebrate } = useCelebrations();
  useLiveUpdates((e) => celebrate([e]));
  const lists = useLists().data ?? [];
  const members = useMembers().data ?? [];
  const gamified = useProfile().data?.settings.enabled ?? true;
  const counts = useTaskCounts();

  const screen =
    route.screen === 'tasks' ? (
      <TasksScreen route={route} lists={lists} members={members} />
    ) : route.screen === 'habits' ? (
      <HabitsScreen />
    ) : route.screen === 'quests' ? (
      <QuestsScreen />
    ) : route.screen === 'rewards' ? (
      <RewardsScreen />
    ) : route.screen === 'family' ? (
      <FamilyScreen />
    ) : (
      <SettingsScreen />
    );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[300px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r border-line p-5 lg:flex">
        {gamified ? <Hud layout="rail" /> : <p className="font-display text-[24px] font-extrabold">QuestLog</p>}
        <nav aria-label="Main" className="flex flex-col gap-1">
          {[...TABS, { screen: 'settings' as const, label: 'Settings', href: '#/settings', icon: <Gear /> }].map((t) => (
            <a
              key={t.screen}
              href={t.href}
              aria-current={route.screen === t.screen ? 'page' : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 font-display text-[17px] font-bold ${
                route.screen === t.screen ? 'bg-moss text-moss-ink' : 'text-ink hover:bg-line/60'
              }`}
            >
              {t.icon}
              {t.label}
            </a>
          ))}
        </nav>
        {route.screen === 'tasks' && (
          <div>
            <p className="mb-2 px-3 text-[14px] font-bold text-ink-soft">Lists</p>
            <ViewNav route={route} lists={lists} counts={counts} />
          </div>
        )}
        <p className="mt-auto px-3 text-[13px] text-ink-soft">
          Press <kbd className="rounded border border-line px-1">n</kbd> to add a task, <kbd className="rounded border border-line px-1">/</kbd> to search.
        </p>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-ground/95 px-4 pt-[calc(env(safe-area-inset-top)+10px)] pb-3 backdrop-blur lg:hidden">
          <div className="min-w-0 flex-1">
            {gamified ? <Hud layout="bar" /> : <p className="font-display text-[22px] font-extrabold">QuestLog</p>}
          </div>
          <a href="#/settings" aria-label="Settings" className="rounded-full p-2 text-ink-soft">
            <Gear />
          </a>
        </header>

        <main className="px-4 pt-5 pb-[calc(100px+env(safe-area-inset-bottom))] lg:px-10 lg:pt-10 lg:pb-16">{screen}</main>

        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-ground/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          {TABS.map((t) => (
            <a
              key={t.screen}
              href={t.href}
              aria-current={route.screen === t.screen ? 'page' : undefined}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[12px] font-bold ${
                route.screen === t.screen ? 'text-moss' : 'text-ink-soft'
              }`}
            >
              {t.icon}
              {t.label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
