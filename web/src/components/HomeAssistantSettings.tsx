import { useState } from 'react';
import { getServerUrl } from '../api/client.ts';
import { useTokenActions, useTokens } from '../api/queries.ts';

const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Create and revoke API tokens for the Home Assistant integration. */
export function HomeAssistantSettings({ isAdmin }: { isAdmin: boolean }) {
  const tokens = useTokens().data ?? [];
  const { create, revoke } = useTokenActions();
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Inside Home Assistant's sidebar the page's own address is Home Assistant's, not QuestLog's.
  const inHomeAssistant = window.location.pathname.includes('/hassio_ingress/');
  const serverUrl = getServerUrl() || (inHomeAssistant ? 'http://local-questlog:8080' : window.location.origin);

  async function createToken() {
    setError(null);
    setCopied(false);
    try {
      const t = await create.mutateAsync('Home Assistant');
      setFresh(t.token ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function copy() {
    if (!fresh) return;
    try {
      await navigator.clipboard.writeText(fresh);
      setCopied(true);
    } catch {
      setError('Copy failed. Select the token and copy it by hand.');
    }
  }

  return (
    <section className="mt-8">
      <h2 className="font-display text-[22px] font-bold">Home Assistant</h2>
      <p className="mt-1 max-w-lg text-[15px] text-ink-soft">
        Connect QuestLog to Home Assistant to see lists, XP and streaks there, and to add or complete tasks from automations.
        In Home Assistant, add the QuestLog integration and paste a token from here.
      </p>
      {!isAdmin && (
        <p className="mt-2 max-w-lg text-[15px] text-ink-soft">
          Tip: a token from a household admin lets Home Assistant credit tasks and rewards to anyone in the household.
        </p>
      )}

      {fresh ? (
        <div className="mt-4 rounded-2xl border-2 border-marigold p-4">
          <p className="text-[15px] font-bold">Copy this token now. It won't be shown again.</p>
          <code className="mt-2 block rounded-lg bg-surface px-3 py-2 font-mono text-[14px] break-all select-all">{fresh}</code>
          <p className="mt-2 text-[14px] text-ink-soft">
            Server address for Home Assistant: {serverUrl}
            {/^https?:\/\/(localhost|127\.|\[::1\])/.test(serverUrl) &&
              '. If Home Assistant runs on another machine, use this computer’s network address instead of localhost, like http://192.168.1.50:8080.'}
          </p>
          <div className="mt-3 flex gap-3">
            <button onClick={copy} className="rounded-xl bg-moss px-4 py-2 font-bold text-moss-ink">
              {copied ? 'Copied' : 'Copy token'}
            </button>
            <button onClick={() => setFresh(null)} className="rounded-xl px-4 py-2 font-bold text-ink-soft hover:bg-line/60">
              Done
            </button>
          </div>
        </div>
      ) : (
        <button onClick={createToken} disabled={create.isPending} className="mt-4 rounded-xl border-2 border-line px-4 py-2 font-bold">
          Create token
        </button>
      )}
      {error && <p className="mt-2 text-[15px] font-bold text-berry">{error}</p>}

      {tokens.length > 0 && (
        <ul className="mt-4 divide-y-2 divide-line/70">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center gap-4 py-3">
              <div className="flex-1 text-[15px]">
                <p className="font-bold">{t.name}</p>
                <p className="text-ink-soft">
                  Created {dateFmt.format(new Date(t.createdAt))}
                  {t.lastUsedAt ? `, last used ${dateFmt.format(new Date(t.lastUsedAt))}` : ', never used'}
                </p>
              </div>
              <button
                onClick={() => confirm(`Revoke “${t.name}”? Anything using it stops working.`) && revoke.mutate(t.id)}
                className="text-[15px] font-bold text-berry"
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
