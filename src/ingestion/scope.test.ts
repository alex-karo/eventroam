import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PostHog } from "posthog-node";
import { readTraceRows } from "@/test/tracing-fixture";
import { expect, test, vi } from "vitest";
import { createTestDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { readResearchEvent } from "@/catalog/read/research";
import {
  approveRoleDecisions,
  fixtureChecks,
  fixtureLocationPlan,
  fixtureDependencies,
  fixtureRoleGenerator,
  fixtureTargets,
  runFixtureResearch,
  set,
} from "@/test/ingestion";
import {
  normalizeScope,
  scopeRequestSchema,
  type ScopeDefinition,
} from "./scope";
import { assignedGroups, scopeGroups } from "./groups";
import { submitJobs } from "./jobs/store";
import { studioIngestionResultSchema } from "./workflow-result";
import type { GenerateRole } from "./roles/invoke";

const descriptionScope: ScopeDefinition = {
  version: 1,
  tasks: [
    {
      target: "event",
      fields: ["description"],
      instruction: "Describe the current outdoor format.",
    },
  ],
};

test.each([
  { version: 2, tasks: descriptionScope.tasks },
  { version: 1, tasks: [] },
  { version: 1, tasks: [{ target: "event", fields: [] }] },
  { version: 1, tasks: [{ target: "event", fields: ["dates"] }] },
  { version: 1, tasks: [{ target: "latestCompleted", fields: ["tickets"] }] },
  {
    version: 1,
    tasks: [{ target: "latestCompleted", fields: ["links.tickets"] }],
  },
  {
    version: 1,
    tasks: [{ target: "saved", editionId: "saved", fields: ["location"] }],
  },
  {
    version: 1,
    tasks: [{ target: "event", fields: ["description", "description"] }],
  },
  { version: 1, tasks: [...descriptionScope.tasks, ...descriptionScope.tasks] },
  {
    version: 1,
    tasks: [{ target: "event", fields: ["description"], instruction: " " }],
  },
  {
    version: 1,
    tasks: [{ target: "event", fields: ["description"], required: "false" }],
  },
  { ...descriptionScope, policy: {} },
  {
    version: 1,
    tasks: [
      {
        target: "event",
        fields: ["description"],
        instruction: "x".repeat(4001),
      },
    ],
  },
  {
    version: 1,
    tasks: [
      "description",
      "shortDescription",
      "links.website",
      "links.socials.instagram",
    ].map((field) => ({
      target: "event",
      fields: [field],
      instruction: "x".repeat(3500),
    })),
  },
  {
    version: 1,
    tasks: [{ target: "event", fields: ["description"], requestId: "a" }],
  },
])("rejects invalid scope: %j", (scope) => {
  expect(scopeRequestSchema.safeParse(scope).success).toBe(false);
});

test("invalid scope creates no attempt, jobs or provider work", async () => {
  const { client } = createTestDatabase();
  const event = testFixtures(client).event();
  const generate = vi.fn();
  const scope: ScopeDefinition = {
    version: 1,
    tasks: [...descriptionScope.tasks, ...descriptionScope.tasks],
  };
  await expect(
    runFixtureResearch(
      { mode: "refresh", eventId: event.id, actor: "test", scope },
      { client, generateRole: generate },
    ),
  ).rejects.toThrow();
  expect(() => submitJobs(client, { eventIds: [event.id], scope })).toThrow();
  expect(
    client.prepare("SELECT count(*) AS n FROM ingestion_runs").get(),
  ).toEqual({ n: 0 });
  expect(
    client.prepare("SELECT count(*) AS n FROM ingestion_jobs").get(),
  ).toEqual({ n: 0 });
  expect(generate).not.toHaveBeenCalled();
});

test("normalization preserves instructions and order; shared selectors have stable field keys", () => {
  const tasks: ScopeDefinition["tasks"] = [
    {
      target: "currentOrNext",
      fields: ["dates"],
      instruction: " Keep the exact programme range. ",
    },
    { target: "currentOrNext", fields: ["sizeEstimate"], required: false },
  ];
  const scope = normalizeScope({ version: 1, tasks });
  expect(scope.tasks).toEqual([{ ...tasks[0], required: true }, tasks[1]]);
  const forward = scopeGroups(scope).map((g) => g.path);
  expect(
    scopeGroups({ version: 1, tasks: [...tasks].reverse() }).map((g) => g.path),
  ).toEqual(forward.toReversed());
  const targets = fixtureTargets();
  expect(assignedGroups(scope, targets).map((g) => g.target)).toEqual([
    "currentOrNextEdition",
    "currentOrNextEdition",
  ]);
  expect(
    scopeGroups(normalizeScope("current")).every(
      (g) => g.target === "currentOrNextEdition",
    ),
  ).toBe(true);
  expect(scopeGroups(normalizeScope("full"))).toHaveLength(25);
});

function narrowFixture(
  scope: ScopeDefinition,
  replies: Partial<
    Record<"classification" | "links" | "general" | "research", GenerateRole>
  > = {},
) {
  const { client } = createTestDatabase();
  const fx = testFixtures(client);
  const event = fx.event({
    description: "Saved long text",
    shortDescription: "Saved short text",
  });
  const edition = fx.edition(event, {
    editionKey: "2027",
    editionYear: 2027,
    startsOn: "2027-07-01",
    endsOn: "2027-07-03",
    countryCode: "PT",
  });
  fx.eventLink(event, { kind: "official_site", url: "https://example.org/" });
  const generateRole = vi.fn<GenerateRole>(
    fixtureRoleGenerator({
      general: async (_role: string, prompt: string) => {
        const data = JSON.parse(prompt);
        const answer = fixtureTargets(event.id);
        answer.checks = fixtureChecks(data.assignedChecks);
        answer.currentOrNextEdition = data.assignment.permissions
          .currentOrNextEdition
          ? { ...answer.currentOrNextEdition!, fields: {} }
          : null;
        return answer;
      },
      ...replies,
    }),
  );
  const defaults = fixtureDependencies();
  const generateLocation = vi.fn(defaults.generateLocation);
  const geocodingClient = vi.fn();
  const run = (
    overrides: Partial<Parameters<typeof runFixtureResearch>[1]> = {},
  ) =>
    runFixtureResearch(
      {
        mode: "refresh",
        scope,
        eventId: event.id,
        actor: "test",
        dryRun: false,
      },
      {
        ...defaults,
        client,
        generateRole,
        generateLocation,
        geocodingClient,
        todayUtc: "2026-11-01",
        ...overrides,
      },
    );
  return {
    client,
    event,
    edition,
    generateRole,
    generateLocation,
    geocodingClient,
    run,
  };
}

test("description-only scope reaches Reader, Research, the assigned specialist without Edition or other owners", async () => {
  const f = narrowFixture(descriptionScope, {
    classification: async (_role, prompt) => ({
      description: set("Music and arts in an outdoor setting."),
      previousEdition: null,
      currentOrNextEdition: null,
      checks: fixtureChecks(JSON.parse(prompt).assignedChecks),
      unresolved: [],
    }),
  });
  const before = readResearchEvent(f.client, f.event.id)!;
  const scoreRoleDecisions = vi.fn(approveRoleDecisions);
  const result = await f.run({ scoreRoleDecisions });
  expect(result.errors).toEqual([]);
  expect(result).toMatchObject({
    schemaVersion: 9,
    scope: "custom",
    outcome: "updated",
    researchStatus: "success",
    locationStatus: "not_run",
    effectiveScope: normalizeScope(descriptionScope),
    scopeResults: {
      targets: {
        previousEdition: { status: "not_requested" },
        currentOrNextEdition: { status: "not_requested" },
      },
      roles: {
        links: { status: "not_run", skipReason: "No assigned fields" },
        tickets: { status: "not_run", skipReason: "No assigned fields" },
        location: { status: "not_run", skipReason: "No assigned fields" },
      },
    },
  });
  expect(readResearchEvent(f.client, f.event.id)).toMatchObject({
    description: "Music and arts in an outdoor setting.",
    shortDescription: before.shortDescription,
    editions: before.editions,
    publicationState: before.publicationState,
  });
  const roles = f.generateRole.mock.calls.map(([role]) => role);
  expect(roles).toEqual(["reader", "research", "general", "classification"]);
  for (const role of ["reader", "research", "classification"]) {
    const input = JSON.parse(
      f.generateRole.mock.calls.find(([name]) => name === role)![1],
    );
    expect(JSON.stringify(input)).toContain(
      descriptionScope.tasks[0].instruction,
    );
  }
  const owner = JSON.parse(
    f.generateRole.mock.calls.find(([role]) => role === "classification")![1],
  );
  expect(scoreRoleDecisions).toHaveBeenCalledOnce();
  const [[decisionInput, questions]] = scoreRoleDecisions.mock.calls;
  expect(decisionInput.input).toContain(descriptionScope.tasks[0].instruction);
  expect(Object.keys(questions)).toContain(
    "event.fields.description.custom-instruction",
  );
  expect(
    Object.keys(questions).every((key) =>
      key.startsWith("event.fields.description."),
    ),
  ).toBe(true);
  expect(owner).not.toHaveProperty("vocabulary");
  expect(owner).not.toHaveProperty("targets");
  expect(owner).not.toHaveProperty("history");
  expect(f.generateLocation).not.toHaveBeenCalled();
  expect(f.geocodingClient).not.toHaveBeenCalled();
  expect(studioIngestionResultSchema.shape.scope.parse(result.scope)).toBe(
    "custom",
  );
});

test("ticket-link-only updates a saved Edition without Tickets or Location", async () => {
  const f = narrowFixture(
    {
      version: 1,
      tasks: [{ target: "currentOrNext", fields: ["links.tickets"] }],
    },
    {
      links: async (_role, prompt) => ({
        event: { socials: {} },
        currentOrNextEdition: { tickets: set("https://example.org/tickets") },
        checks: fixtureChecks(JSON.parse(prompt).assignedChecks),
        unresolved: [],
      }),
    },
  );
  const result = await f.run();
  expect(result.errors).toEqual([]);
  expect(result.outcome).toBe("updated");
  expect(result.operations.map((op) => op.kind)).toEqual(["replaceLinks"]);
  expect(
    readResearchEvent(f.client, f.event.id)!.editions[0].links,
  ).toContainEqual(
    expect.objectContaining({
      kind: "ticketing",
      url: "https://example.org/tickets",
    }),
  );
  expect(f.generateRole.mock.calls.map(([role]) => role)).toEqual([
    "reader",
    "research",
    "general",
    "links",
  ]);
  expect(f.generateLocation).not.toHaveBeenCalled();
});

test.each([
  { required: false, finding: "unfinished" as const },
  { required: true, finding: "verified" as const },
])(
  "an assessed absent field completes with required=$required and finding=$finding",
  async ({ required, finding }) => {
    const f = narrowFixture(
      {
        version: 1,
        tasks: [{ target: "event", fields: ["description"], required }],
      },
      {
        classification: async (_role, prompt) => ({
          previousEdition: null,
          currentOrNextEdition: null,
          checks: fixtureChecks(JSON.parse(prompt).assignedChecks, finding),
          unresolved: [],
        }),
      },
    );
    const result = await f.run();
    expect(result).toMatchObject({
      outcome: "unchanged",
      researchStatus: "success",
      errors: [],
      unresolved: [],
    });
    expect(result.budget.searches).toBe(0);
  },
);

test("dates-only applies without Location and keeps the saved schedule status", async () => {
  const f = narrowFixture(
    { version: 1, tasks: [{ target: "currentOrNext", fields: ["dates"] }] },
    {
      general: async (_role: string, prompt: string) => {
        const answer = fixtureTargets(undefined, {
          version: 1,
          tasks: [{ target: "currentOrNext", fields: ["dates"] }],
        });
        answer.currentOrNextEdition!.fields = {
          dates: set({
            startsOn: "2027-07-02",
            endsOn: "2027-07-04",
            state: "confirmed",
          }),
        };
        answer.checks = fixtureChecks(JSON.parse(prompt).assignedChecks);
        return answer;
      },
    },
  );
  const result = await f.run();
  expect(result.errors).toEqual([]);
  expect(result.outcome).toBe("updated");
  expect(readResearchEvent(f.client, f.event.id)!.editions[0]).toMatchObject({
    startsOn: "2027-07-02",
    endsOn: "2027-07-04",
    scheduleStatus: f.edition.scheduleStatus,
  });
  expect(f.generateLocation).not.toHaveBeenCalled();
  expect(result.scopeResults?.targets.currentOrNextEdition).toEqual({
    status: "resolved",
    editionKey: "2027",
  });
});

test("two selected slots call Location only for its assigned slot", async () => {
  const scope: ScopeDefinition = {
    version: 1,
    tasks: [
      { target: "latestCompleted", fields: ["location"] },
      { target: "currentOrNext", fields: ["dates"] },
    ],
  };
  const f = narrowFixture(scope, {
    general: async (_role: string, prompt: string) => {
      const answer = fixtureTargets(undefined, scope);
      answer.previousEdition = {
        editionKey: "2025",
        reason: "Completed in 2025",
        evidenceIds: ["s1-e1"],
        fields: {},
      };
      answer.currentOrNextEdition!.fields = {};
      answer.checks = fixtureChecks(JSON.parse(prompt).assignedChecks);
      return answer;
    },
  });
  testFixtures(f.client).edition(f.event, {
    editionKey: "2025",
    editionYear: 2025,
    startsOn: "2025-07-01",
    endsOn: "2025-07-03",
    countryCode: "PT",
  });
  const before = readResearchEvent(f.client, f.event.id)!;
  const result = await f.run();
  expect(result.errors).toEqual([]);
  expect(f.generateLocation).toHaveBeenCalledOnce();
  const location = JSON.parse(f.generateLocation.mock.calls[0][0]);
  expect(location.previousEdition).toMatchObject({ editionKey: "2025" });
  expect(location.currentOrNextEdition).toBeNull();
  expect(location.assignment.map((g: { key: string }) => g.key)).toEqual([
    "previousEdition.fields.location",
  ]);
  expect(f.geocodingClient).not.toHaveBeenCalled();
  expect(readResearchEvent(f.client, f.event.id)!.editions).toEqual(
    before.editions,
  );
});

test("the guide's scope example is valid and duplicate errors identify the field", async () => {
  const guide = await readFile("docs/ingestion-process.md", "utf8");
  const example = guide.match(/```json\n([\s\S]*?)```/)![1];
  expect(scopeRequestSchema.safeParse(JSON.parse(example)).success).toBe(true);
  const result = scopeRequestSchema.safeParse({
    version: 1,
    tasks: [...descriptionScope.tasks, ...descriptionScope.tasks],
  });
  expect(result.error?.issues).toContainEqual(
    expect.objectContaining({ path: ["tasks", 1, "fields", 0] }),
  );
});

test("custom completion exposes a scalar scope label in root metadata and stage metrics", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scope-privacy-"));
  const store = join(dir, "traces.duckdb");
  vi.stubEnv("CATALOG_TRACING", "true");
  vi.stubEnv("CATALOG_OBSERVABILITY_DATABASE_PATH", store);
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_scope_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://metrics.example.test");
  const capture = vi
    .spyOn(PostHog.prototype, "capture")
    .mockImplementation(() => {});
  try {
    const f = narrowFixture(descriptionScope);
    const result = await f.run({ observabilityStore: undefined });
    expect(result.errors).toEqual([]);
    expect(result.scope).toBe("custom");
    const rows = await readTraceRows(store);
    const roots = (rows.mastra_ai_spans as Record<string, unknown>[]).filter(
      (span) => !span.parentSpanId,
    );
    expect(roots).toHaveLength(1);
    expect(JSON.parse(String(roots[0].metadata))).toMatchObject({
      scope: "custom",
    });
    expect(JSON.stringify(roots[0].metadata)).not.toContain(
      descriptionScope.tasks[0].instruction,
    );
    expect(capture).toHaveBeenCalled();
    for (const [event] of capture.mock.calls) {
      expect(event.properties?.scope).toBe("custom");
      expect(JSON.stringify(event)).not.toContain(
        descriptionScope.tasks[0].instruction,
      );
      expect(event.properties).not.toHaveProperty("tasks");
    }
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
});

test("an input at the size limit persists its larger normalized scope before provider work", async () => {
  const scope: ScopeDefinition = {
    version: 1,
    tasks: (["description", "shortDescription", "links.website"] as const).map(
      (field) => ({
        target: "event",
        fields: [field],
        instruction: "",
      }),
    ),
  };
  let remaining = 12000 - JSON.stringify(scope).length;
  for (const task of scope.tasks) {
    const length = Math.min(4000, remaining);
    task.instruction = "x".repeat(length);
    remaining -= length;
  }
  expect(remaining).toBe(0);
  expect(JSON.stringify(scope)).toHaveLength(12000);
  expect(JSON.stringify(normalizeScope(scope)).length).toBeGreaterThan(12000);
  const f = narrowFixture(scope);
  const generate = vi.fn<GenerateRole>(async () => {
    throw new Error("Provider unavailable");
  });
  const report = await f.run({ generateRole: generate });
  expect(report.errors.map((e) => e.code)).not.toContain(
    "run_persistence_failed",
  );
  expect(generate).toHaveBeenCalled();
  const saved = f.client
    .prepare("SELECT input_json FROM ingestion_runs")
    .get() as { input_json: string };
  expect(JSON.parse(saved.input_json)).toMatchObject({
    scope,
    effectiveScope: normalizeScope(scope),
  });
});

test.each(["absent", "unresolved"] as const)(
  "reports a requested selector as %s and skips its owners",
  async (status) => {
    const scope: ScopeDefinition = {
      version: 1,
      tasks: [{ target: "currentOrNext", fields: ["tickets"] }],
    };
    const f = narrowFixture(scope, {
      general: async (_role, prompt) => {
        const answer = fixtureTargets(undefined, scope);
        answer.currentOrNextEdition = null;
        answer.checks = fixtureChecks(JSON.parse(prompt).assignedChecks).map(
          (c) =>
            c.check === "currentAnnouncement" && status === "unresolved"
              ? { ...c, finding: "unfinished" as const }
              : c,
        );
        return answer;
      },
    });
    const report = await f.run();
    expect(report.scopeResults?.targets).toEqual({
      previousEdition: { status: "not_requested" },
      currentOrNextEdition: { status },
    });
    expect(report.scopeResults?.roles.tickets).toEqual({
      status: "not_run",
      skipReason: "No resolved assigned target",
    });
    expect(report.researchStatus).toBe(
      status === "absent" ? "success" : "partial",
    );
    expect(f.generateRole.mock.calls.map(([role]) => role)).toEqual([
      "reader",
      "research",
      "general",
    ]);
  },
);

test.each([
  { field: "coordinates", blocker: null, expected: "success" },
  { field: "venueAddress", blocker: null, expected: "success" },
  { field: "countryCode", blocker: null, expected: "partial" },
  { field: null, blocker: null, expected: "partial" },
  {
    field: "coordinates",
    blocker: "The complete source does not name a precise point.",
    expected: "success",
  },
])(
  "native Location question $field with blocker $blocker gives $expected",
  async ({ field, blocker, expected }) => {
    const scope: ScopeDefinition = {
      version: 1,
      tasks: [{ target: "currentOrNext", fields: ["location"] }],
    };
    const f = narrowFixture(scope, {
      research: async (_role, prompt, call) => {
        const base = (await fixtureRoleGenerator()(_role, prompt, call)) as {
          checks: { check: string; blocker: string | null }[];
        };
        return {
          ...base,
          checks: base.checks.map((c) =>
            c.check.endsWith(".location")
              ? { ...c, blocker, blockerBasis: null }
              : c,
          ),
        };
      },
    });
    const message = "This location detail could not be established.";
    const report = await f.run({
      generateLocation: async (prompt) => {
        const answer = fixtureLocationPlan(JSON.parse(prompt));
        if (answer.decision.status === "ready") {
          answer.decision.currentOrNextEdition!.unresolved = [
            { field, message },
          ];
        }
        return answer;
      },
    });
    expect(report.errors).toEqual([]);
    expect(report.researchStatus).toBe(expected);
    expect(report.unresolved).toContainEqual({
      field: field ?? undefined,
      editionKey: "2027",
      message,
    });
    expect(report.scopeResults?.fields[0].interpretation).toBe(
      field === "countryCode" || field === null ? "unfinished" : "verified",
    );
  },
);
