import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import vocabulary from "@/catalog/taxonomy.json";
import { readResearchEvent } from "@/catalog/read/research";
import { syncTaxonomy } from "@/catalog/write/sync-taxonomy";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  approveRoleDecisions,
  fixtureChecks,
  fixtureDependencies,
  fixtureLocationPlan,
  fixtureTargets,
  runFixtureResearch,
  set,
} from "@/test/ingestion";
import {
  jobWorkflowInput,
  nextJob,
  submitAddJobs,
  submitJobs,
} from "./jobs/store";
import { findInputDuplicate } from "./research/input-duplicate";
import type { GenerateRole } from "./roles/invoke";
import { candidate } from "./evals/cases/geocoding";
import type { EditionScopeField, ScopeDefinition } from "./scope";

function currentFields(...fields: EditionScopeField[]): ScopeDefinition {
  return { version: 1, tasks: [{ target: "currentOrNext", fields }] };
}
const note = "Example Conf https://example.org/";
const source =
  "Example Conf at its Lisbon venue in Portugal and online, 1–3 July 2027. Talks are in English. C# and Kubernetes tracks.";
const actor = "test";
function generalWith(
  fields: NonNullable<
    ReturnType<typeof fixtureTargets>["currentOrNextEdition"]
  >["fields"],
): GenerateRole {
  return async (_role, prompt) => {
    const { assignment, assignedChecks } = JSON.parse(prompt);
    const targets = fixtureTargets(assignment.identityContext.eventId);
    targets.observedEventName = "Example Conf";
    targets.checks = fixtureChecks(assignedChecks);
    targets.currentOrNextEdition!.fields = fields;
    return targets;
  };
}
function dependencies(
  responses: Parameters<typeof fixtureDependencies>[0] = {},
  markdown = source,
) {
  const defaults = fixtureDependencies(responses);
  return {
    ...defaults,
    todayUtc: "2026-12-01",
    readPage: async (...args: Parameters<typeof defaults.readPage>) => ({
      ...(await defaults.readPage(...args)),
      markdown,
    }),
  };
}

test("a reclaimed IT add job ignores a festival homonym and keeps its catalog and note", async () => {
  const { client } = testDatabase();
  const fx = testFixtures(client);
  const festival = fx.event({ canonicalName: "Example Conf" });
  fx.eventLink(festival, { url: "https://example.org/", official: true });
  const it = submitAddJobs(client, { inputs: [note], homeScope: "it" });
  const job = nextJob(client)!;
  expect(nextJob(client)?.id).toBe(job.id);
  const legacy = submitAddJobs(client, { inputs: [note] });
  const sql = readFileSync(
    new URL(
      "../mastra/catalog-assistant/skills/catalog-sql/references/batch-jobs.sql",
      import.meta.url,
    ),
    "utf8",
  );
  for (const batch of [it, legacy]) {
    expect(client.prepare(sql).get(batch.batchId)).toMatchObject({
      inputExcerpt: note,
    });
  }
  const row = client
    .prepare("SELECT mode,input,dry_run FROM ingestion_jobs WHERE batch_id=?")
    .get(legacy.batchId) as Parameters<typeof jobWorkflowInput>[0];
  expect(row.input).toBe(JSON.stringify(note));
  expect(jobWorkflowInput(row)).toEqual({
    mode: "add",
    input: note,
    dryRun: false,
    republish: false,
  });
  expect(findInputDuplicate(client, note, "it")).toBeNull();
  expect(findInputDuplicate(client, note)).toMatchObject({
    eventId: festival.id,
  });
  const decoded = jobWorkflowInput(job);
  if (decoded.mode !== "add") {
    throw new Error("Expected an add job");
  }
  const report = await runFixtureResearch(
    { ...decoded, actor },
    {
      client,
      jobId: job.id,
      ...dependencies({
        general: generalWith({
          year: set(2027),
          attendanceMode: set("hybrid"),
          languages: set(["en"]),
        }),
        links: async (_role: string, prompt: string) => ({
          event: { website: set("https://example.org/"), socials: {} },
          currentOrNextEdition: {},
          checks: fixtureChecks(JSON.parse(prompt).assignedChecks),
          unresolved: [],
        }),
      }),
    },
  );
  expect(report).toMatchObject({
    homeScope: "it",
    input: note,
    outcome: "created",
  });
  expect(readResearchEvent(client, report.eventId!)).toMatchObject({
    homeScope: "it",
    editions: [{ attendanceMode: "hybrid", languages: ["en"] }],
  });
  const repeated = await runFixtureResearch(
    { ...decoded, actor },
    { client, ...dependencies() },
  );
  expect(repeated).toMatchObject({
    outcome: "skipped",
    inputDuplicate: { eventId: report.eventId },
    operations: [],
  });
  expect(findInputDuplicate(client, note)).toMatchObject({
    eventId: festival.id,
  });
  const saved = client
    .prepare(
      "SELECT job_id,input_json,report_json FROM ingestion_runs WHERE id=?",
    )
    .get(report.runId) as {
    job_id: string;
    input_json: string;
    report_json: string;
  };
  expect(saved.job_id).toBe(job.id);
  expect(JSON.parse(saved.input_json).promptVersions).toMatchObject({
    general: expect.any(String),
    classification: expect.any(String),
    location: expect.any(String),
  });
  for (const json of [saved.input_json, saved.report_json]) {
    expect(JSON.parse(json)).toMatchObject({
      homeScope: "it",
      input: note,
      effectiveScope: report.effectiveScope,
    });
  }
});

