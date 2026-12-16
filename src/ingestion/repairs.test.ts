import { Agent } from "@mastra/core/agent";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { readResearchCatalog } from "@/catalog/read/research";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  createFixtureIngestionWorkflow,
  fixtureChecks,
  fixtureDependencies,
  fixtureLocationPlan,
  fixtureTargets,
  runFixtureResearch,
  set,
  wholeNumberedPage,
} from "@/test/ingestion";
import {
  modelReply,
  providerAnswer,
  providerPrompt,
  providerRole,
  type ProviderRequest,
} from "@/test/ingestion-provider";
import type { ResearchDependencies } from "./contracts";
import { topics } from "./evidence/contracts";
import { segmentPage, type SegmentSelection } from "./evidence/segments";
import type { LocationInput } from "./roles/location/input";
import type { Role } from "./roles/invoke";
import { DEFAULT_RESEARCH_LIMITS } from "./runtime/budget";
import { decisionModel, scoreDecisions } from "./runtime/openrouter-decisions";

const sourceUrl = "https://example.org/";
const ticketsPath = "currentOrNextEdition.fields.tickets";
const locationPath = "currentOrNextEdition.fields.location";
const marker = "PRIVATE_GEOCODE_TOOL_CALL";

function reply(body: ProviderRequest, value: unknown) {
  return modelReply(
    JSON.stringify(
      providerAnswer(value, body.response_format.json_schema.schema),
    ),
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

it.each([
  "contradiction",
  "missing",
  "no announcement",
  "repeated omission",
  "repeated selection",
] as const)(
  "checks General's initial null selections before running specialists: %s",
  async (kind) => {
    const absent = kind === "no announcement";
    const f = fixture(
      absent
        ? "Example Fest has not announced a future Edition."
        : "Example Fest 2025 took place. Example Fest has announced its next programme for 1–3 July 2027.",
    );
    const targets = fixtureTargets(f.event.id);
    const repeatedSelection = kind === "repeated selection";
    const disputed = kind === "repeated omission" || repeatedSelection;
    const previousName = "Example Fest 2025";
    if (disputed) {
      f.f.edition(f.event, {
        editionKey: "2025",
        editionYear: 2025,
        startsOn: "2025-07-01",
        endsOn: "2025-07-03",
      });
      targets.previousEdition = {
        editionKey: "2025",
        reason: "Completed Edition",
        evidenceIds: targets.evidenceIds,
        fields: {},
      };
    }
    const displayName = "previousEdition.fields.displayName";
    const { run, requests } = f.model("general", (body, index, prompt) => {
      const current = repeatedSelection || (index > 0 && !disputed);
      if (index) {
        expect(prompt.groups).toMatchObject([
          {
            path: "currentOrNextEdition",
            original: repeatedSelection ? targets.currentOrNextEdition : null,
          },
          ...(disputed && index === 1 ? [{ path: displayName }] : []),
        ]);
      }
      return reply(body, {
        ...targets,
        observedEventName: index
          ? "An unrequested change to the Event name"
          : targets.observedEventName,
        previousEdition: targets.previousEdition && {
          ...targets.previousEdition,
          fields: {
            displayName: set(
              index ? previousName : "Unsupported historical name",
            ),
          },
        },
        currentOrNextEdition: current ? targets.currentOrNextEdition : null,
        currentAnnouncementOutcome:
          current || kind === "contradiction" ? "eligible" : "none",
      });
    });
    const selection = "currentOrNextEdition.edition-selection";
    const previous = "previousEdition.edition-selection";
    const seen: string[][] = [];
    const result = await run({
      async scoreRoleDecisions(state, questions) {
        const decision = approveDecisionQuestions(questions);
        if (selection in questions) {
          seen.push(Object.keys(questions));
          const output = JSON.parse(state.output);
          expect(questions[selection]).toContain(
            output.currentOrNextEdition
              ? "Does this slot select"
              : "Is it acceptable to leave this assigned slot empty?",
          );
          if (
            repeatedSelection ||
            ((kind === "missing" || disputed) && !output.currentOrNextEdition)
          ) {
            decision.scores[selection] = 0;
          }
        }
        if (
          disputed &&
          `${displayName}.edition-name` in questions &&
          JSON.parse(state.output).previousEdition.fields.displayName?.value !==
            previousName
        ) {
          decision.scores[`${displayName}.edition-name`] = 0;
        }
        return decision;
      },
    });

    expect(seen[0]).toEqual(expect.arrayContaining([selection, previous]));
    expect(requests).toHaveLength(absent ? 1 : disputed ? 4 : 2);
    expect(seen).toHaveLength(disputed ? 1 : requests.length);
    if (absent) {
      expect(result.errors).toEqual([]);
      expect(result.repairs ?? []).toEqual([]);
      expect(f.saved().editions).toEqual([]);
      return;
    }
    if (kind === "missing") {
      expect(
        requests[1].messages.filter(({ role }) => role === "system"),
      ).toEqual(requests[0].messages.filter(({ role }) => role === "system"));
    }
    if (disputed) {
      expect(result.errors).toEqual([]);
      expect(result.scopeResults.targets).toMatchObject({
        currentOrNextEdition: { status: "unresolved" },
        previousEdition: { status: "resolved", editionKey: "2025" },
      });
      expect(
        result.repairs?.filter(({ path }) => path === "currentOrNextEdition"),
      ).toHaveLength(3);
      expect(f.saved().editions).toMatchObject([
        { editionKey: "2025", displayName: previousName },
      ]);
      return;
    }
    expect(seen[1]).not.toContain(previous);
    expect(result.repairs?.map(({ path }) => path)).toEqual([
      "currentOrNextEdition",
    ]);
    expect(seen[1]).toEqual(
      expect.arrayContaining([
        selection,
        "currentOrNextEdition.fields.year.programme-year",
        "currentOrNextEdition.fields.displayName.supported-omission",
      ]),
    );
    expect(result.errors).toEqual([]);
    expect(result.eventNameMismatch).toBeNull();
    expect(f.saved().editions).toMatchObject([
      { editionYear: 2027, startsOn: "2027-07-01", endsOn: "2027-07-03" },
    ]);
  },
);

it.each(["confirmed", "provisional"] as const)(
  "keeps an approved year when Decider rejects the dates and the saved range is %s",
  async (dateState) => {
    const f = fixture("Example Fest 2027 takes place on 1–3 July 2027.");
    const editionKey = "imported-weekend";
    f.f.edition(f.event, {
      editionKey,
      editionYear: 2026,
      startsOn: "2027-07-01",
      endsOn: "2027-07-03",
      dateState,
    });
    const targets = fixtureTargets(f.event.id);
    const target = targets.currentOrNextEdition!;
    const datePath = "currentOrNextEdition.fields.dates";
    const correctedDates = set({
      startsOn: "2027-07-01",
      endsOn: "2027-07-03",
      state: "confirmed",
    });
    const { run, deps } = f.model("general", (body, index) =>
      reply(body, {
        ...targets,
        currentOrNextEdition: {
          ...target,
          editionKey,
          fields: {
            year: set(2027),
            displayName: set("Example Fest 2027"),
            dates: index ? correctedDates : null,
          },
        },
      }),
    );
    const dateQuestions: string[] = [];
    const runTickets = vi.fn(deps.generateRoles!.tickets!);
    const runLocation = vi.fn(deps.generateLocation!);
    const editionSpecialistQuestions: string[] = [];
    const result = await run({
      generateRoles: { ...deps.generateRoles, tickets: runTickets },
      generateLocation: runLocation,
      async scoreRoleDecisions(_state, questions) {
        const decision = approveDecisionQuestions(questions);
        for (const key of Object.keys(questions)) {
          if (key.startsWith(`${datePath}.`)) {
            dateQuestions.push(key);
            decision.scores[key] = 0;
          }
          if (
            /^currentOrNextEdition\.fields\.(classification|links)\./.test(key)
          ) {
            editionSpecialistQuestions.push(key);
          }
        }
        return decision;
      },
    });
    expect(result.errors).toEqual([]);
    expect(runTickets).not.toHaveBeenCalled();
    expect(runLocation).not.toHaveBeenCalled();
    expect(editionSpecialistQuestions).toEqual([]);
    expect(dateQuestions).toEqual([
      `${datePath}.supported-omission`,
      `${datePath}.programme-dates`,
    ]);
    expect(f.saved().editions).toMatchObject([
      {
        editionKey,
        editionYear: dateState === "confirmed" ? 2027 : 2026,
        startsOn: "2027-07-01",
        endsOn: "2027-07-03",
        dateState,
        displayName: null,
        publicationState: "draft",
      },
    ]);
  },
);

it("asks Decider again when General explains the same empty slot with new evidence", async () => {
  const page = "The organizer has not announced a future Edition.";
  const f = fixture(page);
  const targets = fixtureTargets(f.event.id);
  const validReason =
    "The official source says no future Edition has been announced.";
  const slot = "currentOrNextEdition.edition-selection";
  const { run, requests } = f.model("general", (body, index) =>
    reply(body, {
      ...targets,
      currentOrNextEdition: null,
      currentAnnouncementOutcome: "none",
      checks: targets.checks.map((finding) =>
        finding.check !== "currentAnnouncement" || !index
          ? finding
          : {
              ...finding,
              explanation: validReason,
              evidenceIds: targets.evidenceIds,
            },
      ),
    }),
  );
  const questionBatches: string[][] = [];
  const result = await run({
    async scoreRoleDecisions(state, questions) {
      const decision = approveDecisionQuestions(questions);
      if (slot in questions) {
        questionBatches.push(Object.keys(questions));
        expect(questions[slot]).toContain("Saved dates alone");
        const selected = JSON.parse(state.output);
        const finding = selected.checks.find(
          ({ check }: { check: string }) => check === "currentAnnouncement",
        );
        decision.scores[slot] = finding?.explanation === validReason ? 1 : 0;
      }
      return decision;
    },
  });
  expect(requests).toHaveLength(2);
  expect(questionBatches[1]).toEqual([slot]);
  expect(result.errors).toEqual([]);
  expect(result.repairs).toMatchObject([
    {
      path: "currentOrNextEdition",
      revision: null,
      omissionReason: validReason,
    },
  ]);
  expect(result.scopeResults.targets.currentOrNextEdition.status).toBe(
    "absent",
  );
});

it("gives General three repair rounds for a field with unknown evidence", async () => {
  const f = fixture(
    "Example Fest has announced its next programme for 1–3 July 2027.",
  );
  const targets = fixtureTargets(f.event.id);
  const slot = targets.currentOrNextEdition!;
  const field = "currentOrNextEdition.fields.displayName";
  const { run, requests } = f.model("general", (body, index, prompt) => {
    if (index > 0) {
      expect(prompt.groups).toMatchObject([
        { path: field, note: expect.stringContaining("unknown evidence") },
      ]);
    }
    return reply(body, {
      ...targets,
      currentOrNextEdition: {
        ...slot,
        fields: {
          ...slot.fields,
          displayName: set(`Unverified festival name ${index}`, undefined, [
            "source-row",
          ]),
        },
      },
    });
  });
  const result = await run();

  expect(requests).toHaveLength(4);
  for (const request of requests.slice(1)) {
    const notes = providerPrompt(request).groups[0].note.split("\n");
    expect(notes).toEqual([...new Set(notes)]);
  }
  expect(result.errors).toEqual([]);
  expect(
    result.repairs?.map(({ path, decision }) => [path, decision?.decision]),
  ).toEqual([
    [field, undefined],
    [field, undefined],
    [field, "reject"],
  ]);
  expect(f.saved().editions).toMatchObject([
    { editionYear: 2027, startsOn: "2027-07-01", displayName: null },
  ]);
});

function capturedWackenPage() {
  return readFile(
    new URL("./evals/cases/wacken/tickets.md", import.meta.url),
    "utf8",
  );
}

it("repairs Wacken tickets before writing the catalog", async () => {
  const page = await capturedWackenPage();
  const quote = "Preis: 364 € zzgl. 2 € Ticketgebühr";
  const selection =
    segmentPage(page).spans.findIndex(
      ({ start, end }) => page.slice(start, end) === quote,
    ) + 1;
  const f = fixture(page, { name: "Wacken Open Air", selection });
  f.f.edition(f.event, { editionKey: "2027", editionYear: 2027 });
  const invalid = set({ variants: [], basePrice: null }, "Empty offer list");
  const { run, requests } = f.model("tickets", (body, index, prompt) => {
    if (!index) {
      return reply(body, tickets(invalid));
    }
    expect(prompt.groups).toMatchObject([
      {
        path: ticketsPath,
        note: expect.stringContaining("empty offer list"),
        original: invalid,
      },
    ]);
    expect(body.tools ?? []).toEqual([]);
    return reply(body, tickets({ ...price(364, "EUR"), evidenceIds: [] }));
  });
  const result = await run();
  expect(result.errors).toEqual([]);
  expect(requests).toHaveLength(2);
  expect(requests[1].response_format).toEqual(requests[0].response_format);
  expect(requests[1].messages.slice(0, 2)).toEqual(
    requests[0].messages.slice(0, 2),
  );
  expect(result.repairs).toMatchObject([
    {
      path: ticketsPath,
      trigger: "validation",
      target: { eventId: f.event.id, editionKey: "2027" },
      evidence: [],
    },
  ]);
  expect(f.saved().editions[0].priceDetails).toMatchObject([
    { amount: 364, currency: "EUR" },
  ]);
});

it("writes an approved pass and base price with a corrected offer", async () => {
  const f = fixture(
    "Example Fest 2027: full pass €130, fees included. Friday ticket €30, age 18+.",
  );
  const full = {
    label: "Full pass",
    amount: 130,
    currency: "EUR",
    terms: "Fees included.",
  };
  const friday = {
    label: "Friday ticket",
    amount: 30,
    currency: "EUR",
    terms: "Age 18+.",
  };
  const basePrice = price(130, "EUR").value.basePrice;
  const { run, requests } = f.model("tickets", (body, index, prompt) => {
    if (index) {
      expect(prompt.groups).toMatchObject([
        { approved: { value: { variants: [full], basePrice } } },
      ]);
      return reply(body, tickets(set({ variants: [friday], basePrice: null })));
    }
    return reply(
      body,
      tickets(
        set({ variants: [full, { ...friday, terms: "Age 16+." }], basePrice }),
      ),
    );
  });
  const batches: string[][] = [];
  const admission = `${ticketsPath}.offer-1.admission`;
  const result = await run({
    async scoreRoleDecisions(_state, questions) {
      const decision = approveDecisionQuestions(questions);
      if (admission in questions) {
        batches.push(Object.keys(questions));
        if (batches.length === 1) {
          decision.scores[admission] = 0;
        }
      }
      return decision;
    },
  });
  expect(result.errors).toEqual([]);
  expect(requests).toHaveLength(2);
  expect(batches).toEqual([
    [`${ticketsPath}.offer-0.admission`, admission, `${ticketsPath}.coverage`],
    [admission],
  ]);
  const saved = f.saved().editions[0];
  expect(saved).toMatchObject({
    priceDetails: expect.arrayContaining([
      expect.objectContaining(full),
      expect.objectContaining(friday),
    ]),
    priceCurrency: "EUR",
    priceMinMinor: 13000,
    priceMaxMinor: 13000,
  });
  expect(saved.priceDetails).toHaveLength(2);
});

it("keeps the failed Classification reply after a repair succeeds", async () => {
  const f = fixture("Example Fest 2027 has a music programme.");
  const genre = f.f.term({ facet: "genre", slug: "fixture-genre" });
  const invalidSlug = "unknown-genre";
  const { run } = f.model("classification", (body, index) => {
    const answer = {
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
    };
    return reply(body, answer);
  });

  const result = await run();
  expect(result.errors).toEqual([]);
  expect(result.repairs).toMatchObject([
    {
      path: "currentOrNextEdition.fields.classification",
      trigger: "validation",
      revision: { value: { genres: [genre.slug] } },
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

const approveDecisionQuestions = (questions: Record<string, string>) => ({
  model: decisionModel,
  scores: Object.fromEntries(Object.keys(questions).map((key) => [key, 1])),
});

it("keeps approved Links and repairs a malformed ticket link within the retry limit", async () => {
  const f = fixture(
    "Example Fest 2027 tickets are at https://example.org/admission. Instagram: https://instagram.com/examplefest.",
  );
  const ticketLinkPath = "currentOrNextEdition.fields.links.tickets";
  const instagramPath = "event.fields.links.socials.instagram";
  const ticketUrl = "https://example.org/admission";
  const instagramUrl = "https://instagram.com/examplefest";
  const generate = vi.spyOn(Agent.prototype, "generate");
  const { run, requests } = f.model("links", (body, index, prompt) => {
    if (!index) {
      return reply(body, {
        event: { socials: { instagram: set(instagramUrl) } },
        currentOrNextEdition: { tickets: set("mailto:organizer@example.org") },
        checks: fixtureChecks(prompt.assignedChecks),
        unresolved: [],
      });
    }
    expect(prompt.groups.map(({ path }: { path: string }) => path)).toEqual([
      ticketLinkPath,
    ]);
    expect(body.tools ?? []).toEqual([]);
    if (index === 2) {
      return new Response(" ", {
        headers: { "content-type": "application/json" },
      });
    }
    const candidate =
      index === 4 ? ticketUrl : `https://example.org/other-${index}`;
    return reply(body, {
      event: {
        socials: {
          instagram: set("https://instagram.com/other", undefined, ["missing"]),
        },
      },
      currentOrNextEdition: { tickets: index === 1 ? 12 : set(candidate) },
      checks: fixtureChecks([ticketLinkPath]),
      unresolved: [],
    });
  });
  const seen: string[][] = [];
  const result = await run({
    async scoreRoleDecisions(state, questions) {
      const keys = Object.keys(questions);
      if (
        keys.some(
          (key) =>
            key.startsWith(ticketLinkPath) || key.startsWith(instagramPath),
        )
      ) {
        seen.push(keys);
      }
      const decision = approveDecisionQuestions(questions);
      const ticketRule = `${ticketLinkPath}.admission-destination`;
      if (ticketRule in questions && !state.output.includes(ticketUrl)) {
        decision.scores[ticketRule] = 0;
      }
      return decision;
    },
  });
  expect(result.errors).toEqual([]);
  expect(generate).toHaveBeenCalledOnce();
  expect(requests).toHaveLength(5);
  for (const request of requests.slice(1)) {
    expect(request.response_format).toEqual(requests[0].response_format);
    expect(request.messages.filter(({ role }) => role === "user")).toHaveLength(
      2,
    );
  }
  expect(seen[0]).toEqual(
    expect.arrayContaining([
      `${instagramPath}.official-destination`,
      "event.fields.links.website.supported-omission",
      "event.fields.links.socials.facebook.supported-omission",
    ]),
  );
  expect(seen.slice(1)).toEqual(
    Array.from({ length: 2 }, () => [
      `${ticketLinkPath}.admission-destination`,
    ]),
  );
  expect(result.repairs?.map(({ path }) => path)).toEqual(
    Array(3).fill(ticketLinkPath),
  );
  expect(result.repairs?.[0].failure).toMatchObject({
    code: "invalid_candidate",
    field: ticketLinkPath,
  });
  expect(result.changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        field: "links",
        newValue: [expect.objectContaining({ url: ticketUrl })],
      }),
      expect.objectContaining({
        field: "links",
        newValue: expect.arrayContaining([
          expect.objectContaining({ url: instagramUrl }),
        ]),
      }),
    ]),
  );
});

it("keeps approved Links when all ticket link repairs return text instead of JSON", async () => {
  const f = fixture(
    "Example Fest 2027 tickets are listed. Instagram: https://instagram.com/examplefest.",
  );
  const ticketPath = "currentOrNextEdition.fields.links.tickets";
  const instagramUrl = "https://instagram.com/examplefest";
  const { run, requests } = f.model("links", (body, index, prompt) =>
    index
      ? modelReply("The ticket destination is still unclear.")
      : reply(body, {
          event: { socials: { instagram: set(instagramUrl) } },
          currentOrNextEdition: {
            tickets: set("mailto:organizer@example.org"),
          },
          checks: fixtureChecks(prompt.assignedChecks),
          unresolved: [],
        }),
  );
  const result = await run({
    async scoreRoleDecisions(_state, questions) {
      expect(
        Object.keys(questions).some((key) => key.startsWith(ticketPath)),
      ).toBe(false);
      return approveDecisionQuestions(questions);
    },
  });

  expect(result.errors).toEqual([]);
  expect(requests).toHaveLength(4);
  expect(result.repairs).toMatchObject(
    Array.from({ length: 3 }, () => ({
      path: ticketPath,
      failure: { field: ticketPath },
    })),
  );
  expect(result.changes).toContainEqual(
    expect.objectContaining({
      field: "links",
      newValue: expect.arrayContaining([
        expect.objectContaining({ url: instagramUrl }),
      ]),
    }),
  );
});

it.each(["valid", "fixed in round three", "invalid at the limit"] as const)(
  "keeps the approved town when a registered organizer office is rejected: %s",
  async (kind) => {
    const unknownEvidence = kind !== "valid";
    const exhausted = kind === "invalid at the limit";
    const f = fixture(
      "Example Fest runs 1–3 July 2027 at several venues in Loures, Portugal. The organizer's Lisbon office is not a festival venue.",
    );
    const office = {
      label: "Example Fest organizer office",
      latitude: 38.72,
      longitude: -9.14,
      objectType: "venue",
    } as const;
    const town = {
      label: "Loures",
      latitude: 38.83,
      longitude: -9.17,
      objectType: "locality",
    } as const;
    const localityRule = `${locationPath}.edition-locality`;
    const venueRule = `${locationPath}.edition-venue`;
    const { run, requests } = f.model("location", (body, index, prompt) => {
      if (index === 0) {
        return modelReply(null, {
          id: marker,
          name: "geocode",
          args: { query: "Example Fest, Loures", countryCode: "PT" },
        });
      }
      const { pointIds } = JSON.parse(toolResult(body, marker));
      const firstProposal = index === 1;
      const answer = fixtureLocationPlan(
        providerPrompt(requests[0]) as LocationInput,
      );
      if (answer.decision.status !== "ready") {
        throw new Error("Missing Location");
      }
      const slot = answer.decision.currentOrNextEdition!;
      slot.fields.locality = {
        action: "set",
        value: town.label,
        reason: "The source places the festival in this town.",
      };
      if (firstProposal) {
        slot.fields.venueAddress = {
          action: "set",
          value: office.label,
          reason: "Use the organizer's address.",
        };
      }
      if (index === 2) {
        expect(prompt.groups).toMatchObject([
          {
            path: locationPath,
            approved: { fields: { locality: slot.fields.locality } },
          },
        ]);
      }
      if (unknownEvidence && index > 2) {
        expect(prompt.groups).toMatchObject([
          {
            path: locationPath,
            note: expect.stringContaining("unknown evidence"),
          },
        ]);
      }
      slot.evidenceIds =
        unknownEvidence && index > 1 && (index < 4 || exhausted)
          ? ["s1-e99"]
          : ["s1-e1"];
      slot.coordinates = {
        action: "select",
        pointId: pointIds[firstProposal ? 0 : 1],
        precision: firstProposal ? "exact" : "locality",
        reason: firstProposal ? "Use the venue result." : "Use the town point.",
      };
      return reply(body, answer);
    });
    const scoreRoleDecisions = vi.fn<
      NonNullable<ResearchDependencies["scoreRoleDecisions"]>
    >(async (state, questions) => {
      const decision = approveDecisionQuestions(questions);
      if (venueRule in questions && state.output.includes(office.label)) {
        decision.scores[venueRule] = 0;
      }
      return decision;
    });

    const result = await run({
      scoreRoleDecisions,
      geocodingClient: async () => ({
        status: "success",
        direction: "forward",
        candidates: [office, town].map((point) => ({
          ...point,
          name: point.label,
          countryCode: "PT",
          placeId: null,
          locality: null,
          address: null,
          originalType: null,
          category: null,
          confidence: null,
        })),
      }),
    });

    const checks = scoreRoleDecisions.mock.calls.filter(
      ([, questions]) => venueRule in questions,
    );
    for (const [state, questions] of checks) {
      expect(Object.keys(questions)).toEqual([localityRule, venueRule]);
      expect(JSON.parse(state.locationLookups)).toMatchObject([
        {
          request: { direction: "forward", query: "Example Fest, Loures" },
          result: { status: "success", candidates: [office, town] },
        },
      ]);
    }
    expect(checks).toHaveLength(exhausted ? 1 : 2);
    expect(result.errors).toEqual([]);
    expect(requests).toHaveLength(unknownEvidence ? 5 : 3);
    expect(result.repairs).toHaveLength(unknownEvidence ? 3 : 1);
    expect(result.repairs?.[0]).toMatchObject({
      path: locationPath,
      trigger: "validation",
      note: expect.stringContaining("edition-venue"),
      original: { coordinates: { precision: "exact" } },
      revision: { coordinates: { precision: "locality" } },
    });
    if (unknownEvidence) {
      expect(result.repairs?.[1].failure).toMatchObject({
        field: locationPath,
        message: expect.stringContaining("unknown evidence"),
      });
    }
    if (exhausted) {
      expect(result.repairs?.at(-1)).toMatchObject({
        path: locationPath,
        failure: { message: expect.stringContaining("unknown evidence") },
        retained: true,
      });
    }
    expect(f.saved().editions[0]).toMatchObject({
      locality: town.label,
      venueAddress: null,
      latitude: exhausted ? null : town.latitude,
      longitude: exhausted ? null : town.longitude,
      coordinatePrecision: exhausted ? "unknown" : "locality",
    });
  },
);

it.each([null, "Loures"])(
  "keeps a confirmed venue when a rejected town does not conflict with the saved town (%s)",
  async (savedLocality) => {
    const f = fixture("Example Fest runs 1–3 July 2027 at Example Hall.");
    f.f.edition(f.event, {
      editionKey: "2027",
      editionYear: 2027,
      countryCode: "PT",
      locality: savedLocality,
    });
    const { run, requests } = f.model("location", (body) => {
      const answer = fixtureLocationPlan(
        providerPrompt(requests[0]) as LocationInput,
      );
      if (answer.decision.status !== "ready") {
        throw new Error("Missing Location");
      }
      const slot = answer.decision.currentOrNextEdition!;
      slot.fields.venueName = {
        action: "set",
        value: "Example Hall",
        reason: "The source identifies the festival venue.",
      };
      slot.fields.locality = {
        action: "set",
        value: "Lisbon",
        reason: "The proposal places the venue in Lisbon.",
      };
      slot.evidenceIds = ["s1-e1"];
      return reply(body, answer);
    });
    const localityRule = `${locationPath}.edition-locality`;
    const scoreRoleDecisions = vi.fn<
      NonNullable<ResearchDependencies["scoreRoleDecisions"]>
    >(async (_state, questions) => {
      const result = approveDecisionQuestions(questions);
      if (localityRule in questions) {
        result.scores[localityRule] = 0;
      }
      return result;
    });

    const report = await run({ scoreRoleDecisions });
    expect(report.errors).toEqual([]);
    expect(
      scoreRoleDecisions.mock.calls.filter(
        ([, questions]) => localityRule in questions,
      ),
    ).toHaveLength(1);
    expect(f.saved().editions[0]).toMatchObject({
      venueName: savedLocality ? null : "Example Hall",
      locality: savedLocality,
      latitude: null,
    });
  },
);

it("looks up the town when a Location repair first supplies it", async () => {
  const f = fixture("Example Fest runs 1–3 July 2027 in Loures, Portugal.");
  const { run, requests } = f.model("location", (body, index, prompt) => {
    const answer = fixtureLocationPlan(
      providerPrompt(requests[0]) as LocationInput,
    );
    if (answer.decision.status !== "ready") {
      throw new Error("Missing Location");
    }
    if (index > 0) {
      expect(prompt.groups).toMatchObject([{ path: locationPath }]);
      const slot = answer.decision.currentOrNextEdition!;
      slot.fields.locality = {
        action: "set",
        value: "Loures",
        reason: "The source names Loures.",
      };
      slot.fields.countryCode = {
        action: "set",
        value: "PT",
        reason: "The source names Portugal.",
      };
      slot.evidenceIds = ["s1-e1"];
    }
    return reply(body, answer);
  });
  const geocodingClient = vi.fn<
    NonNullable<ResearchDependencies["geocodingClient"]>
  >(async () => ({
    status: "success",
    direction: "forward",
    candidates: [
      {
        latitude: 38.83,
        longitude: -9.17,
        placeId: null,
        label: "Loures",
        name: "Loures",
        countryCode: "PT",
        locality: "Loures",
        address: null,
        objectType: "locality",
        originalType: null,
        category: null,
        confidence: null,
      },
    ],
  }));
  const localityRule = `${locationPath}.edition-locality`;
  const scoreRoleDecisions = vi.fn<
    NonNullable<ResearchDependencies["scoreRoleDecisions"]>
  >(async (state, questions) => {
    const decision = approveDecisionQuestions(questions);
    if (localityRule in questions && !state.output.includes("Loures")) {
      decision.scores[localityRule] = 0;
    }
    return decision;
  });
  const result = await run({ geocodingClient, scoreRoleDecisions });
  expect(result.errors).toEqual([]);
  expect(requests).toHaveLength(2);
  expect(geocodingClient).toHaveBeenCalledExactlyOnceWith(
    { direction: "forward", query: "Loures", countryCode: "PT" },
    expect.any(AbortSignal),
  );
  expect(
    scoreRoleDecisions.mock.calls.filter(
      ([, questions]) => localityRule in questions,
    ),
  ).toHaveLength(2);
  expect(f.saved().editions[0]).toMatchObject({
    locality: "Loures",
    latitude: 38.83,
    longitude: -9.17,
    coordinatePrecision: "locality",
  });
});

it("cancels an active ticket check before catalog writes", async () => {
  const f = fixture("Example Fest announces a full pass and a July programme.");
  const before = f.saved();
  const { deps, requests } = f.model("tickets", (body) =>
    reply(body, tickets(price(130, "EUR"))),
  );
  const entered = Promise.withResolvers<AbortSignal>();
  const workflow = createFixtureIngestionWorkflow(async () => ({
    deps: {
      ...deps,
      scoreRoleDecisions: async (_state, questions, { signal }) => {
        if (
          !signal ||
          !Object.keys(questions).some((key) =>
            key.startsWith(`${ticketsPath}.`),
          )
        ) {
          return approveDecisionQuestions(questions);
        }
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
          entered.resolve(signal);
        });
      },
    },
  }));
  const run = await workflow.createRun();
  const pending = run.start({
    inputData: {
      mode: "refresh",
      input: { eventId: f.event.id, scope: "full" },
      dryRun: false,
      republish: false,
    },
  });
  const signal = await Promise.race([
    entered.promise,
    pending.then(() => {
      throw new Error("The run ended before the ticket check");
    }),
  ]);
  await Promise.all([run.cancel(), pending]);

  expect(signal.aborted).toBe(true);
  expect(requests).toHaveLength(1);
  const saved = f.client
    .prepare("SELECT report_json FROM ingestion_runs")
    .get() as { report_json: string };
  expect(JSON.parse(saved.report_json)).toMatchObject({
    outcome: "failed",
    operations: [],
    receipts: [],
    changes: [],
  });
  expect(f.saved()).toEqual(before);
});

it.each(["unavailable", "invalid"] as const)(
  "stops before catalog writes when Decider is %s",
  async (failure) => {
    const f = fixture(
      "Example Fest announces a full pass and a July programme.",
    );
    const before = f.saved();
    const { run, requests } = f.model("tickets", (body) =>
      reply(body, tickets(price(130, "EUR"))),
    );
    let ticketChecks = 0;

    const result = await run({
      scoreRoleDecisions: async (_state, questions) => {
        const valid = approveDecisionQuestions(questions);
        const key = Object.keys(questions).find((key) =>
          key.startsWith(`${ticketsPath}.`),
        );
        if (!key) {
          return valid;
        }
        ticketChecks++;
        switch (failure) {
          case "unavailable":
            return { error: "OpenRouter returned HTTP 503" };
          case "invalid":
            valid.scores[key] = Number.NaN;
            return valid;
        }
      },
    });

    expect(result).toMatchObject({
      outcome: "failed",
      errors: [
        {
          code: "model_failed",
          stage: "validation",
          message: expect.stringContaining(ticketsPath),
        },
      ],
      operations: [],
      receipts: [],
      changes: [],
    });
    expect(result.repairs).toBeUndefined();
    expect(ticketChecks).toBe(1);
    expect(requests).toHaveLength(1);
    expect(f.saved()).toEqual(before);
  },
);

it("stops before writes when Decider omits one ticket score and rejects another", async () => {
  const f = fixture("Example Fest announces a full pass and a July programme.");
  const before = f.saved();
  const { run, requests } = f.model("tickets", (body) =>
    reply(body, tickets(price(130, "EUR"))),
  );
  const specialistFetch = fetch;
  const missingAnswer = `${ticketsPath}.coverage`;
  const rejectedAnswer = `${ticketsPath}.offer-0.admission`;
  const batches: string[][] = [];
  vi.stubEnv("OPENROUTER_API_KEY", "fixture");
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname !== "/api/alpha/decisions") {
        return specialistFetch(input, init);
      }
      const { questions } = (await request.json()) as {
        questions: Record<string, unknown>;
      };
      const keys = Object.keys(questions);
      batches.push(keys);
      return Response.json({
        model: decisionModel,
        answers: Object.fromEntries(
          keys
            .filter((key) => key !== missingAnswer)
            .map((key) => [
              key,
              { type: "noul", noul: key === rejectedAnswer ? 0 : 1 },
            ]),
        ),
        usage: { input_tokens: 10, output_tokens: 1 },
      });
    },
  );

  const result = await run({ scoreRoleDecisions: scoreDecisions });

  expect(batches).toContainEqual(
    expect.arrayContaining([missingAnswer, rejectedAnswer]),
  );
  expect(result).toMatchObject({
    outcome: "failed",
    errors: [
      {
        code: "model_failed",
        stage: "validation",
        message: expect.stringContaining(
          `gave no valid answer for ${missingAnswer}`,
        ),
      },
    ],
    operations: [],
  });
  expect(result.repairs).toBeUndefined();
  expect(requests).toHaveLength(1);
  expect(f.saved()).toEqual(before);
});
