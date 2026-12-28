import { expect, test } from "vitest";
import { testFixtures } from "@/test/fixtures";
import { mapFeatures } from "./discovery-map";
import { mapBounds } from "../model/map-area";

const { build } = testFixtures();

test("map features retain point identity and exclude unlocated summaries", () => {
  const located = build.summary({
    id: "located",
    latitude: 0,
    longitude: -9,
  });
  const unlocated = build.summary({
    id: "unlocated",
    latitude: null,
    longitude: null,
  });
  expect(
    mapFeatures([located, unlocated], () => ({ markerIcon: "other" })),
  ).toEqual({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: "located",
        geometry: { type: "Point", coordinates: [-9, 0] },
        properties: {
          id: "located",
          markerIcon: "other",
        },
      },
    ],
  });
});

test("map bounds keep date line neighbors together and ignore unlocated editions", () => {
  const eastern = build.summary({ latitude: 2, longitude: 179 });
  const western = build.summary({ latitude: -3, longitude: -179 });
  const unlocated = build.summary({ latitude: null, longitude: null });
  expect(mapBounds([eastern, western, unlocated])).toEqual({
    west: 179,
    east: 181,
    south: -3,
    north: 2,
  });
  expect(mapBounds([unlocated])).toBeNull();
});
