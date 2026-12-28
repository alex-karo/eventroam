import { expect, test, vi } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  publicCountryCodes,
  publicCountryEditions,
  publicEditions,
  publicEvent,
  publicEditionById,
  resolvePublicPath,
} from "@/catalog/read/public-catalog";
import {
  discoveryCatalog,
  discoveryVocabulary,
  publicSummaries,
} from "@/catalog/read/discovery";
import {
  emptyFilters,
  filterSummaries,
  parseFilters,
} from "@/features/discovery/model/discovery";
import { siteForHost, siteOrigins } from "@/site/site";

function upcoming(client: Parameters<typeof discoveryCatalog>[0], now: Date) {
  const catalog = discoveryCatalog(client);
  return filterSummaries(catalog.summaries, emptyFilters(), catalog, now);
}

test("country reads follow the Edition location and public detail rules", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const festival = fx.publishedEvent({
    event: { slug: "touring-festival" },
    editions: [
      { editionKey: "2025", startsOn: "2025-07-01", countryCode: "PT" },
      {
        editionKey: "2026",
        startsOn: "2026-07-01",
        countryCode: "FR",
        locality: null,
      },
      { editionKey: "2027", startsOn: "2027-07-01", countryCode: "PT" },
    ],
  });
  fx.assignTerm(festival.editions[0], fx.existingTerm("genre", "hardstyle"));
  fx.edition(festival.event, { countryCode: "DE" });
  fx.publishedEvent({
    event: { homeScope: "it" },
    editions: [
      { editionKey: "venue", countryCode: "FI" },
      {
        editionKey: "stream",
        countryCode: "FR",
        attendanceMode: "online_only",
      },
    ],
  });

  expect(publicCountryCodes(client, "festivals")).toEqual(["FR", "PT"]);
  expect(publicCountryCodes(client, "it")).toEqual(["FI"]);
  expect(publicCountryEditions(client, "festivals", "PT")).toMatchObject([
    { eventSlug: "touring-festival", key: "2027" },
    {
      eventSlug: "touring-festival",
      key: "2025",
      terms: expect.arrayContaining([{ facet: "genre", name: "Hardstyle" }]),
    },
  ]);
  expect(publicCountryEditions(client, "festivals", "FR")).toMatchObject([
    { eventSlug: "touring-festival", key: "2026", locality: null },
  ]);
  expect(
    publicCountryEditions(client, "it", "FI").map(({ key }) => key),
  ).toEqual(["venue"]);
  expect(publicCountryEditions(client, "it", "FR")).toEqual([]);
});

test("upcoming list and public history use their publication rules", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event: created } = fx.publishedEvent({
    editions: [
      {
        editionKey: "2025",
        startsOn: "2025-07-01",
        endsOn: "2025-07-03",
        scheduleStatus: "scheduled",
      },
      {
        editionKey: "2027",
        startsOn: "2027-07-01",
        endsOn: "2027-07-03",
        dateState: "provisional",
        scheduleStatus: "scheduled",
        locality: "Test Valley",
        latitude: null,
        longitude: null,
      },
      {
        editionKey: "2026-cancelled",
        startsOn: "2026-07-01",
        endsOn: "2026-07-03",
        scheduleStatus: "cancelled",
      },
    ],
  });
  const id = created.id;
  const list = upcoming(client, new Date("2026-10-01T12:00:00Z"));
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({
    key: "2027",
    dateState: "provisional",
    latitude: null,
    longitude: null,
    locality: "Test Valley",
  });
  const event = publicEvent(client, id)!;
  expect(event.editions[0]).toMatchObject({
    latitude: null,
    longitude: null,
    coordinatePrecision: "unknown",
    timeZone: null,
  });
  expect(event.editions.map((o) => o.key)).toEqual([
    "2027",
    "2026-cancelled",
    "2025",
  ]);
  expect(JSON.stringify(event)).not.toMatch(/operationKey|catalog_changes/);
});

