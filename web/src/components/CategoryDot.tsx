import type { Category } from '../api/types.ts';

/** Small colored marker for a category (or an empty ring when there's none). */
export function CategoryDot({ color, size = 10 }: { color: string | null; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        background: color ?? 'transparent',
        border: color ? 'none' : '2px solid var(--line)',
      }}
    />
  );
}

/** Colors offered when creating a category: readable on both light and dark backgrounds. */
export const CATEGORY_COLORS = ['#3e6b4f', '#b8325a', '#f2b233', '#2f6fb0', '#8a5cc2', '#d9742b', '#2a9d8f', '#6b7280'];

const FALLBACK = '#6b7280';

/** Dark or white text, whichever reads better on a solid category color. */
export function textOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1d2b24' : '#ffffff';
}

/**
 * Colors for a category pill. Soft: a tint of the color with text mixed toward the ink, so it reads in
 * light and dark themes. Solid: the color itself, for a selected category.
 */
export function chipStyle(color: string | null, solid = false) {
  const c = color ?? FALLBACK;
  return solid
    ? { background: c, color: textOn(c), borderColor: c }
    : {
        background: `color-mix(in oklab, ${c} var(--chip-tint), var(--surface))`,
        color: `color-mix(in oklab, ${c} 62%, var(--ink))`,
        borderColor: `color-mix(in oklab, ${c} var(--chip-edge), transparent)`,
      };
}

/** A category shown on a task: a colored pill with its name. */
export function CategoryChip({ category, size = 'small' }: { category: Category; size?: 'small' | 'normal' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] font-bold ${
        size === 'small' ? 'px-2 py-px text-[13px]' : 'px-3 py-1 text-[15px]'
      }`}
      style={chipStyle(category.color)}
    >
      <CategoryDot color={category.color ?? FALLBACK} size={size === 'small' ? 7 : 9} />
      {category.name}
    </span>
  );
}

/** Pick a task's category by tapping its pill; tapping the selected one clears it. */
export function CategoryPicker({
  categories,
  value,
  onChange,
  size = 'normal',
}: {
  categories: Category[];
  value: string | null;
  onChange: (id: string | null) => void;
  size?: 'small' | 'normal';
}) {
  return (
    <div role="radiogroup" aria-label="Category" className="flex flex-wrap gap-1.5 py-1">
      {categories.map((c) => {
        const selected = c.id === value;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={selected}
            key={c.id}
            onClick={() => onChange(selected ? null : c.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border-2 font-bold whitespace-nowrap transition-colors ${
              size === 'small' ? 'px-3 py-1 text-[14px]' : 'px-3.5 py-1.5 text-[15px]'
            }`}
            style={chipStyle(c.color, selected)}
          >
            {!selected && <CategoryDot color={c.color ?? FALLBACK} size={8} />}
            {c.name}
          </button>
        );
      })}
    </div>
  );
}
