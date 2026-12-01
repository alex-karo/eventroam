import type { HomeScope } from "@/catalog/domain/vocabulary";

const more = { id: "more", label: "More", icon: "sliders" } as const;
const groups = {
  it: [
    { id: "topic", label: "Topics", icon: "list-tree" },
    { id: "technology", label: "Tech", icon: "code" },
    more,
  ],
  festivals: [
    { id: "topic", label: "Topic", icon: "tag" },
    { id: "genre", label: "Music", icon: "music" },
    more,
  ],
} as const;
export type FilterGroup = (typeof groups)[HomeScope][number]["id"];
export function filterGroups(scope: HomeScope) {
  return groups[scope];
}
