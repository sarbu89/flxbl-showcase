import type { JSX } from 'preact';

export type IconName =
  | 'overview'
  | 'pipeline'
  | 'briefcase'
  | 'users'
  | 'building'
  | 'calendar'
  | 'plus'
  | 'search'
  | 'chevronDown'
  | 'chevronLeft'
  | 'chevronRight'
  | 'arrowRight'
  | 'arrowUpRight'
  | 'close'
  | 'check'
  | 'star'
  | 'spark'
  | 'clock'
  | 'video'
  | 'phone'
  | 'pin'
  | 'mail'
  | 'filter'
  | 'refresh'
  | 'external'
  | 'userPlus'
  | 'note'
  | 'logout'
  | 'sliders'
  | 'trend'
  | 'flag'
  | 'spinner'
  | 'briefcasePlus'
  | 'alert';

const PATHS: Record<IconName, JSX.Element> = {
  overview: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
    </>
  ),
  pipeline: (
    <>
      <rect x="3" y="4" width="5" height="16" rx="1.8" />
      <rect x="9.5" y="4" width="5" height="11" rx="1.8" />
      <rect x="16" y="4" width="5" height="7" rx="1.8" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7.5" width="18" height="12" rx="2.4" />
      <path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5" />
      <path d="M3 12.5h18" />
    </>
  ),
  briefcasePlus: (
    <>
      <path d="M9 7.5V6a2 2 0 0 1 2-2h2.5a2 2 0 0 1 2 2v1.5" />
      <path d="M3.5 12.5V9.8a2.3 2.3 0 0 1 2.3-2.3h12.4a2.3 2.3 0 0 1 2.3 2.3v7.9a2.3 2.3 0 0 1-2.3 2.3H8" />
      <path d="M3 12.5h7" />
      <path d="M6 17.5v6M3 20.5h6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.4" />
      <path d="M2.8 20c.5-3.4 3-5.3 6.2-5.3s5.7 1.9 6.2 5.3" />
      <path d="M16 4.9a3.4 3.4 0 0 1 0 6.4" />
      <path d="M18 15.2c2 .7 3.2 2.3 3.5 4.8" />
    </>
  ),
  building: (
    <>
      <path d="M4 21V5.2a1.2 1.2 0 0 1 1.2-1.2h7.6A1.2 1.2 0 0 1 14 5.2V21" />
      <path d="M14 9.5h4.8A1.2 1.2 0 0 1 20 10.7V21" />
      <path d="M2.5 21h19" />
      <path d="M7.5 8h2M10.5 8h0M7.5 12h2M10.5 12h0M7.5 16h2M10.5 16h0M16.5 13.5h1M16.5 17h1" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.2" y="5" width="17.6" height="15.6" rx="2.6" />
      <path d="M3.2 10h17.6" />
      <path d="M8 3v4M16 3v4" />
      <path d="M7.6 14h2M11 14h2M14.4 14h2M7.6 17.2h2M11 17.2h2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.6" />
      <path d="m16 16 4.6 4.6" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronLeft: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  chevronRight: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  arrowRight: (
    <>
      <path d="M4 12h15.5" />
      <path d="m13.5 6 6 6-6 6" />
    </>
  ),
  arrowUpRight: (
    <>
      <path d="M6.5 17.5 17.5 6.5" />
      <path d="M8 6.5h9.5V16" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m4.5 12.8 4.8 4.8L19.5 6.8" />,
  star: <path d="m12 3.4 2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.7l6-.8L12 3.4Z" />,
  spark: (
    <>
      <path d="M12 3.5 13.9 9l5.6 2-5.6 2L12 18.5 10.1 13l-5.6-2 5.6-2L12 3.5Z" />
      <path d="M19 16.5v4M17 18.5h4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.2v5.1l3.3 2" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="6.4" width="12.4" height="11.2" rx="2.4" />
      <path d="m15.4 10.5 5.6-3.2v9.4l-5.6-3.2" />
    </>
  ),
  phone: <path d="M6.6 3.8h2.6l1.6 4.2-2 1.5a11.4 11.4 0 0 0 5.7 5.7l1.5-2 4.2 1.6v2.6a1.7 1.7 0 0 1-1.9 1.7C10.6 18.5 5.5 13.4 4.9 5.7a1.7 1.7 0 0 1 1.7-1.9Z" />,
  pin: (
    <>
      <path d="M12 21s-6.6-5.6-6.6-10.6a6.6 6.6 0 0 1 13.2 0C18.6 15.4 12 21 12 21Z" />
      <circle cx="12" cy="10.2" r="2.4" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.2" width="18" height="13.6" rx="2.4" />
      <path d="m3.8 7 8.2 6 8.2-6" />
    </>
  ),
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  refresh: (
    <>
      <path d="M20 11.5a8 8 0 0 0-13.9-4.8L4 8.7" />
      <path d="M4 4.5v4.2h4.2" />
      <path d="M4 12.5a8 8 0 0 0 13.9 4.8L20 15.3" />
      <path d="M20 19.5v-4.2h-4.2" />
    </>
  ),
  external: (
    <>
      <path d="M13 5h6v6" />
      <path d="M19 5 10 14" />
      <path d="M9 6H6.4A2.4 2.4 0 0 0 4 8.4v9.2A2.4 2.4 0 0 0 6.4 20h9.2a2.4 2.4 0 0 0 2.4-2.4V15" />
    </>
  ),
  userPlus: (
    <>
      <circle cx="10" cy="8" r="3.6" />
      <path d="M3.4 20c.5-3.5 3.1-5.4 6.6-5.4 1.2 0 2.3.2 3.3.7" />
      <path d="M18.5 13.5v6M15.5 16.5h6" />
    </>
  ),
  note: (
    <>
      <path d="M5 3.8h10l4 4.2v12.2H5V3.8Z" />
      <path d="M15 3.8V8h4" />
      <path d="M8.4 12.4h7.2M8.4 16h5" />
    </>
  ),
  logout: (
    <>
      <path d="M9.5 4H6.4A2.4 2.4 0 0 0 4 6.4v11.2A2.4 2.4 0 0 0 6.4 20h3.1" />
      <path d="M15 8.2 19 12l-4 3.8" />
      <path d="M19 12H9.5" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </>
  ),
  trend: (
    <>
      <path d="m3.5 16.5 5.5-5.5 3.6 3.6 7.9-8.1" />
      <path d="M15.5 6.5h5v5" />
    </>
  ),
  flag: (
    <>
      <path d="M5.5 21V4" />
      <path d="M5.5 5h11.2l-2 3.7 2 3.8H5.5" />
    </>
  ),
  spinner: <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5" />,
  alert: (
    <>
      <path d="M12 3.8 21.2 20H2.8L12 3.8Z" />
      <path d="M12 9.6v4.3M12 16.8v.2" />
    </>
  ),
};

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.8,
  class: className,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  class?: string;
}) {
  return (
    <svg
      class={`icon${name === 'spinner' ? ' icon-spin' : ''}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={strokeWidth}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

/** HireLoop loop mark — two interlocking arcs with an ember seed. */
export function LoopMark({ size = 34, light = false }: { size?: number; light?: boolean }) {
  const ink = light ? '#f6f1e4' : '#16382f';
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <circle cx="20" cy="20" r="19" fill={light ? 'rgba(246,241,228,0.08)' : '#16382f'} />
      <path
        d="M10.5 23.4c1.9 5.2 6.4 7.8 11 5.9 4.9-2 6.7-7.8 3.9-11.9-2.2-3.2-6.7-4.1-9.7-1.7"
        stroke={light ? '#f3b25b' : '#e9b25c'}
        stroke-width="3.2"
        stroke-linecap="round"
      />
      <circle cx="14.6" cy="15.8" r="2.9" fill="#e2643d" />
    </svg>
  );
}
