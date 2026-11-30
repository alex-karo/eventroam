import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { PostHog } from "posthog-node";
import { readResearchCatalog } from "@/catalog/read/research";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  fixtureReview as review,
  createFixtureIngestionWorkflow,
  fixtureChecks,
  fixtureDependencies,
  fixtureLocationPlan,
  fixtureRoleGenerator,
  fixtureTargets,
  runFixtureResearch,
  set,
  wholeNumberedPage,
} from "@/test/ingestion";
import {
  modelReply,
  modelWireFixture,
  providerPrompt,
  providerRole,
  type ProviderRequest,
} from "@/test/ingestion-provider";
import type { ResearchDependencies } from "./contracts";
import { topics } from "./evidence/contracts";
import { segmentPage, type SegmentSelection } from "./evidence/segments";
import type { LocationInput } from "./roles/location/input";
import type { LocationOutput } from "./roles/location/contracts";
import type { ReviewDecision } from "./roles/editor/contracts";
import { ProposalRepairs } from "./repairs";
import type { GenerateRole, Role } from "./roles/invoke";
import { DEFAULT_RESEARCH_LIMITS } from "./runtime/budget";
import { createWorkflowStorage } from "./runtime/workflow-storage";

const sourceUrl = "https://example.org/";
const ticketsPath = "currentOrNextEdition.fields.tickets";
const locationPath = "currentOrNextEdition.fields.location";
const datesPath = "currentOrNextEdition.fields.dates";
const marker = "PRIVATE_GEOCODE_TOOL_CALL";

function reply(body: ProviderRequest, value: unknown) {
  return modelReply(
    JSON.stringify(
      modelWireFixture(value, body.response_format.json_schema.schema),
    ),
  );
}

function editorReply(
  answer: (
    prompt: ReturnType<typeof providerPrompt>,
    index: number,
    call: Parameters<GenerateRole>[2],
  ) => ReturnType<typeof review> | Promise<ReturnType<typeof review>>,
) {
  let index = 0;
  return vi.fn<GenerateRole>(async (_role, raw, call) =>
    answer(JSON.parse(raw), index++, call),
  );
}

async function grepSavedPage(
  call: Parameters<GenerateRole>[2],
  pattern: string,
) {
  const tool = call.tools?.mastra_workspace_grep as {
    execute: (input: unknown, context: unknown) => Promise<string>;
  };
  return tool.execute(
    {
      path: "s1.md",
      pattern,
      contextLines: 3,
      maxCount: 5,
      caseSensitive: true,
      includeHidden: false,
    },
    {},
  );
}

function tickets(block: unknown, unresolved: unknown[] = []) {
  return {
    currentOrNextEdition: { tickets: block },
    checks: fixtureChecks(["currentOrNextEdition.fields.tickets"]),
    unresolved,
  };
}

function price(amount: number, currency: "DKK" | "EUR") {
  return set({
    variants: [{ label: "Full pass", amount, currency }],
    basePrice: {
      kind: "exact",
      currency,
      minAmount: amount,
      maxAmount: amount,
      coverage: "full_programme",
    },
  });
}

function toolResult(body: ProviderRequest, id: string) {
  return String(
    body.messages.find(({ tool_call_id }) => tool_call_id === id)?.content,
  );
}

type Handler = (
  body: ProviderRequest,
  index: number,
  prompt: ReturnType<typeof providerPrompt>,
  signal?: AbortSignal | null,
) => Response | Promise<Response>;

beforeEach(async () => {
  const sourceDirectory = await mkdtemp(join(tmpdir(), "eventroam-repair-"));
  vi.stubEnv("CATALOG_SOURCE_DIRECTORY", sourceDirectory);
  return async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await rm(sourceDirectory, { recursive: true, force: true });
  };
});

function captureStageMetrics() {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_stage_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://analytics.example.test");
  return vi.spyOn(PostHog.prototype, "capture").mockImplementation(() => {});
}

function capturedGroupReviews(
  capture: ReturnType<typeof captureStageMetrics>,
  group: string,
) {
  return capture.mock.calls.flatMap(([{ event, properties }]) =>
    event === "ingestion_editor_group_reviewed" && properties?.group === group
      ? [properties]
      : [],
  );
}

function fixture(
  page: string,
  {
    name = "Example Fest",
    selection,
  }: { name?: string; selection?: SegmentSelection } = {},
) {
  const { client } = testDatabase();
  const f = testFixtures(client);
  const event = f.event({ canonicalName: name });
  f.link({ event }, { kind: "official_site", official: true, url: sourceUrl });
  const roles = [
    "reader",
    "research",
    "general",
    "tickets",
    "classification",
    "links",
    "editor",
  ] as const;
  const input = {
    mode: "refresh" as const,
    eventId: event.id,
    actor: "test",
    dryRun: false,
  };
  function model(
    nativeRole: Role | readonly Role[],
    handler: Handler,
    answers: Parameters<typeof fixtureDependencies>[0] = {},
  ) {
    const defaults = fixtureDependencies({
      reader: async (_role: Role, prompt: string) => ({
        overview: name,
        coverage: { found: [], notPublished: [] },
        topics,
        statedYears: [],
        limitations: [],
        evidence: [
          {
            quote: selection ?? wholeNumberedPage(JSON.parse(prompt).page),
            topics,
          },
        ],
      }),
      ...answers,
    });
    const nativeRoles =
      typeof nativeRole === "string" ? [nativeRole] : nativeRole;
    const requests: ProviderRequest[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as ProviderRequest;
      expect(nativeRoles).toContain(providerRole(body));
      requests.push(body);
      return handler(
        body,
        requests.length - 1,
        providerPrompt(body),
        init?.signal,
      );
    });
    const deps: ResearchDependencies = {
      client,
      todayUtc: "2026-11-01",
      config: {
        apiKey: "fixture",
        model: "fixture/model",
        limits: DEFAULT_RESEARCH_LIMITS,
      },
      observabilityStore: null,
      readPage: async (url, context) => ({
        ...(await defaults.readPage(url, context)),
        markdown: page,
      }),
      generateRoles: Object.fromEntries(
        roles
          .filter((role) => !nativeRoles.includes(role))
          .map((role) => [role, defaults.generateRole]),
      ),
      generateLocation: nativeRoles.includes("location")
        ? undefined
        : defaults.generateLocation,
    };
    return {
      deps,
      requests,
      run: (overrides?: Partial<ResearchDependencies>, dryRun = false) =>
        runFixtureResearch({ ...input, dryRun }, { ...deps, ...overrides }),
    };
  }
  return {
    client,
    f,
    event,
    model,
    saved: () => readResearchCatalog(client)[0],
  };
}

function capturedPage(festival: "roskilde" | "wacken") {
  return readFile(
    new URL(`./evals/cases/${festival}/tickets.md`, import.meta.url),
    "utf8",
  );
}

