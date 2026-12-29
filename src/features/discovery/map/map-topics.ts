import type { MapSymbol } from "./map-marker-symbol";

// Each symbol uses the same 24 px view box as the music symbols.
export const topicStyles: readonly MapSymbol[] = [
  {
    slug: "arts",
    color: "#823c79",
    path: "M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1-2.7H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9ZM7 12h.01M9 8h.01M13 7h.01M17 10h.01",
  },
  {
    slug: "food-and-drink",
    color: "#9b452e",
    path: "M4 3v5a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 1-5 4-5 8v2h5",
  },
  { slug: "outdoor", color: "#3d6438", path: "m2 19 7-11 4 6 3-9 6 14H2Z" },
  {
    slug: "reenactment",
    color: "#815437",
    path: `M7.3 6.8c1.6 1.1 3.4 1.8 5 2v4.5c0 3.4-1.9 6.3-5 8.2-3.1-1.9-5-4.8-5-8.2V8.8c1.6-.2 3.4-.9 5-2Z
      M16.2 13.3 18.5 6 22 2.8l.1 4.5-3.3 7.2
      M14.3 12.4l6.3 2.9m-3.2-1.5-2.6 5.9`,
  },
  {
    slug: "wellness",
    color: "#62612e",
    path: "M12 19C5 19 3 14 3 9c5 0 9 3 9 10Zm0 0c7 0 9-5 9-10-5 0-9 3-9 10Zm-3-7c0-3 1-5 3-7 2 2 3 4 3 7",
  },
  {
    slug: "moto",
    color: "#9b5224",
    strokeWidth: 1.65,
    path: `M8.6 17a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0Z
      M22.6 17a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0Z
      M19 17 14.7 5h-3M16 8.5h3v2.8h-2M5 17l5.8-5.2m-5.4-2h3.1l2.3 2
      Q12.5 7.9 15.8 8l1.5 3.8h-6.5l-.2 4.8h3.3l1.7-2.6`,
  },
  {
    slug: "snow-sports",
    color: "#2b637f",
    path: `M22.5 4.7a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0Z
      M14.4 7.7 8.4 11.6l5.5 3.2-3.8 4.1m4.3-11.2 1.5 3.6 3.6 1.3
      M2 16.3l16.5 5.6q1.6.5 3-.8`,
  },
  {
    slug: "surfing",
    color: "#126f77",
    fill: "#fff",
    path: `M12 1.7c.4 0 .7.2 1 .6 2.5 3.3 3.6 6 4.1 8.5L12 8.5l-5.1 2.3
      c.5-2.5 1.6-5.2 4.1-8.5.3-.4.6-.6 1-.6Z
      M6.7 12.2 12 9.9l5.3 2.3c.1.7.1 1.4.1 2.1L12 12l-5.4 2.3c0-.7 0-1.4.1-2.1Z
      M6.7 15.7 12 13.4l5.3 2.3c-.1 1.1-.3 2-.7 3-.2.5-.5.7-1.1.6
      -1.4-.2-2.6-.8-3.5-1.3-.9.5-2.1 1.1-3.5 1.3-.6.1-.9-.1-1.1-.6-.4-1-.6-1.9-.7-3Z
      M2.3 20.5c1.9 1.5 4 1.5 5.9 0 .4-.3.8-.3 1.2 0 1.7 1.4 3.5 1.4 5.2 0
      .4-.3.8-.3 1.2 0 1.9 1.5 4 1.5 5.9 0a.85.85 0 0 1 1.1 1.3
      c-2.3 2-4.8 2.1-7.6.4-2.1 1.4-4.3 1.4-6.4 0-2.8 1.7-5.3 1.6-7.6-.4a.85.85 0 0 1 1.1-1.3Z`,
  },
  {
    slug: "general-tech",
    color: "#405575",
    path: "M6 6h12v12H6zM9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3",
  },
  {
    slug: "tech-startups",
    color: "#8a5529",
    path: "M4 4v16h16M8 15l4-4 3 3 5-7m-5 0h5v5",
  },
  {
    slug: "software-engineering",
    color: "#255680",
    path: "m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18",
  },
  {
    slug: "cloud-devops",
    color: "#126b73",
    path: "M7 17a4 4 0 1 1 0-8 5 5 0 0 1 10-1 4.5 4.5 0 0 1 0 9H7Z",
  },
  {
    slug: "data-databases",
    color: "#325e4a",
    path: "M4 7a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v10a8 3 0 0 0 16 0V7M4 12a8 3 0 0 0 16 0",
  },
  {
    slug: "ai-machine-learning",
    color: "#6144a0",
    path: `M12 5a3 3 0 0 0-6 0 4 4 0 0 0-2.5 6.5A4.5 4.5 0 0 0 5 19a4 4 0 0 0 7-2.5
      V5a3 3 0 0 1 6 0 4 4 0 0 1 2.5 6.5A4.5 4.5 0 0 1 19 19a4 4 0 0 1-7-2.5
      M6 5q0 3 2 3M18 5q0 3-2 3M3.5 11.5Q7 11 7 15m13.5-3.5Q17 11 17 15`,
  },
  {
    slug: "security",
    color: "#9e3b50",
    path: "M6 10h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Zm2 0V7a4 4 0 0 1 8 0v3m-4 4v2",
  },
  {
    slug: "testing-qa",
    color: "#596424",
    path: "M9 4H5v16h14V4h-4M9 3h6v4H9Zm-1 11 3 3 5-6",
  },
  {
    slug: "product-management",
    color: "#8c4e15",
    strokeWidth: 2.1,
    path: "M3 4h18v16H3zM7.5 8v8m4.5-8v5m4.5-5v2",
  },
  {
    slug: "ux-ui-design",
    color: "#823c79",
    path: "M3 5h18v14H3Zm0 4h18m-12 0v10m3-6h6m-6 3h4",
  },
  {
    slug: "engineering-leadership",
    color: "#704557",
    path: "M9 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM6 20v-1a6 6 0 0 1 12 0v1M4 11h.01M20 11h.01M3 17c0-2 1-3 3-4m15 4c0-2-1-3-3-4",
  },
  {
    slug: "open-source",
    color: "#327042",
    path: "M9 20a8 8 0 1 1 6 0l-2-5a3 3 0 1 0-2 0Z",
  },
  {
    slug: "networks",
    color: "#285988",
    path: "M9 3h6v5H9ZM3 16h6v5H3Zm12 0h6v5h-6ZM12 8v4m-6 4v-4h12v4",
  },
  {
    slug: "itsm",
    color: "#576389",
    path: "M4 13v-2a8 8 0 0 1 16 0v2m-16-2h3v6H4Zm13 0h3v6h-3Zm3 6c0 3-3 4-7 4h-2",
  },
  {
    slug: "documentation",
    color: "#645b38",
    path: "M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6m-6 4h6",
  },
  {
    slug: "agile-delivery",
    color: "#426252",
    strokeWidth: 2.45,
    path: "M3 4v16h18M7 5h6M10 10h7M15 15h6",
  },
  {
    slug: "game-dev",
    color: "#69458a",
    path: "M7 8h10c3 0 4 3 4 6s-1 5-3 4l-3-3H9l-3 3c-2 1-3-1-3-4s1-6 4-6Zm0 2v4m-2-2h4m6-1h.01m3 2h.01",
  },
  {
    slug: "blockchain-web3",
    color: "#315c95",
    strokeWidth: 1.65,
    path: `M12 2l5 2.8v5.6l5 2.8v5.6l-5 2.8-5-2.8-5 2.8-5-2.8v-5.6l5-2.8V4.8z
      M7 4.8l5 2.8 5-2.8M12 7.6v5.6m-5-2.8 5 2.8 5-2.8
      M2 13.2 7 16l5-2.8 5 2.8 5-2.8M7 16v5.6m5-8.4v5.6m5-2.8v5.6`,
  },
];

export const neutralTopic: MapSymbol = {
  slug: "other-topic",
  color: "#57596b",
  path: "M3 4v7l9 9a2 2 0 0 0 2.8 0l5.2-5.2a2 2 0 0 0 0-2.8L11 3H4a1 1 0 0 0-1 1Zm4.5 3.5h.01",
};
