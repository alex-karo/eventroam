import type { ReactNode } from "react";

const calendarFrame = (
  <>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M16 3v4M8 3v4M3 11h18" />
  </>
);
const placeOutline = "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z";

const paths: Record<string, ReactNode> = {
  close: <path d="m6 6 12 12M6 18 18 6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  list: (
    <>
      <path d="M10 6h10M10 12h10M10 18h10" />
      <path d="M5 6h.01M5 12h.01M5 18h.01" strokeWidth="3" />
    </>
  ),
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  "arrow-right": <path d="M5 12h14m-5-5 5 5-5 5" />,
  "arrow-left": <path d="M19 12H5m7 7-7-7 7-7" />,
  "arrow-up-right": <path d="m8 16 9-9m-7 0h7v7" />,
  "new-page": (
    <>
      <path d="M14 3h7v7M21 3l-9 9" />
      <path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  tag: (
    <>
      <path d="M3 4v7l9 9a2 2 0 0 0 2.8 0l5.2-5.2a2 2 0 0 0 0-2.8L11 3H4a1 1 0 0 0-1 1Z" />
      <circle cx="7.5" cy="7.5" r="1" />
    </>
  ),
  "list-tree": <path d="M4 5h16M6 9v9m0-7h4m-4 7h4m4-7h6m-6 7h6" />,
  code: <path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18" />,
  reset: (
    <>
      <path d="M3 10a9 9 0 1 1 1 7M3 4v6h6" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l12-2v13M9 9l12-2" />
      <ellipse cx="6" cy="18" rx="3" ry="3" />
      <ellipse cx="18" cy="16" rx="3" ry="3" />
    </>
  ),
  sliders: (
    <>
      <path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h3m4 0h11" />
      <circle cx="8" cy="6" r="2" />
      <circle cx="16" cy="12" r="2" />
      <circle cx="8" cy="18" r="2" />
    </>
  ),
  plus: <path d="M5 12h14M12 5v14" />,
  minus: <path d="M5 12h14" />,
  ellipsis: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7h.01" />
    </>
  ),
  calendar: calendarFrame,
  "calendar-question": (
    <>
      {calendarFrame}
      <path d="M10 14.1c.3-1 1.1-1.5 2-1.5 1.1 0 1.9.7 1.9 1.6 0 1.1-1.9 1.4-1.9 2.3m0 2.2h.01" />
    </>
  ),
  languages: (
    <>
      <path d="M2 5h12M7 2l1 3M5 8l6 6M4 14c4-2 7-5 8-9" />
      <path d="m13 22 4.5-10L22 22m-7.5-4h6" />
    </>
  ),
  place: (
    <>
      <path d={placeOutline} />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  "place-approximate": (
    <>
      <path d={placeOutline} strokeDasharray="2.4 2.6" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  ticket: (
    <>
      <path d="M3 7h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4Z" />
      <path d="M15 7v3m0 3v2m0 2v2" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M21 21v-3a6 6 0 0 0-4-5" />
    </>
  ),
  hybrid: (
    <>
      <rect x="10" y="3" width="12" height="10" rx="2" />
      <path d="M16 13v5m-4 0h8" />
      <circle cx="5.5" cy="12" r="2.5" />
      <path d="M1.5 21v-1a4 4 0 0 1 8 0v1" />
    </>
  ),
  official_site: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </>
  ),
  tiktok: <path d="M14 3v12a4 4 0 1 1-4-4M14 3c0 4 3 6 7 6" />,
  map: (
    <>
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17 7h.01" />
    </>
  ),
  facebook: (
    <path d="M14 21v-8h3l1-4h-4V7a2 2 0 0 1 2-2h2V2h-3a5 5 0 0 0-5 5v2H7v4h3v8" />
  ),
  x: <path d="m4 3 16 18h-5L4 3h5l11 18M20 3 4 21" />,
  youtube: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="4" />
      <path d="m10 9 5 3-5 3Z" />
    </>
  ),
  telegram: <path d="m2 10 20-7-4 18-6-6-4 3 1-6 10-7-13 8Z" />,
  soundcloud: (
    <>
      <path d="M3 13v5m4-9v9m4-12v12m4-10a5 5 0 0 1 5 5 3 3 0 0 1 0 6h-5Z" />
    </>
  ),
  spotify: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M6 9q6-3 12 0M7 12q5-2 10 0M8 15q4-1 8 0" />
    </>
  ),
  email: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </>
  ),
  link: (
    <>
      <path
        d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0"
        transform="translate(0 0) scale(.9)"
      />
    </>
  ),
};
export function Icon({ name }: Readonly<{ name: string }>) {
  return (
    <svg
      className="fact-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] ?? paths.link}
    </svg>
  );
}
