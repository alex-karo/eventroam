import { expect, test } from "vitest";
import { mapboxRequest } from "./mapbox";

test("Mapbox API requests send only the site origin as the referrer", () => {
  const url = "https://api.mapbox.com/v4/example/1/0/0.vector.pbf";
  expect(mapboxRequest(url, "Tile")).toEqual({
    url,
    referrerPolicy: "strict-origin",
  });
});

test.each([
  "https://events.mapbox.com/events/v2",
  "https://api.mapbox.com.example.org/tiles/0",
  "/tiles/0",
])("%s uses the page referrer policy", (url) => {
  expect(mapboxRequest(url)).toEqual({ url });
});
