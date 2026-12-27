import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CalendarClock,
  ChevronDown,
  CircleX,
  CodeXml,
  EighthNotes,
  Ellipsis,
  ExternalLink,
  Globe,
  Info,
  Languages,
  Link,
  List,
  ListTree,
  Mail,
  MapPin,
  Menu,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  Ticket,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { createElement } from "react";

const icons = new Map<string, LucideIcon>([
  ["close", X],
  ["menu", Menu],
  ["list", List],
  ["chevron-down", ChevronDown],
  ["arrow-right", ArrowRight],
  ["arrow-left", ArrowLeft],
  ["arrow-up-right", ArrowUpRight],
  ["new-page", ExternalLink],
  ["search", Search],
  ["tag", Tag],
  ["list-tree", ListTree],
  ["code", CodeXml],
  ["reset", RotateCcw],
  ["music", EighthNotes],
  ["sliders", SlidersHorizontal],
  ["plus", Plus],
  ["minus", Minus],
  ["ellipsis", Ellipsis],
  ["info", Info],
  ["calendar", Calendar],
  ["calendar-clock", CalendarClock],
  ["circle-x", CircleX],
  ["languages", Languages],
  ["place", MapPin],
  ["ticket", Ticket],
  ["people", UsersRound],
  ["official_site", Globe],
  ["map", MapPin],
  ["email", Mail],
]);

const customPaths = new Map(
  Object.entries({
    "calendar-question": (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 11h18" />
        <path d="M10 14.1c.3-1 1.1-1.5 2-1.5 1.1 0 1.9.7 1.9 1.6 0 1.1-1.9 1.4-1.9 2.3m0 2.2h.01" />
      </>
    ),
    "place-approximate": (
      <>
        <path
          d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"
          strokeDasharray="2.4 2.6"
        />
        <circle cx="12" cy="10" r="2.5" />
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
    tiktok: <path d="M14 3v12a4 4 0 1 1-4-4M14 3c0 4 3 6 7 6" />,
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
      <path d="M3 13v5m4-9v9m4-12v12m4-10a5 5 0 0 1 5 5 3 3 0 0 1 0 6h-5Z" />
    ),
    spotify: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M6 9q6-3 12 0M7 12q5-2 10 0M8 15q4-1 8 0" />
      </>
    ),
  }),
);

const iconProps = {
  className: "fact-icon",
  width: 20,
  height: 20,
  strokeWidth: 1.7,
  "aria-hidden": true,
} as const;

export function Icon({ name }: Readonly<{ name: string }>) {
  const path = customPaths.get(name);
  if (!path) {
    return createElement(icons.get(name) ?? Link, iconProps);
  }

  return (
    <svg
      {...iconProps}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {path}
    </svg>
  );
}
