import { expect, test } from "vitest";
import { testFixtures } from "@/test/fixtures";
import {
  emptyFilters,
  type Filters,
} from "@/features/discovery/model/discovery";
import {
  filterSelections,
  previewFilters,
} from "@/features/discovery/model/filter-feedback";
const { build } = testFixtures();
const genres = [
  { slug: "rock", name: "Rock", parentSlug: null },
  { slug: "jazz", name: "Jazz", parentSlug: null },
];
const vocabulary = {
  genres,
  topics: [{ slug: "food-and-drink", name: "Food & drink", parentSlug: null }],
  formats: [{ slug: "openair", name: "Open-air", parentSlug: null }],
};
const now = new Date("2026-10-01T12:00:00Z");

test("selection labels show readable dates, classifications and ranges", () => {
  const filters: Filters = {
    ...emptyFilters(),
    q: "Field",
    topics: ["food-and-drink"],
    genres: ["rock", "jazz"],
    formats: ["openair"],
    sizes: ["lt-1000", "gte-50000"],
    from: "2027-08-01",
    to: "2027-08-31",
    durationMin: 4,
  };
  const chips = filterSelections(filters, vocabulary);
  expect(chips.map((chip) => chip.label)).toEqual([
    "Field",
    "1 Aug 2027 – 31 Aug 2027",
    "Food & drink",
    "Rock",
    "Jazz",
    "Open-air",
    "4 or more days",
    "Under 1,000",
    "50,000+",
  ]);
  expect(
    filterSelections({ ...emptyFilters(), durationMax: 1 }, vocabulary).map(
      (chip) => chip.label,
    ),
  ).toEqual(["Up to 1 day"]);
  expect(
    filterSelections(
      { ...emptyFilters(), durationMin: 1, durationMax: 1 },
      vocabulary,
    )[0].label,
  ).toBe("1 day");
  expect(
    filterSelections(
      { ...emptyFilters(), durationMin: 2, durationMax: 3 },
      vocabulary,
    )[0].label,
  ).toBe("2–3 days");
});

test("preview counts total inventory with normalized matching, history and overlap", () => {
  const summaries = [
    build.summary({
      id: "mapped",
      eventName: "Field Days",
      locality: "Lisbon",
      latitude: 38,
      longitude: -9,
      startsOn: "2025-07-01",
      endsOn: "2025-07-03",
    }),
    build.summary({
      id: "unlocated",
      eventName: "Field Days",
      locality: "Lisbon",
      latitude: null,
      longitude: null,
      startsOn: "2025-07-02",
      endsOn: "2025-07-02",
    }),
    build.summary({
      id: "future",
      startsOn: "2027-07-01",
      endsOn: "2027-07-03",
    }),
  ];
  const pending = {
    ...emptyFilters(),
    q: " field  days ",
    from: "2025-07-02",
    to: "2025-07-02",
  };
  expect(previewFilters(summaries, pending, vocabulary, now)).toEqual({
    count: 2,
    error: null,
  });
  expect(
    previewFilters(summaries, { ...pending, q: "unlisted" }, vocabulary, now),
  ).toEqual({ count: 0, error: null });
  expect(
    previewFilters(summaries, { ...pending, to: "" }, vocabulary, now),
  ).toEqual({
    count: null,
    error: expect.stringContaining("date range"),
  });
  expect(
    previewFilters(
      summaries,
      { ...emptyFilters(), durationMin: 4, durationMax: 3 },
      vocabulary,
      now,
    ).error,
  ).toContain("duration bounds");
  expect(previewFilters(summaries, emptyFilters(), vocabulary, now).count).toBe(
    1,
  );
  expect(
    previewFilters(
      [
        ...summaries,
        build.summary({ startsOn: "2027-07-01", endsOn: "2027-07-03" }),
      ],
      emptyFilters(),
      vocabulary,
      now,
    ).count,
  ).toBe(2);
});