test("on-demand discovery details obey publication and schedule gates", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { editions } = fx.publishedEvent({
    event: { shortDescription: "Live music outdoors. Camping is available." },
    editions: [
      { editionKey: "2027", scheduleStatus: "scheduled" },
      {
        editionKey: "2025",
        startsOn: "2025-07-01",
        scheduleStatus: "scheduled",
      },
      {
        editionKey: "2026-cancelled",
        startsOn: "2026-07-01",
        scheduleStatus: "cancelled",
      },
    ],
  });
  const [current, history, cancelled] = editions;
  expect(publicEditionById(client, current.id)).toMatchObject({
    key: "2027",
    shortDescription: "Live music outdoors. Camping is available.",
  });
  expect(publicEditionById(client, history.id)?.key).toBe("2025");
  expect(publicEditionById(client, cancelled.id)).toBeNull();
  expect(publicEditionById(client, "missing")).toBeNull();
});

test("published history and postponement retain pages but leave upcoming list", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { editions } = fx.publishedEvent({
    event: { slug: "test-field-days" },
    editions: [
      {
        editionKey: "2025",
        startsOn: "2025-07-01",
        scheduleStatus: "scheduled",
      },
      {
        editionKey: "2027",
        startsOn: "2027-07-01",
        scheduleStatus: "scheduled",
      },
      {
        editionKey: "2026-cancelled",
        startsOn: "2026-07-01",
        scheduleStatus: "cancelled",
      },
    ],
  });
  const old = editions[1];
  client
    .prepare("UPDATE editions SET schedule_status='postponed' WHERE id=?")
    .run(old.id);
  expect(upcoming(client, new Date("2026-10-01T12:00:00Z"))).toEqual([]);
  expect(
    resolvePublicPath(client, "/events/test-field-days/2027")?.edition?.status,
  ).toBe("postponed");
  expect(
    resolvePublicPath(client, "/events/test-field-days/2026-cancelled")?.edition
      ?.status,
  ).toBe("cancelled");
  expect(
    resolvePublicPath(client, "/events/test-field-days/2025")?.edition?.key,
  ).toBe("2025");
});

test("renamed addresses redirect by stored identity and hidden targets fail", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event, editions } = fx.publishedEvent({
    event: { slug: "test-field-days" },
    editions: [{ editionKey: "2027" }],
  });
  const id = event.id;
  client.prepare("UPDATE events SET slug='test-new-name' WHERE id=?").run(id);
  fx.alias(event, { path: "/events/test-new-name" });
  fx.alias(event, {
    edition: editions[0],
    path: "/events/test-new-name/2027",
  });
  expect(resolvePublicPath(client, "/events/test-field-days")?.redirect).toBe(
    true,
  );
  expect(
    resolvePublicPath(client, "/events/test-field-days/2027")?.redirect,
  ).toBe(true);
  expect(
    resolvePublicPath(client, "/events/test-new-name/2027")?.redirect,
  ).toBe(false);
  expect(resolvePublicPath(client, "/events/missing")).toBeNull();
  const edition = editions[0];
  client
    .prepare("UPDATE editions SET publication_state='withdrawn' WHERE id=?")
    .run(edition.id);
  expect(resolvePublicPath(client, "/events/test-field-days/2027")).toBeNull();
  expect(resolvePublicPath(client, "/events/test-new-name/2027")).toBeNull();
  expect(upcoming(client, new Date("2026-10-01T12:00:00Z"))).toEqual([]);
  client
    .prepare("UPDATE events SET publication_state='withdrawn' WHERE id=?")
    .run(id);
  expect(resolvePublicPath(client, "/events/test-field-days")).toBeNull();
  expect(publicEvent(client, id)).toBeNull();
});

test("scope hosts are allowlisted and canonical origins are configured", () => {
  const origins = siteOrigins({
    PUBLIC_APEX_ORIGIN: "https://eventroam.example",
    PUBLIC_IT_ORIGIN: "https://it.eventroam.example",
    PUBLIC_FESTIVALS_ORIGIN: "https://festivals.eventroam.example",
  });
  expect(siteForHost("festivals.eventroam.example", origins)).toBe("festivals");
  expect(siteForHost("eventroam.example", origins)).toBe("apex");
  expect(siteForHost("IT.eventroam.example", origins)).toBe("it");
  expect(siteForHost("it.localhost:3000", siteOrigins({}))).toBe("it");
  expect(siteForHost("unconfigured.example", origins)).toBeNull();
});