it("repairs Wacken tickets before the first Editor review", async () => {
  const page = await capturedPage("wacken");
  const quote = "Preis: 364 € zzgl. 2 € Ticketgebühr";
  const selection =
    segmentPage(page).spans.findIndex(
      ({ start, end }) => page.slice(start, end) === quote,
    ) + 1;
  const f = fixture(page, { name: "Wacken Open Air", selection });
  f.f.edition(f.event, { editionKey: "2027", editionYear: 2027 });
  const invalid = set({ variants: [], basePrice: null }, "Empty offer list");
  const editor = editorReply(async (prompt, _index, call) => {
    expect(requests).toHaveLength(2);
    expect(prompt.reviewPaths).toContainEqual({
      path: ticketsPath,
      allowed: ["approve", "return"],
    });
    expect(prompt.repairs).toMatchObject([
      { trigger: "validation", revision: { evidenceIds: [] } },
    ]);
    const saved = await grepSavedPage(call, "Preis: 364");
    expect(saved).toContain(quote);
    expect(saved).toContain("Wacken Open Air 2027");
    return review(prompt);
  });
  const { run, requests } = f.model(
    "tickets",
    (body, index, prompt) => {
      if (!index) {
        return reply(body, tickets(invalid));
      }
      expect(body.tools ?? []).toEqual([]);
      expect(prompt.groups).toMatchObject([
        {
          path: ticketsPath,
          note: expect.stringContaining("empty offer list"),
          original: invalid,
        },
      ]);
      expect(JSON.stringify(body.messages.slice(0, -1))).toContain(
        invalid.reason,
      );
      return reply(body, tickets({ ...price(364, "EUR"), evidenceIds: [] }));
    },
    { editor },
  );
  const result = await run();
  expect(result.errors).toEqual([]);
  expect(editor).toHaveBeenCalledOnce();
  expect(result.repairs).toMatchObject([
    {
      path: ticketsPath,
      trigger: "validation",
      target: { eventId: f.event.id, editionKey: "2027" },
      decision: { decision: "approve" },
      evidence: [],
    },
  ]);
  expect(f.saved().editions[0].priceDetails).toMatchObject([
    { amount: 364, currency: "EUR" },
  ]);
});

it("returns Roskilde tickets with the exact note and preserves the approved link", async () => {
  const page = await capturedPage("roskilde");
  const quote =
    "Alle otte dage på Roskilde Festival 2027\n\n2650\n\nkr. inkl. billetgebyr.";
  const f = fixture(page, {
    name: "Roskilde Festival",
    selection: { start: 32, end: 34 },
  });
  const note =
    "  Remove the payment plan. From s1.md\n524\n\nkr. om måneden plus 100,- i gebyr\n";
  const link = "https://www.roskilde-festival.dk/da/billetter";
  const question = {
    field: ticketsPath,
    message: "The price qualification remains open.",
  };
  const editor = editorReply((prompt, index) => {
    if (!index) {
      expect(prompt.assignment).toEqual(expect.any(Array));
      return review(prompt, { path: ticketsPath, decision: "return", note });
    }
    expect(prompt.reviewPaths).toEqual([
      {
        path: ticketsPath,
        allowed: ["approve", "return"],
      },
    ]);
    expect(prompt.missingGroups).toEqual([]);
    expect(prompt.prepared).not.toHaveProperty("plan");
    expect(prompt).not.toHaveProperty("vocabulary");
    expect(prompt.repairs[0].note).toBe(note);
    expect(prompt.repairs[0]).not.toHaveProperty("evidence");
    expect(prompt.repairs[0].evidenceIds).toEqual(["s1-e1"]);
    expect(prompt.evidence).toMatchObject([{ id: "s1-e1", quote }]);
    return review(prompt);
  });
  const { run } = f.model(
    "tickets",
    (body, index, prompt) => {
      const fullPass = price(2650, "DKK");
      if (index === 0) {
        fullPass.value.variants.push({
          label: "Smart Ticket instalment",
          amount: 524,
          currency: "DKK",
        });
        return reply(body, tickets(fullPass));
      }
      expect(prompt.groups).toEqual([
        expect.objectContaining({ path: ticketsPath, note }),
      ]);
      return reply(body, tickets(fullPass, [question]));
    },
    {
      editor,
      links: {
        event: { socials: {} },
        currentOrNextEdition: { tickets: set(link) },
        checks: fixtureChecks([
          "event.fields.links.website",
          "event.fields.links.socials.instagram",
          "event.fields.links.socials.facebook",
          "event.fields.links.socials.youtube",
          "event.fields.links.socials.tiktok",
          "event.fields.links.socials.x",
          "event.fields.links.socials.other",
          "currentOrNextEdition.fields.links.tickets",
        ]),
        omitted: [],
        unresolved: [],
      },
    },
  );
  const result = await run();
  expect(result.errors).toEqual([]);
  expect(editor).toHaveBeenCalledTimes(2);
  expect(result).toMatchObject({
    researchStatus: "partial",
    repairs: [
      {
        path: ticketsPath,
        note,
        trigger: "editor",
        evidence: [{ id: "s1-e1" }],
      },
    ],
  });
  expect(result.unresolved).toContainEqual({
    message: `currentOrNextEdition.fields.tickets: ${question.message}`,
  });
  const saved = f.client
    .prepare("SELECT report_json FROM ingestion_runs WHERE id=?")
    .get(result.runId) as { report_json: string };
  expect(JSON.parse(saved.report_json)).toEqual(result);
  const [edition] = f.saved().editions;
  expect(edition.links).toContainEqual(expect.objectContaining({ url: link }));
  expect(edition.priceDetails).toMatchObject([
    { amount: 2650, currency: "DKK" },
  ]);
});

it("keeps the first Editor response when targeted review fails", async () => {
  const f = fixture("Example Fest 2027. Full pass EUR 130.");
  const before = f.saved();
  const path = "currentOrNextEdition.fields.links.tickets";
  const returned = {
    path,
    decision: "return",
    note: "Check the ticket link.",
  } as const;
  const editor = editorReply((prompt, index) => {
    if (index) {
      throw new Error("Targeted Editor fixture failure");
    }
    return review(prompt, returned);
  });
  const { run, requests } = f.model(
    ["tickets", "links"],
    (body, _index, prompt) => {
      if (providerRole(body) === "tickets") {
        return reply(
          body,
          tickets(
            prompt.groups
              ? price(130, "EUR")
              : set({ variants: [], basePrice: null }),
          ),
        );
      }
      return ticketLinkReply(body, !!prompt.groups);
    },
    { editor },
  );
  const result = await run();

  expect(requests).toHaveLength(4);
  expect(editor).toHaveBeenCalledTimes(2);
  const targetedPrompt = JSON.parse(editor.mock.calls[1][1]);
  expect(targetedPrompt.reviewPaths).toEqual([
    { path, allowed: ["approve", "return"] },
  ]);
  expect(result.editorResponse?.object).toMatchObject({
    decisions: expect.arrayContaining([
      returned,
      expect.objectContaining({ path: ticketsPath, decision: "approve" }),
    ]),
  });
  expect(result.editorResponse).not.toHaveProperty("text");
  expect(result).toMatchObject({
    editorStatus: "failed",
    outcome: "failed",
    operations: [],
    receipts: [],
  });
  expect(result.repairs).toMatchObject([
    { path: ticketsPath, trigger: "validation" },
    {
      path,
      trigger: "editor",
      failure: { code: "model_failed", stage: "editor" },
    },
  ]);
  expect(result.repairs?.[0].failure).toBeUndefined();
  expect(result.repairs?.[1].failure).toEqual(result.errors[0]);
  expect(f.saved()).toEqual(before);
  expect(f.client.prepare("SELECT * FROM catalog_changes").all()).toEqual([]);
});

function ticketLinkReply(body: ProviderRequest, revision: boolean) {
  return reply(body, {
    event: { socials: {} },
    currentOrNextEdition: {
      tickets: set(
        revision
          ? "https://example.org/tickets"
          : "https://example.org/product",
      ),
    },
    checks: fixtureChecks([
      "event.fields.links.website",
      "event.fields.links.socials.instagram",
      "event.fields.links.socials.facebook",
      "event.fields.links.socials.youtube",
      "event.fields.links.socials.tiktok",
      "event.fields.links.socials.x",
      "event.fields.links.socials.other",
      "currentOrNextEdition.fields.links.tickets",
    ]),
    omitted: [],
    unresolved: [],
  });
}

