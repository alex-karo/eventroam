import { expect, test } from "vitest";
import { initialDiscovery } from "./initial-discovery";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";

test.each(["festivals", "it"] as const)(
  "initial %s selection uses the country, worldwide fallback, and URL filters",
  (scope) => {
    const { client } = testDatabase();
    const fx = testFixtures(client);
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
    expect(local.worldOverview).toBe(false);
    expect(local.catalog.summaries).toHaveLength(43);
    expect(
      local.catalog.summaries.every(({ countryCode }) => countryCode === "PT"),
    ).toBe(true);

    for (const country of [null, "XX", "DE"]) {
      const worldwide = load(country);
      expect(worldwide.worldOverview).toBe(true);
      expect(worldwide.catalog.summaries).toHaveLength(40);
      expect(worldwide.catalog.summaries[0].id).toBe(ongoing.id);
    }
    expect(load("US").catalog.summaries.map(({ id }) => id)).toEqual([
      ongoing.id,
    ]);
    const filtered = load("PT", "q=Ongoing");
    expect(filtered.worldOverview).toBe(false);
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
