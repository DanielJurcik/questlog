// The level badge: an embroidered patch with a stitched ring. The XP arc fills around it.
export function Patch({
  level,
  progress,
  size = 56,
  muted = false,
  className = '',
}: {
  level: number | string;
  progress?: number;
  size?: number;
  muted?: boolean;
  className?: string;
}) {
  const r = 44;
  const circumference = 2 * Math.PI * r;
  const label = String(level);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} role="img" aria-label={`Level ${label}`}>
      <circle cx="50" cy="50" r="49" fill={muted ? 'transparent' : 'var(--moss)'} stroke={muted ? 'var(--line)' : 'none'} strokeWidth="2" />
      {progress !== undefined && (
        <>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--moss-ink)" strokeOpacity=".18" strokeWidth="6" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="var(--marigold)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${circumference * Math.min(Math.max(progress, 0), 1)} ${circumference}`}
            transform="rotate(-90 50 50)"
            style={{ transition: 'stroke-dasharray 700ms cubic-bezier(.2,.8,.2,1)' }}
          />
        </>
      )}
      <circle cx="50" cy="50" r="35" fill="none" stroke={muted ? 'var(--line)' : 'var(--marigold)'} strokeWidth="1.8" strokeDasharray="3.2 3.4" />
      <text
        x="50"
        y="50"
        dy=".35em"
        textAnchor="middle"
        fontFamily="var(--font-display)"
        fontWeight="800"
        fontSize={label.length > 2 ? 26 : 36}
        fill={muted ? 'var(--ink-soft)' : 'var(--moss-ink)'}
      >
        {label}
      </text>
    </svg>
  );
}
