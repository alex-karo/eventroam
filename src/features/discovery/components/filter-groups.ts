export const filterGroups = [
  { id: "topic", label: "Topic", icon: "tag" },
  { id: "genre", label: "Music", icon: "music" },
  { id: "more", label: "More", icon: "sliders" },
] as const;

export type FilterGroup = (typeof filterGroups)[number]["id"];
