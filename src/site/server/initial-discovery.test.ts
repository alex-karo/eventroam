import { expect, test } from "vitest";
import { filterMapArea } from "@/features/discovery/model/map-area";
import { initialDiscovery } from "./initial-discovery";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";

test.each(["festivals", "it"] as const)(
  "initial %s selection uses the country, worldwide fallback, and URL filters",
  (scope) => {
    const { client } = testDatabase();
    const fx = testFixtures(client);
    const {
      editions: [mainland],
    } = fx.publishedEvent({
      event: { homeScope: scope, canonicalName: "Mainland Event" },
      editions: [
        { latitude: 38.72, longitude: -9.14, coordinatePrecision: "locality" },
      ],
    });
    const {
      editions: [island],
    } = fx.publishedEvent({
      event: { homeScope: scope, canonicalName: "Island Event" },
      editions: [
        { latitude: 38.66, longitude: -27.22, coordinatePrecision: "locality" },
      ],
    });
    for (let index = 0; index < 43; index += 1) {
      fx.publishedEvent({ event: { homeScope: scope } });
    }
    const {
      editions: [ongoing],
    } = fx.publishedEvent({
      event: { homeScope: scope, canonicalName: "Ongoing Event" },
      editions: [
        {
          countryCode: "US",
          timeZone: "America/Los_Angeles",
          startsOn: "2026-12-01",
          endsOn: "2026-12-07",
        },
      ],
    });
    const {
      editions: [past],
    } = fx.publishedEvent({
      event: { homeScope: scope, canonicalName: "Past Event" },
      editions: [{ startsOn: "2025-08-01" }],
    });
    fx.publishedEvent({
      event: {
        homeScope: scope === "it" ? "festivals" : "it",
        canonicalName: "Other Catalog",
      },
    });
    const now = new Date("2026-12-08T01:00:00Z");
    const load = (country: string | null, query = "") =>
      initialDiscovery(client, scope, new URLSearchParams(query), country, now);

    const local = load("PT");
    expect(local.catalog.summaries).toHaveLength(45);
    expect(
      local.catalog.summaries.every(({ countryCode }) => countryCode === "PT"),
    ).toBe(true);
    expect(local.catalog.summaries.map(({ id }) => id)).toContain(island.id);
    expect(local.mapView.bounds).not.toBeNull();
    expect(
      filterMapArea(local.catalog.summaries, local.mapView.bounds!).map(
        ({ id }) => id,
      ),
    ).toEqual([mainland.id]);

    const filteredIsland = load("PT", "q=Island");
    expect(filteredIsland.mapView.bounds).toMatchObject({
      west: expect.closeTo(-27.22),
      east: expect.closeTo(-27.22),
      south: 38.66,
      north: 38.66,
    });

    for (const country of [null, "XX", "DE"]) {
      const worldwide = load(country);
      expect(worldwide.mapView.bounds).toBeNull();
      expect(worldwide.catalog.summaries).toHaveLength(40);
      expect(worldwide.catalog.summaries[0].id).toBe(ongoing.id);
    }
    expect(load("US").catalog.summaries.map(({ id }) => id)).toEqual([
      ongoing.id,
    ]);
    const filtered = load("PT", "q=Ongoing");
    expect(filtered.catalog.summaries.map(({ id }) => id)).toEqual([
      ongoing.id,
    ]);
    expect(load("US", "q=Test").catalog.summaries).toHaveLength(40);
    expect(
      load("US", "from=2025-07-01&to=2025-09-01").catalog.summaries.map(
        ({ id }) => id,
      ),
    ).toEqual([past.id]);
    expect(load("PT", "from=invalid").error).toBeTruthy();
  },
);
