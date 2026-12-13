import { expect, test } from "vitest";
import { testFixtures } from "@/test/fixtures";
import { editionMapModel, neutralGenre } from "./festival-genres";
import { neutralTopic } from "./map-topics";

const { build } = testFixtures();
const terms = [
  { slug: "blues", name: "Blues" },
  { slug: "country", name: "Country" },
  { slug: "electronic", name: "Electronic" },
  { slug: "hardstyle", name: "Hardstyle", parentSlug: "electronic" },
  { slug: "house", name: "House", parentSlug: "electronic" },
  { slug: "deep-house", name: "Deep House", parentSlug: "house" },
  { slug: "techno", name: "Techno", parentSlug: "electronic" },
  { slug: "jazz", name: "Jazz" },
  { slug: "folk", name: "Folk" },
  { slug: "rock", name: "Rock" },
  { slug: "metal", name: "Metal" },
  { slug: "black-metal", name: "Black Metal", parentSlug: "metal" },
  { slug: "doom-metal", name: "Doom Metal", parentSlug: "metal" },
  { slug: "punk", name: "Punk" },
  { slug: "reggae", name: "Reggae" },
  { slug: "hip-hop-rap", name: "Hip-hop / rap" },
  { slug: "classical", name: "Classical" },
  { slug: "rare", name: "Rare genre" },
];
const topics = {
  terms: [
    { slug: "music", name: "Music" },
    { slug: "food-and-drink", name: "Food & drink" },
    { slug: "wine", name: "Wine", parentSlug: "food-and-drink" },
  ],
  selected: [],
};

function model(selected: string[] = []) {
  return editionMapModel({ terms, selected }, topics);
}

function editionMarker(genres: string[], selected: string[] = []) {
  return model(selected).editionMarker(
    build.summary({ topics: ["music"], genres }),
  );
}

test("single markers distinguish the scope of assigned genres and show active ancestors", () => {
  expect(editionMarker([])).toMatchObject({
    marker: { slug: "other" },
    detailLabel: "",
  });
  expect(editionMarker(["house"])).toMatchObject({
    marker: { slug: "electronic" },
    detailLabel: "House",
  });
  expect(editionMarker(["black-metal", "doom-metal"])).toMatchObject({
    marker: { slug: "metal" },
    detailLabel: "Black Metal · Doom Metal",
  });
  expect(editionMarker(["black-metal", "punk"])).toMatchObject({
    marker: { pair: [{ slug: "metal" }, { slug: "punk" }] },
    detailLabel: "Black Metal · Punk",
  });
  expect(editionMarker(["black-metal", "punk"], ["metal"])).toMatchObject({
    marker: { slug: "metal" },
    detailLabel: "Metal",
  });
  expect(editionMarker(["jazz", "folk"])).toMatchObject({
    marker: { pair: [{ slug: "jazz" }, { slug: "folk" }] },
    detailLabel: "Jazz · Folk",
  });
  expect(editionMarker(["hardstyle", "house", "techno"])).toMatchObject({
    marker: { slug: "electronic" },
    detailLabel: "3 genres",
    detailNames: "Hardstyle · House · Techno",
  });
  expect(editionMarker(["deep-house", "techno", "reggae"])).toMatchObject({
    marker: { pair: [{ slug: "electronic" }, { slug: "reggae" }] },
    detailLabel: "3 genres",
    detailNames: "Deep House · Techno · Reggae",
  });
  expect(
    editionMarker(["jazz", "folk", "house", "rock", "rare"]),
  ).toMatchObject({
    marker: { slug: "other" },
    detailLabel: "5 genres",
  });
  expect(editionMarker(["rare"])).toMatchObject({
    marker: { slug: "other" },
    detailLabel: "Rare genre",
  });
  expect(editionMarker(["jazz", "house"], ["electronic"])).toMatchObject({
    marker: { slug: "electronic" },
    detailLabel: "Electronic",
    hasActiveCategory: true,
  });
  expect(
    model().point(
      build.summary({
        topics: ["music"],
        genres: ["electronic", "house", "rare"],
      }),
    ),
  ).toMatchObject({
    electronic: 1,
    otherCategoryCount: 1,
  });
});

test("music topics use genre symbols and other topics use their family symbol", () => {
  for (const slug of ["metal", "country", "punk", "blues", "reggae"]) {
    expect(editionMarker([slug]).marker.slug).toBe(slug);
  }
  expect(editionMarker(["hip-hop-rap"])).toMatchObject({
    marker: { slug: "hip-hop-rap" },
    detailLabel: "Hip-hop / rap",
  });
  expect(editionMarker(["classical"])).toMatchObject({
    marker: { slug: "classical" },
    detailLabel: "Classical",
  });
  const wine = build.summary({ topics: ["wine"], genres: ["jazz"] });
  expect(model().editionMarker(wine)).toMatchObject({
    marker: { slug: "food-and-drink" },
    detailLabel: "Wine",
  });
  const filtered = editionMapModel(
    { terms, selected: ["jazz"] },
    { ...topics, selected: ["food-and-drink"] },
  );
  expect(filtered.editionMarker(wine)).toEqual({
    marker: expect.objectContaining({ slug: "food-and-drink" }),
    detailLabel: "Food & drink",
    detailNames: "Wine",
    hasActiveCategory: false,
  });
  expect(filtered.point(wine)).toMatchObject({
    jazz: 0,
    jazzSelected: 0,
    otherCategoryCount: 0,
    hasActiveCategory: false,
  });
  expect(
    model().editionMarker(build.summary({ genres: ["jazz"] })),
  ).toMatchObject({
    marker: { slug: "other-topic" },
    detailLabel: "",
  });
});

