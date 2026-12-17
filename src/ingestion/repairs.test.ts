import { Agent } from "@mastra/core/agent";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { readResearchCatalog } from "@/catalog/read/research";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  createFixtureIngestionWorkflow,
  fixtureDependencies,
  fixtureLocationPlan,
  fixtureTargets,
  fixtureUrl as sourceUrl,
  runFixtureResearch,
  keep,
  set,
} from "@/test/ingestion";
import {
  modelReply,
  providerAnswer,
  providerPrompt,
  providerRole,
  type ProviderRequest,
} from "@/test/ingestion-provider";
import type { ResearchDependencies } from "./contracts";
import type { Role } from "./roles/invoke";
import { DEFAULT_RESEARCH_LIMITS } from "./runtime/budget";
import { decisionModel, scoreDecisions } from "./runtime/openrouter-decisions";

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

function tickets(block: unknown) {
  return {
    currentOrNextEdition: { tickets: block },
    unresolved: [],
  };
}

function price(amount: number) {
  const currency = "EUR";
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
) => Response;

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

function fixture(page: string) {
  const { client } = testDatabase();
  const f = testFixtures(client);
  const event = f.event({ canonicalName: "Example Fest" });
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
  function model(nativeRole: Role, handler: Handler) {
    const defaults = fixtureDependencies();
    const requests: ProviderRequest[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as ProviderRequest;
      expect(providerRole(body)).toBe(nativeRole);
      requests.push(body);
      return handler(body, requests.length - 1, providerPrompt(body));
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
          .filter((role) => role !== nativeRole)
          .map((role) => [role, defaults.generateRole]),
      ),
      generateLocation:
        nativeRole === "location" ? undefined : defaults.generateLocation,
    };
    return {
      deps,
      requests,
      run: (overrides?: Partial<ResearchDependencies>) =>
        runFixtureResearch(input, { ...deps, ...overrides }),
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
  "repeated omission",
  "repeated selection",
] as const)(
  "checks General's initial null selections before running specialists: %s",
  async (kind) => {
    const f = fixture(
      "Example Fest 2025 took place. Example Fest has announced its next programme for 1–3 July 2027.",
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

    const identity = "identity.event-identity";
    expect(seen[0]).toEqual(
      expect.arrayContaining([selection, previous, identity]),
    );
    expect(seen.slice(1).flat()).not.toContain(identity);
    expect(requests).toHaveLength(disputed ? 4 : 2);
    expect(seen).toHaveLength(disputed ? 1 : requests.length);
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
    const { run, deps } = f.model("general", (body, index) =>
      reply(body, {
        ...targets,
        currentOrNextEdition: {
          ...target,
          editionKey,
          fields: {
            year: set(2027),
            displayName: set("Example Fest 2027"),
            dates: index ? target.fields.dates : keep(),
          },
        },
      }),
    );
    const runTickets = vi.fn(deps.generateRoles!.tickets!);
    const runLocation = vi.fn(deps.generateLocation!);
    const questionsSeen: string[] = [];
    const result = await run({
      generateRoles: { ...deps.generateRoles, tickets: runTickets },
      generateLocation: runLocation,
      async scoreRoleDecisions(_state, questions) {
        const decision = approveDecisionQuestions(questions);
        for (const key of Object.keys(questions)) {
          questionsSeen.push(key);
          if (key.startsWith(datePath + ".")) {
            decision.scores[key] = 0;
          }
        }
        return decision;
      },
    });
    expect(result.errors).toEqual([]);
    expect(runTickets).not.toHaveBeenCalled();
    expect(runLocation).not.toHaveBeenCalled();
    expect(
      questionsSeen.filter((key) =>
        /^currentOrNextEdition\.fields\.(classification|links)\./.test(key),
      ),
    ).toEqual([]);
    expect(
      questionsSeen.filter((key) => key.startsWith(datePath + ".")),
    ).toEqual([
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
  const { run, requests } = f.model("general", (body, index) => {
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
    const prompt = providerPrompt(request);
    expect(prompt).not.toHaveProperty("assignment");
    expect(prompt.groups).toMatchObject([
      {
        path: field,
        field,
        required: true,
        note: expect.stringContaining("unknown evidence"),
      },
    ]);
    const notes = prompt.groups[0].note.split("\n");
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

it("repairs an empty ticket offer before writing the catalog", async () => {
  const f = fixture("Example Fest 2027 sells a full pass for €130.");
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
    return reply(body, tickets({ ...price(130), evidenceIds: [] }));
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
    { amount: 130, currency: "EUR" },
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
  const basePrice = price(130).value.basePrice;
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
  const admission = `${ticketsPath}.offer-1.admission`;
  const scoreRoleDecisions = rejectRule(admission, (output) =>
    output.includes("Age 16+"),
  );
  const result = await run({ scoreRoleDecisions });
  const batches = scoreRoleDecisions.mock.calls
    .filter(([, questions]) => admission in questions)
    .map(([, questions]) => Object.keys(questions));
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

it.each(["replacement", "same"])(
  "keeps approved dates after an earlier rejection for the %s Edition",
  async (edition) => {
    const f = fixture(
      "Example Fest has announced its next programme for 1–4 July 2027.",
    );
    const oldKey = "imported-old";
    f.f.edition(f.event, {
      editionKey: oldKey,
      editionYear: 2026,
      startsOn: "2026-07-01",
      endsOn: "2026-07-03",
      dateState: "confirmed",
    });
    const targets = fixtureTargets(f.event.id);
    const current = targets.currentOrNextEdition!;
    const selectedKey = edition === "same" ? oldKey : current.editionKey;
    const finalDates = {
      startsOn: "2027-07-01",
      endsOn: "2027-07-04",
      state: "confirmed" as const,
    };
    const dates = "currentOrNextEdition.fields.dates.programme-dates";
    const previous = "previousEdition.edition-selection";
    const { run, requests } = f.model("general", (body, index) =>
      reply(body, {
        ...targets,
        currentOrNextEdition: {
          ...current,
          editionKey: index < 3 ? oldKey : selectedKey,
          fields: {
            ...current.fields,
            dates: index < 3 ? current.fields.dates : set(finalDates),
          },
        },
        checks: targets.checks.map((check) =>
          check.check === "previousCompletedEdition"
            ? { ...check, explanation: `Previous Edition finding ${index}` }
            : check,
        ),
      }),
    );
    const result = await run({
      async scoreRoleDecisions(state, questions) {
        const decision = approveDecisionQuestions(questions);
        const output = JSON.parse(state.output);
        if (previous in questions && requests.length <= 2) {
          decision.scores[previous] = 0;
        }
        if (
          dates in questions &&
          output.currentOrNextEdition?.fields.dates?.value?.endsOn !==
            finalDates.endsOn
        ) {
          decision.scores[dates] = 0;
        }
        return decision;
      },
    });

    expect(result.errors).toEqual([]);
    expect(f.saved().editions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          editionKey: selectedKey,
          startsOn: finalDates.startsOn,
          endsOn: finalDates.endsOn,
        }),
      ]),
    );
  },
);

it.each(["corrected", "text only"])(
  "keeps approved Links after a malformed ticket link: %s",
  async (kind) => {
    const corrected = kind === "corrected";
    const ticketPath = "currentOrNextEdition.fields.links.tickets";
    const ticketRule = ticketPath + ".admission-destination";
    const instagramRule =
      "event.fields.links.socials.instagram.official-destination";
    const ticketUrl = "https://example.org/admission";
    const instagramUrl = "https://instagram.com/examplefest";
    const f = fixture(
      `Example Fest 2027 tickets are at ${ticketUrl}. Instagram: ${instagramUrl}.`,
    );
    const generate = vi.spyOn(Agent.prototype, "generate");
    const { run, requests } = f.model("links", (body, index, prompt) => {
      if (!index) {
        return reply(body, {
          event: { socials: { instagram: set(instagramUrl) } },
          currentOrNextEdition: {
            tickets: set("mailto:organizer@example.org"),
          },
          unresolved: [],
        });
      }
      expect(prompt.groups).toMatchObject([{ path: ticketPath }]);
      expect(body.tools ?? []).toEqual([]);
      if (!corrected) {
        return modelReply("The ticket destination is still unclear.");
      }
      if (index === 2) {
        return new Response(" ", {
          headers: { "content-type": "application/json" },
        });
      }
      const candidate = index === 4 ? ticketUrl : "https://example.org/other";
      return reply(body, {
        event: {
          socials: {
            instagram: set("https://instagram.com/other", undefined, [
              "missing",
            ]),
          },
        },
        currentOrNextEdition: { tickets: index === 1 ? 12 : set(candidate) },
        unresolved: [],
      });
    });
    const seen: string[][] = [];
    const result = await run({
      async scoreRoleDecisions(state, questions) {
        if (instagramRule in questions || ticketRule in questions) {
          seen.push(Object.keys(questions));
        }
        const decision = approveDecisionQuestions(questions);
        if (ticketRule in questions && !state.output.includes(ticketUrl)) {
          decision.scores[ticketRule] = 0;
        }
        return decision;
      },
    });
    expect(result.errors).toEqual([]);
    expect(generate).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(corrected ? 5 : 4);
    for (const request of requests.slice(1)) {
      expect(request.response_format).toEqual(requests[0].response_format);
      expect(
        request.messages.filter(({ role }) => role === "user"),
      ).toHaveLength(2);
    }
    expect(seen[0]).toEqual(
      expect.arrayContaining([
        instagramRule,
        "event.fields.links.website.supported-omission",
        "event.fields.links.socials.facebook.supported-omission",
      ]),
    );
    expect(seen[0]).not.toContain(ticketRule);
    expect(seen.slice(1)).toEqual(
      corrected ? [[ticketRule], [ticketRule]] : [],
    );
    expect(result.repairs?.map(({ path }) => path)).toEqual(
      Array(3).fill(ticketPath),
    );
    expect(result.repairs?.[0].failure).toMatchObject({
      code: "invalid_candidate",
      field: ticketPath,
    });
    if (!corrected) {
      expect(
        result.repairs?.every((record) => record.failure?.field === ticketPath),
      ).toBe(true);
    }
    const saved = f.saved();
    expect(saved.links).toContainEqual(
      expect.objectContaining({ url: instagramUrl }),
    );
    expect(saved.editions[0].links.map((link) => link.url)).toEqual(
      corrected ? [ticketUrl] : [],
    );
  },
);

const localityRule = `${locationPath}.edition-locality`;
const venueRule = `${locationPath}.edition-venue`;
const town = {
  label: "Loures",
  latitude: 38.83,
  longitude: -9.17,
  objectType: "locality",
} as const;
const office = {
  label: "Example Fest organizer office",
  latitude: 38.72,
  longitude: -9.14,
  objectType: "venue",
} as const;

function geocode(...points: (typeof town | typeof office)[]) {
  return vi.fn<NonNullable<ResearchDependencies["geocodingClient"]>>(
    async () => ({
      status: "success",
      direction: "forward",
      candidates: points.map((point) => ({
        ...point,
        name: point.label,
        countryCode: "PT",
        placeId: null,
        locality: point.objectType === "locality" ? point.label : null,
        address: null,
        originalType: null,
        category: null,
        confidence: null,
      })),
    }),
  );
}

function place(value: string) {
  return {
    action: "set" as const,
    value,
    reason: "The source names this place.",
  };
}

function locationAnswer(request: ProviderRequest) {
  const answer = fixtureLocationPlan(providerPrompt(request));
  if (
    answer.decision.status !== "ready" ||
    !answer.decision.currentOrNextEdition
  ) {
    throw new Error("Missing Location");
  }
  return { answer, slot: answer.decision.currentOrNextEdition };
}

function rejectRule(rule: string, reject: (output: string) => boolean) {
  return vi.fn<NonNullable<ResearchDependencies["scoreRoleDecisions"]>>(
    async (state, questions) => {
      const decision = approveDecisionQuestions(questions);
      if (rule in questions && reject(state.output)) {
        decision.scores[rule] = 0;
      }
      return decision;
    },
  );
}

it.each(["fixed in round three", "invalid at the limit"] as const)(
  "keeps the approved town when a registered organizer office is rejected: %s",
  async (kind) => {
    const exhausted = kind === "invalid at the limit";
    const f = fixture(
      "Example Fest runs 1–3 July 2027 at several venues in Loures, Portugal. The organizer's Lisbon office is not a festival venue.",
    );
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
      const { answer, slot } = locationAnswer(requests[0]);
      slot.fields.locality = place(town.label);
      if (firstProposal) {
        slot.fields.venueAddress = place(office.label);
      }
      if (index === 2) {
        expect(prompt.groups).toMatchObject([
          {
            path: locationPath,
            approved: { fields: { locality: slot.fields.locality } },
          },
        ]);
      }
      slot.evidenceIds =
        index > 1 && (index < 4 || exhausted) ? ["s1-e99"] : ["s1-e1"];
      slot.coordinates = {
        action: "select",
        pointId: pointIds[firstProposal ? 0 : 1],
        precision: firstProposal ? "exact" : "locality",
        reason: firstProposal ? "Use the venue result." : "Use the town point.",
      };
      return reply(body, answer);
    });
    const scoreRoleDecisions = rejectRule(venueRule, (output) =>
      output.includes(office.label),
    );
    const result = await run({
      scoreRoleDecisions,
      geocodingClient: geocode(office, town),
    });
    const checks = scoreRoleDecisions.mock.calls.filter(
      ([, questions]) => venueRule in questions,
    );
    expect(JSON.parse(checks[0][0].locationLookups)).toMatchObject([
      {
        request: { direction: "forward", query: "Example Fest, Loures" },
        result: { status: "success", candidates: [office, town] },
      },
    ]);
    expect(checks).toHaveLength(exhausted ? 1 : 2);
    expect(result.errors).toEqual([]);
    expect(requests).toHaveLength(5);
    expect(result.repairs).toHaveLength(3);
    expect(result.repairs?.[0]).toMatchObject({
      path: locationPath,
      note: expect.stringContaining("edition-venue"),
    });
    expect(result.repairs?.at(-1)).toMatchObject(
      exhausted
        ? {
            failure: { message: expect.stringContaining("unknown evidence") },
            retained: true,
          }
        : { revision: { coordinates: { precision: "locality" } } },
    );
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
      const { answer, slot } = locationAnswer(requests[0]);
      slot.fields.venueName = place("Example Hall");
      slot.fields.locality = place("Lisbon");
      slot.evidenceIds = ["s1-e1"];
      return reply(body, answer);
    });
    const scoreRoleDecisions = rejectRule(localityRule, () => true);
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
    const { answer, slot } = locationAnswer(requests[0]);
    if (index > 0) {
      expect(prompt.groups).toMatchObject([{ path: locationPath }]);
      slot.fields.locality = place("Loures");
      slot.fields.countryCode = place("PT");
      slot.evidenceIds = ["s1-e1"];
    }
    return reply(body, answer);
  });
  const geocodingClient = geocode(town);
  const scoreRoleDecisions = rejectRule(
    localityRule,
    (output) => !output.includes(town.label),
  );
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

const coverage = `${ticketsPath}.coverage`;

function ticketCheck() {
  const f = fixture("Example Fest announces a full pass and a July programme.");
  const model = f.model("tickets", (body) => reply(body, tickets(price(130))));
  return { ...model, f, before: f.saved() };
}

it("cancels an active ticket check before catalog writes", async () => {
  const { f, before, deps, requests } = ticketCheck();
  const entered = Promise.withResolvers<AbortSignal>();
  const workflow = createFixtureIngestionWorkflow(async () => ({
    deps: {
      ...deps,
      scoreRoleDecisions: async (_state, questions, { signal }) => {
        if (!signal || !(coverage in questions)) {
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

function omitCoverageScore() {
  const specialistFetch = fetch;
  const admission = `${ticketsPath}.offer-0.admission`;
  vi.stubEnv("OPENROUTER_API_KEY", "fixture");
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname !== "/api/alpha/decisions") {
        return specialistFetch(input, init);
      }
      const { questions } = await request.json();
      expect(Object.keys(questions)).toEqual(
        expect.arrayContaining([admission, coverage]),
      );
      return Response.json({
        model: decisionModel,
        answers: { [admission]: { type: "noul", noul: 0 } },
        usage: { input_tokens: 10, output_tokens: 1 },
      });
    },
  );
}

it.each(["unavailable", "invalid", "incomplete"] as const)(
  "stops before catalog writes when Decider is %s",
  async (failure) => {
    const { f, before, run, requests } = ticketCheck();
    if (failure === "incomplete") {
      omitCoverageScore();
    }
    let ticketChecks = 0;
    const result = await run({
      async scoreRoleDecisions(state, questions, options) {
        const decision = approveDecisionQuestions(questions);
        if (!(coverage in questions)) {
          return decision;
        }
        ticketChecks++;
        switch (failure) {
          case "unavailable":
            return { error: "OpenRouter returned HTTP 503" };
          case "invalid":
            decision.scores[coverage] = Number.NaN;
            return decision;
          case "incomplete":
            return scoreDecisions(state, questions, options);
        }
      },
    });
    expect(ticketChecks).toBe(1);
    expect(result).toMatchObject({
      outcome: "failed",
      errors: [
        {
          code: "model_failed",
          stage: "validation",
          message: expect.stringContaining(
            failure === "incomplete"
              ? `gave no valid answer for ${coverage}`
              : ticketsPath,
          ),
        },
      ],
      operations: [],
      receipts: [],
      changes: [],
    });
    expect(result.repairs).toBeUndefined();
    expect(requests).toHaveLength(1);
    expect(f.saved()).toEqual(before);
  },
);
