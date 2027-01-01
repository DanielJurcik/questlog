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