test("a mixed refresh batch checks all catalogs before it consumes a selection", async () => {
  const { client } = testDatabase();
  const fx = testFixtures(client);
  const legacy = fx.event({ homeScope: null });
  const it = fx.event({ homeScope: "it" });
  const eventIds = [it.id, legacy.id];
  const scope = currentFields("languages");
  const consume = vi.fn();
  expect(() => submitJobs(client, { eventIds, scope }, consume)).toThrow(
    "invalid_selection",
  );
  expect(consume).not.toHaveBeenCalled();
  expect(nextJob(client)).toBeUndefined();
  const generateRole = vi.fn();
  await expect(
    runFixtureResearch(
      { mode: "refresh", actor, eventId: legacy.id, scope },
      { client, generateRole },
    ),
  ).rejects.toThrow();
  expect(generateRole).not.toHaveBeenCalled();
  expect(
    client.prepare("SELECT count(*) FROM ingestion_runs").pluck().get(),
  ).toBe(0);
  expect(
    submitJobs(client, { eventIds, scope: currentFields("dates") }, consume)
      .acceptedCount,
  ).toBe(2);
});

test("an add skips the nearest online-only Edition without using a later venue Edition", async () => {
  const { client } = testDatabase();
  const general = vi.fn(
    generalWith({
      ...fixtureTargets().currentOrNextEdition!.fields,
      attendanceMode: set("online_only"),
    }),
  );
  const deps = dependencies(
    { general },
    "Example Conf is online only on 1–3 July 2027. The following Edition takes place in Lisbon, Portugal on 6–8 July 2028.",
  );
  const generateRole = vi.fn(deps.generateRole);
  const report = await runFixtureResearch(
    { mode: "add", homeScope: "it", input: note, actor, dryRun: false },
    { client, ...deps, generateRole },
  );
  const researchPrompt = generateRole.mock.calls.find(
    ([role]) => role === "research",
  )?.[1];
  expect(JSON.parse(researchPrompt!).checks).toContainEqual({
    key: "currentAnnouncement",
    instruction: expect.stringContaining("including an online-only Edition"),
  });
  expect(report).toMatchObject({
    outcome: "skipped",
    operations: [],
    receipts: [],
  });
  expect(general).toHaveBeenCalledTimes(1);
  expect(client.prepare("SELECT count(*) FROM events").pluck().get()).toBe(0);
});

const savedAdmission = { label: "Personal pass", amount: 120, currency: "EUR" };
const ticketsPath = "currentOrNextEdition.fields.tickets";
const updatedAdmission = [
  { label: "Day pass", amount: 60, currency: "EUR", terms: "One day." },
  { label: "Personal pass", amount: 150, currency: "EUR" },
];

