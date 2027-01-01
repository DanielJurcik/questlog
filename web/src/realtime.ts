import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { openStream } from './api/client.ts';
import { keys } from './api/queries.ts';
import type { GameEvent } from './api/types.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Keeps every open screen in sync with the household and feeds gamification events to `onGameEvent`. */
export function useLiveUpdates(onGameEvent: (e: GameEvent) => void) {
  const qc = useQueryClient();
  const handler = useRef(onGameEvent);
  handler.current = onGameEvent;

  useEffect(() => {
    const controller = new AbortController();
    let stopped = false;

    // One completion produces a burst of events (task_completed, xp_gained, level_up, ...).
    // Collect what needs refetching and refresh each query once per burst.
    const stale = new Set<readonly string[]>();
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const refetch = (...queryKeys: (readonly string[])[]) => {
      queryKeys.forEach((k) => stale.add(k));
      clearTimeout(flushTimer);
      flushTimer = setTimeout(() => {
        stale.forEach((queryKey) => qc.invalidateQueries({ queryKey }));
        stale.clear();
      }, 150);
    };

    const handle = (e: GameEvent) => {
      switch (e.type) {
        case 'tasks_changed':
          refetch(keys.tasks);
          return;
        case 'habits_changed':
          refetch(keys.habits, keys.profile);
          return;
        case 'lists_changed':
          refetch(keys.lists);
          return;
        case 'categories_changed':
          refetch(keys.categories, keys.profile);
          return;
        case 'rewards_changed':
          refetch(keys.rewards, keys.redemptions);
          return;
        case 'members_changed':
          refetch(keys.members, keys.household);
          return;
        default:
          refetch(keys.profile, keys.household);
          if (e.type.startsWith('reward_')) refetch(keys.redemptions);
          handler.current(e);
      }
    };

    (async () => {
      let delay = 1000;
      let connectedBefore = false;
      while (!stopped) {
        try {
          const res = await openStream(controller.signal);
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          // After a reconnect, anything may have changed while we were away.
          if (connectedBefore) qc.invalidateQueries();
          connectedBefore = true;
          delay = 1000;

          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value;
            let end: number;
            while ((end = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, end);
              buffer = buffer.slice(end + 2);
              const data = frame
                .split('\n')
                .filter((line) => line.startsWith('data: '))
                .map((line) => line.slice(6))
                .join('');
              if (data) handle(JSON.parse(data) as GameEvent);
            }
          }
        } catch {
          if (stopped) return;
        }
        await sleep(delay);
        delay = Math.min(delay * 2, 30_000);
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(flushTimer);
      controller.abort();
    };
  }, [qc]);
}
