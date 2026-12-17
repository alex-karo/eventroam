import { assert, expect, test } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { catalogChanges } from "@/db/schema";
import { topics } from "./evidence/contracts";
import type { GenerateRole } from "./roles/invoke";
import { prepareCatalogPlan } from "./catalog-plan";
import { initialDiagnostics } from "./stage";
import {
  readResearchEvent,
  readResearchCatalog,
} from "@/catalog/read/research";
import { applyCatalogOperation } from "@/catalog/write/apply-operation";
import {
  fixtureDependencies,
  fixtureChecks,
  fixtureTargets,
  fixtureDescriptionRole,
  fixtureLocationPlan,
  fixtureTool,
  fixtureUrl,
  wholeNumberedPage,
  set,
  clear,
  keep,
  runFixtureResearch,
} from "@/test/ingestion";

const input = {
  mode: "add" as const,
  input: "Example Fest",
  actor: "catalog-research",
  dryRun: false,
};
function fixture(scheduleStatus: "announced" | "scheduled" = "announced") {
  const { client, db } = testDatabase();
  const fx = testFixtures(client);
  const event = fx.event({
    canonicalName: "Example Fest",
    description: "Saved description",
  });
  const edition = fx.edition(event, {
    editionKey: "2027",
    editionYear: 2027,
    startsOn: "2027-07-01",
    endsOn: "2027-07-03",
    dateState: "confirmed",
    scheduleStatus,
    countryCode: "PT",
    locality: "Lisbon",
    timeZone: "Europe/Lisbon",
    sizeEstimate: 12000,
    latitude: 38.7,
    longitude: -9.1,
    coordinatePrecision: "approximate",
  });
  const general = fixtureTargets(event.id);
  general.currentOrNextEdition!.fields = {};
  const refresh = {
    mode: "refresh" as const,
    eventId: event.id,
    actor: input.actor,
    dryRun: false,
  };
  const deps = {
    ...fixtureDependencies({ general }),
    client,
    todayUtc: "2026-11-01",
    geocodingClient: async () => ({
      status: "error" as const,
      code: "provider_error" as const,
    }),
  };
  return { client, db, fx, event, edition, general, refresh, deps };
}
test.each<[string, string | RegExp]>([
  ["Sónar", "sonar"],
  ["So\u0301nar", "sonar"],
  ["Ｆｅｓｔ ２０２７", "fest-2027"],
  ["音楽祭", /^event-[a-f0-9]{12}$/],
  ["Example Fest!", /^example-fest$/],
  ["a".repeat(101), /^a{100}$/],
])(
  "creates %s with a normalized slug and unchanged name",
  async (name, slug) => {
    const { client } = testDatabase();
    const general = fixtureTargets();
    general.observedEventName = name;
    const result = await runFixtureResearch(
      { ...input, input: name },
      { client, ...fixtureDependencies({ general }) },
    );
    expect(result.errors).toEqual([]);
    expect(readResearchCatalog(client)[0].canonicalName).toBe(name);
    expect(readResearchCatalog(client)[0].slug).toMatch(slug);
  },
);
test("a removed General duplicate decision fails without catalog writes", async () => {
  const f = fixture();
  const before = readResearchEvent(f.client, f.event.id);
  const result = await runFixtureResearch(input, {
    ...f.deps,
    generateRoles: {
      general: async () => ({
        decision: "duplicate",
        eventId: f.event.id,
        observedEventName: "Revised name",
        reason: "Same organizer and Event",
        evidenceIds: ["s1-e1"],
      }),
    },
  });
  expect(result.outcome).toBe("failed");
  expect(result.operations).toEqual([]);
  expect(result.errors).not.toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
});
test("Ingestion maps grouped facts and reasons without renaming the saved Event", async () => {
  const f = fixture();
  const programme = "https://example.org/programme";
  const programmeRequest = "https://example.org/updates";
  f.fx.eventLink(f.event, { kind: "official_site", url: fixtureUrl });
  f.general.observedEventName = "Observed name";
  const classification = fixtureDescriptionRole({
    description: set("Updated description", "Official description", [
      "s1-e1",
      "s1-e2",
      "s2-e1",
    ]),
    shortDescription: set("Example Fest is a music festival.", "Preview text", [
      "s2-e1",
    ]),
  });
  f.general.currentOrNextEdition!.fields = {
    dates: set(
      { startsOn: "2027-06-10", endsOn: "2027-06-20", state: "provisional" },
      "Programme dates",
    ),
    sizeEstimate: set(15000, "Organizer attendance"),
  };
  const result = await runFixtureResearch(f.refresh, {
    ...f.deps,
    ...fixtureDependencies({
      general: f.general,
      classification,
      research: (async (_role, prompt, context) => {
        await fixtureTool(context, "inspectPage", { url: fixtureUrl });
        await fixtureTool(context, "inspectPage", { url: programmeRequest });
        return {
          checks: JSON.parse(prompt).checks.map(({ key }: { key: string }) => ({
            check: key,
            sourceIds: ["s1", "s2"],
            blocker: null,
          })),
          unresolved: [],
        };
      }) satisfies GenerateRole,
      reader: (async (_role, prompt) => {
        const quote = wholeNumberedPage(JSON.parse(prompt).page);
        return {
          overview: "Official festival information",
          coverage: { found: [], notPublished: [] },
          topics: [...topics],
          statedYears: [],
          limitations: [],
          evidence: [
            { quote, topics: [...topics] },
            { quote, topics: [...topics] },
          ],
        };
      }) satisfies GenerateRole,
      links: {
        event: {
          website: set(fixtureUrl),
          socials: {
            instagram: set(
              "https://instagram.com/example",
              "Organizer profile",
              ["s2-e1"],
            ),
          },
        },
        currentOrNextEdition: {},
        unresolved: [],
      },
    }),
    readPage: async (url, context) => {
      const page = await f.deps.readPage(url, context);
      return url === programmeRequest
        ? {
            ...page,
            finalUrl: programme,
            markdown:
              "Example Fest 2027 map. Latitude: 38.75; Longitude: -9.15",
          }
        : page;
    },
    generateLocation: async (prompt) => {
      const assignment = JSON.parse(prompt);
      const plan = fixtureLocationPlan(assignment);
      assert(plan.decision.status === "ready");
      const place = plan.decision.currentOrNextEdition!;
      place.fields.venueName = {
        action: "set",
        value: "Festival Park",
        reason: "The festival announcement names this venue",
      };
      place.evidenceIds = ["s1-e1"];
      place.coordinates = {
        action: "select",
        pointId: assignment.targetPoints.currentOrNextEdition.sourceId,
        precision: "exact",
        reason: "The festival map gives the point",
      };
      return plan;
    },
  });
  expect(result.errors).toEqual([]);
  const audit = f.db.select().from(catalogChanges).all();
  expect(audit.map(({ runId }) => runId)).toEqual(
    audit.map(() => result.runId),
  );
  expect(audit).toContainEqual(
    expect.objectContaining({
      changedFields: expect.arrayContaining([
        expect.objectContaining({
          field: "description",
          sourceUrls: [fixtureUrl, programme],
        }),
        expect.objectContaining({
          field: "short_description",
          sourceUrls: [programme],
        }),
      ]),
    }),
  );
  const auditSources = Object.fromEntries(
    audit.flatMap(({ changedFields }) =>
      changedFields.map(({ field, sourceUrls }) => [field, sourceUrls]),
    ),
  );
  expect(auditSources).toMatchObject({
    starts_on: [fixtureUrl],
    ends_on: [fixtureUrl],
    date_state: [fixtureUrl],
    links: [programme],
    venue_name: [fixtureUrl],
    latitude: [fixtureUrl, programme],
    longitude: [fixtureUrl, programme],
    coordinate_precision: [fixtureUrl, programme],
  });
  expect(JSON.stringify(result.changes)).not.toContain("sourceUrls");
  expect(result.changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        field: "description",
        explanations: ["Official description"],
      }),
      expect.objectContaining({
        field: "short_description",
        explanations: ["Preview text"],
      }),
    ]),
  );
  const saved = readResearchEvent(f.client, f.event.id)!;
  expect(saved.canonicalName).toBe("Example Fest");
  expect(saved.description).toBe("Updated description");
  expect(saved.editions[0]).toMatchObject({
    startsOn: "2027-06-10",
    endsOn: "2027-06-20",
    dateState: "provisional",
    sizeEstimate: 15000,
    timeZone: "Europe/Lisbon",
  });
  expect(result.changes).toContainEqual(
    expect.objectContaining({
      field: "starts_on",
      explanations: ["Programme dates"],
    }),
  );
});
test("explicit date, point and size clears preserve the saved time zone and country", async () => {
  const f = fixture();
  f.general.currentOrNextEdition!.fields = {
    dates: clear(),
    scheduleStatus: set("announced"),
    sizeEstimate: clear(),
  };
  const result = await runFixtureResearch(f.refresh, {
    ...f.deps,
    generateLocation: async (raw) => {
      const plan = fixtureLocationPlan(JSON.parse(raw));
      if (plan.decision.status === "ready") {
        plan.decision.currentOrNextEdition!.coordinates = {
          action: "clear",
          reason: "Old point was refuted",
        };
        plan.decision.currentOrNextEdition!.evidenceIds = ["s1-e1"];
        plan.decision.currentOrNextEdition!.fields.venueName = {
          action: "set",
          reason: "The organizer announced the venue",
          value: "Festival Park",
        };
      }
      return plan;
    },
  });
  expect(result.errors).toEqual([]);
  const changes = f.db
    .select()
    .from(catalogChanges)
    .all()
    .flatMap(({ changedFields }) => changedFields);
  for (const field of [
    "venue_name",
    "latitude",
    "longitude",
    "coordinate_precision",
  ]) {
    expect(
      changes.find((change) => change.field === field)?.sourceUrls,
    ).toEqual([fixtureUrl]);
  }
  expect(readResearchEvent(f.client, f.event.id)!.editions[0]).toMatchObject({
    startsOn: null,
    endsOn: null,
    dateState: "unknown",
    latitude: null,
    longitude: null,
    coordinatePrecision: "unknown",
    sizeEstimate: null,
    countryCode: "PT",
    timeZone: "Europe/Lisbon",
  });
});
test("Tickets converts base prices to minor units and retains free concessions without currency", async () => {
  const f = fixture();
  const reason = "The organizer lists the admission prices";
  const tickets = {
    currentOrNextEdition: {
      tickets: set(
        {
          variants: [
            { label: "Weekend", amount: 100.5, currency: "EUR" },
            { label: "Children", amount: 0 },
          ],
          basePrice: {
            kind: "exact",
            currency: "EUR",
            minAmount: 100.5,
            maxAmount: 100.5,
            coverage: "full_programme",
            qualification: "Before the event",
          },
        },
        reason,
      ),
    },
    unresolved: [],
  };
  const deps = { ...f.deps, generateRoles: { tickets: async () => tickets } };
  const result = await runFixtureResearch(f.refresh, deps);
  expect(result.errors).toEqual([]);
  const saved = readResearchEvent(f.client, f.event.id)!.editions[0];
  expect(saved.priceMinMinor).toBe(10050);
  expect(saved.priceDetails).toContainEqual(
    expect.objectContaining({ label: "Children", amount: 0 }),
  );
  expect(saved.priceDetails).toContainEqual(
    expect.objectContaining({
      label: "Weekend",
      amount: 100.5,
      currency: "EUR",
    }),
  );
  const changes = f.db
    .select()
    .from(catalogChanges)
    .all()
    .flatMap(({ changedFields }) => changedFields);
  for (const field of [
    "price_details",
    "price_kind",
    "price_currency",
    "price_min_minor",
    "price_max_minor",
    "price_coverage",
    "price_qualification",
  ]) {
    expect(
      changes.find((change) => change.field === field)?.sourceUrls,
    ).toEqual([fixtureUrl]);
    expect(result.changes).toContainEqual(
      expect.objectContaining({
        subject: f.edition.id,
        field,
        explanations: [reason],
      }),
    );
  }
  tickets.currentOrNextEdition.tickets.value.variants.reverse();
  const again = await runFixtureResearch(f.refresh, deps);
  expect(again.errors).toEqual([]);
  expect(again.changes).toEqual([]);
});
test("Tickets keeps individual offers when the base price is unknown", async () => {
  const f = fixture();
  const offer = { label: "Friday", amount: 30, currency: "EUR" };

  const result = await runFixtureResearch(f.refresh, {
    ...f.deps,
    generateRoles: {
      tickets: async () => ({
        currentOrNextEdition: {
          tickets: set({ variants: [offer], basePrice: null }),
        },
        unresolved: [],
      }),
    },
  });

  expect(result.errors).toEqual([]);
  const saved = readResearchEvent(f.client, f.event.id)!.editions[0];
  expect(saved.priceKind).toBeNull();
  expect(saved.priceDetails).toContainEqual(expect.objectContaining(offer));
});
test.each(["replace", "clear"])(
  "Classification can %s genres and keep the other saved facets",
  async (change) => {
    const f = fixture();
    const terms = f.fx.festivalTerms();
    const savedGenre = f.fx.term({ slug: "old-test-genre" });
    const genre = f.fx.term({
      id: "imported-genre-17",
      slug: "new-test-genre",
    });
    [...terms, savedGenre].forEach((term) => f.fx.assignTerm(f.edition, term));
    const result = await runFixtureResearch(f.refresh, {
      ...f.deps,
      generateRoles: {
        classification: async (_role, raw) => {
          const prompt = JSON.parse(raw);
          expect(prompt.vocabulary.genres).toContainEqual({ slug: genre.slug });
          expect(
            prompt.targets.currentOrNextEdition.saved.terms,
          ).toContainEqual({
            facet: "genre",
            slug: savedGenre.slug,
          });
          expect(raw).not.toContain(genre.id);
          expect(raw).not.toContain(savedGenre.id);
          return {
            previousEdition: null,
            currentOrNextEdition: {
              classification: set({
                genres: change === "replace" ? [genre.slug] : [],
                format: null,
              }),
            },
            unresolved: [],
          };
        },
      },
    });
    expect(result.errors).toEqual([]);
    const saved = readResearchEvent(f.client, f.event.id)!.editions[0];
    expect(saved.terms.map(({ id }) => id).sort()).toEqual(
      [...terms, ...(change === "replace" ? [genre] : [])]
        .map(({ id }) => id)
        .sort(),
    );
  },
);
test("Location relocation preserves omitted Tickets and independent General fields", async () => {
  const f = fixture();
  const result = await runFixtureResearch(f.refresh, {
    ...f.deps,
    generateLocation: async (raw) => {
      const plan = fixtureLocationPlan(JSON.parse(raw));
      if (plan.decision.status === "ready") {
        plan.decision.currentOrNextEdition!.fields.venueName = {
          action: "set",
          value: "New grounds",
          reason: "Official relocation",
        };
        plan.decision.currentOrNextEdition!.evidenceIds = ["s1-e1"];
      }
      return plan;
    },
  });
  expect(result.errors).toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)!.editions[0]).toMatchObject({
    venueName: "New grounds",
    startsOn: "2027-07-01",
    sizeEstimate: 12000,
    timeZone: "Europe/Lisbon",
  });
});
test("Links clear only the official website and keep other link kinds", async () => {
  const f = fixture();
  f.fx.eventLink(f.event, {
    kind: "official_site",
    url: "https://example.org/",
  });
  f.fx.eventLink(f.event, {
    kind: "instagram",
    url: "https://instagram.com/example",
  });
  const result = await runFixtureResearch(f.refresh, {
    ...f.deps,
    generateRoles: {
      links: async () => ({
        event: { website: clear(), socials: {} },
        currentOrNextEdition: {},
        unresolved: [],
      }),
    },
  });
  expect(result.errors).toEqual([]);
  expect(
    readResearchEvent(f.client, f.event.id)!.links.map((link) => link.kind),
  ).toEqual(["instagram"]);
});
test.each([
  { url: "https://example.org/", label: "Official website" },
  { url: "https://example.org/new", label: null },
  { url: "https://instagram.com/example", label: null },
])(
  "preserves an official website label only for the same kind and URL ($url)",
  async ({ url, label }) => {
    const f = fixture();
    const socialUrl = "https://instagram.com/example";
    const socialLabel = "Community profile";
    f.fx.eventLink(f.event, {
      kind: "official_site",
      url: "https://example.org/",
      label: "Official website",
    });
    f.fx.eventLink(f.event, {
      kind: "instagram",
      url: socialUrl,
      label: socialLabel,
    });
    const result = await runFixtureResearch(f.refresh, {
      ...f.deps,
      generateRoles: {
        links: async () => ({
          event: { website: set(url), socials: {} },
          currentOrNextEdition: {},
          unresolved: [],
        }),
      },
    });
    expect(result.errors).toEqual([]);
    expect(readResearchEvent(f.client, f.event.id)!.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "official_site", url, label }),
        expect.objectContaining({
          kind: "instagram",
          url: socialUrl,
          label: socialLabel,
        }),
      ]),
    );
  },
);
test("writer rejection rolls back links, data, audit entries and receipts together", async () => {
  const f = fixture();
  f.client.exec(
    "CREATE TRIGGER refuse_description BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'private failure'); END",
  );
  const before = readResearchEvent(f.client, f.event.id);
  const result = await runFixtureResearch(f.refresh, {
    ...f.deps,
    generateRoles: {
      classification: fixtureDescriptionRole({
        description: set("New description"),
      }),
      links: async () => ({
        event: { website: set("https://example.org/"), socials: {} },
        currentOrNextEdition: {},
        unresolved: [],
      }),
    },
  });
  expect(result.errors).toContainEqual(
    expect.objectContaining({ code: "write_failed" }),
  );
  expect(result.receipts).toEqual([]);
  expect(result.changes).toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
  expect(f.client.prepare("SELECT * FROM catalog_changes").all()).toEqual([]);
});
test("rejects a new scheduled Edition without dates before writing any changes", async () => {
  const f = fixture();
  const target = f.general.currentOrNextEdition!;
  target.editionKey = "2028";
  target.fields = { year: set(2028), scheduleStatus: set("scheduled") };
  const before = readResearchEvent(f.client, f.event.id);

  const result = await runFixtureResearch(
    {
      ...f.refresh,
      scope: {
        version: 1,
        tasks: [
          { target: "currentOrNext", fields: ["year", "scheduleStatus"] },
          { target: "event", fields: ["description"] },
        ],
      },
    },
    {
      ...f.deps,
      generateRoles: {
        general: async (_r, raw) => ({
          ...f.general,
          checks: fixtureChecks(JSON.parse(raw).assignedChecks),
        }),
        classification: fixtureDescriptionRole({
          description: set("New description"),
        }),
      },
    },
  );

  expect(result.outcome).toBe("failed");
  expect(result.errors).toContainEqual({
    code: "invalid_plan",
    stage: "validation",
    field: "currentOrNextEdition.fields.dates",
    message:
      "Edition 2028 needs a start date and an end date for status scheduled.",
  });
  expect(result.operations).toEqual([]);
  expect(result.receipts).toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
});
test.each(["starts_on", "ends_on"])(
  "rejects scheduling an Edition when the saved %s is missing",
  async (missing) => {
    const f = fixture();
    f.client
      .prepare(`UPDATE editions SET ${missing} = NULL WHERE id = ?`)
      .run(f.edition.id);
    f.general.currentOrNextEdition!.fields.scheduleStatus = set("scheduled");
    const before = readResearchEvent(f.client, f.event.id);

    const result = await runFixtureResearch(
      {
        ...f.refresh,
        scope: {
          version: 1,
          tasks: [{ target: "currentOrNext", fields: ["scheduleStatus"] }],
        },
      },
      {
        ...f.deps,
        generateRoles: {
          general: async (_r, raw) => ({
            ...f.general,
            checks: fixtureChecks(JSON.parse(raw).assignedChecks),
          }),
        },
      },
    );

    expect(result.outcome).toBe("failed");
    expect(result.errors).toContainEqual({
      code: "invalid_plan",
      stage: "validation",
      field: "currentOrNextEdition.fields.dates",
      message:
        "Edition 2027 needs a start date and an end date for status scheduled.",
    });
    expect(result.operations).toEqual([]);
    expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
  },
);
test("accepts scheduled status when the Edition keeps its saved dates", async () => {
  const f = fixture();
  f.general.currentOrNextEdition!.fields.scheduleStatus = set("scheduled");

  const result = await runFixtureResearch(f.refresh, f.deps);

  expect(result.errors).toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)!.editions[0]).toMatchObject({
    scheduleStatus: "scheduled",
    startsOn: "2027-07-01",
    endsOn: "2027-07-03",
  });
});
test("rejects clearing dates when the Edition keeps its scheduled status", async () => {
  const f = fixture("scheduled");
  f.general.currentOrNextEdition!.fields.dates = clear();
  const before = readResearchEvent(f.client, f.event.id);

  const result = await runFixtureResearch(
    {
      ...f.refresh,
      scope: {
        version: 1,
        tasks: [{ target: "currentOrNext", fields: ["dates"] }],
      },
    },
    {
      ...f.deps,
      generateRoles: {
        general: async (_r, raw) => ({
          ...f.general,
          checks: fixtureChecks(JSON.parse(raw).assignedChecks),
        }),
      },
    },
  );

  expect(result.outcome).toBe("failed");
  expect(result.errors).toContainEqual(
    expect.objectContaining({
      code: "invalid_plan",
      stage: "validation",
      message:
        "Edition 2027 needs a start date and an end date for status scheduled.",
    }),
  );
  expect(result.operations).toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
});
test("cancellation changes schedule status while omission preserves size", async () => {
  const f = fixture();
  f.general.currentOrNextEdition!.fields.scheduleStatus = set(
    "cancelled",
    "Official cancellation",
  );
  const first = await runFixtureResearch(f.refresh, f.deps);
  expect(first.errors).toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)!.editions[0]).toMatchObject({
    scheduleStatus: "cancelled",
    sizeEstimate: 12000,
  });
  const again = await runFixtureResearch(f.refresh, f.deps);
  expect(again.changes).toEqual([]);
});
test("refresh publishes an eligible draft Event and Edition with saved terms", async () => {
  const f = fixture("scheduled");
  for (const term of f.fx.festivalTerms()) {
    f.fx.assignTerm(f.edition, term);
  }

  const result = await runFixtureResearch(f.refresh, f.deps);

  expect(result.errors).toEqual([]);
  const saved = readResearchEvent(f.client, f.event.id)!;
  expect(saved.publicationState).toBe("published");
  expect(saved.editions[0].publicationState).toBe("published");
  const audit = f.db.select().from(catalogChanges).all();
  expect(audit).toHaveLength(2);
  for (const { runId, changedFields } of audit) {
    expect(runId).toBe(result.runId);
    expect(changedFields.map(({ field }) => field)).toContain(
      "publication_state",
    );
    expect(
      changedFields.every(({ sourceUrls }) => sourceUrls === undefined),
    ).toBe(true);
  }
});
test("a draft with complete facts and only event_type has no planned publication", () => {
  const f = fixture();
  const terms = f.fx.festivalTerms();
  terms.forEach((term) => f.fx.assignTerm(f.edition, term));
  const eventType = terms.find((term) => term.facet === "event_type")!;
  const keep = { action: "keep" as const, reason: "Preserve saved location" };
  const result = prepareCatalogPlan(
    {
      ...initialDiagnostics(),
      matchedEventId: f.event.id,
      eventName: f.event.canonicalName,
      targets: f.general,
      plan: {
        status: "ready",
        event: { fields: {} },
        previousEdition: null,
        currentOrNextEdition: {
          editionKey: f.edition.editionKey,
          fields: { classification: set([eventType.id]) },
        },
        unresolved: [],
      },
      location: {
        support: {},
        slots: {
          currentOrNextEdition: {
            venueName: keep,
            venueAddress: keep,
            locality: keep,
            administrativeArea: keep,
            countryCode: keep,
            coordinates: keep,
          },
        },
        previousPoints: [],
        unresolved: [],
      },
    },
    readResearchCatalog(f.client),
    f.refresh,
    terms,
  );
  assert(result.status === "continue", "Catalog plan rejected");
  expect(result.value.operations).toContainEqual(
    expect.objectContaining({
      kind: "replaceTerms",
      id: f.edition.id,
      termIds: [eventType.id],
    }),
  );
  expect(
    result.value.operations.some((op) => op.kind === "publishEdition"),
  ).toBe(false);
});