test.each([
  {
    name: "conditions without a price rejected by Decider",
    variants: [{ label: "Group pass", terms: "Buy at least 3 tickets." }],
    basePrice: null,
    expected: { priceKind: "exact", priceDetails: [savedAdmission] },
    replaces: false,
    invalid: "admission:",
  },
  {
    name: "a structured amount without a currency",
    variants: [{ label: "Day pass", amount: 230, terms: "At the door." }],
    basePrice: null,
    expected: { priceKind: "exact", priceDetails: [savedAdmission] },
    replaces: false,
    invalid: "Amount and currency",
  },
  {
    name: "a published price with a currency",
    variants: updatedAdmission,
    basePrice: {
      kind: "exact",
      currency: "EUR",
      minAmount: 150,
      maxAmount: 150,
      coverage: "full_programme",
    },
    expected: {
      priceKind: "exact",
      priceCurrency: "EUR",
      priceMinMinor: 15000,
      priceDetails: updatedAdmission,
    },
    replaces: true,
  },
  {
    name: "a published price with an unknown currency",
    variants: [
      { label: "Personal pass", terms: "1\u202f200,50\nAt the door." },
    ],
    basePrice: null,
    expected: {
      priceKind: null,
      priceDetails: [
        { label: "Personal pass", terms: "1\u202f200,50\nAt the door." },
      ],
    },
    replaces: true,
  },
  {
    name: "an explicitly free full programme",
    variants: [],
    basePrice: { kind: "free", coverage: "full_programme" },
    expected: { priceKind: "free", priceDetails: [] },
    replaces: true,
  },
])(
  "conference ticket update with $name",
  async ({ variants, basePrice, expected, replaces, invalid }) => {
    const { client } = testDatabase();
    const fx = testFixtures(client);
    const event = fx.event({ homeScope: "it", canonicalName: "Example Conf" });
    fx.edition(event, {
      editionKey: "2027",
      startsOn: "2027-07-01",
      endsOn: "2027-07-03",
      priceKind: "exact",
      priceCurrency: "EUR",
      priceMinMinor: 12000,
      priceMaxMinor: 12000,
      priceCoverage: "full_programme",
      priceDetails: [savedAdmission],
    });
    const tickets = vi.fn<GenerateRole>(async (_role, prompt) => ({
      currentOrNextEdition: { tickets: set({ variants, basePrice }) },
      checks: fixtureChecks(JSON.parse(prompt).assignedChecks),
      unresolved: [],
    }));
    const report = await runFixtureResearch(
      {
        mode: "refresh",
        eventId: event.id,
        scope: currentFields("tickets"),
        actor,
        dryRun: false,
      },
      {
        client,
        ...dependencies({
          general: generalWith({}),
          tickets,
        }),
        scoreRoleDecisions: async (state, questions, opts) => {
          const result = await approveRoleDecisions(state, questions, opts);
          const admission = `${ticketsPath}.offer-0.admission`;
          if (
            "scores" in result &&
            invalid === "admission:" &&
            questions[admission]
          ) {
            result.scores[admission] = 0;
          }
          return result;
        },
      },
    );
    expect(tickets).toHaveBeenCalledOnce();
    if (invalid) {
      expect(report.repairs).toContainEqual(
        expect.objectContaining({
          path: ticketsPath,
          trigger: "validation",
          returned: false,
          note: expect.stringContaining(invalid),
        }),
      );
    } else {
      expect(report.errors).toEqual([]);
    }
    expect(
      report.operations.some((op) => op.kind === "replacePriceBlock"),
    ).toBe(replaces);
    const edition = readResearchEvent(client, event.id)?.editions[0];
    expect(edition).toMatchObject(expected);
  },
);

test("a saved hybrid Edition can move online and a dates refresh then leaves it alone", async () => {
  const { client } = testDatabase();
  const fx = testFixtures(client);
  const event = fx.event({ homeScope: "it", canonicalName: "Example Conf" });
  fx.edition(event, {
    editionKey: "2027",
    attendanceMode: "hybrid",
    startsOn: "2027-07-01",
    endsOn: "2027-07-03",
  });
  fx.edition(event, { editionKey: "2023", countryCode: "FR" });
  fx.edition(event, { editionKey: "2024", countryCode: "DE" });
  const refresh = {
    mode: "refresh" as const,
    eventId: event.id,
    actor,
    dryRun: false,
  };
  const moved = await runFixtureResearch(refresh, {
    client,
    ...dependencies({
      general: generalWith({ attendanceMode: set("online_only") }),
    }),
  });
  expect(moved).toMatchObject({ homeScope: "it", outcome: "published" });
  const before = readResearchEvent(client, event.id);
  expect(
    before?.editions.find((e) => e.editionKey === "2027")?.attendanceMode,
  ).toBe("online_only");
  const dates = await runFixtureResearch(
    { ...refresh, scope: currentFields("dates") },
    {
      client,
      ...dependencies({
        general: generalWith({
          dates: set({
            startsOn: "2027-07-07",
            endsOn: "2027-07-08",
            state: "confirmed",
          }),
        }),
      }),
    },
  );
  expect(dates).toMatchObject({ outcome: "unchanged", receipts: [] });
  expect(readResearchEvent(client, event.id)).toEqual(before);
});

