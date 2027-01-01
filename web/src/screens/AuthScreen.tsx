import { useState, type FormEvent } from 'react';
import { getServerUrl, setServerUrl, signIn } from '../api/client.ts';
import { Patch } from '../components/Patch.tsx';

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [server, setServer] = useState(getServerUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setServerUrl(server);
    try {
      await signIn(mode, {
        email: form.email.trim(),
        password: form.password,
        ...(mode === 'register' && { name: form.name.trim(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
    } catch (err) {
      const message = (err as Error).message;
      setError(
        message === 'Failed to fetch' || message.includes('NetworkError')
          ? "Can't reach the server. Check the server address below, or that the QuestLog server is running."
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full rounded-xl border-2 border-line bg-surface px-3 py-3 text-[17px] outline-none focus:border-moss';

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="w-full max-w-sm py-10">
        <div className="flex items-center gap-4">
          <Patch level="Q" size={64} />
          <div>
            <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">QuestLog</h1>
            <p className="mt-1 text-[15px] text-ink-soft">Your household's to-dos, with XP for every task done.</p>
          </div>
        </div>

        <div role="tablist" className="mt-8 flex rounded-xl border-2 border-line p-0.5">
          {(
            [
              ['login', 'Sign in'],
              ['register', 'Create account'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={`flex-1 rounded-[9px] py-2 text-[15px] font-bold ${mode === m ? 'bg-ink text-ground' : 'text-ink-soft'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === 'register' && (
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Your name</span>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="given-name" className={input} />
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Email</span>
            <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" className={input} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Password{mode === 'register' && ' (at least 8 characters)'}</span>
            <input
              required
              type="password"
              minLength={mode === 'register' ? 8 : undefined}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              className={input}
            />
          </label>

          {error && <p className="text-[15px] font-bold text-berry">{error}</p>}

          <button type="submit" disabled={busy} className="w-full rounded-full bg-moss py-3 font-display text-[17px] font-bold text-moss-ink disabled:opacity-60">
            {busy ? 'One moment…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>

          <details className="pt-2 text-[15px] text-ink-soft">
            <summary className="cursor-pointer font-bold">Server address</summary>
            <input
              value={server}
              onChange={(e) => setServer(e.target.value)}
              placeholder="Leave empty to use this site"
              inputMode="url"
              aria-label="Server address"
              className={`${input} mt-2`}
            />
            <p className="mt-1.5">Only needed if the QuestLog server runs somewhere other than this page, like http://homeassistant.local:8080.</p>
          </details>
        </form>
      </div>
    </main>
  );
}