it("preserves a failed targeted Editor reply and keeps the first-pass decision", async () => {
  const capture = captureStageMetrics();
  const f = fixture("Example Fest 2027. Full pass EUR 130.");
  const path = "currentOrNextEdition.fields.links.tickets";
  const object = { decisions: {} };
  const text = JSON.stringify(object);
  let editorCalls = 0;
  const { run } = f.model(["links", "editor"], (body, _index, prompt) => {
    if (providerRole(body) === "links") {
      return ticketLinkReply(body, !!prompt.groups);
    }
    if (editorCalls++) {
      return modelReply(text);
    }
    return reply(
      body,
      review(prompt, { path, decision: "return", note: "Check the link." }),
    );
  });

  const result = await run();

  expect(result).toMatchObject({ editorStatus: "failed", outcome: "failed" });
  expect(result.editorResponse).toEqual({ text, object });
  expect(capturedGroupReviews(capture, path)).toMatchObject([
    {
      first_decision: "return",
      proposal_returns: 1,
      final_result: "incomplete",
    },
  ]);
});

it.each([
  { timing: "before", dispatched: 0 },
  { timing: "after", dispatched: 1 },
])(
  "records Editor returns cancelled $timing dispatch",
  async ({ timing, dispatched }) => {
    const capture = captureStageMetrics();
    const f = fixture("Example Fest 2027. Full pass EUR 130.");
    const path = "currentOrNextEdition.fields.links.tickets";
    const controller = new AbortController();
    const afterReview = ProposalRepairs.prototype.afterReview;
    vi.spyOn(ProposalRepairs.prototype, "afterReview").mockImplementation(
      function (this: ProposalRepairs, context, requests, _signal, onStart) {
        return afterReview.call(
          this,
          context,
          requests,
          controller.signal,
          onStart,
        );
      },
    );
    if (timing === "before") {
      controller.abort();
    }
    const { run, requests } = f.model(
      "links",
      (body, _index, prompt) => {
        if (prompt.groups) {
          controller.abort();
        }
        return ticketLinkReply(body, !!prompt.groups);
      },
      {
        editor: editorReply((prompt) =>
          review(prompt, { path, decision: "return", note: "Check the link." }),
        ),
      },
    );

    const result = await run();

    expect(requests).toHaveLength(1 + dispatched);
    expect(result.repairs).toMatchObject([
      { path, failure: { message: "Repair cancelled" } },
    ]);
    expect(capturedGroupReviews(capture, path)).toMatchObject([
      { first_decision: "return", proposal_returns: dispatched },
    ]);
  },
);

it("keeps revised General dates during a later Tickets return", async () => {
  const f = fixture("Example Fest runs from June 1 to 3, 2027. Pass EUR 130.");
  const dates = set({
    startsOn: "2027-06-01",
    endsOn: "2027-06-03",
    state: "confirmed" as const,
  });
  const returnDates = {
    path: datesPath,
    decision: "return",
    note: "Check the announced dates.",
  } as const;
  const returnTickets = {
    path: ticketsPath,
    decision: "return",
    note: "Check the announced price.",
  } as const;
  const editor = editorReply((prompt, index) => {
    if (index === 0) {
      return review(prompt, returnDates, returnTickets);
    }
    if (index === 1) {
      return review(prompt, returnTickets);
    }
    return review(prompt);
  });
  let ticketRevisions = 0;
  const { run } = f.model(
    ["general", "tickets"],
    (body, _index, prompt) => {
      if (providerRole(body) === "tickets") {
        const amount = prompt.groups ? 110 + 10 * ++ticketRevisions : 100;
        return reply(body, tickets(price(amount, "EUR")));
      }
      const answer = fixtureTargets(f.event.id);
      if (prompt.groups) {
        answer.currentOrNextEdition!.fields.dates = dates;
      }
      return reply(body, { result: answer });
    },
    { editor },
  );

  const result = await run();
  expect(result.errors).toEqual([]);
  expect(result.repairs?.map(({ path }) => path)).toEqual([
    datesPath,
    ticketsPath,
    ticketsPath,
  ]);
  expect(result.modelResponse?.object).toMatchObject({
    result: {
      currentOrNextEdition: {
        fields: { dates: { value: { startsOn: "2027-07-01" } } },
      },
    },
  });
  expect(f.saved().editions).toMatchObject([
    { startsOn: dates.value.startsOn, priceDetails: [{ amount: 130 }] },
  ]);
});

it.each(["instagram", "event.fields.links.socials.instagram"])(
  "keeps the Event links check open after repairing the website (%s)",
  async (field) => {
    const url = "https://example.org/festival";
    const f = fixture(`Example Fest 2027. Official website: ${url}`);
    const path = "event.fields.links.website";
    const question = { field, message: "The Instagram account is uncertain." };
    const editor = editorReply((prompt, index) =>
      index
        ? review(prompt)
        : review(prompt, {
            path,
            decision: "return",
            note: "Check the official website.",
          }),
    );
    const { run } = f.model(
      "links",
      (body, index) =>
        reply(body, {
          event: { website: index ? set(url) : undefined, socials: {} },
          currentOrNextEdition: {},
          checks: fixtureChecks([
            "event.fields.links.website",
            "event.fields.links.socials.instagram",
            "event.fields.links.socials.facebook",
            "event.fields.links.socials.youtube",
            "event.fields.links.socials.tiktok",
            "event.fields.links.socials.x",
            "event.fields.links.socials.other",
            "currentOrNextEdition.fields.links.tickets",
          ]),
          omitted: [],
          unresolved: index ? [] : [question],
        }),
      { editor },
    );
    const result = await run();
    expect(result.errors).toEqual([]);
    expect(result).toMatchObject({
      researchStatus: "partial",
      repairs: [{ path, owner: "links", decision: { decision: "approve" } }],
    });
    expect(result.unresolved).toContainEqual({
      ...question,
      field: "event.fields.links.socials.instagram",
    });
    expect(result.unresolved).toContainEqual({
      message: `event.fields.links.socials.instagram: ${question.message}`,
    });
    expect(f.saved().links).toContainEqual(expect.objectContaining({ url }));
  },
);

it.each(["approve", "reject"] as const)(
  "shares the return limit and can %s the final ticket revision",
  async (decision) => {
    const f = fixture(
      "Example Fest 2027\nFull pass EUR 130.\n\nExample Fest 2026\nFull pass EUR 120.",
      { selection: 1 },
    );
    const link = "https://example.org/tickets";
    const revision = {
      ...price(decision === "approve" ? 130 : 120, "EUR"),
      evidenceIds: [],
    };
    const priorRevision = { ...price(120, "EUR"), evidenceIds: [] };
    const editor = editorReply(async (prompt, index, call) => {
      if (!index) {
        return review(prompt, {
          path: ticketsPath,
          decision: "return",
          note: "Use the 2027 price in s1.md.\nFull pass EUR 130.",
        });
      }
      expect(prompt.reviewPaths).toEqual([
        { path: ticketsPath, allowed: ["approve", "reject"] },
      ]);
      expect(prompt.returnedGroups).toEqual([
        { path: ticketsPath, proposal: revision },
      ]);
      expect(await grepSavedPage(call, "Full pass EUR 120")).toContain(
        "Example Fest 2026",
      );
      return review(prompt, {
        path: ticketsPath,
        decision,
        note:
          decision === "approve"
            ? "The EUR 130 pass is for 2027."
            : "The EUR 120 pass on s1.md is for the 2026 Edition.",
      });
    });
    const { run, requests } = f.model(
      "tickets",
      (body, index) => {
        if (index < 2) {
          return reply(body, tickets(set({ variants: [], basePrice: null })));
        }
        return reply(body, tickets(index === 2 ? priorRevision : revision));
      },
      {
        editor,
        links: {
          event: { socials: {} },
          currentOrNextEdition: { tickets: set(link) },
          checks: fixtureChecks([
            "event.fields.links.website",
            "event.fields.links.socials.instagram",
            "event.fields.links.socials.facebook",
            "event.fields.links.socials.youtube",
            "event.fields.links.socials.tiktok",
            "event.fields.links.socials.x",
            "event.fields.links.socials.other",
            "currentOrNextEdition.fields.links.tickets",
          ]),
          omitted: [],
          unresolved: [],
        },
      },
    );
    const result = await run();
    expect(result.errors).toEqual([]);
    expect(requests).toHaveLength(4);
    expect(editor).toHaveBeenCalledTimes(2);
    expect(result.repairs).toMatchObject([
      { trigger: "validation", failure: { field: ticketsPath } },
      { trigger: "validation", evidence: [] },
      { trigger: "editor", original: priorRevision, decision: { decision } },
    ]);
    expect(result.researchStatus).toBe("success");
    expect(result.unresolved).toEqual([]);
    const [edition] = f.saved().editions;
    expect(edition.links).toContainEqual(
      expect.objectContaining({ url: link }),
    );
    expect(edition.priceDetails).toHaveLength(decision === "approve" ? 1 : 0);
  },
);

