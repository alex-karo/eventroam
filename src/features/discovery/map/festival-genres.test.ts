import { expect, test } from "vitest";
import { testFixtures } from "@/test/fixtures";
import { festivalGenreModel, neutralGenre } from "./festival-genres";
import { topicMarkerModel } from "./map-topics";

const { build } = testFixtures();
const terms = [
  { slug: "blues", name: "Blues" },
  { slug: "country", name: "Country" },
  { slug: "electronic", name: "Electronic" },
  { slug: "house", name: "House", parentSlug: "electronic" },
  { slug: "jazz", name: "Jazz" },
  { slug: "folk", name: "Folk" },
  { slug: "rock", name: "Rock" },
  { slug: "metal", name: "Metal" },
  { slug: "black-metal", name: "Black Metal", parentSlug: "metal" },
  { slug: "doom-metal", name: "Doom Metal", parentSlug: "metal" },
  { slug: "punk", name: "Punk" },
  { slug: "hip-hop-rap", name: "Hip-hop / rap" },
  { slug: "classical", name: "Classical" },
  { slug: "rare", name: "Rare genre" },
];
const topics = topicMarkerModel({
  terms: [
    { slug: "music", name: "Music" },
    { slug: "food-and-drink", name: "Food & drink" },
    { slug: "wine", name: "Wine", parentSlug: "food-and-drink" },
  ],
  selected: [],
});

function model(selected: string[] = []) {
  return festivalGenreModel({ terms, selected }, topics);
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
    marker: { slug: "other" },
    detailLabel: "Black Metal · Punk",
  });
  expect(editionMarker(["black-metal", "punk"], ["metal"])).toMatchObject({
    marker: { slug: "metal" },
    detailLabel: "Metal",
  });
  expect(editionMarker(["jazz", "folk"])).toMatchObject({
    marker: { slug: "other" },
    detailLabel: "Jazz · Folk",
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
    hasActiveGenre: true,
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
    otherGenreCount: 1,
  });
});

test("music topics use genre symbols and other topics use their family symbol", () => {
  for (const slug of ["metal", "country", "punk", "blues"]) {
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
  expect(model().point(wine)).toMatchObject({ jazz: 0, otherGenreCount: 0 });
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
    { slug: "security", name: "Security" },
  ];
  const assigned = ["frontend-development", "security"];
  expect(
    topicMarkerModel({ terms, selected: [] }).editionMarker(assigned),
  ).toMatchObject({
    marker: { slug: "other-topic" },
    label: "Frontend Development · Security",
  });
  expect(
    topicMarkerModel({
      terms,
      selected: ["software-engineering"],
    }).editionMarker(assigned),
  ).toMatchObject({
    marker: { slug: "software-engineering" },
    label: "Software Engineering",
    names: "Frontend Development · Security",
  });
});

test("a child of Music keeps its genre when another topic filter is active", () => {
  const musicChild = {
    slug: "live-music",
    name: "Live Music",
    parentSlug: "music",
  };
  const model = festivalGenreModel(
    { terms, selected: [] },
    topicMarkerModel({
      terms: [{ slug: "music", name: "Music" }, musicChild],
      selected: ["wine"],
    }),
  );
  const edition = build.summary({
    topics: ["live-music", "wine"],
    genres: ["jazz"],
  });
  expect(model.editionMarker(edition)).toMatchObject({
    marker: { slug: "jazz" },
    detailLabel: "Jazz",
  });
  expect(
    model.ring(model.point(edition)).shown.map(({ slug }) => slug),
  ).toEqual(["jazz"]);
});

test("group rings rank families, break ties by slug, and give selected families priority", () => {
  const counters = {
    electronic: 5,
    folk: 5,
    jazz: 6,
    rock: 1,
    otherGenreCount: 1,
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
    activeOtherGenres: "|rare|rare",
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