test("a publishable historical Edition publishes the Event while an undated next Edition stays draft", async () => {
  const { client } = testDatabase();
  const general = fixtureTargets();
  general.previousEdition = {
    ...general.currentOrNextEdition!,
    editionKey: "2026",
    fields: {
      year: set(2026),
      dates: set({
        startsOn: "2026-07-01",
        endsOn: "2026-07-03",
        state: "confirmed",
      }),
    },
  };
  general.currentOrNextEdition!.fields = { year: set(2027) };
  const result = await runFixtureResearch(input, {
    client,
    ...fixtureDependencies({
      general,
      classification: {
        previousEdition: {
          classification: set({
            eventType: "festival",
            format: "openair",
            topics: ["music"],
          }),
        },
        currentOrNextEdition: {},
        unresolved: [],
      },
    }),
    generateLocation: async (raw) => {
      const plan = fixtureLocationPlan(JSON.parse(raw));
      if (plan.decision.status === "ready") {
        plan.decision.previousEdition!.fields.countryCode = {
          action: "set",
          value: "PT",
          reason: "Official country",
        };
        plan.decision.previousEdition!.evidenceIds = ["s1-e1"];
      }
      return plan;
    },
  });
  expect(result.errors).toEqual([]);
  const saved = readResearchCatalog(client)[0];
  expect(saved.publicationState).toBe("published");
  expect(
    saved.editions.find((e) => e.editionKey === "2026")!.publicationState,
  ).toBe("published");
  expect(
    saved.editions.find((e) => e.editionKey === "2027")!.publicationState,
  ).toBe("draft");
});

