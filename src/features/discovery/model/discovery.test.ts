import { durationDays } from "@/catalog/domain/dates";
import { expect, test } from "vitest";
import { testFixtures } from "@/test/fixtures";

const { build } = testFixtures();
import {
  sizeBand,
  emptyFilters,
  filterSummaries,
  termPickerTree,
  normalizeFilters,
  parseFilters,
  serializeFilters,
  validDate,
} from "@/features/discovery/model/discovery";
import type { DiscoveryTerm } from "@/catalog/read/contracts";

const emptyVocabulary = { genres: [], topics: [], formats: [] };

test("date validation, inclusive overlap, leap boundaries, and duration", () => {
  const now = new Date("2026-10-01T12:00:00Z");
  const summary = build.summary({
    startsOn: "2027-07-01",
    endsOn: "2027-07-03",
  });
  expect(validDate("2028-02-29")).toBe(true);
  expect(validDate("2027-02-29")).toBe(false);
  expect(durationDays("2028-02-28", "2028-03-01")).toBe(3);
  expect(
    filterSummaries(
      [summary],
      { ...emptyFilters(), from: "2027-07-03", to: "2027-07-03" },
      emptyVocabulary,
      now,
    ),
  ).toEqual([summary]);
  expect(
    filterSummaries(
      [summary],
      { ...emptyFilters(), from: "2027-07-04", to: "2027-07-04" },
      emptyVocabulary,
      now,
    ),
  ).toEqual([]);
  expect(
    filterSummaries(
      [summary],
      emptyFilters(),
      emptyVocabulary,
      new Date("2028-01-01T00:00:00Z"),
    ),
  ).toEqual([]);
});

test("the upcoming filter uses each edition's local date at the time of the search", () => {
  const date = "2027-07-03";
  const editions = [
    build.summary({
      id: "west",
      startsOn: date,
      endsOn: date,
      timeZone: "America/Los_Angeles",
    }),
    build.summary({
      id: "east",
      startsOn: date,
      endsOn: date,
      timeZone: "Asia/Tokyo",
    }),
    build.summary({ id: "utc", startsOn: date, endsOn: date, timeZone: null }),
  ];
  const upcoming = (at: string) =>
    filterSummaries(
      editions,
      emptyFilters(),
      emptyVocabulary,
      new Date(at),
    ).map(({ id }) => id);

  expect(upcoming("2027-07-04T00:30:00Z")).toEqual(["west"]);
  expect(upcoming("2027-07-04T08:00:00Z")).toEqual([]);
});

test("genre picker uses eligible inventory, groups descendants, and retains selected zero-result terms", () => {
  const vocabulary: DiscoveryTerm[] = [
    { slug: "drum-and-bass", name: "Drum & bass", parentSlug: "electronic" },
    { slug: "jazz", name: "Jazz", parentSlug: null },
    { slug: "rock", name: "Rock", parentSlug: null },
    { slug: "psytrance", name: "Psytrance", parentSlug: "electronic" },
    { slug: "electronic", name: "Electronic", parentSlug: null },
  ];
  const inventory = [
    build.summary({ id: "psytrance", genres: ["psytrance"] }),
    build.summary({ id: "rock", genres: ["rock"] }),
  ];
  const slugs = inventory.flatMap((summary) => summary.genres ?? []);
  const tree = termPickerTree(vocabulary, slugs);
  expect(tree.map((node) => node.term.slug)).toEqual(["electronic", "rock"]);
  expect(tree[0].children.map((node) => node.term.slug)).toEqual(["psytrance"]);
  expect(
    termPickerTree(vocabulary, [...slugs, "jazz"]).map(
      (node) => node.term.slug,
    ),
  ).toEqual(["electronic", "jazz", "rock"]);
  expect(
    termPickerTree(vocabulary, [...slugs, "drum-and-bass"])[0].children.map(
      (node) => node.term.slug,
    ),
  ).toEqual(["drum-and-bass", "psytrance"]);
});

test("genre ancestry, aliases, AND across groups, OR within groups, unknowns", () => {
  const now = new Date("2026-10-01T12:00:00Z");
  const genres: DiscoveryTerm[] = [
    { slug: "electronic", name: "Electronic", parentSlug: null },
    { slug: "trance", name: "Trance", parentSlug: "electronic" },
    { slug: "psytrance", name: "Psytrance", parentSlug: "electronic" },
  ];
  const vocabulary = { ...emptyVocabulary, genres };
  const summary = build.summary({
    aliases: ["Old Field Name"],
    startsOn: "2027-07-01",
    endsOn: "2027-07-03",
    sizeEstimate: 5000,
    genres: ["psytrance"],
  });
  const filters = {
    ...emptyFilters(),
    q: "old field",
    genres: ["trance", "electronic"],
    sizes: ["5000-19999" as const],
    durationMin: 3,
    durationMax: 3,
  };
  expect(filterSummaries([summary], filters, vocabulary, now)).toEqual([
    summary,
  ]);
  expect(
    filterSummaries(
      [summary],
      { ...filters, genres: ["trance"] },
      vocabulary,
      now,
    ),
  ).toEqual([]);
  expect(
    filterSummaries(
      [{ ...summary, sizeEstimate: null }],
      filters,
      vocabulary,
      now,
    ),
  ).toEqual([]);
  expect(
    filterSummaries(
      [{ ...summary, sizeEstimate: null, genres: [] }],
      emptyFilters(),
      vocabulary,
      now,
    ),
  ).toHaveLength(1);
  expect(sizeBand(999)).toBe("lt-1000");
  expect(sizeBand(1000)).toBe("1000-4999");
  expect(sizeBand(4999)).toBe("1000-4999");
  expect(sizeBand(5000)).toBe("5000-19999");
  expect(sizeBand(19999)).toBe("5000-19999");
  expect(sizeBand(20000)).toBe("20000-49999");
  expect(sizeBand(49999)).toBe("20000-49999");
  expect(sizeBand(50000)).toBe("gte-50000");
});