const disputedClassificationPath = "currentOrNextEdition.fields.classification";
const classificationOmissionReason =
  "There is no supported replacement classification.";

function classificationReturnFixture(
  revision: unknown,
  {
    inspectReturn,
    research,
    initialFinding = "verified",
  }: {
    inspectReturn?: (prompt: ReturnType<typeof providerPrompt>) => void;
    research?: GenerateRole;
    initialFinding?: "verified" | "unfinished";
  } = {},
) {
  const capture = captureStageMetrics();
  const f = fixture(
    "Example Fest 2027 is a music festival. Its setting is not confirmed.",
  );
  const terms = f.f.festivalTerms();
  const editor = editorReply((prompt, index) => {
    if (index) {
      inspectReturn?.(prompt);
      return review(prompt);
    }
    expect(prompt.reviewPaths).toContainEqual({
      path: disputedClassificationPath,
      allowed: ["approve", "return"],
    });
    expect(prompt.missingGroups).toContain("event.fields.description");
    return review(prompt, {
      path: disputedClassificationPath,
      decision: "return",
      note: "Remove the unsupported setting. Keep the supported festival and music terms, or withdraw the group if unsupported.",
    });
  });
  const original = {
    previousEdition: null,
    currentOrNextEdition: {
      classification: set({
        eventType: "festival",
        topics: ["music"],
        format: "openair",
      }),
    },
    checks: [
      ...fixtureChecks([
        "event.fields.description",
        "event.fields.shortDescription",
      ]),
      ...fixtureChecks([disputedClassificationPath], initialFinding),
    ],
    unresolved: [],
  };
  const model = f.model(
    "classification",
    (body, index) => reply(body, index ? revision : original),
    { editor, ...(research && { research }) },
  );
  return { ...model, saved: f.saved, terms, capture, editor };
}

function expectClassificationReturnReviewed(
  result: Awaited<
    ReturnType<ReturnType<typeof classificationReturnFixture>["run"]>
  >,
  capture: ReturnType<typeof captureStageMetrics>,
  finalResult: "approved" | "withdrawn",
) {
  expect(capture).toHaveBeenCalledWith(
    expect.objectContaining({
      event: "ingestion_editor_finished",
      properties: expect.objectContaining({
        status: "completed",
        review_calls: 2,
      }),
    }),
  );
  expect(
    capturedGroupReviews(capture, disputedClassificationPath),
  ).toMatchObject([
    {
      run_id: result.runId,
      first_proposed: true,
      first_decision: "return",
      validation_returns: 0,
      proposal_returns: 1,
      omission_returns: 0,
      final_result: finalResult,
    },
  ]);
}

it("corrects the first disputed classification and accepts the reply", async () => {
  const f = classificationReturnFixture({
    previousEdition: null,
    currentOrNextEdition: {
      classification: set({ eventType: "festival", topics: ["music"] }),
    },
    checks: fixtureChecks([
      "event.fields.description",
      "event.fields.shortDescription",
      disputedClassificationPath,
    ]),
    unresolved: [],
  });
  const result = await f.run();
  expect(result.errors).toEqual([]);
  expect(f.requests).toHaveLength(2);
  expect(f.editor).toHaveBeenCalledTimes(2);
  expect(result.repairs).toMatchObject([
    { path: disputedClassificationPath, decision: { decision: "approve" } },
  ]);
  expectClassificationReturnReviewed(result, f.capture, "approved");
  expect(result.researchStatus).toBe("success");
  expect(result.unresolved).not.toContainEqual({
    field: disputedClassificationPath,
    message: classificationOmissionReason,
  });
  expect(
    f
      .saved()
      .editions[0].terms.map(({ id }) => id)
      .sort(),
  ).toEqual(
    f.terms
      .filter(({ facet }) => facet !== "format")
      .map(({ id }) => id)
      .sort(),
  );
});

const remainingClassificationQuestions = [
  {
    field: disputedClassificationPath,
    editionKey: "2026",
    message: classificationOmissionReason,
  },
  {
    field: disputedClassificationPath,
    message: "Which of the remaining terms applies?",
  },
];
it.each([
  {
    name: "withdraw",
    checkStatus: "verified",
    questions: [],
    blocker: null,
    researchStatus: "success",
  },
  {
    name: "unfinished",
    checkStatus: "unfinished",
    questions: [],
    blocker: null,
    researchStatus: "partial",
  },
  {
    name: "other questions",
    checkStatus: "verified",
    questions: remainingClassificationQuestions,
    blocker: null,
    researchStatus: "partial",
  },
  {
    name: "blocked",
    checkStatus: "verified",
    questions: [],
    blocker: "An additional source is unavailable.",
    researchStatus: "partial",
  },
] as const)(
  "accepts classification withdrawal with $name assessment",
  async ({ checkStatus, questions, blocker, researchStatus }) => {
    const defaults = fixtureRoleGenerator();
    const f = classificationReturnFixture(
      {
        previousEdition: null,
        currentOrNextEdition: {},
        checks: [
          ...fixtureChecks([
            "event.fields.description",
            "event.fields.shortDescription",
          ]),
          ...fixtureChecks([disputedClassificationPath], checkStatus).map(
            (check) => ({
              ...check,
              explanation: classificationOmissionReason,
            }),
          ),
        ],
        unresolved: questions,
      },
      {
        initialFinding: checkStatus,
        inspectReturn(prompt) {
          expect(prompt.returnedGroups).toEqual([
            { path: disputedClassificationPath, proposal: null },
          ]);
          expect(prompt.repairs[0].omissionReason).toBe(
            classificationOmissionReason,
          );
        },
        async research(role, prompt, call) {
          const result = (await defaults(role, prompt, call)) as {
            checks: { blocker: string | null }[];
          };
          result.checks[0].blocker = blocker;
          return result;
        },
      },
    );
    const result = await f.run();
    expect(result.errors).toEqual([]);
    expect(f.requests).toHaveLength(2);
    expect(f.editor).toHaveBeenCalledTimes(2);
    expect(result.repairs).toMatchObject([
      {
        path: disputedClassificationPath,
        decision: { decision: "approve" },
        omissionReason: classificationOmissionReason,
      },
    ]);
    expectClassificationReturnReviewed(result, f.capture, "withdrawn");
    expect(result.researchStatus).toBe(researchStatus);
    expect(result.unresolved).not.toContainEqual({
      field: disputedClassificationPath,
      message: classificationOmissionReason,
    });
    expect(result.unresolved).toEqual(expect.arrayContaining([...questions]));
    expect(f.saved().editions[0].terms).toEqual([]);
  },
);