test("official links inherit by kind and private links stay outside public reads", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event, editions } = fx.publishedEvent({
    event: { slug: "test-field-days" },
    editions: [{ editionKey: "2027" }],
  });
  const edition = editions[0];
  fx.eventLink(event, {
    kind: "official_site",
    url: "https://example.org/parent",
  });
  fx.eventLink(event, {
    kind: "facebook",
    url: "https://example.org/parent-social",
  });
  fx.editionLink(edition, {
    kind: "official_site",
    url: "https://example.org/edition",
    label: "Edition site",
  });
  fx.editionLink(edition, {
    kind: "instagram",
    url: "https://example.org/private",
    official: false,
  });
  const read = resolvePublicPath(
    client,
    "/events/test-field-days/2027",
  )!.edition!;
  expect(read.links).toEqual([
    {
      kind: "facebook",
      url: "https://example.org/parent-social",
      label: null,
    },
    {
      kind: "official_site",
      url: "https://example.org/edition",
      label: "Edition site",
    },
  ]);
  expect(JSON.stringify(read)).not.toContain("example.org/private");
});

test("a published Event with no published edition has no public route", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event } = fx.publishedEvent({
    event: { slug: "test-field-days" },
    editions: [{ editionKey: "2027" }],
  });
  const id = event.id;
  client
    .prepare(
      "UPDATE editions SET publication_state='withdrawn' WHERE event_id=?",
    )
    .run(id);
  expect(publicEvent(client, id)).toBeNull();
  expect(resolvePublicPath(client, "/events/test-field-days")).toBeNull();
});

test("complete compact discovery includes history and unlocated editions, excluding cancelled", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { editions } = fx.publishedEvent({
    editions: [
      {
        editionKey: "2025",
        startsOn: "2025-07-01",
        endsOn: "2025-07-03",
        countryCode: "PT",
        scheduleStatus: "scheduled",
        latitude: null,
        longitude: null,
      },
      {
        editionKey: "2027",
        startsOn: "2027-07-01",
        endsOn: "2027-07-03",
        scheduleStatus: "scheduled",
        latitude: null,
        longitude: null,
      },
      {
        editionKey: "2026-cancelled",
        startsOn: "2026-07-01",
        scheduleStatus: "cancelled",
      },
    ],
  });
  const food = fx.existingTerm("topic", "food-and-drink");
  const wine = fx.term({
    facet: "topic",
    slug: "wine",
    name: "Wine",
    parentId: food.id,
  });
  const jazz = fx.existingTerm("genre", "jazz");
  fx.assignTerm(editions[0], wine);
  fx.assignTerm(editions[0], jazz);
  fx.assignTerm(editions[1], jazz);
  const mapped = fx.event({
    slug: "test-river-sounds",
  });
  fx.publishedEdition(mapped, {
    editionKey: "2027",
    startsOn: "2027-08-19",
    endsOn: "2027-08-21",
    scheduleStatus: "scheduled",
    countryCode: "FR",
    locality: "Lyon",
    latitude: 45.764,
    longitude: 4.8357,
    coordinatePrecision: "locality",
  });
  fx.publishEvent(mapped);
  const catalog = discoveryCatalog(client);
  expect(catalog.summaries.map((s) => s.key).sort()).toEqual([
    "2025",
    "2027",
    "2027",
  ]);
  expect(
    catalog.summaries.filter(
      (s) => s.latitude === null && s.longitude === null,
    ),
  ).toHaveLength(2);
  expect(
    catalog.summaries.filter(
      (s) => s.latitude !== null && s.longitude !== null,
    ),
  ).toHaveLength(1);
  expect(JSON.stringify(catalog)).not.toMatch(
    /price|venueAddress|description|shortDescription/,
  );
  expect(catalog.topics).toContainEqual({
    slug: "wine",
    name: "Wine",
    parentSlug: "food-and-drink",
  });
  expect(
    catalog.summaries.find((row) => row.id === editions[0].id)?.topics,
  ).toEqual(["music", "wine"]);
  expect(catalog.formats?.map((term) => term.name)).toEqual([
    "Indoor",
    "Mixed indoor/outdoor",
    "Open-air",
  ]);
  expect(
    catalog.summaries.find((row) => row.id === editions[0].id)?.formats,
  ).toEqual(["openair"]);
  const filters = parseFilters(
    new URLSearchParams(
      "from=2025-01-01&to=2027-12-31&topic=food-and-drink&genre=jazz&format=openair&durationMin=3",
    ),
    catalog,
  );
  const now = new Date("2026-10-01T12:00:00Z");
  const serverResults = filterSummaries(
    catalog.summaries,
    filters,
    catalog,
    now,
  );
  const browserCatalog = JSON.parse(JSON.stringify(catalog));
  const browserResults = filterSummaries(
    browserCatalog.summaries,
    filters,
    browserCatalog,
    now,
  );
  expect(serverResults.map((s) => s.key)).toEqual(["2025"]);
  expect(browserResults).toEqual(serverResults);
  expect(
    filterSummaries(
      catalog.summaries,
      { ...filters, formats: ["indoor"] },
      catalog,
      now,
    ),
  ).toEqual([]);
  expect(
    filterSummaries(
      catalog.summaries,
      { ...filters, genres: ["rock"] },
      catalog,
      now,
    ),
  ).toEqual([]);
});