test("matching stays on one edition and ordering is stable", () => {
  const now = new Date("2026-10-01T12:00:00Z");
  const genres: DiscoveryTerm[] = [
    { slug: "electronic", name: "Electronic", parentSlug: null },
    { slug: "psytrance", name: "Psytrance", parentSlug: "electronic" },
  ];
  const vocabulary = { ...emptyVocabulary, genres };
  const base = build.summary({
    id: "a",
    genres: ["psytrance"],
    startsOn: "2027-07-01",
  });
  const other = build.summary({
    id: "b",
    startsOn: "2027-08-01",
    endsOn: "2027-08-02",
    genres: [],
  });
  const filters = {
    ...emptyFilters(),
    from: "2027-08-01",
    to: "2027-08-02",
    genres: ["electronic"],
  };
  expect(filterSummaries([base, other], filters, vocabulary, now)).toEqual([]);
  expect(
    filterSummaries(
      [
        { ...base, id: "z" },
        { ...base, id: "a" },
      ],
      emptyFilters(),
      vocabulary,
      now,
    ).map((s) => s.id),
  ).toEqual(["a", "z"]);
});

test("URL round trip, normalization, invalid bounds, unrelated and bbox", () => {
  const vocabulary = {
    genres: [{ slug: "psytrance", name: "Psytrance", parentSlug: null }],
    topics: [
      { slug: "music", name: "Music", parentSlug: null },
      { slug: "arts", name: "Arts", parentSlug: null },
    ],
    formats: [
      { slug: "openair", name: "Open-air", parentSlug: null },
      { slug: "indoor", name: "Indoor", parentSlug: null },
    ],
  };
  const raw = new URLSearchParams(
    "genre=psytrance&topic=music&topic=arts&topic=arts&q=%20Field%20%20Days%20&bbox=1,2,3,4&view=map&format=openair&format=indoor&format=openair",
  );
  const parsed = parseFilters(raw, vocabulary);
  expect(serializeFilters(parsed).toString()).toBe(
    "q=Field+Days&topic=arts&topic=music&genre=psytrance&format=indoor&format=openair",
  );
  expect(parseFilters(serializeFilters(parsed), vocabulary)).toEqual(parsed);
  expect(() =>
    parseFilters(
      new URLSearchParams("from=2027-02-29&to=2027-03-01"),
      vocabulary,
    ),
  ).toThrow();
  expect(() =>
    normalizeFilters(
      { ...emptyFilters(), durationMin: 4, durationMax: 3 },
      vocabulary,
    ),
  ).toThrow();
  expect(() =>
    parseFilters(new URLSearchParams("size=unknown"), vocabulary),
  ).toThrow();
  expect(() =>
    parseFilters(new URLSearchParams("topic=psytrance"), vocabulary),
  ).toThrow("Choose a known topic.");
  expect(() =>
    parseFilters(new URLSearchParams("format=music"), vocabulary),
  ).toThrow("Choose a known format.");
});

test("IT topic branches and technology choices must match the same edition", () => {
  const vocabulary = {
    topics: [
      { slug: "software", name: "Software", parentSlug: null },
      { slug: "frontend", name: "Frontend", parentSlug: "software" },
      { slug: "backend", name: "Backend", parentSlug: "software" },
      { slug: "qa", name: "QA", parentSlug: null },
    ],
    technologies: ["go", "kubernetes", "rust"].map((slug) => ({
      slug,
      name: slug,
      parentSlug: null,
    })),
  };
  const rows = [
    build.summary({
      id: "series-2026",
      eventSlug: "series",
      topics: ["frontend"],
      technologies: [],
      startsOn: "2026-03-08",
      endsOn: "2026-03-12",
    }),
    build.summary({
      id: "series-2027",
      eventSlug: "series",
      topics: ["qa"],
      technologies: ["kubernetes"],
      startsOn: "2027-03-08",
      endsOn: "2027-03-12",
    }),
    build.summary({ id: "server", topics: ["backend"], technologies: ["go"] }),
  ];
  const run = (query: string) =>
    filterSummaries(
      rows,
      parseFilters(new URLSearchParams(query), vocabulary),
      vocabulary,
      new Date("2025-01-01"),
    ).map(({ id }) => id);
  expect(run("topic=software")).toEqual(["series-2026", "server"]);
  expect(run("topic=frontend")).toEqual(["series-2026"]);
  expect(run("topic=software&technology=kubernetes")).toEqual([]);
  expect(
    run("topic=backend&topic=qa&technology=go&technology=kubernetes"),
  ).toEqual(["series-2027", "server"]);
  expect(run("technology=rust")).toEqual([]);
  expect(run("technology=kubernetes&from=2027-03-08&to=2027-03-12")).toEqual([
    "series-2027",
  ]);
  expect(run("technology=kubernetes&from=2027-04-07&to=2027-04-09")).toEqual(
    [],
  );
  expect(
    serializeFilters(
      parseFilters(
        new URLSearchParams(
          "topic=qa&technology=kubernetes&technology=go&genre=rock&format=indoor&attendanceMode=hybrid",
        ),
        vocabulary,
      ),
    ).toString(),
  ).toBe("topic=qa&technology=go&technology=kubernetes");
});