const wineClassificationPath = "currentOrNextEdition.fields.classification";
const wineReturnNote =
  "Remove the unsupported festival type. Keep the wine topic supported by the tastings.";

function wineProviderReplies({
  wine,
  foodSlug,
  proposedFestival,
}: {
  wine: { id: string; slug: string };
  foodSlug: string;
  proposedFestival?: { id: string; slug: string };
}): Handler {
  const firstTerms = proposedFestival
    ? [proposedFestival.id, wine.id]
    : [wine.id];
  const returns: ReviewDecision[] = proposedFestival
    ? [
        {
          path: wineClassificationPath,
          decision: "return",
          note: wineReturnNote,
        },
      ]
    : [];
  let eventType = proposedFestival?.slug;

  return (body, _index, prompt) => {
    if (providerRole(body) === "classification") {
      const classification = set({
        ...(eventType && { eventType }),
        topics: [wine.slug, foodSlug],
      });
      eventType = undefined;
      return reply(body, {
        previousEdition: null,
        currentOrNextEdition: { classification },
        checks: fixtureChecks([
          "event.fields.description",
          "event.fields.shortDescription",
          "currentOrNextEdition.fields.classification",
        ]),
        unresolved: [],
      });
    }

    const instructions = JSON.stringify(
      body.messages.find(({ role }) => role === "system")?.content,
    );
    expect(instructions).toContain(
      "name the specific unsupported term in the return note",
    );
    if (prompt.returnedGroups) {
      expect(prompt.returnedGroups).toMatchObject([
        { path: wineClassificationPath, proposal: { value: [wine.id] } },
      ]);
      return reply(body, review(prompt));
    }
    expect(
      prompt.prepared.plan.currentOrNextEdition.fields.classification.value,
    ).toEqual(firstTerms);
    return reply(body, review(prompt, ...returns));
  };
}

it.each([
  {
    name: "Foire aux Vins de France (Sancerre)",
    page: [
      "Foire aux Vins de France 2026, les 24 et 25 octobre à Sancerre, France.",
      "Durant ces deux jours vous pourrez déguster les vins des nombreux vignerons et vigneronnes venus spécialement de toute la France.",
      "Vins, spiritueux, cidre et mets gourmands seront proposés à la dégustation et à la vente.",
    ],
    startsOn: "2026-10-24",
    endsOn: "2026-10-25",
    disputedType: false,
  },
  {
    name: "Vitiloire",
    page: [
      "Vitiloire, les 30 et 31 mai 2026 à Tours, France.",
      "Manifestation en cœur de ville et à ciel ouvert, dédiée à l’œnotourisme et à la gastronomie du Val de Loire.",
      "Des stands et dégustations auprès de 140 viticulteurs.",
      "Au sein du « Pavillon des Chefs », 10 chefs des meilleures tables de Tours et des environs cuisinent sous vos yeux.",
    ],
    startsOn: "2026-05-30",
    endsOn: "2026-05-31",
    disputedType: true,
  },
])("preserves the supported wine topic for $name", async (scenario) => {
  const { name, page, startsOn, endsOn, disputedType } = scenario;
  const f = fixture(page.join("\n"), { name });
  const food = f.f.existingTerm("topic", "food-and-drink");
  const wine = f.f.term({ facet: "topic", slug: "wine", parentId: food.id });
  const festival = f.f.existingTerm("event_type", "festival");
  const general = fixtureTargets(f.event.id);
  general.observedEventName = name;
  general.currentOrNextEdition = {
    editionKey: "2026",
    reason: "The source gives the current programme dates.",
    evidenceIds: ["s1-e1"],
    fields: {
      year: set(2026),
      dates: set({ startsOn, endsOn, state: "confirmed" }),
    },
  };
  f.f.edition(f.event, {
    editionKey: "2026",
    editionYear: 2026,
    countryCode: "FR",
  });

  const { run, requests } = f.model(
    ["classification", "editor"],
    wineProviderReplies({
      wine,
      foodSlug: food.slug,
      proposedFestival: disputedType ? festival : undefined,
    }),
    { general },
  );

  const result = await run({ todayUtc: startsOn });
  expect(result.errors).toEqual([]);
  expect(result.repairs ?? []).toMatchObject(
    disputedType
      ? [
          {
            path: wineClassificationPath,
            note: wineReturnNote,
            decision: { decision: "approve" },
          },
        ]
      : [],
  );
  expect(requests).toHaveLength(disputedType ? 4 : 2);
  expect(f.saved().editions[0]).toMatchObject({
    publicationState: "draft",
    terms: [{ id: wine.id }],
  });
});

it("keeps the failed Classification reply after a repair succeeds", async () => {
  const f = fixture("Example Fest 2027 has a music programme.");
  const genre = f.f.term({ facet: "genre", slug: "fixture-genre" });
  const invalidSlug = "unknown-genre";
  const { run } = f.model("classification", (body, index) =>
    reply(body, {
      previousEdition: null,
      currentOrNextEdition: {
        classification: set({ genres: [index ? genre.slug : invalidSlug] }),
      },
      checks: fixtureChecks([
        "event.fields.description",
        "event.fields.shortDescription",
        "currentOrNextEdition.fields.classification",
      ]),
      unresolved: [],
    }),
  );

  const result = await run();
  expect(result.errors).toEqual([]);
  expect(result.repairs).toMatchObject([
    {
      path: "currentOrNextEdition.fields.classification",
      trigger: "validation",
      decision: { decision: "approve" },
    },
  ]);
  expect(result.classificationResponse).toMatchObject({
    text: expect.stringContaining(invalidSlug),
    object: {
      currentOrNextEdition: {
        classification: { value: { genres: [invalidSlug] } },
      },
    },
  });
});

it.each(["approve", "withdraw"] as const)(
  "saves only the reviewed description result after %s",
  async (result) => {
    const f = fixture("Example Fest is a music festival with dance workshops.");
    const path = "event.fields.description";
    const original = "Every visitor gets free camping.";
    const revised = "This music festival hosts dance workshops.";
    const reason = "Withdraw the disputed text.";
    const editor = editorReply((prompt, index) =>
      index
        ? review(prompt)
        : review(prompt, {
            path,
            decision: "return",
            note: "Remove the free camping promise.",
          }),
    );
    const { run } = f.model(
      "classification",
      (body, index) =>
        reply(body, {
          previousEdition: null,
          currentOrNextEdition: {},
          checks: fixtureChecks([
            "event.fields.description",
            "event.fields.shortDescription",
            "currentOrNextEdition.fields.classification",
          ]),
          unresolved:
            index && result === "withdraw"
              ? [{ field: path, message: reason }]
              : [],
          ...((!index || result === "approve") && {
            description: set(index ? revised : original),
          }),
        }),
      { editor },
    );
    const report = await run();
    expect(report.errors).toEqual([]);
    expect(report.classificationResponse?.object).toMatchObject({
      description: { value: original },
    });
    expect(f.saved().description).toBe(result === "approve" ? revised : null);
    expect(
      report.changes.filter(({ field }) => field === "description"),
    ).toMatchObject(result === "approve" ? [{ newValue: revised }] : []);
  },
);

