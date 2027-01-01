import { useSyncExternalStore } from 'react';

// Hash routing: works from a static file server and inside a Capacitor shell.
export type Route =
  | { screen: 'tasks'; view: 'today' | 'upcoming' | 'overdue' | 'done' | 'all' }
  | { screen: 'tasks'; view: 'list'; listId: string }
  | { screen: 'habits' | 'quests' | 'rewards' | 'family' | 'settings' };

export function parseRoute(hash: string): Route {
  const [screen, view, id] = hash.replace(/^#\/?/, '').split('/');
  if (screen === 'habits' || screen === 'quests' || screen === 'rewards' || screen === 'family' || screen === 'settings') return { screen };
  if (view === 'list' && id) return { screen: 'tasks', view: 'list', listId: id };
  if (view === 'upcoming' || view === 'overdue' || view === 'done' || view === 'all') return { screen: 'tasks', view };
  return { screen: 'tasks', view: 'today' };
}

export function hrefFor(route: Route): string {
  if (route.screen !== 'tasks') return `#/${route.screen}`;
  return route.view === 'list' ? `#/tasks/list/${route.listId}` : `#/tasks/${route.view}`;
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}

export const navigate = (route: Route) => {
  window.location.hash = hrefFor(route);
};