test("public summary and detail reads batch classification and link lookup across editions", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event, editions } = fx.publishedEvent({
    editions: [
      { editionKey: "2027-a" },
      { editionKey: "2027-b" },
      { editionKey: "2027-c" },
    ],
  });
  const parent = fx.existingTerm("genre", "electronic");
  const child = fx.existingTerm("genre", "psytrance");
  const metal = fx.existingTerm("genre", "metal");
  fx.assignTerm(editions[0], child);
  fx.assignTerm(editions[0], metal);
  fx.assignTerm(editions[1], parent);
  fx.eventLink(event, { url: "https://example.org/event" });
  fx.editionLink(editions[0], {
    url: "https://example.org/edition",
  });
  fx.editionLink(editions[1], {
    url: "https://example.org/private",
    official: false,
  });
  const queries: string[] = [];
  const originalPrepare = client.prepare.bind(client);
  const prepare = vi
    .spyOn(client, "prepare")
    .mockImplementation((sql: string) => {
      const statement = originalPrepare(sql);
      const all = statement.all.bind(statement);
      const get = statement.get.bind(statement);
      statement.all = (...params) => {
        queries.push(sql);
        return all(...params);
      };
      statement.get = (...params) => {
        queries.push(sql);
        return get(...params);
      };
      return statement;
    });
  try {
    expect(discoveryVocabulary(client).genres).toEqual(
      expect.arrayContaining([
        { slug: parent.slug, name: parent.name, parentSlug: null },
        { slug: metal.slug, name: metal.name, parentSlug: null },
        { slug: child.slug, name: child.name, parentSlug: parent.slug },
      ]),
    );
    expect(queries).toHaveLength(1);
    expect(queries[0]).not.toContain("editions");
    queries.length = 0;
    const summaries = publicSummaries(client);
    expect(queries).toHaveLength(2);
    expect(summaries.find((s) => s.id === editions[0].id)?.genres).toEqual([
      "metal",
      "psytrance",
    ]);
    expect(summaries.find((s) => s.id === editions[1].id)?.genres).toEqual([
      "electronic",
    ]);
    expect(summaries.find((s) => s.id === editions[2].id)?.genres).toEqual([]);
    queries.length = 0;
    const details = publicEditions(client, event.id);
    expect(queries).toHaveLength(3);
    expect(
      details
        .find((s) => s.id === editions[0].id)
        ?.terms.filter((t) => t.facet === "genre"),
    ).toEqual([
      { facet: "genre", name: "Metal" },
      { facet: "genre", name: "Psytrance" },
    ]);
    expect(details.find((s) => s.id === editions[0].id)?.links).toEqual([
      {
        kind: "official_site",
        url: "https://example.org/edition",
        label: null,
      },
    ]);
    expect(details.find((s) => s.id === editions[1].id)?.links).toEqual([]);
    expect(details.find((s) => s.id === editions[2].id)?.links).toEqual([
      { kind: "official_site", url: "https://example.org/event", label: null },
    ]);
    fx.publishedEdition(event, {
      editionKey: "2027-d",
    });
    queries.length = 0;
    expect(publicSummaries(client)).toHaveLength(4);
    expect(queries).toHaveLength(2);
    queries.length = 0;
    expect(publicEditions(client, event.id)).toHaveLength(4);
    expect(queries).toHaveLength(3);
  } finally {
    prepare.mockRestore();
  }
});