it.each([
  { name: "new", hasSavedLinks: false },
  { name: "saved", hasSavedLinks: true },
  { name: "preview", hasSavedLinks: true, preview: true },
  { name: "fatal", hasSavedLinks: true, invalidEvidence: true },
] as const)(
  "keeps the corrected ticket link after social repair failures ($name)",
  async ({ hasSavedLinks, preview = false, invalidEvidence = false }) => {
    const capture = captureStageMetrics();
    const ticketPath = "currentOrNextEdition.fields.links.tickets";
    const socialPaths = ["instagram", "facebook", "youtube"].map(
      (name) => `event.fields.links.socials.${name}`,
    );
    const corrected = "https://example.org/tickets";
    const note =
      "From s1.md: Ticket overview: https://example.org/tickets. Use this supported overview. Withdraw the unsupported social accounts.";
    const disputed = "https://instagram.com/disputed";
    const savedSocial = "https://instagram.com/saved";
    const savedTicket = "https://example.org/saved-tickets";
    const f = fixture(
      "Example Fest 2027. Ticket overview: https://example.org/tickets.",
    );
    if (hasSavedLinks) {
      const edition = f.f.edition(f.event, {
        editionKey: "2027",
        editionYear: 2027,
      });
      f.f.link({ edition }, { kind: "ticketing", url: savedTicket });
      f.f.link({ event: f.event }, { kind: "instagram", url: savedSocial });
    }
    const before = f.saved();
    const editor = editorReply((prompt, index) => {
      if (!index) {
        if (!hasSavedLinks) {
          expect(prompt.missingGroups).toContain(ticketPath);
        }
        return review(
          prompt,
          ...[ticketPath, ...socialPaths].map((path) => ({
            path,
            decision: "return" as const,
            note,
          })),
        );
      }
      expect(prompt.reviewPaths).toEqual([
        { path: ticketPath, allowed: ["approve", "return"] },
      ]);
      expect(prompt.returnedGroups).toMatchObject([
        { path: ticketPath, proposal: set(corrected) },
      ]);
      return review(prompt);
    });
    const { run, requests } = f.model(
      "links",
      (body, index, prompt) => {
        if (index > 1) {
          expect(
            prompt.groups.map(({ path }: { path: string }) => path),
          ).toEqual(socialPaths);
          for (const group of prompt.groups) {
            expect(group.note).toContain(note);
            expect(group.note).toContain("Validation feedback:");
          }
        }
        return reply(body, {
          event: {
            socials: index
              ? {}
              : {
                  instagram: set(disputed),
                  facebook: set("https://facebook.com/disputed"),
                  youtube: set("https://youtube.com/disputed"),
                },
          },
          currentOrNextEdition: {
            ...((index || hasSavedLinks) && {
              tickets: set(index ? corrected : "https://example.org/product"),
            }),
          },
          checks: fixtureChecks([
            "event.fields.links.website",
            "event.fields.links.socials.instagram",
            "event.fields.links.socials.facebook",
            "event.fields.links.socials.youtube",
            "event.fields.links.socials.tiktok",
            "event.fields.links.socials.x",
            "event.fields.links.socials.other",
            "currentOrNextEdition.fields.links.tickets",
          ])
            .map((check) => ({
              ...check,
              evidenceIds: invalidEvidence && index ? ["missing"] : [],
            }))
            .filter((check) => !index || !socialPaths.includes(check.check)),
          omitted: [],
          unresolved: [],
        });
      },
      { editor },
    );
    const result = await run(undefined, preview);
    expect(capturedGroupReviews(capture, socialPaths[0])).toMatchObject([
      {
        proposal_returns: 1,
        omission_returns: 0,
        final_result: invalidEvidence ? "incomplete" : "rejected",
      },
    ]);
    if (!hasSavedLinks) {
      expect(capturedGroupReviews(capture, ticketPath)).toMatchObject([
        {
          first_proposed: false,
          proposal_returns: 0,
          omission_returns: 1,
        },
      ]);
    }
    const lifecycle = f.client
      .prepare("SELECT status FROM ingestion_runs WHERE id=?")
      .get(result.runId);
    if (invalidEvidence) {
      expect(capture).toHaveBeenCalledWith(
        expect.objectContaining({
          event: "ingestion_editor_finished",
          properties: expect.objectContaining({ status: "failed" }),
        }),
      );
      expect(result.outcome).toBe("failed");
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          message: expect.stringContaining("unknown evidence"),
        }),
      );
      expect(result.operations).toEqual([]);
      expect(result.receipts).toEqual([]);
      expect(f.saved()).toEqual(before);
      expect(lifecycle).toEqual({ status: "failed" });
      return;
    }
    expect(result.errors).toEqual([]);
    expect(requests).toHaveLength(4);
    expect(editor).toHaveBeenCalledTimes(2);
    expect(result.outcome).toBe(hasSavedLinks ? "updated" : "created");
    expect(result.researchStatus).toBe("partial");
    expect(lifecycle).toEqual({ status: "completed" });
    expect(
      result.repairs?.filter(({ path }) => path === ticketPath),
    ).toMatchObject([{ decision: { decision: "approve" } }]);
    for (const path of socialPaths) {
      const records = result.repairs!.filter((entry) => entry.path === path);
      expect(records).toHaveLength(3);
      expect(records.at(-1)).toMatchObject({
        path,
        decision: { path, decision: "reject" },
        failure: {
          field: path,
          message: expect.stringContaining("exact group path"),
        },
      });
      expect(result.unresolved).toContainEqual({
        field: path,
        message: records.at(-1)!.failure!.message,
      });
    }
    expect(JSON.stringify(result.operations)).toContain(corrected);
    expect(result.receipts.length).toBeGreaterThan(0);
    expect(result.changes).toContainEqual(
      expect.objectContaining({
        newValue: expect.arrayContaining([
          expect.objectContaining({ url: corrected }),
        ]),
      }),
    );
    if (preview) {
      expect(f.saved()).toEqual(before);
    } else {
      const saved = f.saved();
      expect(saved.editions[0].links).toContainEqual(
        expect.objectContaining({ url: corrected }),
      );
      expect(
        saved.links
          .filter(({ kind }) =>
            ["instagram", "facebook", "youtube"].includes(kind),
          )
          .map(({ url }) => url),
      ).toEqual(hasSavedLinks ? [savedSocial] : []);
      expect(JSON.stringify(saved)).not.toContain(disputed);
    }
  },
);

