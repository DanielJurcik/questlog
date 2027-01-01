// Small hand-drawn icon set (no icon library). All use currentColor.
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;

export const Flame = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 2.5c.6 3.2 4.8 5.6 4.8 10.4A4.8 4.8 0 0 1 12 17.7a4.8 4.8 0 0 1-4.8-4.8c0-2.3 1.2-3.6 2.2-4.7.3 1.6 1 2.4 1.9 2.8C11 8.6 11 5 12 2.5Z" fill="currentColor" />
    <path d="M12 21.5a3.2 3.2 0 0 1-3.2-3.2c0-1.4 1-2.3 1.6-3 .3 1 .8 1.4 1.4 1.6.2-.9.6-1.7 1.3-2.3.6 1.4 2.1 2.2 2.1 3.7a3.2 3.2 0 0 1-3.2 3.2Z" fill="currentColor" opacity=".55" />
  </svg>
);

export const Coin = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" fill="var(--marigold)" />
    <circle cx="12" cy="12" r="6.2" stroke="var(--marigold-ink)" strokeOpacity=".45" strokeWidth="1.4" strokeDasharray="2 2" />
    <path d="M12 8.5v7" stroke="var(--marigold-ink)" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const Check = (p: P) => (
  <svg {...base} {...p}>
    <path d="m5.5 12.5 4.2 4.2 8.8-9.4" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ListIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M9 6.5h11M9 12h11M9 17.5h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="4.5" cy="6.5" r="1.5" fill="currentColor" />
    <circle cx="4.5" cy="12" r="1.5" fill="currentColor" />
    <circle cx="4.5" cy="17.5" r="1.5" fill="currentColor" />
  </svg>
);

export const Compass = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
    <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" fill="currentColor" />
  </svg>
);

export const Gift = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3.5" y="8.5" width="17" height="4" rx="1" stroke="currentColor" strokeWidth="2" />
    <path d="M5.5 12.5v7h13v-7M12 8.5v11M12 8.5c-1-3-5.5-4-5.5-1.5 0 1.5 3 1.5 5.5 1.5Zm0 0c1-3 5.5-4 5.5-1.5 0 1.5-3 1.5-5.5 1.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

export const People = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="9" cy="8" r="3.5" stroke="currentColor" strokeWidth="2" />
    <path d="M2.5 19.5c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18.2 14.3c1.8.8 3 2.6 3.3 5.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const Gear = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
    <path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const Plus = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export const Close = (p: P) => (
  <svg {...base} {...p}>
    <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const Search = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="10.5" cy="10.5" r="6" stroke="currentColor" strokeWidth="2" />
    <path d="m15 15 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const Repeat = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4.5 11V9.5A3.5 3.5 0 0 1 8 6h11m0 0-3-3m3 3-3 3M19.5 13v1.5A3.5 3.5 0 0 1 16 18H5m0 0 3 3m-3-3 3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Minus = (p: P) => (
  <svg {...base} {...p}>
    <path d="M6 12h12" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

export const Leaf = (p: P) => (
  <svg {...base} {...p}>
    <path d="M5 19c0-8 5-13.5 14-14-.5 9-6 14-14 14Zm0 0 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Flag = (p: P) => (
  <svg {...base} {...p}>
    <path d="M6 21V4m0 0h10.5l-2 4 2 4H6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="currentColor" fillOpacity=".2" />
  </svg>
);
