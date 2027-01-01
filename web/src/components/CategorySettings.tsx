import { useState, type FormEvent } from 'react';
import { useCategories, useCategoryActions } from '../api/queries.ts';
import type { Category } from '../api/types.ts';
import { CATEGORY_COLORS, CategoryDot } from './CategoryDot.tsx';

function ColorSwatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-1.5">
      {CATEGORY_COLORS.map((c) => (
        <button
          type="button"
          key={c}
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={`size-7 rounded-full ${value === c ? 'ring-2 ring-ink ring-offset-2 ring-offset-ground' : ''}`}
          style={{ background: c }}
        />
      ))}
    </div>
  );
}

function CategoryRow({ category, canEdit }: { category: Category; canEdit: boolean }) {
  const { update, remove } = useCategoryActions();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [color, setColor] = useState(category.color ?? CATEGORY_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({ id: category.id, name: name.trim() || category.name, color });
      setEditing(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (editing) {
    return (
      <li className="py-3">
        <form onSubmit={save} className="space-y-3">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Category name"
            className="w-full rounded-xl border-2 border-line bg-surface px-3 py-2 text-[17px] outline-none focus:border-moss"
          />
          <ColorSwatches value={color} onChange={setColor} />
          {error && <p className="text-[15px] font-bold text-berry">{error}</p>}
          <div className="flex gap-3">
            <button type="submit" className="rounded-xl bg-moss px-4 py-2 font-bold text-moss-ink">
              Save category
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-xl px-3 py-2 font-bold text-ink-soft">
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 py-3">
      <CategoryDot color={category.color} size={12} />
      <span className="flex-1 text-[17px]">{category.name}</span>
      {canEdit && (
        <>
          <button onClick={() => setEditing(true)} className="text-[15px] font-bold text-ink-soft hover:text-ink">
            Edit
          </button>
          <button
            onClick={() =>
              confirm(`Delete “${category.name}”? Its tasks become uncategorized. Skill XP already earned stays in the history.`) &&
              remove.mutate(category.id)
            }
            className="text-[15px] font-bold text-berry"
          >
            Delete
          </button>
        </>
      )}
    </li>
  );
}

/** Household task categories; each one is a skill members level up in. */
export function CategorySettings({ canEdit }: { canEdit: boolean }) {
  const categories = useCategories().data ?? [];
  const { create } = useCategoryActions();
  const [name, setName] = useState('');
  const [color, setColor] = useState(CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length]);
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      await create.mutateAsync({ name: name.trim(), color });
      setName('');
      setColor(CATEGORY_COLORS[(categories.length + 1) % CATEGORY_COLORS.length]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="mt-8">
      <h2 className="font-display text-[22px] font-bold">Categories</h2>
      <p className="mt-1 max-w-lg text-[15px] text-ink-soft">
        Each category is a skill. A finished task's XP also levels up the skill of its category, from Novice to Master.
      </p>
      {categories.length > 0 && (
        <ul className="mt-2 divide-y-2 divide-line/70">
          {categories.map((c) => (
            <CategoryRow key={c.id} category={c} canEdit={canEdit} />
          ))}
        </ul>
      )}
      {canEdit ? (
        <form onSubmit={add} className="mt-3 space-y-3 rounded-3xl bg-surface p-5">
          <label className="block">
            <span className="mb-1.5 block text-[14px] font-bold text-ink-soft">New category</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Fitness"
              maxLength={40}
              className="w-full rounded-xl border-2 border-line bg-ground px-3 py-2.5 text-[17px] outline-none focus:border-moss"
            />
          </label>
          <ColorSwatches value={color} onChange={setColor} />
          {error && <p className="text-[15px] font-bold text-berry">{error}</p>}
          <button type="submit" disabled={!name.trim()} className="rounded-xl bg-moss px-5 py-2.5 font-display font-bold text-moss-ink disabled:opacity-50">
            Add category
          </button>
        </form>
      ) : (
        categories.length === 0 && <p className="mt-2 text-[15px] text-ink-soft">No categories yet. An admin or member can add them.</p>
      )}
    </section>
  );
}
