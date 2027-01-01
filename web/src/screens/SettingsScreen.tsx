import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getHouseholdId, getServerUrl, setHouseholdId, setServerUrl, signOut } from '../api/client.ts';
import { useAccountActions, useMe, useProfile } from '../api/queries.ts';
import { HomeAssistantSettings } from '../components/HomeAssistantSettings.tsx';
import { CategorySettings } from '../components/CategorySettings.tsx';
import { DataSettings } from '../components/DataSettings.tsx';

const timezones: string[] = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

function Toggle({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-4 py-4">
      <span className="flex-1">
        <span className="block text-[17px] font-bold">{label}</span>
        <span className="block text-[15px] text-ink-soft">{detail}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative mt-1 h-7 w-12 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-moss peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-moss after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}

export function SettingsScreen() {
  const qc = useQueryClient();
  const me = useMe().data;
  const profile = useProfile().data;
  const { updateMe, updateSettings } = useAccountActions();
  const [name, setName] = useState(me?.user.name ?? '');
  const [server, setServer] = useState(getServerUrl());
  const [saved, setSaved] = useState<string | null>(null);

  // The profile may load after this screen mounts.
  const loadedName = me?.user.name;
  useEffect(() => {
    if (loadedName) setName((current) => current || loadedName);
  }, [loadedName]);

  if (!me || !profile) return <p className="text-ink-soft">Loading…</p>;

  const flash = (text: string) => {
    setSaved(text);
    setTimeout(() => setSaved(null), 2500);
  };

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-[34px] leading-none font-extrabold tracking-tight">Settings</h1>
      {saved && (
        <p role="status" className="mt-3 text-[15px] font-bold text-moss">
          {saved}
        </p>
      )}

      <section className="mt-6 divide-y divide-line">
        <Toggle
          label="Focus mode"
          detail="Hide XP, quests, badges and celebrations. Progress still counts quietly in the background."
          checked={!profile.settings.enabled}
          onChange={(v) => updateSettings.mutate({ enabled: !v })}
        />
        <Toggle
          label="Show me on the household leaderboard"
          detail="Others still see your tasks either way."
          checked={profile.settings.leaderboard}
          onChange={(v) => updateSettings.mutate({ leaderboard: v })}
        />
      </section>

      <section className="mt-8 space-y-4">
        <h2 className="font-display text-[22px] font-bold">Profile</h2>
        <form
          className="flex gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) updateMe.mutate({ name: name.trim() }, { onSuccess: () => flash('Name saved') });
          }}
        >
          <label className="flex-1">
            <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-[17px] outline-none focus:border-moss" />
          </label>
          <button type="submit" className="self-end rounded-full bg-moss px-4 py-2.5 font-bold text-moss-ink">
            Save name
          </button>
        </form>
        <label className="block">
          <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Timezone (your day and streak roll over at midnight here)</span>
          <select
            value={me.user.timezone}
            onChange={(e) => updateMe.mutate({ timezone: e.target.value }, { onSuccess: () => flash('Timezone saved') })}
            className="w-full rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-[17px]"
          >
            {(timezones.includes(me.user.timezone) ? timezones : [me.user.timezone, ...timezones]).map((tz) => (
              <option key={tz}>{tz}</option>
            ))}
          </select>
        </label>
        <p className="text-[15px] text-ink-soft">Signed in as {me.user.email}</p>
      </section>

      {me.households.length > 1 && (
        <section className="mt-8">
          <h2 className="font-display text-[22px] font-bold">Household</h2>
          <p className="mt-1 text-[15px] text-ink-soft">XP, coins and rewards are separate in each household.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {me.households.map((h) => (
              <button
                key={h.id}
                aria-pressed={h.id === me.activeHouseholdId}
                onClick={() => {
                  setHouseholdId(h.id);
                  qc.invalidateQueries();
                }}
                className={`rounded-xl border-2 px-4 py-2 text-[15px] font-bold ${h.id === me.activeHouseholdId ? 'border-moss bg-moss text-moss-ink' : 'border-line'}`}
              >
                {h.name}
              </button>
            ))}
          </div>
          {getHouseholdId() === null && <p className="mt-2 text-[14px] text-ink-soft">Showing your first household.</p>}
        </section>
      )}

      <CategorySettings canEdit={me.households.find((h) => h.id === me.activeHouseholdId)?.role !== 'child'} />

      <HomeAssistantSettings isAdmin={me.households.find((h) => h.id === me.activeHouseholdId)?.role === 'admin'} />

      {me.households.find((h) => h.id === me.activeHouseholdId)?.role === 'admin' && <DataSettings />}

      <section className="mt-8">
        <h2 className="font-display text-[22px] font-bold">Server</h2>
        <form
          className="mt-3 flex gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setServerUrl(server);
            signOut();
          }}
        >
          <label className="flex-1">
            <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">Address (leave empty to use this site)</span>
            <input
              value={server}
              onChange={(e) => setServer(e.target.value)}
              placeholder="http://homeassistant.local:8080"
              inputMode="url"
              className="w-full rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-[17px] outline-none focus:border-moss"
            />
          </label>
          <button type="submit" className="self-end rounded-full border-2 border-line px-4 py-2 font-bold" disabled={server === getServerUrl()}>
            Switch server
          </button>
        </form>
        <p className="mt-2 text-[14px] text-ink-soft">Switching server signs you out.</p>
      </section>

      <button onClick={signOut} className="mt-10 rounded-full border-2 border-line px-5 py-2.5 font-bold text-berry">
        Sign out
      </button>
    </div>
  );
}
