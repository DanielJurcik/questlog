// Platform seam: web implementations now, Capacitor plugins can replace these later
// without touching feature code.

export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode or storage blocked: the app still works for this session */
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  getJSON<T>(key: string): T | null {
    const raw = storage.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  setJSON(key: string, value: unknown): void {
    storage.set(key, JSON.stringify(value));
  },
};

export const haptics = {
  tap(): void {
    try {
      navigator.vibrate?.(8);
    } catch {
      /* unsupported (e.g. iOS Safari) */
    }
  },
  success(): void {
    try {
      navigator.vibrate?.([10, 40, 18]);
    } catch {
      /* unsupported */
    }
  },
};

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
