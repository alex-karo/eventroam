import { afterEach, expect, test, vi } from "vitest";
import { createTestDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { readResearchEvent } from "@/catalog/read/research";
import { studioIngestionInputSchema } from "./invocation";
import {
  approveRoleDecisions,
  fixtureDependencies,
  fixtureTargets,
  fixtureDescriptionRole,
  fixtureLocationPlan,
  fixtureChecks,
  set,
  runFixtureResearch as runCatalogResearch,
  createFixtureIngestionWorkflow,
} from "@/test/ingestion";
import type { GenerateRole } from "./roles/invoke";
const reason = "Inspected official source confirms this fact";
function fixture(countryCode: string | null = "IE") {
  const { client } = createTestDatabase();
  const fx = testFixtures(client);
  const event = fx.event({
    canonicalName: "Fixture Fest",
    description: "Saved",
  });
  const old = fx.edition(event, {
    editionKey: "source-row",
    editionYear: 2026,
    startsOn: "2026-06-01",
    endsOn: "2026-06-03",
    timeZone: "America/Los_Angeles",
    countryCode,
  });
  fx.eventLink(event, {
    url: "https://fixture.example/festival",
    kind: "official_site",
  });
  const general = fixtureTargets(event.id);
  general.observedEventName = "Fixture Fest";
  general.currentOrNextEdition = null;
  const defaults = fixtureDependencies();
  const readPage = vi.fn(defaults.readPage);
  const generateRole = vi.fn(defaults.generateRole);
  const deps = {
    ...defaults,
    client,
    readPage,
    generateRole,
    generateRoles: {
      general: async (_role: string, raw: string) => ({
        ...general,
        checks: general.checks.filter((c) =>
          JSON.parse(raw).assignedChecks.includes(c.check),
        ),
      }),
    },
    todayUtc: "2026-10-11",
  };
  const input = {
    mode: "refresh" as const,
    eventId: event.id,
    actor: "catalog-research",
    dryRun: false,
  };
  return { client, fx, event, old, deps, input, general };
}
function noWrites(f: ReturnType<typeof fixture>) {
  expect(f.client.prepare("SELECT * FROM catalog_changes").all()).toEqual([]);
}
afterEach(() => vi.restoreAllMocks());

test("fixed role answers check proposed and unchanged fields together", async () => {
  const f = fixture();
  const website = "https://fixture.example/festival";
  f.general.currentOrNextEdition = fixtureTargets().currentOrNextEdition;
  f.deps.readPage.mockImplementation(async (url, options) => ({
    ...(await fixtureDependencies().readPage(url, options)),
    markdown: `Fixture Fest takes place on July 1–3, 2027 at Dock Hall. The Friday pass costs €60. [Official website](${website})`,
  }));
  const score = vi.fn(approveRoleDecisions);
  const result = await runCatalogResearch(f.input, {
    ...f.deps,
    scoreRoleDecisions: score,
    generateRoles: {
      ...f.deps.generateRoles,
      links: async () => ({
        event: { website: set(website), socials: {} },
        currentOrNextEdition: {},
        unresolved: [],
      }),
      tickets: async () => ({
        currentOrNextEdition: {
          tickets: set({
            basePrice: null,
            variants: [{ label: "Friday pass", amount: 60, currency: "EUR" }],
          }),
        },
        unresolved: [],
      }),
    },
    generateLocation: async (raw) => {
      const plan = fixtureLocationPlan(JSON.parse(raw));
      const { decision } = plan;
      const slot = decision.status === "ready" && decision.currentOrNextEdition;
      if (!slot) {
        throw new Error("Expected a Location proposal for the current Edition");
      }
      slot.fields.venueName = { action: "set", value: "Dock Hall", reason };
      slot.evidenceIds = ["s1-e1"];
      return plan;
    },
  });

  expect(result.errors).toEqual([]);
  const batches = score.mock.calls.map(([, questions]) =>
    Object.keys(questions),
  );
  for (const pair of [
    [
      "currentOrNextEdition.fields.dates.programme-dates",
      "currentOrNextEdition.fields.displayName.supported-omission",
    ],
    [
      "event.fields.links.website.official-destination",
      "event.fields.links.socials.instagram.supported-omission",
    ],
    [
      "currentOrNextEdition.fields.location.edition-venue",
      "currentOrNextEdition.fields.location.edition-locality",
    ],
    [
      "currentOrNextEdition.fields.tickets.offer-0.admission",
      "currentOrNextEdition.fields.tickets.coverage",
    ],
  ]) {
    expect(
      batches.filter((batch) => pair.some((key) => batch.includes(key))),
    ).toEqual([expect.arrayContaining(pair)]);
  }
});

test.each([
  ["full", "targets", ["FR", "CA"], false],
  ["full", "uncertain", ["CA"], false],
  ["current", "targets", ["CA"], false],
  ["full", "targets", ["CA"], true],
] as const)(
  "%s refresh rejects %s with observed countries %j and an unknown first saved country %s",
  async (scope, decision, countryCodes, unknownFirstCountry) => {
    const f = fixture(unknownFirstCountry ? null : "FR");
    const saved = unknownFirstCountry
      ? f.fx.edition(f.event, {
          editionKey: "known-country",
          editionYear: 2027,
          countryCode: "FR",
        })
      : f.old;
    const before = readResearchEvent(f.client, f.event.id);
    const question = { message: "Confirm the intended festival." };
    const festivalCountries = countryCodes.map((countryCode) => ({
      countryCode,
      evidenceIds: ["s1-e1"],
    }));
    f.deps.readPage.mockImplementation(async (url, options) => ({
      ...(await fixtureDependencies().readPage(url, options)),
      markdown:
        countryCodes.length > 1
          ? "Fixture Fest takes place in Montréal, Canada. Its previous Edition took place in France."
          : "Fixture Fest takes place in Montréal, Canada.",
    }));
    const classification = vi.fn(
      fixtureDescriptionRole({
        description: set("Fixture Fest takes place in Montréal."),
      }),
    );
    const result = await runCatalogResearch(
      { ...f.input, scope },
      {
        ...f.deps,
        generateRoles: {
          general: async () =>
            decision === "targets"
              ? { ...f.general, festivalCountries }
              : {
                  decision,
                  reason: "Confirm which festival the saved Event describes.",
                  festivalCountries,
                  unresolved: [question],
                },
          classification,
        },
      },
    );
    expect(result).toMatchObject({
      outcome: "failed",
      editorStatus: "not_run",
      locationStatus: "not_run",
      operations: [],
      receipts: [],
    });
    expect(result.errors).toContainEqual({
      code: "country_conflict",
      stage: "validation",
      message: `Sources place the festival in CA, but saved Edition ${saved.editionKey} has country FR. Confirm the saved country and correct it separately before retrying.`,
      url: "https://fixture.example/festival",
    });
    expect(result.modelResponse?.object).toMatchObject({ festivalCountries });
    if (decision === "uncertain") {
      expect(result.unresolved).toContainEqual({
        ...question,
        field: "identity",
      });
      expect(result.modelResponse?.object).toHaveProperty("unresolved", [
        question,
      ]);
    }
    expect(classification).not.toHaveBeenCalled();
    expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
    noWrites(f);
  },
);
test.each([
  ["PT", "PT"],
  ["PT", null],
  [null, "PT"],
])(
  "a full refresh with saved country %s and observed country %s can update Event fields without selecting an Edition",
  async (savedCountry, countryCode) => {
    const f = fixture(savedCountry);
    const before = readResearchEvent(f.client, f.event.id);
    f.general.festivalCountries = countryCode
      ? [{ countryCode, evidenceIds: ["s1-e1"] }]
      : [];
    const result = await runCatalogResearch(f.input, {
      ...f.deps,
      generateRoles: {
        ...f.deps.generateRoles,
        classification: fixtureDescriptionRole({
          description: set("Researched"),
        }),
      },
    });
    expect(result).toMatchObject({
      outcome: "updated",
      locationStatus: "not_run",
      errors: [],
    });
    expect(result.operations.map(({ kind }) => kind)).toEqual(["updateEvent"]);
    expect(readResearchEvent(f.client, f.event.id)).toMatchObject({
      description: "Researched",
      editions: before!.editions,
    });
  },
);
test("a festival country cannot use an unknown evidence reference", async () => {
  const f = fixture("FR");
  f.general.festivalCountries = [
    { countryCode: "FR", evidenceIds: ["unknown"] },
  ];
  const result = await runCatalogResearch(f.input, f.deps);
  expect(result).toMatchObject({ outcome: "failed", editorStatus: "not_run" });
  expect(result.errors).toContainEqual({
    code: "invalid_plan",
    stage: "validation",
    message: "Festival country needs inspected source support",
  });
  noWrites(f);
});
test.each(["full", "current"] as const)(
  "%s supplies the fixed date, permissions and saved context to General",
  async (scope) => {
    const f = fixture();
    f.general.currentOrNextEdition = fixtureTargets().currentOrNextEdition;
    const general: GenerateRole = async (_role, raw) => {
      const prompt = JSON.parse(raw);
      expect(prompt.assignment.currentDate).toBe("2026-10-11T12:00:00.000Z");
      expect(prompt.assignment.permissions.eventFields).toBe(scope === "full");
      expect(prompt.savedEvent.editions[0]).toMatchObject({
        editionKey: "source-row",
        countryCode: "IE",
        startsOn: "2026-06-01",
        endsOn: "2026-06-03",
        timeZone: "America/Los_Angeles",
      });
      return { ...f.general, checks: fixtureChecks(prompt.assignedChecks) };
    };
    const result = await runCatalogResearch(
      { ...f.input, scope, dryRun: true },
      { ...f.deps, generateRoles: { general } },
    );
    expect(result).toMatchObject({
      researchStatus: "success",
      scope,
      currentDate: "2026-10-11T12:00:00.000Z",
    });
    expect(readResearchEvent(f.client, f.event.id)!.description).toBe("Saved");
    noWrites(f);
  },
);
test.each(["AU", "GB", null])(
  "Location country %s conflicts with the saved country",
  async (countryCode) => {
    const f = fixture();
    f.general.currentOrNextEdition = fixtureTargets().currentOrNextEdition;
    const before = readResearchEvent(f.client, f.event.id);
    const result = await runCatalogResearch(f.input, {
      ...f.deps,
      generateLocation: async (raw) => {
        const plan = fixtureLocationPlan(JSON.parse(raw));
        if (plan.decision.status !== "ready") {
          throw new Error("Expected ready fixture");
        }
        plan.decision.currentOrNextEdition!.fields.countryCode =
          countryCode === null
            ? { action: "clear", reason }
            : { action: "set", value: countryCode, reason };
        plan.decision.currentOrNextEdition!.evidenceIds = ["s1-e1"];
        return plan;
      },
    });
    expect(result.outcome).toBe("failed");
    expect(result.errors).toContainEqual(
      expect.objectContaining({ code: "country_conflict" }),
    );
    expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
    noWrites(f);
  },
);
test("a known historical sibling constrains an unknown selected country", async () => {
  const f = fixture();
  f.fx.edition(f.event, { editionKey: "unknown", countryCode: null });
  f.general.currentOrNextEdition = {
    ...fixtureTargets().currentOrNextEdition!,
    editionKey: "unknown",
  };
  const result = await runCatalogResearch(
    { ...f.input, scope: "current" },
    {
      ...f.deps,
      generateLocation: async (raw) => {
        const plan = fixtureLocationPlan(JSON.parse(raw));
        if (plan.decision.status === "ready") {
          plan.decision.currentOrNextEdition!.fields.countryCode = {
            action: "set",
            value: "AU",
            reason,
          };
          plan.decision.currentOrNextEdition!.evidenceIds = ["s1-e1"];
        }
        return plan;
      },
    },
  );
  expect(result.errors).toContainEqual(
    expect.objectContaining({ code: "country_conflict" }),
  );
  noWrites(f);
});
test("conflicting saved countries stop before external work, including an unchanged country proposal", async () => {
  const f = fixture();
  f.fx.edition(f.event, { editionKey: "sibling", countryCode: "AU" });
  const result = await runCatalogResearch(f.input, f.deps);
  expect(result.errors[0].code).toBe("country_baseline_conflict");
  expect(f.deps.readPage).not.toHaveBeenCalled();
  expect(f.deps.generateRole).not.toHaveBeenCalled();
  noWrites(f);
});
test.each(["country", "sibling", "remove"] as const)(
  "concurrent baseline %s rolls back the entire write",
  async (mutation) => {
    const f = fixture();
    const result = await runCatalogResearch(f.input, {
      ...f.deps,
      generateRoles: {
        classification: fixtureDescriptionRole({
          description: set("Researched"),
        }),
        general: async () => {
          if (mutation === "country") {
            f.client
              .prepare("UPDATE editions SET country_code='GB' WHERE id=?")
              .run(f.old.id);
          }
          if (mutation === "sibling") {
            f.fx.edition(f.event, { countryCode: "IE" });
          }
          if (mutation === "remove") {
            f.client.prepare("DELETE FROM editions WHERE id=?").run(f.old.id);
          }
          return f.general;
        },
      },
    });
    expect(result.errors).toContainEqual(
      expect.objectContaining({ code: "write_failed" }),
    );
    expect(result.receipts).toEqual([]);
    expect(readResearchEvent(f.client, f.event.id)!.description).toBe("Saved");
    noWrites(f);
  },
);
test.each([
  "description",
  "shortDescription",
  "previous",
  "completed",
] as const)("current rejects the out-of-scope %s proposal", async (kind) => {
  const f = fixture();
  const generateRoles = {
    ...f.deps.generateRoles,
    classification: undefined as GenerateRole | undefined,
  };
  if (kind === "description" || kind === "shortDescription") {
    f.general.currentOrNextEdition = fixtureTargets().currentOrNextEdition;
    generateRoles.classification = fixtureDescriptionRole({
      [kind]: set("Forbidden"),
    });
  }
  if (kind === "previous") {
    f.general.previousEdition = {
      editionKey: "source-row",
      fields: {},
      reason,
      evidenceIds: ["s1-e1"],
    };
  }
  if (kind === "completed") {
    f.general.currentOrNextEdition = {
      editionKey: "source-row",
      fields: {},
      reason,
      evidenceIds: ["s1-e1"],
    };
  }
  const result = await runCatalogResearch(
    { ...f.input, scope: "current" },
    { ...f.deps, generateRoles },
  );
  expect(result.outcome).toBe("failed");
  expect(result.operations).toEqual([]);
  noWrites(f);
});
test("Studio rejects a current-scope Event link proposal", async () => {
  const f = fixture();
  f.general.currentOrNextEdition = fixtureTargets().currentOrNextEdition;
  const links = {
    event: { website: set("https://fixture.example/festival"), socials: {} },
    currentOrNextEdition: {},
    unresolved: [],
  };
  const deps = {
    ...f.deps,
    generateRoles: { ...f.deps.generateRoles, links: async () => links },
  };
  const workflow = createFixtureIngestionWorkflow(async () => ({ deps }));
  const run = await workflow.createRun();
  const result = await run.start({
    inputData: studioIngestionInputSchema.parse({
      mode: "refresh",
      input: { eventId: f.event.id, scope: "current" },
    }),
    outputOptions: { includeState: true },
  });
  expect(result.status).toBe("success");
  if (result.status !== "success") {
    throw new Error("Unexpected workflow status");
  }
  const report = result.state!.data!.report!;
  expect(report.outcome).toBe("failed");
  expect(report.operations).toEqual([]);
  noWrites(f);
});
test("full selects both Editions with more than twenty saved Editions", async () => {
  const f = fixture();
  for (let n = 0; n < 20; n++) {
    f.fx.edition(f.event, { editionKey: `saved-${n}`, countryCode: "IE" });
  }
  f.general.previousEdition = {
    editionKey: "past",
    fields: { year: set(2025) },
    reason,
    evidenceIds: ["s1-e1"],
  };
  f.general.currentOrNextEdition = fixtureTargets().currentOrNextEdition;
  const result = await runCatalogResearch(f.input, f.deps);
  expect(result.errors).toEqual([]);
  expect(readResearchEvent(f.client, f.event.id)!.editions).toHaveLength(23);
});
test.each(["verified", "unfinished"] as const)(
  "no announced Edition preserves saved data with %s checks",
  async (finding) => {
    const f = fixture();
    const before = readResearchEvent(f.client, f.event.id);
    f.general.checks = fixtureChecks(
      ["identity", "currentAnnouncement"],
      finding,
    );
    if (finding === "unfinished") {
      f.general.unresolved = [
        { message: "Announcement order remains unknown" },
      ];
    }
    const result = await runCatalogResearch(
      { ...f.input, scope: "current" },
      f.deps,
    );
    expect(result).toMatchObject({
      outcome: "unchanged",
      researchStatus: finding === "verified" ? "success" : "partial",
      editorStatus: "not_run",
      operations: [],
    });
    expect(f.deps.generateRole.mock.calls.map(([role]) => role).sort()).toEqual(
      ["reader", "research"],
    );
    if (finding === "unfinished") {
      expect(result.unresolved).toContainEqual(f.general.unresolved[0]);
    }
    expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
    noWrites(f);
  },
);
test.each(["previousCompletedEdition", "latestCompletedEdition"])(
  "current rejects an unassigned unfinished %s check",
  async (check) => {
    const f = fixture();
    const before = readResearchEvent(f.client, f.event.id);
    const question = { message: "Which historical Edition took place?" };
    f.general.checks = [
      ...fixtureChecks(["identity", "currentAnnouncement"]),
      ...fixtureChecks([check], "unfinished"),
    ];
    f.general.unresolved = [question];
    const result = await runCatalogResearch(
      { ...f.input, scope: "current" },
      { ...f.deps, generateRoles: { general: async () => f.general } },
    );
    expect(result).toMatchObject({
      outcome: "failed",
      operations: [],
    });
    expect(result.errors).toContainEqual(
      expect.objectContaining({ code: "invalid_candidate" }),
    );
    expect(readResearchEvent(f.client, f.event.id)).toEqual(before);
    noWrites(f);
  },
);
test.each([
  [undefined, "identity"],
  ["identity", "identity"],
])(
  "an identity refusal labels a %s question as %s without changing the model reply",
  async (field, expectedField) => {
    const f = fixture();
    const question = {
      ...(field && { field }),
      editionKey: "source-row",
      message: "Confirm the Event",
    };
    const output = {
      decision: "uncertain",
      reason: "Saved site belongs to a namesake; confirm the target Event",
      unresolved: [question],
    };
    const result = await runCatalogResearch(
      { ...f.input, scope: "current" },
      {
        ...f.deps,
        generateRoles: { general: async () => output },
      },
    );
    expect(result.outcome).toBe("failed");
    expect(result.researchStatus).toBe("partial");
    expect(result.modelResponse?.object).toEqual(output);
    expect(result.unresolved).toContainEqual({
      field: expectedField,
      editionKey: "source-row",
      message: "Confirm the Event",
    });
    noWrites(f);
  },
);
test.each([true, false])(
  "new Edition taxonomy requires an explicit Classification response (%s)",
  async (reuse) => {
    const f = fixture();
    const terms = f.fx.festivalTerms();
    terms.forEach((term) => f.fx.assignTerm(f.old, term));
    const before = readResearchEvent(f.client, f.event.id)!;
    f.general.currentOrNextEdition = fixtureTargets().currentOrNextEdition;
    const result = await runCatalogResearch(
      { ...f.input, scope: "current" },
      {
        ...f.deps,
        generateRoles: {
          ...f.deps.generateRoles,
          classification: async () => ({
            previousEdition: null,
            currentOrNextEdition: reuse
              ? {
                  classification: {
                    ...set({
                      eventType: "festival",
                      format: "openair",
                      topics: ["music"],
                    }),
                    reuseFrom: { editionKey: "source-row", reason },
                  },
                }
              : {},
            unresolved: [],
          }),
        },
      },
    );
    expect(result.errors).toEqual([]);
    const saved = readResearchEvent(f.client, f.event.id)!;
    const created = saved.editions.find((e) => e.editionKey === "2027")!;
    expect(created.terms.map((term) => term.id).sort()).toEqual(
      reuse ? terms.map((term) => term.id).sort() : [],
    );
    expect(saved.editions.find((e) => e.id === f.old.id)).toEqual(
      before.editions[0],
    );
    expect(saved.description).toBe("Saved");
  },
);

test.each(["add", "current"] as const)(
  "%s stops before specialists without a selected or qualifying saved Edition",
  async (scope) => {
    const f = fixture();
    f.client.prepare("DELETE FROM editions WHERE id = ?").run(f.old.id);
    const input =
      scope === "add"
        ? {
            mode: "add" as const,
            input: "New Fest",
            actor: f.input.actor,
            dryRun: false,
          }
        : { ...f.input, scope };
    if (scope === "add") {
      f.general.eventId = null;
      f.general.observedEventName = "New Fest";
    }
    const result = await runCatalogResearch(input, f.deps);
    expect(result).toMatchObject({
      outcome: scope === "add" ? "skipped" : "unchanged",
      operations: [],
      classificationResponse: null,
      editorStatus: "not_run",
      locationStatus: "not_run",
    });
    if (scope === "add") {
      expect(result.unresolved).toContainEqual({
        field: "edition",
        message: "Insufficient information about editions",
      });
    }
    expect(f.deps.generateRole.mock.calls.map(([role]) => role).sort()).toEqual(
      ["reader", "research"],
    );
    noWrites(f);
  },
);

test("full refresh assigns Event descriptions and links without selected targets", async () => {
  const f = fixture();
  const texts = {
    description: set("A gathering with music in the open air."),
    shortDescription: set("Fixture Fest is an open-air festival."),
  };
  const classification = vi.fn(fixtureDescriptionRole(texts));
  const result = await runCatalogResearch(
    { ...f.input, scope: "full" },
    {
      ...f.deps,
      generateRoles: { ...f.deps.generateRoles, classification },
    },
  );
  expect(result.outcome).toBe("updated");
  expect(result.errors).toEqual([]);
  expect(result.locationStatus).toBe("not_run");
  expect(classification).toHaveBeenCalledOnce();
  expect(JSON.parse(classification.mock.calls[0][1])).toMatchObject({
    assignment: [
      expect.objectContaining({ key: "event.fields.description" }),
      expect.objectContaining({ key: "event.fields.shortDescription" }),
    ],
    savedDescriptions: {
      description: "Saved",
      shortDescription: null,
    },
  });
  const specialistCalls = f.deps.generateRole.mock.calls.filter(
    ([role]) => role === "links" || role === "tickets",
  );
  expect(specialistCalls.map(([role]) => role)).toEqual(["links"]);
  expect(JSON.parse(specialistCalls[0][1])).toMatchObject({
    assignment: [
      expect.objectContaining({ key: "event.fields.links.website" }),
      expect.objectContaining({ key: "event.fields.links.socials.instagram" }),
      expect.objectContaining({ key: "event.fields.links.socials.facebook" }),
      expect.objectContaining({ key: "event.fields.links.socials.youtube" }),
      expect.objectContaining({ key: "event.fields.links.socials.tiktok" }),
      expect.objectContaining({ key: "event.fields.links.socials.x" }),
      expect.objectContaining({ key: "event.fields.links.socials.other" }),
    ],
    savedEventLinks: [
      { kind: "official_site", url: "https://fixture.example/festival" },
    ],
    targets: { previousEdition: null, currentOrNextEdition: null },
  });
  expect(readResearchEvent(f.client, f.event.id)).toMatchObject({
    description: texts.description.value,
    shortDescription: texts.shortDescription.value,
  });
});

test("a specific announcement without dates passes the Edition check and starts Location without saved text", async () => {
  const f = fixture();
  f.general.eventId = null;
  f.general.observedEventName = "New Fest";
  f.general.currentOrNextEdition = {
    editionKey: "2027",
    reason,
    evidenceIds: ["s1-e1"],
    fields: {
      year: set(2027),
      scheduleStatus: set("announced" as const),
    },
  };
  const generateLocation = vi.fn(async (raw: string) => {
    const prompt = JSON.parse(raw);
    expect(prompt.festival).toMatchObject({ name: "New Fest", summary: null });
    return fixtureLocationPlan(prompt);
  });
  const result = await runCatalogResearch(
    { mode: "add", input: "New Fest", actor: f.input.actor, dryRun: true },
    { ...f.deps, generateLocation },
  );
  expect(generateLocation).toHaveBeenCalledOnce();
  expect(result.errors).toEqual([]);
  expect(result.operations).toContainEqual(
    expect.objectContaining({
      kind: "createEdition",
      data: expect.objectContaining({ scheduleStatus: "announced" }),
    }),
  );
  noWrites(f);
});