it.each(["omitted peer", "conflicting peer"] as const)(
  "checks the other Location slot during a venue revision: %s",
  async (kind) => {
    const quote = "The venue is Vale do Tejo.";
    const editions =
      "Example Fest took place at Vale Antigo in 2026. Example Fest 2027 is from July 1 to July 3.";
    const f = fixture(`${editions}\n\n${quote}`, { selection: 1 });
    const previous = f.f.edition(f.event, {
      editionKey: "2026",
      startsOn: "2026-07-01",
      endsOn: "2026-07-03",
    });
    const general = fixtureTargets(f.event.id);
    general.previousEdition = {
      editionKey: previous.editionKey,
      reason: general.reason,
      evidenceIds: general.evidenceIds,
      fields: {},
    };
    const before = f.saved();
    const note = `Use the venue spelling in s1.md.\n${quote}`;
    const geocode = vi.fn(async () => ({
      status: "success" as const,
      direction: "forward" as const,
      candidates: [
        {
          latitude: 38.7,
          longitude: -9.1,
          label: "Vale do Tejo",
          name: "Vale do Tejo",
          countryCode: "PT",
          objectType: "venue" as const,
          placeId: null,
          locality: null,
          address: null,
          originalType: null,
          category: null,
          confidence: null,
        },
      ],
    }));
    let original: LocationOutput;
    const editor = editorReply(async (prompt, index, call) => {
      if (!index) {
        return review(prompt, { path: locationPath, decision: "return", note });
      }
      expect(await grepSavedPage(call, "The venue is")).toContain(quote);
      expect(prompt.returnedGroups).toMatchObject([
        {
          path: locationPath,
          proposal: { venueName: { value: "Vale do Tejo" } },
        },
      ]);
      expect(prompt.evidence).toContainEqual(
        expect.objectContaining({ id: "s1-e1", quote: editions }),
      );
      expect(prompt.repairs[0].evidenceIds).toEqual([]);
      return review(prompt);
    });
    const { run, requests } = f.model(
      "location",
      (body, index, prompt) => {
        if (!index) {
          return modelReply(null, {
            id: marker,
            name: "geocode",
            args: { query: "Vale de Tejo", countryCode: "PT" },
          });
        }
        if (index === 1) {
          original = fixtureLocationPlan(prompt as LocationInput);
          if (original.decision.status !== "ready") {
            throw new Error("Missing Location");
          }
          const previousSlot = original.decision.previousEdition!;
          previousSlot.fields.venueName = {
            action: "set",
            value: "Vale Antigo",
            reason: "The source names this venue.",
          };
          previousSlot.evidenceIds = ["s1-e1"];
          const slot = original.decision.currentOrNextEdition!;
          slot.fields.venueName = {
            action: "set",
            value: "Vale de Tejo",
            reason: "First interpretation",
          };
          slot.evidenceIds = ["s1-e1"];
          slot.coordinates = {
            action: "select",
            precision: "exact",
            reason: "Venue candidate",
            pointId: JSON.parse(toolResult(body, marker)).pointIds[0],
          };
          return reply(body, original);
        }
        expect(index).toBe(2);
        expect(body.tools ?? []).toEqual([]);
        expect(body.messages.slice(0, 2)).toEqual(
          requests[0].messages.slice(0, 2),
        );
        expect(body.messages).toContainEqual(
          expect.objectContaining({
            tool_calls: [expect.objectContaining({ id: marker })],
          }),
        );
        expect(toolResult(body, marker)).toContain("pointIds");
        expect(prompt.groups).toMatchObject([{ path: locationPath, note }]);
        if (original.decision.status !== "ready") {
          throw new Error("Missing Location");
        }
        const slot = original.decision.currentOrNextEdition!;
        slot.fields.venueName = {
          action: "set",
          value: "Vale do Tejo",
          reason: "Saved spelling",
        };
        slot.evidenceIds = [];
        if (kind === "conflicting peer") {
          original.decision.previousEdition!.fields.countryCode = {
            action: "set",
            value: "ES",
            reason: "Conflicting country",
          };
        }
        return reply(body, {
          decision: {
            ...original.decision,
            previousEdition:
              kind === "omitted peer"
                ? null
                : original.decision.previousEdition,
          },
        });
      },
      { editor, general },
    );
    const storage = createWorkflowStorage({ path: ":memory:" });
    const clear = vi.spyOn(ProposalRepairs.prototype, "clear");
    try {
      const result = await run({
        geocodingClient: geocode,
        workflowStorage: storage,
      });
      expect(geocode).toHaveBeenCalledOnce();
      if (kind === "conflicting peer") {
        expect(result.outcome).toBe("failed");
        expect(result.errors).toContainEqual(
          expect.objectContaining({
            code: "country_conflict",
            editionKey: "2026",
          }),
        );
        expect(result.repairs?.[0]).toMatchObject({
          path: locationPath,
          revision: {
            fields: { venueName: { action: "set", value: "Vale do Tejo" } },
          },
        });
        expect(result.operations).toEqual([]);
        expect(result.receipts).toEqual([]);
        expect(f.saved()).toEqual(before);
        expect(editor).toHaveBeenCalledOnce();
      } else {
        expect(result.errors).toEqual([]);
        expect(result.repairs?.[0]).toMatchObject({ note, evidence: [] });
        const saved = f.saved().editions;
        expect(saved).toContainEqual(
          expect.objectContaining({
            editionKey: "2026",
            venueName: "Vale Antigo",
          }),
        );
        expect(saved).toContainEqual(
          expect.objectContaining({
            editionKey: "2027",
            venueName: "Vale do Tejo",
            latitude: 38.7,
            longitude: -9.1,
          }),
        );
      }
      expect(clear).toHaveBeenCalledOnce();
      expect(
        (clear.mock.contexts[0] as ProposalRepairs).raw("location"),
      ).toBeUndefined();
      const domain = (await storage.getStore("workflows"))!;
      const snapshot = await domain.loadWorkflowSnapshot({
        workflowName: "catalog-ingestion",
        runId: result.runId!,
      });
      expect(snapshot).toBeDefined();
      expect(JSON.stringify(snapshot)).not.toContain(marker);
      expect(
        JSON.stringify(
          f.client.prepare("SELECT report_json FROM ingestion_runs").get(),
        ),
      ).not.toContain(marker);
    } finally {
      await storage.close();
    }
  },
);

it("cancels a specialist return before writing and releases the conversation", async () => {
  const f = fixture("Example Fest announces a full pass and a July programme.");
  const entered = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  let returnSignal: AbortSignal | null | undefined;
  const { deps } = f.model("tickets", async (body, index, _prompt, signal) => {
    if (!index) {
      return reply(body, tickets(set({ variants: [], basePrice: null })));
    }
    returnSignal = signal;
    entered.resolve();
    await hold.promise;
    return reply(body, tickets(price(100, "EUR")));
  });
  const workflow = createFixtureIngestionWorkflow(async () => ({ deps }));
  const clear = vi.spyOn(ProposalRepairs.prototype, "clear");
  const before = f.saved();
  const run = await workflow.createRun();
  const pending = run.start({
    inputData: {
      mode: "refresh",
      input: { eventId: f.event.id, scope: "full" },
      dryRun: false,
      republish: false,
    },
  });
  await entered.promise;
  const cancel = run.cancel();
  try {
    await vi.waitFor(() => expect(returnSignal?.aborted).toBe(true));
  } finally {
    hold.resolve();
    await cancel;
    await pending;
  }
  const saved = f.client
    .prepare("SELECT report_json FROM ingestion_runs")
    .get() as { report_json: string };
  expect(JSON.parse(saved.report_json)).toMatchObject({
    operations: [],
    changes: [],
    repairs: [{ path: ticketsPath, failure: { message: "Repair cancelled" } }],
  });
  expect(f.saved()).toEqual(before);
  expect(clear).toHaveBeenCalledOnce();
  expect(
    (clear.mock.contexts[0] as ProposalRepairs).raw("tickets"),
  ).toBeUndefined();
});

const initialDateQuestion = {
  field: datesPath,
  message: "Check the confirmed dates.",
};
const revisedDateQuestion = {
  field: datesPath,
  message: "The source gives no time for the final day.",
};

function dateReturnFixture(
  revise: (answer: ReturnType<typeof fixtureTargets>) => void,
  decisions: ReviewDecision[] = [],
) {
  const f = fixture(
    "Example Fest announces a corrected programme date and a new website.",
  );
  const donor = f.f.edition(f.event, {
    editionKey: "2027-donor",
    editionYear: 2027,
    startsOn: "2027-06-20",
    endsOn: "2027-06-22",
    venueName: "Donor venue",
    latitude: 38.7,
    longitude: -9.1,
    coordinatePrecision: "exact",
  });
  const term = f.f.existingTerm("event_type", "festival");
  f.f.assignTerm(donor, term);
  const question = (index: number) =>
    index ? revisedDateQuestion : initialDateQuestion;
  const link = "https://example.org/new-site";
  const editor = editorReply((prompt, index) => {
    expect(prompt.prepared.unresolved).toContainEqual(question(index));
    if (index) {
      expect(prompt.prepared.unresolved).not.toContainEqual(question(0));
      return review(prompt);
    }
    expect(
      prompt.prepared.location.reusedFrom.currentOrNextEdition,
    ).toMatchObject({ editionKey: donor.editionKey });
    const revise: ReviewDecision = {
      path: datesPath,
      decision: "return",
      note: "Verify the dates.",
    };
    return review(prompt, revise, ...decisions);
  });
  const model = f.model(
    "general",
    (body, index) => {
      const answer = fixtureTargets(f.event.id);
      answer.unresolved = [question(index)];
      if (index) {
        revise(answer);
      }
      return reply(body, { result: answer });
    },
    {
      editor,
      classification: {
        previousEdition: null,
        currentOrNextEdition: {
          classification: {
            ...set({ eventType: term.slug }),
            reuseFrom: {
              editionKey: donor.editionKey,
              reason: "Programme continuity",
            },
          },
        },
        checks: fixtureChecks([
          "event.fields.description",
          "event.fields.shortDescription",
          "currentOrNextEdition.fields.classification",
        ]),
        unresolved: [],
      },
      links: {
        event: { website: set(link), socials: {} },
        currentOrNextEdition: {},
        checks: fixtureChecks([
          "event.fields.links.website",
          "event.fields.links.socials.instagram",
          "event.fields.links.socials.facebook",
          "event.fields.links.socials.youtube",
          "event.fields.links.socials.tiktok",
          "event.fields.links.socials.x",
          "event.fields.links.socials.other",
          "currentOrNextEdition.fields.links.tickets",
        ]),
        omitted: [],
        unresolved: [],
      },
    },
  );
  return { ...model, saved: f.saved, editor, link };
}

