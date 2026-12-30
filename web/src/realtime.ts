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

    const handle = (e: GameEvent) => {
      switch (e.type) {
        case 'tasks_changed':
          qc.invalidateQueries({ queryKey: keys.tasks });
          return;
        case 'lists_changed':
          qc.invalidateQueries({ queryKey: keys.lists });
          return;
        case 'rewards_changed':
          qc.invalidateQueries({ queryKey: keys.rewards });
          qc.invalidateQueries({ queryKey: keys.redemptions });
          return;
        case 'members_changed':
          qc.invalidateQueries({ queryKey: keys.members });
          qc.invalidateQueries({ queryKey: keys.household });
          return;
        default:
          qc.invalidateQueries({ queryKey: keys.profile });
          qc.invalidateQueries({ queryKey: keys.household });
          if (e.type.startsWith('reward_')) qc.invalidateQueries({ queryKey: keys.redemptions });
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
      controller.abort();
    };
  }, [qc]);
}