test("classification reports an unlisted track, then resolves the synced term and an alias without changing attendance", async () => {
  const db = testDatabase();
  const { client } = db;
  const fx = testFixtures(client);
  const event = fx.event({ homeScope: "it", canonicalName: "Example Conf" });
  fx.edition(event, {
    editionKey: "2027",
    editionYear: 2027,
    attendanceMode: "hybrid",
  });
  const terms = vocabulary.filter((t) =>
    ["csharp", "kubernetes"].includes(t.slug),
  );
  syncTaxonomy(
    db,
    terms.filter((t) => t.slug === "csharp"),
    true,
  );
  const classification: GenerateRole = async (_role, prompt) => {
    const { vocabulary, assignedChecks } = JSON.parse(prompt);
    const known = vocabulary.technologies.some(
      (term: { slug: string }) => term.slug === "kubernetes",
    );
    const checks = fixtureChecks(assignedChecks);
    if (!known) {
      Object.assign(checks[0], {
        explanation: "Kubernetes has no vocabulary term.",
        evidenceIds: ["s1-e1"],
      });
    }
    return {
      previousEdition: null,
      currentOrNextEdition: {
        classification: set({ technologies: known ? ["C#", "K8s"] : ["C#"] }),
      },
      checks,
      unresolved: [],
    };
  };
  const run = () =>
    runFixtureResearch(
      {
        mode: "refresh",
        eventId: event.id,
        actor,
        scope: currentFields("classification"),
        dryRun: false,
      },
      { client, ...dependencies({ general: generalWith({}), classification }) },
    );
  const first = await run();
  expect(first.scopeResults.fields[0]).toMatchObject({
    interpretation: "verified",
    explanation: expect.stringContaining(source),
  });
  expect(first.scopeResults.fields[0].explanation).toContain(
    "https://example.org/",
  );
  expect(first.scopeResults.fields[0].explanation).toContain(
    "Kubernetes has no vocabulary term.",
  );
  expect(
    readResearchEvent(client, event.id)?.editions[0].terms.map((t) => t.slug),
  ).toEqual(["csharp"]);
  syncTaxonomy(db, terms, true);
  const refreshed = await run();
  expect(refreshed.errors).toEqual([]);
  const edition = readResearchEvent(client, event.id)!.editions[0];
  expect(edition.terms.map((t) => t.slug).sort()).toEqual([
    "csharp",
    "kubernetes",
  ]);
  expect(edition.attendanceMode).toBe("hybrid");
});

test("an Edition can move from Spain to Portugal and publish with no attendance mode or taxonomy", async () => {
  const { client } = testDatabase();
  const fx = testFixtures(client);
  const event = fx.event({ homeScope: "it", canonicalName: "Example Conf" });
  fx.edition(event, { editionKey: "2025", countryCode: "ES" });
  const geocodingClient = vi.fn(async () => ({
    status: "success" as const,
    direction: "forward" as const,
    candidates: [
      candidate({
        label: "Lisbon",
        countryCode: "PT",
        locality: "Lisbon",
        latitude: 38.72,
        longitude: -9.14,
        objectType: "locality",
      }),
    ],
  }));
  const report = await runFixtureResearch(
    {
      mode: "refresh",
      eventId: event.id,
      actor,
      scope: currentFields("year", "dates", "location"),
      dryRun: false,
    },
    {
      client,
      ...dependencies({
        general: generalWith(fixtureTargets().currentOrNextEdition!.fields),
      }),
      geocodingClient,
      generateLocation: async (prompt, ctx) => {
        const input = JSON.parse(prompt);
        expect(input.countryBaseline).toBeNull();
        const plan = fixtureLocationPlan(input);
        if (plan.decision.status !== "ready") {
          throw Error("Expected a ready fixture");
        }
        const slot = plan.decision.currentOrNextEdition!;
        const reason = "The organizer confirms Lisbon, Portugal.";
        slot.fields.countryCode = { action: "set", value: "PT", reason };
        slot.fields.locality = { action: "set", value: "Lisbon", reason };
        slot.evidenceIds = ["s1-e1"];
        const found = (await ctx.geocode({
          query: "Lisbon",
          countryCode: "PT",
        })) as { points: { id: string }[] };
        slot.coordinates = {
          action: "select",
          pointId: found.points[0].id,
          precision: "locality",
          reason,
        };
        return plan;
      },
    },
  );
  expect(report.errors).toEqual([]);
  expect(geocodingClient).toHaveBeenCalledWith(
    expect.objectContaining({ direction: "forward", countryCode: "PT" }),
    expect.anything(),
  );
  const editions = readResearchEvent(client, event.id)!.editions;
  expect(editions.find((e) => e.editionKey === "2027")).toMatchObject({
    countryCode: "PT",
    locality: "Lisbon",
    latitude: 38.72,
    attendanceMode: null,
    terms: [],
    publicationState: "published",
  });
  expect(editions.find((e) => e.editionKey === "2025")?.countryCode).toBe("ES");
});
