import { storage } from '../platform/index.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface Session {
  accessToken: string;
  refreshToken: string;
}

const SESSION_KEY = 'questlog.session';
const SERVER_KEY = 'questlog.server';
const HOUSEHOLD_KEY = 'questlog.household';

let session = storage.getJSON<Session>(SESSION_KEY);
const listeners = new Set<() => void>();

export const getSession = () => session;
export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function setSession(next: Session | null) {
  session = next;
  if (next) storage.setJSON(SESSION_KEY, next);
  else storage.remove(SESSION_KEY);
  listeners.forEach((l) => l());
}

/** Empty = same origin (the server also serves this web app). Set for a remote server or the future iOS app. */
export const getServerUrl = () => storage.get(SERVER_KEY) ?? '';
export function setServerUrl(url: string) {
  const clean = url.trim().replace(/\/+$/, '');
  if (clean) storage.set(SERVER_KEY, clean);
  else storage.remove(SERVER_KEY);
}

/**
 * API root. Relative ("./api") when served by the QuestLog server itself, so it also works under
 * a path prefix such as Home Assistant's sidebar (ingress): /api/hassio_ingress/<token>/api/...
 */
const apiBase = () => {
  const server = getServerUrl();
  return server ? `${server}/api` : './api';
};

export const getHouseholdId = () => storage.get(HOUSEHOLD_KEY);
export function setHouseholdId(id: string | null) {
  if (id) storage.set(HOUSEHOLD_KEY, id);
  else storage.remove(HOUSEHOLD_KEY);
}

function request(path: string, method: string, body?: unknown, signal?: AbortSignal) {
  const headers: Record<string, string> = {};
  if (session) headers.authorization = `Bearer ${session.accessToken}`;
  const household = getHouseholdId();
  if (household) headers['x-household-id'] = household;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${apiBase()}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
}

let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  const current = session;
  if (!current) return Promise.resolve(false);
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${apiBase()}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!res.ok) {
        setSession(null); // refresh token expired or revoked: sign in again
        return false;
      }
      setSession(await res.json());
      return true;
    } catch {
      return false; // offline: keep the session, try again later
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function errorFrom(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return new ApiError(res.status, data.error ?? data.message ?? `Request failed (${res.status})`);
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  let res = await request(path, method, opts.body);
  if (res.status === 401 && session && (await refresh())) res = await request(path, method, opts.body);
  if (res.status === 403 && getHouseholdId()) setHouseholdId(null); // removed from that household
  if (!res.ok) throw await errorFrom(res);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Opens the live event stream (fetch-based, so the Authorization header can be sent). */
export async function openStream(signal: AbortSignal): Promise<Response> {
  let res = await request('/stream', 'GET', undefined, signal);
  if (res.status === 401 && session && (await refresh())) res = await request('/stream', 'GET', undefined, signal);
  return res;
}

export async function signIn(
  mode: 'login' | 'register',
  body: { email: string; password: string; name?: string; timezone?: string },
) {
  const res = await fetch(`${apiBase()}/auth/${mode}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorFrom(res);
  setHouseholdId(null);
  setSession(await res.json());
}

export function signOut() {
  const current = session;
  setSession(null);
  setHouseholdId(null);
  if (current) {
    fetch(`${apiBase()}/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    }).catch(() => {});
  }
}