async function runDateReturn(f: ReturnType<typeof dateReturnFixture>) {
  const result = await f.run({
    generateLocation: async (raw) => {
      const input = JSON.parse(raw) as LocationInput;
      const reply = fixtureLocationPlan(input);
      if (reply.decision.status !== "ready") {
        throw new Error("Missing Location");
      }
      const slot = reply.decision.currentOrNextEdition!;
      slot.fields.venueName = {
        action: "set",
        value: "Donor venue",
        reason: "Continuity",
      };
      slot.evidenceIds = ["s1-e1"];
      slot.coordinates = { action: "reusePrevious", reason: "Continuity" };
      return reply;
    },
  });
  expect(result.errors).toEqual([]);
  const saved = f.saved();
  expect(saved.links).toContainEqual(expect.objectContaining({ url: f.link }));
  const current = saved.editions.find(
    ({ editionKey }) => editionKey === "2027",
  );
  return { result, current };
}

it("preserves an independent change when Editor rejects the Edition", async () => {
  const f = dateReturnFixture(() => {
    throw new Error("Rejected Edition must not be repaired");
  }, [
    {
      path: "currentOrNextEdition.target",
      decision: "reject",
      note: "Wrong Edition.",
    },
  ]);
  const { result, current } = await runDateReturn(f);
  expect(current).toBeUndefined();
  expect(result.repairs).toBeUndefined();
  expect(f.requests).toHaveLength(1);
});

it("preserves an independent change and removes invalid reuse after a date repair", async () => {
  const f = dateReturnFixture((answer) => {
    answer.currentOrNextEdition!.fields.dates = set({
      startsOn: "2027-06-01",
      endsOn: "2027-06-03",
      state: "confirmed",
    });
  });
  const { result, current } = await runDateReturn(f);
  expect(result.unresolved).toContainEqual({
    message: `currentOrNextEdition.fields.dates: ${revisedDateQuestion.message}`,
  });
  expect(current).toMatchObject({
    startsOn: "2027-06-01",
    terms: [],
    venueName: null,
    latitude: null,
    longitude: null,
  });
});

it.each([
  {
    name: "invalid omission",
    revise(answer: ReturnType<typeof fixtureTargets>) {
      delete answer.currentOrNextEdition!.fields.dates;
      answer.checks = answer.checks.filter((c) => c.check !== datesPath);
      answer.unresolved = [
        { field: "dates", message: "Dates are not confirmed." },
      ];
    },
  },
  {
    name: "invalid dates",
    revise(answer: ReturnType<typeof fixtureTargets>) {
      answer.currentOrNextEdition!.fields.dates = set({
        startsOn: "bad-date",
        endsOn: "2027-07-03",
        state: "confirmed",
      });
    },
  },
])(
  "preserves an independent change after failed date repairs: $name",
  async ({ revise }) => {
    const f = dateReturnFixture(revise);
    const { result, current } = await runDateReturn(f);
    expect(current).toBeUndefined();
    expect(f.requests).toHaveLength(4);
    expect(f.editor).toHaveBeenCalledOnce();
    expect(result.researchStatus).toBe("partial");
    expect(result.repairs).toHaveLength(3);
    expect(result.repairs?.at(-1)).toMatchObject({
      path: datesPath,
      decision: { decision: "reject" },
    });
  },
);

it("repairs dates and status together after a date return and reviews every revised group", async () => {
  const f = fixture("Example Fest announces new dates for July 2027.");
  const statusPath = "currentOrNextEdition.fields.scheduleStatus";
  const reviews: string[][] = [];
  const editor = editorReply((prompt, index) => {
    reviews.push(prompt.reviewPaths.map(({ path }: { path: string }) => path));
    return index
      ? review(prompt)
      : review(prompt, {
          path: datesPath,
          decision: "return",
          note: "Check the date range.",
        });
  });
  const { run, requests } = f.model(
    "general",
    (body, index, prompt) => {
      const answer = fixtureTargets(f.event.id);
      answer.currentOrNextEdition!.fields.scheduleStatus = set(
        index > 1 ? "announced" : "scheduled",
      );
      if (index) {
        answer.currentOrNextEdition!.fields.dates = {
          action: "clear",
          reason: "The organizer withdrew the dates.",
          evidenceIds: ["s1-e1"],
        };
      }
      if (index === 2) {
        expect(
          prompt.groups.map(({ path }: { path: string }) => path).sort(),
        ).toEqual([datesPath, statusPath].sort());
      }
      return reply(body, { result: answer });
    },
    { editor },
  );
  const result = await run();
  expect(result.errors).toEqual([]);
  expect(requests).toHaveLength(3);
  expect(reviews).toHaveLength(2);
  expect(reviews[1].sort()).toEqual([datesPath, statusPath].sort());
  expect(f.saved().editions[0]).toMatchObject({
    startsOn: null,
    endsOn: null,
    scheduleStatus: "announced",
  });
  expect(
    result.repairs?.filter(({ path }) => path === statusPath),
  ).toHaveLength(1);
});

it.each(["verified", "unfinished"] as const)(
  "completion uses the latest %s finding after a description return",
  async (latest) => {
    const f = fixture(
      "Example Fest is a music festival with an outdoor programme.",
    );
    const path = "event.fields.description";
    const editor = editorReply((prompt, index) =>
      index
        ? review(prompt)
        : review(prompt, {
            path,
            decision: "return",
            note: "Check the current format.",
          }),
    );
    const { run } = f.model(
      "classification",
      (body, index) =>
        reply(body, {
          description: set("A festival with music in an outdoor setting."),
          previousEdition: null,
          currentOrNextEdition: {},
          checks: fixtureChecks([
            path,
            "event.fields.shortDescription",
            "currentOrNextEdition.fields.classification",
          ]).map((c) =>
            c.check === path
              ? {
                  ...c,
                  finding: index
                    ? latest
                    : latest === "verified"
                      ? "unfinished"
                      : "verified",
                }
              : c,
          ),
          unresolved: (index ? latest === "unfinished" : latest === "verified")
            ? [
                {
                  field: "description",
                  message: "Current format remains uncertain.",
                },
              ]
            : [],
        }),
      { editor },
    );
    const result = await run();
    expect(result.errors).toEqual([]);
    expect(result.unresolved.some((q) => q.field === path)).toBe(
      latest === "unfinished",
    );
    expect(result.researchStatus).toBe(
      latest === "verified" ? "success" : "partial",
    );
    expect(
      result.scopeResults?.fields.find((field) => field.path === path)
        ?.interpretation,
    ).toBe(latest);
  },
);