test.each([
  { start: "withdrawn", republish: false, end: "withdrawn", publish: false },
  { start: "withdrawn", republish: true, end: "published", publish: true },
  { start: "published", republish: true, end: "published", publish: false },
])(
  "refresh leaves a $start Event $end with republish=$republish",
  async ({ start, republish, end, publish }) => {
    const { client } = testDatabase();
    const { event } = testFixtures(client).publishedEvent({
      event: { canonicalName: "Example Fest" },
      editions: [{ editionKey: "2027", endsOn: "2027-07-03" }],
    });
    if (start === "withdrawn") {
      applyCatalogOperation(client, {
        kind: "withdrawEvent",
        id: event.id,
        expectedVersion: event.version,
        actor: "owner",
        operationKey: "test:withdraw-event",
      });
    }

    const result = await runFixtureResearch(
      {
        mode: "refresh",
        eventId: event.id,
        actor: input.actor,
        republish,
        dryRun: false,
      },
      { ...fixtureDependencies(), client, todayUtc: "2026-11-01" },
    );

    expect(result.errors).toEqual([]);
    expect(
      result.operations
        .map((operation) => operation.kind)
        .filter((kind) => kind === "publishEvent" || kind === "publishEdition"),
    ).toEqual(publish ? ["publishEvent"] : []);
    expect(readResearchEvent(client, event.id)!.publicationState).toBe(end);
  },
);