test("discovery hides draft and withdrawn parents and editions", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event, editions } = fx.publishedEvent({
    editions: [
      { editionKey: "visible" },
      { editionKey: "draft" },
      { editionKey: "withdrawn" },
    ],
  });
  client
    .prepare("UPDATE editions SET publication_state='draft' WHERE id=?")
    .run(editions[1].id);
  client
    .prepare("UPDATE editions SET publication_state='withdrawn' WHERE id=?")
    .run(editions[2].id);
  expect(
    upcoming(client, new Date("2026-10-01T12:00:00Z")).map((s) => s.id),
  ).toEqual([editions[0].id]);
  for (const state of ["draft", "withdrawn"]) {
    client
      .prepare("UPDATE events SET publication_state=? WHERE id=?")
      .run(state, event.id);
    expect(discoveryCatalog(client).summaries).toEqual([]);
    expect(upcoming(client, new Date("2026-10-01T12:00:00Z"))).toEqual([]);
    expect(publicEditionById(client, editions[0].id)).toBeNull();
  }
});

test("public ticket categories show their own availability and hide private details", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event, editions } = fx.publishedEvent({
    editions: [{ soldOutSourceUrl: "https://example.org/sold-out" }],
  });
  client.prepare("UPDATE editions SET price_details=? WHERE id=?").run(
    JSON.stringify([
      {
        label: "Early Bird",
        amount: 120,
        currency: "EUR",
        availability: "sold_out",
        terms: "Plus fees",
        url: "https://example.org/offer",
      },
      { label: "Regular", availability: "available" },
      { label: "Late", availability: "closed" },
      { label: "Mystery", availability: "unknown" },
      { label: "Unannounced", amount: 0 },
    ]),
    editions[0].id,
  );
  const detail = publicEvent(client, event.id)!;
  const summaries = publicSummaries(client);
  expect(detail.editions[0].ticketCategories).toEqual([
    {
      label: "Early Bird",
      amount: 120,
      currency: "EUR",
      terms: "Plus fees",
      availability: "sold_out",
    },
    { label: "Regular", availability: "available" },
    { label: "Late", availability: "closed" },
    { label: "Mystery", availability: "unknown" },
    { label: "Unannounced", amount: 0 },
  ]);
  expect(detail.editions[0].status).toBe("scheduled");
  expect(detail.editions[0].soldOut).toBe(true);
  expect(summaries.map((summary) => summary.id)).toEqual([editions[0].id]);
  expect(JSON.stringify({ detail, summaries })).not.toContain(
    "ticketAvailability",
  );
  expect(JSON.stringify(summaries)).not.toMatch(/ticketCategories|soldOut/);
  expect(JSON.stringify({ detail, summaries })).not.toMatch(
    /priceDetails|price_details|example.org\/(offer|sold-out)|changedFields|operationKey|retrievedAt/,
  );
});

test("X links on either domain inherit by kind and allow an edition override", () => {
  const client = testDatabase().client;
  const fx = testFixtures(client);
  const { event, editions } = fx.publishedEvent({
    editions: [
      { editionKey: "2027" },
      { editionKey: "2028", startsOn: "2028-07-01" },
    ],
  });
  fx.eventLink(event, { kind: "x", url: "https://twitter.com/example" });
  fx.editionLink(editions[1], {
    kind: "x",
    url: "https://x.com/example2028",
  });
  const [overridden, inherited] = publicEvent(client, event.id)!.editions;
  expect(overridden.links.filter((link) => link.kind === "x")).toEqual([
    { kind: "x", url: "https://x.com/example2028", label: null },
  ]);
  expect(inherited.links.filter((link) => link.kind === "x")).toEqual([
    { kind: "x", url: "https://twitter.com/example", label: null },
  ]);
});