test("a topic filter selects its family when a conference has several topics", () => {
  const terms = [
    { slug: "software-engineering", name: "Software Engineering" },
    {
      slug: "frontend-development",
      name: "Frontend Development",
      parentSlug: "software-engineering",
    },
    {
      slug: "backend-development",
      name: "Backend Development",
      parentSlug: "software-engineering",
    },
    { slug: "security", name: "Security" },
    { slug: "testing-qa", name: "Testing & QA" },
  ];
  const assigned = ["frontend-development", "security"];
  const it = editionMapModel(undefined, { terms, selected: [] });
  expect(it.editionMarker(build.summary({ topics: assigned }))).toMatchObject({
    marker: {
      pair: [{ slug: "software-engineering" }, { slug: "security" }],
    },
    detailLabel: "Frontend Development · Security",
  });
  expect(
    it.editionMarker(
      build.summary({
        topics: ["frontend-development", "backend-development"],
      }),
    ),
  ).toMatchObject({
    marker: { slug: "software-engineering" },
    detailLabel: "Frontend Development · Backend Development",
  });
  expect(
    editionMapModel(undefined, {
      terms,
      selected: ["software-engineering"],
    }).editionMarker(build.summary({ topics: assigned })),
  ).toMatchObject({
    marker: { slug: "software-engineering" },
    detailLabel: "Software Engineering",
    detailNames: "Frontend Development · Security",
  });
  const threeTopics = build.summary({ topics: [...assigned, "testing-qa"] });
  expect(it.editionMarker(threeTopics)).toMatchObject({
    marker: { slug: "other-topic" },
    detailLabel: "3 topics",
  });
  expect(it.ring(it.point(threeTopics)).shown.map(({ slug }) => slug)).toEqual([
    "security",
    "software-engineering",
    "testing-qa",
  ]);
});

test("music festivals show only genres even when another topic matches a filter", () => {
  const musicChild = {
    slug: "live-music",
    name: "Live Music",
    parentSlug: "music",
  };
  const topicTerms = [...topics.terms, musicChild];
  const model = editionMapModel(
    { terms, selected: [] },
    { terms: topicTerms, selected: ["wine"] },
  );
  const edition = build.summary({
    topics: ["live-music", "wine"],
    genres: ["jazz", "folk"],
  });
  expect(model.editionMarker(edition)).toMatchObject({
    marker: { pair: [{ slug: "jazz" }, { slug: "folk" }] },
    detailLabel: "Jazz · Folk",
    detailNames: "Jazz · Folk",
  });
  const filtered = editionMapModel(
    { terms, selected: ["jazz"] },
    { terms: topicTerms, selected: ["wine"] },
  );
  expect(filtered.editionMarker(edition)).toMatchObject({
    marker: { slug: "jazz" },
    detailLabel: "Jazz",
  });
  expect(
    model.ring(model.point(edition)).shown.map(({ slug }) => slug),
  ).toEqual(["folk", "jazz"]);
});

test("group rings rank families, break ties by slug, and give selected families priority", () => {
  const counters = {
    electronic: 5,
    folk: 5,
    jazz: 6,
    rock: 1,
    otherCategoryCount: 1,
  };
  const unfiltered = model().ring(counters);
  expect(unfiltered.shown.map(({ slug }) => slug)).toEqual([
    "jazz",
    "electronic",
    "folk",
  ]);
  expect(unfiltered.colors.at(-1)).toBe(neutralGenre.color);
  const filtered = model(["rock", "rare"]).ring({
    ...counters,
    rockSelected: 1,
    activeOtherCategories: "|rare|rare",
  });
  expect(filtered.shown.map(({ slug }) => slug)).toEqual([
    "rock",
    "jazz",
    "electronic",
  ]);
  expect(filtered.activeOtherNames).toBe("Rare genre");
});

test("a selected child gives its family priority only where the child matches", () => {
  const genres = model(["house", "jazz"]);
  const marker = genres.point(
    build.summary({ topics: ["music"], genres: ["electronic", "jazz"] }),
  );
  expect(marker).toMatchObject({
    electronic: 1,
    electronicSelected: 0,
    jazzSelected: 1,
  });
  const ring = genres.ring({ ...marker, folk: 3, rock: 2 });
  expect(ring.shown.map(({ slug }) => slug)).toEqual(["jazz", "folk", "rock"]);
});

test("the General Tech ring sector differs from the overflow sector", () => {
  const it = editionMapModel(undefined, { terms: [], selected: [] });
  const { colors } = it.ring({ "general-tech": 1, otherCategoryCount: 1 });
  expect(colors).toHaveLength(2);
  expect(colors.at(-1)).toBe(neutralTopic.color);
  expect(colors[0]).not.toBe(colors[1]);
});