test("keeps saved catalog values when roles return keep actions", async () => {
  const f = fixture();
  f.fx.eventLink(f.event, { kind: "official_site", url: fixtureUrl });
  for (const term of f.fx.festivalTerms()) {
    f.fx.assignTerm(f.edition, term);
  }
  f.general.currentOrNextEdition!.fields.sizeEstimate = keep(
    "The saved estimate remains valid",
  );
  const before = readResearchEvent(f.client, f.event.id);

  const result = await runFixtureResearch(f.refresh, {
    ...f.deps,
    generateRoles: {
      classification: async () => ({
        previousEdition: null,
        unresolved: [],
        description: keep("The saved description remains valid"),
        currentOrNextEdition: {
          classification: keep("The saved terms remain valid"),
        },
      }),
      tickets: async () => ({
        currentOrNextEdition: { tickets: keep("Keep the saved ticket block") },
        unresolved: [],
      }),
      links: async () => ({
        event: {
          website: keep("The saved website remains valid"),
          socials: {},
        },
        currentOrNextEdition: {},
        unresolved: [],
      }),
    },
  });

  expect(result.errors).toEqual([]);
  expect(
    result.operations.every(
      ({ kind }) => kind === "publishEvent" || kind === "publishEdition",
    ),
  ).toBe(true);
  const saved = readResearchEvent(f.client, f.event.id);
  expect(saved).toMatchObject({
    description: before!.description,
    links: before!.links,
    editions: [
      {
        sizeEstimate: before!.editions[0].sizeEstimate,
        terms: before!.editions[0].terms,
      },
    ],
  });
});
