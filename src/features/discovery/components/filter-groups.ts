import type { HomeScope } from "@/catalog/domain/vocabulary";

const more = {
  id: "more",
  label: "More",
  icon: "sliders",
  fields: ["date", "formats", "duration", "sizes"],
} as const;
const groups = {
  it: [
    {
      id: "topic",
      label: "Topics",
      icon: "list-tree",
      field: "topics",
      searchable: true,
      showAllTerms: false,
    },
    {
      id: "technology",
      label: "Tech",
      icon: "code",
      field: "technologies",
      searchable: true,
      showAllTerms: false,
    },
    more,
  ],
  festivals: [
    {
      id: "topic",
      label: "Topic",
      icon: "tag",
      field: "topics",
      searchable: false,
      showAllTerms: true,
    },
    {
      id: "genre",
      label: "Music",
      legend: "Music genre",
      icon: "music",
      field: "genres",
      searchable: true,
      showAllTerms: false,
    },
    more,
  ],
} as const;
export type FilterGroup = (typeof groups)[HomeScope][number]["id"];
export function filterGroups(scope: HomeScope) {
  return groups[scope];
}
