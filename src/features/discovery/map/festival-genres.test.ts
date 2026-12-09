import { expect, test } from "vitest";
import { testFixtures } from "@/test/fixtures";
import { festivalGenreModel, neutralGenre } from "./festival-genres";

const { build } = testFixtures();
const terms = [
  { slug: "electronic", name: "Electronic" },
  { slug: "house", name: "House", parentSlug: "electronic" },
  { slug: "jazz", name: "Jazz" },
  { slug: "folk", name: "Folk" },
  { slug: "rock", name: "Rock" },
  { slug: "rare", name: "Rare genre" },
];

function editionMarker(genres: string[], selected: string[] = []) {
  return festivalGenreModel({ terms, selected }).editionMarker(
    build.summary({ genres }),
  );
}

test("single markers distinguish the scope of assigned genres and show active ancestors", () => {
  expect(editionMarker([])).toMatchObject({
    marker: { slug: "other" },
    genreLabel: "",
  });
  expect(editionMarker(["house"])).toMatchObject({
    marker: { slug: "electronic" },
    genreLabel: "House",
  });
  expect(editionMarker(["jazz", "folk"])).toMatchObject({
    marker: { slug: "other" },
    genreLabel: "Jazz · Folk",
  });
  expect(
    editionMarker(["jazz", "folk", "house", "rock", "rare"]),
  ).toMatchObject({
    marker: { slug: "other" },
    genreLabel: "5 genres",
  });
  expect(editionMarker(["rare"])).toMatchObject({
    marker: { slug: "other" },
    genreLabel: "Rare genre",
  });
  expect(editionMarker(["jazz", "house"], ["electronic"])).toMatchObject({
    marker: { slug: "electronic" },
    genreLabel: "Electronic",
    hasActiveGenre: true,
  });
  const model = festivalGenreModel({ terms, selected: [] });
  expect(
    model.point(build.summary({ genres: ["electronic", "house", "rare"] })),
  ).toMatchObject({
    electronic: 1,
    otherGenreCount: 1,
  });
});

test("group rings rank families, break ties by slug, and give selected families priority", () => {
  const counters = {
    electronic: 5,
    folk: 5,
    jazz: 6,
    rock: 1,
    otherGenreCount: 1,
  };
  const unfiltered = festivalGenreModel({ terms, selected: [] }).ring(counters);
  expect(unfiltered.shown.map(({ slug }) => slug)).toEqual([
    "jazz",
    "electronic",
    "folk",
  ]);
  expect(unfiltered.colors.at(-1)).toBe(neutralGenre.color);
  const filtered = festivalGenreModel({
    terms,
    selected: ["rock", "rare"],
  }).ring({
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
  const model = festivalGenreModel({ terms, selected: ["house", "jazz"] });
  const marker = model.point(build.summary({ genres: ["electronic", "jazz"] }));
  expect(marker).toMatchObject({
    electronic: 1,
    electronicSelected: 0,
    jazzSelected: 1,
  });
  const ring = model.ring({ ...marker, folk: 3, rock: 2 });
  expect(ring.shown.map(({ slug }) => slug)).toEqual(["jazz", "folk", "rock"]);
});
