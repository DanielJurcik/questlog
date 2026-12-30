import { EventEmitter } from 'node:events';

/** In-process pub/sub for live updates. One channel per household. */
const bus = new EventEmitter();
bus.setMaxListeners(0);

export interface LiveEvent {
  type: string;
  seq?: number;
  userId?: string | null;
  payload?: Record<string, unknown>;
}

const channel = (householdId: string) => `household:${householdId}`;

export function publish(householdId: string, event: LiveEvent): void {
  bus.emit(channel(householdId), event);
}

export function subscribe(householdId: string, listener: (event: LiveEvent) => void): () => void {
  bus.on(channel(householdId), listener);
  return () => bus.off(channel(householdId), listener);
}
