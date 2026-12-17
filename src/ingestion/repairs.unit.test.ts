import { expect, it, vi } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  approveRoleDecisions,
  fixtureChecks,
  fixtureTargets,
  fixtureUrl as sourceUrl,
  clear,
  keep,
  set,
} from "@/test/ingestion";
import type { CatalogResearchInput } from "./contracts";
import {
  bindEvidence,
  type Evidence,
  type FrozenCorpus,
} from "./evidence/contracts";
import { assignedGroups, type GroupOwner } from "./groups";
import { ProposalRepairs } from "./repairs";
import { loadResearchContext, type ResearchContext } from "./research/context";
import {
  classificationReplySchema,
  type ClassificationReply,
} from "./roles/classification/contracts";
import { materializeClassificationReply } from "./roles/classification/terms";
import { generalOutputSchema } from "./roles/general/contracts";
import { linksOutputSchema } from "./roles/links/contracts";
import {
  ticketsOutputSchema,
  type TicketsOutput,
} from "./roles/tickets/contracts";
import {
  validateFixedRoleReply,
  type RoleProposal,
  type RoleValidation,
} from "./roles/invoke";
import { resolveSavedEditions } from "./roles/options";
import { semanticMinimum } from "./roles/semantic-validation";
import { generalValidation, specialistValidation } from "./roles/validation";
import { createResearchBudget } from "./runtime/budget";
import { decisionModel, scoreDecisions } from "./runtime/openrouter-decisions";

const date = "2026-11-01T00:00:00Z";
const websitePath = "event.fields.links.website";
const ticketsPath = "currentOrNextEdition.fields.tickets";
const classificationPath = "currentOrNextEdition.fields.classification";
const ticketLink = "https://example.org/tickets";
const diagnostics = { unresolved: [] };
const schemas = {
  classification: classificationReplySchema,
  general: generalOutputSchema,
  links: linksOutputSchema,
  tickets: ticketsOutputSchema,
} satisfies Partial<Record<GroupOwner, RoleProposal["schema"]>>;
type DecisionScorer = typeof scoreDecisions;

function rejectWhen(
  reject: (key: string, batch: number, output: string) => boolean,
) {
  let batch = 0;
  return vi.fn<DecisionScorer>(async (state, questions) => {
    batch++;
    const scores = Object.fromEntries(
      Object.keys(questions).map((key) => [
        key,
        reject(key, batch, state.output) ? 0 : semanticMinimum,
      ]),
    );
    return { model: decisionModel, scores };
  });
}

function classificationReply(classification?: unknown) {
  return {
    ...diagnostics,
    previousEdition: null,
    currentOrNextEdition: classification ? { classification } : {},
  };
}

function links(website?: unknown, tickets?: unknown) {
  return {
    event: { website, socials: {} },
    currentOrNextEdition: { tickets },
    ...diagnostics,
  };
}

function passage(quote: string, topics: Evidence["topics"]) {
  return bindEvidence(
    "s1",
    quote,
    { evidence: [{ quote, topics }], limitations: [] },
    sourceUrl,
  ).evidence[0];
}

function repairFixture(
  input: CatalogResearchInput,
  getContext: () => ResearchContext,
  score = approveRoleDecisions,
  budget = createResearchBudget(),
) {
  const targets = fixtureTargets(input.eventId);
  const corpus: FrozenCorpus = {
    version: "fixture",
    sources: [
      {
        id: "s1",
        attemptedUrl: sourceUrl,
        finalUrl: sourceUrl,
        retrievedAt: date,
        status: "ok",
        method: "http",
        processing: "complete",
        limitations: [],
      },
    ],
    evidence: [passage("Example Fest, July 2027.", ["identity", "dates"])],
  };
  const signal = new AbortController().signal;
  const repairs = new ProposalRepairs({ budget, score });
  const context = () => {
    const { catalog, currentDate, terms } = getContext();
    return { corpus, currentDate, terms, savedEvent: catalog[0], input };
  };
  type Results = {
    general: {
      targets: ReturnType<typeof generalValidation>["targets"];
      output: unknown;
    };
    tickets: TicketsOutput;
    classification: ReturnType<typeof materializeClassificationReply>;
    links: ReturnType<typeof linksOutputSchema.parse>;
  };
  function role<Owner extends keyof Results>(
    owner: Owner,
    raw: unknown,
    correction?: unknown,
    supplementalEvidence?: RoleProposal["supplementalEvidence"],
  ) {
    const reply = {
      raw,
      schema: schemas[owner],
      instructions: "Use the supplied evidence for the assigned fields.",
      input: '{"assignment":"Test fields"}',
      supplementalEvidence,
    };
    const revise = vi
      .fn<(input: unknown) => unknown>()
      .mockReturnValue(correction);
    async function complete(validation: RoleValidation) {
      if (correction === undefined) {
        return (await validateFixedRoleReply(validation, reply, signal)).output;
      }
      const rounds = validation.validate(reply, signal);
      let step = await rounds.next();
      while (!step.done) {
        step = await rounds.next(revise(step.value));
      }
      return step.value.output;
    }
    return {
      revise,
      reply,
      async validate(): Promise<Results[Owner]> {
        const base = context();
        if (owner === "general") {
          const validation = generalValidation(repairs, base);
          const output = await complete(validation);
          return { targets: validation.targets, output } as Results[Owner];
        }
        const savedEditions = resolveSavedEditions(base.savedEvent, targets);
        const validation = specialistValidation(repairs, owner, {
          ...base,
          targets,
          groups: assignedGroups(input.scope, targets),
          savedEditions,
        });
        const output = await complete(validation);
        return (
          owner === "classification"
            ? materializeClassificationReply(
                output as ClassificationReply,
                savedEditions,
                base.terms,
              )
            : output
        ) as Results[Owner];
      },
    };
  }
  return { budget, corpus, repairs, targets, role };
}

function fixture(
  scope?: CatalogResearchInput["scope"],
  score?: DecisionScorer,
  budget?: ReturnType<typeof createResearchBudget>,
) {
  const { client } = testDatabase();
  const f = testFixtures(client);
  const event = f.event({ canonicalName: "Example Fest" });
  const input = {
    mode: "refresh" as const,
    eventId: event.id,
    actor: "test",
    scope,
  };
  return {
    ...repairFixture(
      input,
      () => loadResearchContext(client, input, date),
      score,
      budget,
    ),
    event,
    f,
  };
}

function addFixture(
  score?: DecisionScorer,
  homeScope?: CatalogResearchInput["homeScope"],
) {
  return repairFixture(
    { mode: "add", actor: "test", homeScope },
    () => ({
      catalog: [],
      knownLinks: [],
      terms: [],
      currentDate: date,
    }),
    score,
  );
}

it("accepts an explicit Tickets keep after an invalid offer list", async () => {
  const f = fixture();
  const raw = {
    ...diagnostics,
    currentOrNextEdition: {
      tickets: set({ variants: [], basePrice: null }, "Empty offers"),
    },
  };
  const unchanged = keep("No applicable price.", ["s1-e1"]);
  const corrected = {
    ...diagnostics,
    currentOrNextEdition: { tickets: unchanged },
  };
  const { revise, validate } = f.role("tickets", raw, corrected);
  revise.mockReturnValueOnce({ ...diagnostics, currentOrNextEdition: {} });

  await expect(validate()).resolves.toEqual(corrected);
  expect(f.repairs.records[0].failure).toMatchObject({
    field: ticketsPath,
    message: expect.stringContaining('Use action "keep"'),
  });
  expect(f.repairs.records[1]).toMatchObject({
    path: ticketsPath,
    omissionReason: unchanged.reason,
    evidence: [expect.objectContaining({ id: "s1-e1" })],
  });
  expect(revise).toHaveBeenCalledTimes(2);
});

it.each(["size", "dates", "target"] as const)(
  "only returns General validation errors with a fixed Edition: %s",
  async (kind) => {
    const f = addFixture();
    const original = structuredClone(f.targets);
    original.currentOrNextEdition!.fields.sizeEstimate = set(-1);
    if (kind === "dates") {
      original.currentOrNextEdition!.fields.dates = set({
        startsOn: "bad-date",
        endsOn: "2027-07-03",
        state: "confirmed",
      });
    }
    const raw =
      kind === "target"
        ? {
            ...original,
            currentOrNextEdition: {
              ...original.currentOrNextEdition,
              editionKey: 7,
            },
          }
        : original;
    const fixed = structuredClone(f.targets);
    fixed.currentOrNextEdition!.fields.sizeEstimate = set(2000, undefined, []);
    const { revise, validate } = f.role("general", raw, fixed);
    if (kind === "size") {
      await expect(validate()).resolves.toMatchObject({
        targets: { status: "continue", value: fixed },
        output: fixed,
      });
      expect(revise.mock.calls[0][0]).toMatchObject({
        groups: [{ path: "currentOrNextEdition.fields.sizeEstimate" }],
      });
    } else {
      await expect(validate()).rejects.toThrow(
        kind === "target" ? "editionKey" : "temporal target",
      );
      expect(revise).not.toHaveBeenCalled();
    }
  },
);

it.each([
  "unchanged",
  "repairable peer",
  "changed date certainty",
  "unknown citation",
] as const)(
  "keeps only valid uncited repeats of saved General facts: %s",
  async (kind) => {
    const score = vi.fn(approveRoleDecisions);
    const f = fixture("full", score);
    const editionYear = 2026;
    const saved = f.f.edition(f.event, {
      editionKey: "imported-history",
      editionYear,
      startsOn: "2026-06-27",
      endsOn: "2026-07-04",
      dateState: "confirmed",
      scheduleStatus: "scheduled",
    });
    const original = structuredClone(f.targets);
    original.previousEdition = {
      editionKey: saved.editionKey,
      reason: original.reason,
      evidenceIds: original.evidenceIds,
      fields: {
        year: set(editionYear, undefined, []),
        dates: set(
          {
            startsOn: "2026-06-27",
            endsOn: "2026-07-04",
            state:
              kind === "changed date certainty" ? "provisional" : "confirmed",
          },
          undefined,
          [],
        ),
        scheduleStatus: set(
          "scheduled",
          undefined,
          kind === "unknown citation" ? ["unknown"] : [],
        ),
      },
    };
    const peer = kind === "repairable peer";
    const unknown = kind === "unknown citation";
    const corrected = structuredClone(original);
    if (peer) {
      original.currentOrNextEdition!.fields.sizeEstimate = set(-1);
      corrected.currentOrNextEdition!.fields.sizeEstimate = set(2000);
    }
    const { revise, validate } = f.role("general", original, corrected);
    if (kind === "changed date certainty") {
      await expect(validate()).rejects.toThrow("General temporal target");
      expect(score).not.toHaveBeenCalled();
      expect(revise).not.toHaveBeenCalled();
      return;
    }
    const { targets, output } = await validate();
    expect(targets).toMatchObject({
      status: "continue",
      value: {
        currentOrNextEdition: corrected.currentOrNextEdition,
        ...(unknown
          ? { previousEdition: null, rejectedEditionKeys: [saved.editionKey] }
          : { previousEdition: { editionKey: saved.editionKey } }),
      },
    });
    expect(output).toHaveProperty("previousEdition.fields", {
      year: keep(),
      dates: keep(),
      ...(!unknown && { scheduleStatus: keep() }),
    });
    expect(score).toHaveBeenCalledTimes(peer ? 2 : 1);
    for (const [, questions] of score.mock.calls) {
      expect(Object.keys(questions)).not.toContain(
        "previousEdition.fields.dates.programme-dates",
      );
    }
    expect(revise).toHaveBeenCalledTimes(unknown ? 3 : peer ? 1 : 0);
    if (unknown) {
      const statusPath = "previousEdition.fields.scheduleStatus";
      expect(f.repairs.records.at(-1)).toMatchObject({
        path: statusPath,
        decision: { decision: "reject" },
        failure: { message: expect.stringContaining("unknown evidence") },
      });
    }
  },
);

it("checks references in Links revisions before accepting the requested field", async () => {
  const f = fixture();
  const original = links(set("bad-url"), set(ticketLink));
  const repaired = set(sourceUrl, undefined, []);
  const { revise, validate } = f.role("links", original, links(repaired));
  revise
    .mockReturnValueOnce(links(set(sourceUrl, undefined, ["missing"])))
    .mockReturnValueOnce(links({ ...repaired, sourceIds: ["s2"] }));

  await expect(validate()).resolves.toEqual(links(repaired, set(ticketLink)));
  expect(revise.mock.calls[0][0]).toMatchObject({
    groups: [
      { path: websitePath, note: expect.stringContaining("event.website") },
    ],
  });
  expect(f.repairs.records.map(({ failure }) => failure)).toEqual([
    expect.objectContaining({
      field: websitePath,
      message: expect.stringContaining("unknown evidence"),
    }),
    expect.objectContaining({
      field: websitePath,
      message: expect.stringContaining("unknown source"),
    }),
    undefined,
  ]);
});

it("keeps the supported current Edition when the historical status has no citation", async () => {
  const score = vi.fn(approveRoleDecisions);
  const f = fixture("full", score);
  const raw = structuredClone(f.targets);
  raw.previousEdition = {
    editionKey: "2025",
    reason: "Historical programme",
    evidenceIds: ["s1-e1"],
    fields: { scheduleStatus: set("scheduled", undefined, []) },
  };
  const { revise, validate } = f.role("general", raw, raw);

  await expect(validate()).resolves.toMatchObject({
    targets: {
      status: "continue",
      value: {
        previousEdition: null,
        currentOrNextEdition: raw.currentOrNextEdition,
        unresolved: [{ field: "previousCompletedEdition", editionKey: "2025" }],
      },
    },
    output: { previousEdition: null },
  });
  expect(revise).not.toHaveBeenCalled();
  expect(score).toHaveBeenCalledOnce();
});

it.each(["repaired", "exhausted"])(
  "returns a future saved Edition selected as previous: %s",
  async (kind) => {
    const score = vi.fn(approveRoleDecisions);
    const f = fixture("full", score);
    const future = f.f.edition(f.event, {
      editionKey: "future-import",
      editionYear: 2027,
      startsOn: "2027-07-01",
      endsOn: "2027-07-02",
      scheduleStatus: "scheduled",
    });
    const raw = structuredClone(f.targets);
    raw.previousEdition = {
      editionKey: future.editionKey,
      reason: "The credited programme is historical.",
      evidenceIds: ["s1-e1"],
      fields: {},
    };
    const corrected = {
      ...raw,
      previousEdition: null,
      checks: fixtureChecks(["previousCompletedEdition"]),
    };
    const { revise, validate } = f.role(
      "general",
      raw,
      kind === "repaired" ? corrected : raw,
    );

    await expect(validate()).resolves.toMatchObject({
      targets: { status: "continue" },
      output: {
        previousEdition: null,
        currentOrNextEdition: raw.currentOrNextEdition,
      },
    });
    expect(revise).toHaveBeenCalledTimes(kind === "repaired" ? 1 : 3);
    expect(revise.mock.calls[0][0]).toMatchObject({
      groups: [{ path: "previousEdition", original: raw.previousEdition }],
    });
    expect(score).toHaveBeenCalledTimes(kind === "repaired" ? 2 : 1);
  },
);

it("keeps the first weekend's saved dates when correcting its year", async () => {
  const f = fixture("current");
  const first = f.f.edition(f.event, {
    editionKey: "imported-weekend",
    editionYear: 2026,
    startsOn: "2027-07-01",
    endsOn: "2027-07-02",
    dateState: "confirmed",
    scheduleStatus: "scheduled",
  });
  f.f.edition(f.event, {
    editionKey: "second-weekend",
    editionYear: 2027,
    startsOn: "2027-07-08",
    endsOn: "2027-07-09",
    dateState: "confirmed",
    scheduleStatus: "scheduled",
  });
  const raw = structuredClone(f.targets);
  raw.currentOrNextEdition!.editionKey = first.editionKey;
  raw.currentOrNextEdition!.fields = {
    year: set(2027),
    dates: set({
      startsOn: "2027-07-01",
      endsOn: "2027-07-09",
      state: "confirmed",
    }),
  };
  const { revise, validate } = f.role("general", raw, raw);

  const result = await validate();
  expect(result?.output).toMatchObject({
    currentOrNextEdition: {
      editionKey: first.editionKey,
      fields: { year: set(2027) },
    },
  });
  const targets = result?.targets;
  expect(
    targets?.status === "continue" &&
      targets.value.currentOrNextEdition?.fields.dates,
  ).toBeUndefined();
  expect(revise).not.toHaveBeenCalled();
});

it("continues another owner after a local validation repair is exhausted", async () => {
  const f = fixture();
  const invalidTickets = {
    ...diagnostics,
    currentOrNextEdition: { tickets: set({ variants: [], basePrice: null }) },
  };
  const tickets = f.role("tickets", invalidTickets, invalidTickets);
  const link = f.role("links", links(set("bad-url")), links(set(sourceUrl)));
  expect((await tickets.validate()).currentOrNextEdition).toEqual({});
  expect(await link.validate()).toEqual(links(set(sourceUrl)));
  expect(tickets.revise).toHaveBeenCalledTimes(3);
  expect(link.revise).toHaveBeenCalledOnce();
  expect(f.repairs.records.at(-1)).toMatchObject({ path: websitePath });
  expect(f.repairs.records.at(-1)?.failure).toBeUndefined();
});

it("batches Classification corrections and retries only the invalid field", async () => {
  const f = fixture();
  const previous = f.f.edition(f.event, {
    editionKey: "2026",
    editionYear: 2026,
  });
  const festival = f.f.existingTerm("event_type", "festival");
  const gathering = f.f.existingTerm("event_type", "gathering");
  f.f.assignTerm(previous, festival);
  f.targets.previousEdition = {
    editionKey: "2026",
    reason: "Completed Edition",
    evidenceIds: ["s1-e1"],
    fields: {},
  };
  const previousPath = "previousEdition.fields.classification";
  const invalid = {
    classification: set({ eventType: [festival.slug, gathering.slug] }),
  };
  const original = {
    ...diagnostics,
    previousEdition: invalid,
    currentOrNextEdition: { ...invalid },
  };
  const corrected = { classification: set({ eventType: festival.slug }) };
  const unchanged = keep("The previous type remains uncertain.");
  const { revise, validate } = f.role("classification", original, {
    ...diagnostics,
    previousEdition: { classification: unchanged },
    currentOrNextEdition: {},
  });
  revise.mockReturnValueOnce({ ...original, currentOrNextEdition: corrected });

  await expect(validate()).resolves.toEqual({
    ...diagnostics,
    previousEdition: { classification: unchanged },
    currentOrNextEdition: { classification: set([festival.id]) },
  });
  expect(revise.mock.calls[0][0]).toMatchObject({
    groups: [previousPath, classificationPath].map((path) => ({
      path,
      note: expect.stringContaining("Invalid input"),
    })),
  });
  expect(revise.mock.calls[1][0]).toMatchObject({
    groups: [{ path: previousPath }],
  });
  expect(revise).toHaveBeenCalledTimes(2);
});

it.each(["term", "reuse Edition"] as const)(
  "returns an unknown Classification %s with correction instructions",
  async (kind) => {
    const f = fixture();
    const term = f.f.existingTerm("event_type", "festival");
    const path = classificationPath;
    const unknown = kind === "term" ? term.slug : "2090";
    const fixed = classificationReply(set({ eventType: term.slug }));
    const classification =
      kind === "term"
        ? set({ genres: [unknown] })
        : {
            ...set({ eventType: term.slug }),
            reuseFrom: { editionKey: unknown, reason: "Same format." },
          };
    const { revise, validate } = f.role(
      "classification",
      classificationReply(classification),
      fixed,
    );

    expect(await validate()).toEqual({
      ...fixed,
      currentOrNextEdition: { classification: set([term.id]) },
    });
    expect(revise).toHaveBeenCalledOnce();
    const note = expect.stringContaining(JSON.stringify(unknown));
    expect(revise.mock.calls[0][0]).toMatchObject({
      groups: [{ path, note, original: classification }],
    });
    expect(f.repairs.records[0].note).toContain(
      kind === "term" ? "supplied vocabulary" : "earlier saved Edition",
    );
    expect(f.repairs.records[0].note).toContain("use keep with a reason");
  },
);

it.each(["uncited removal", "unknown slug", "unknown evidence"] as const)(
  "checks %s in a Classification group returned by its validator",
  async (kind) => {
    const f = fixture();
    const path = classificationPath;
    const edition = f.f.edition(f.event, {
      editionKey: "2027",
      editionYear: 2027,
    });
    const term = f.f.existingTerm("event_type", "festival");
    const genre = f.f.term();
    f.f.assignTerm(edition, term);
    f.f.assignTerm(edition, genre);
    const original = classificationReply(
      set({ genres: ["initial-unknown-genre"] }),
    );
    const genres = kind === "unknown slug" ? ["unknown-term"] : [];
    const change = set({ genres }, undefined, []);
    const revised = classificationReply(change);
    const { revise, validate, reply } = f.role(
      "classification",
      original,
      revised,
    );
    if (kind === "unknown evidence") {
      revise.mockReturnValueOnce(
        classificationReply(set({ genres }, undefined, ["missing"])),
      );
    }
    if (kind === "uncited removal" || kind === "unknown evidence") {
      expect(await validate()).toEqual({
        ...original,
        currentOrNextEdition: {
          classification: { ...change, evidenceIds: [], value: [term.id] },
        },
      });
      if (kind === "unknown evidence") {
        expect(f.repairs.records[0].failure).toMatchObject({
          field: path,
          message: expect.stringContaining("unknown evidence"),
        });
      } else {
        expect(reply.raw).toEqual(revised);
      }
    } else {
      expect(await validate()).toMatchObject({
        currentOrNextEdition: {},
      });
      expect(f.repairs.records.at(-1)).toMatchObject({
        failure: { code: "invalid_plan", field: path },
        decision: { decision: "reject", path },
      });
    }
    expect(revise).toHaveBeenCalledTimes(
      { "uncited removal": 1, "unknown evidence": 2, "unknown slug": 3 }[kind],
    );
  },
);

it.each(["valid", "past end date", "withdrawn"] as const)(
  "returns an invalid assigned schedule pair for correction: %s",
  async (kind) => {
    const f = addFixture();
    const corrected = structuredClone(f.targets);
    const fields = corrected.currentOrNextEdition!.fields;
    fields.scheduleStatus = set("scheduled");
    const raw = structuredClone(corrected);
    delete raw.currentOrNextEdition!.fields.dates;
    if (kind === "past end date") {
      fields.dates = set({
        startsOn: "bad-date",
        endsOn: "2026-10-25",
        state: "confirmed",
      });
    } else if (kind === "withdrawn") {
      fields.dates = clear("Dates withdrawn");
    }
    const { revise, validate } = f.role("general", raw, corrected);
    const result = validate();
    if (kind === "valid") {
      await expect(result).resolves.toMatchObject({
        targets: { status: "continue" },
        output: corrected,
      });
    } else if (kind === "withdrawn") {
      await expect(result).resolves.toMatchObject({
        targets: {
          status: "continue",
          value: {
            currentOrNextEdition: null,
            rejectedEditionKeys: [raw.currentOrNextEdition!.editionKey],
          },
        },
      });
    } else {
      await expect(result).rejects.toThrow("Current or next Edition has ended");
    }
    expect(revise).toHaveBeenCalledTimes(kind === "withdrawn" ? 3 : 1);
    expect(new Set(f.repairs.records.map(({ path }) => path))).toEqual(
      new Set([
        "currentOrNextEdition.fields.dates",
        "currentOrNextEdition.fields.scheduleStatus",
      ]),
    );
  },
);

const fullPass = { label: "Full pass", amount: 130, currency: "EUR" };
const deposit = { label: "Deposit", amount: 30, currency: "EUR" };

function basePrice(amount: number) {
  return {
    kind: "exact",
    currency: "EUR",
    minAmount: amount,
    maxAmount: amount,
    coverage: "full_programme",
  };
}

function ticketReply(includeDeposit: boolean) {
  const variants = includeDeposit ? [fullPass, deposit] : [fullPass];
  return {
    ...diagnostics,
    currentOrNextEdition: {
      tickets: set({
        variants,
        basePrice: basePrice(includeDeposit ? 30 : 130),
      }),
    },
  };
}

it.each(["omitted", "unchanged", "no evidence"] as const)(
  "checks edition classification without term changes: %s",
  async (kind) => {
    const path = classificationPath;
    const score = rejectWhen(
      (key) => key === `${path}.edition-event-type-omission`,
    );
    const f = fixture(undefined, score);
    const term = f.f.existingTerm("event_type", "festival");
    if (kind !== "no evidence") {
      f.corpus.evidence[0].topics.push("classification");
    }
    const { revise, validate } = f.role(
      "classification",
      classificationReply(
        kind === "unchanged"
          ? set({ eventType: null, format: null })
          : undefined,
      ),
      classificationReply(set({ eventType: term.slug })),
    );
    const classification = await validate();
    if (kind === "no evidence") {
      expect(
        classification?.currentOrNextEdition?.classification,
      ).toBeUndefined();
      expect(revise).not.toHaveBeenCalled();
      expect(score).toHaveBeenCalledOnce();
      expect(score.mock.calls[0][1]).toHaveProperty([
        `${path}.supported-omission`,
      ]);
    } else {
      expect(
        classification?.currentOrNextEdition?.classification,
      ).toMatchObject({ value: [term.id] });
      expect(revise).toHaveBeenCalledOnce();
      expect(score).toHaveBeenCalledTimes(2);
      expect(f.repairs.records[0]).toMatchObject({
        path,
        trigger: "validation",
        note: expect.stringMatching(
          /edition-event-type-omission:.*eventType.*s1-e1/,
        ),
      });
    }
  },
);

it.each([
  ["format", "mixed-indoor-outdoor", "repaired"],
  ["format", "openair", "fixed"],
  ["eventType", "festival", "fixed"],
] as const)(
  "checks an unchanged %s (%s) beside approved terms: %s",
  async (field, slug, outcome) => {
    const rule =
      field === "format"
        ? "edition-format-omission"
        : "edition-event-type-omission";
    const score = rejectWhen((key) => key === `${classificationPath}.${rule}`);
    const f = fixture(undefined, score);
    const music = f.f.existingTerm("topic", "music");
    const selected = f.f.existingTerm(
      field === "format" ? "event_type" : "format",
      field === "format" ? "festival" : "openair",
    );
    const missing = f.f.existingTerm(
      field === "format" ? "format" : "event_type",
      slug,
    );
    const setting =
      slug === "mixed-indoor-outdoor"
        ? "uses indoor and open-air stages"
        : "takes place outdoors";
    const quote = `The 2027 music festival ${setting}.`;
    f.corpus.evidence = [passage(quote, ["classification"])];
    const approved = {
      topics: [music.slug],
      [field === "format" ? "eventType" : "format"]: selected.slug,
    };
    const answer = classificationReply(
      set({ ...approved, [field]: null }, quote),
    );
    const repaired = outcome === "repaired";
    const { revise, validate } = f.role(
      "classification",
      answer,
      repaired
        ? classificationReply(set({ ...approved, [field]: missing.slug }))
        : undefined,
    );

    const result = await validate();
    const classification = result?.currentOrNextEdition?.classification;
    const expected = repaired
      ? [music.id, selected.id, missing.id]
      : [music.id, selected.id];
    expect(classification).toMatchObject({
      value: expect.arrayContaining(expected),
      finding: repaired ? "verified" : "unfinished",
    });
    expect(classification).toHaveProperty("value.length", expected.length);
    expect(score.mock.calls[0][1]).toHaveProperty([
      `${classificationPath}.${rule}`,
    ]);
    expect(score).toHaveBeenCalledTimes(repaired ? 2 : 1);
    if (repaired) {
      expect(revise).toHaveBeenCalledOnce();
      expect(revise.mock.calls[0][0]).toMatchObject({
        groups: [
          {
            path: classificationPath,
            approved: { value: approved },
            note: expect.stringContaining(rule),
          },
        ],
      });
    } else {
      expect(f.repairs.records).toMatchObject([
        { path: classificationPath, returned: false, retained: true },
      ]);
    }
  },
);

it("checks a missing conference type without asking about festival format or topics", async () => {
  const score = vi.fn(approveRoleDecisions);
  const f = addFixture(score, "it");
  f.corpus.evidence = [
    passage("The 2027 event is a software conference.", ["classification"]),
  ];
  await f.role("classification", classificationReply()).validate();

  const questions = Object.keys(score.mock.calls[0][1]);
  expect(
    questions.filter((key) => key.startsWith(`${classificationPath}.`)),
  ).toEqual([`${classificationPath}.edition-event-type-omission`]);
});

it("keeps an approved festival type when a supported programme topic is missing", async () => {
  const path = classificationPath;
  const topicRule = `${path}.edition-topic-omission`;
  const score = rejectWhen((key) => key === topicRule);
  const f = fixture(undefined, score);
  const term = f.f.existingTerm("event_type", "festival");
  f.corpus.evidence[0].topics.push("classification");
  const answer = classificationReply(set({ eventType: term.slug }));
  const { validate } = f.role("classification", answer, answer);

  const classification = await validate();

  expect(score).toHaveBeenCalledOnce();
  expect(score.mock.calls[0][1]).toHaveProperty([topicRule]);
  expect(classification?.currentOrNextEdition?.classification).toMatchObject({
    value: [term.id],
    finding: "unfinished",
  });
  expect(f.repairs.records[0]).toMatchObject({ path, retained: true });
});

it.each(["repaired", "exhausted", "fixed"] as const)(
  "handles two failed ticket rules in one group: %s",
  async (kind) => {
    const bad = ticketReply(true);
    const good = ticketReply(false);
    const score = rejectWhen(
      (key, batch) =>
        batch === 1 &&
        (key.endsWith(".admission") || key.endsWith(".coverage")),
    );
    const f = fixture(undefined, score);
    const { revise, validate } = f.role(
      "tickets",
      bad,
      { fixed: undefined, repaired: good, exhausted: bad }[kind],
    );
    const accepted = await validate();
    expect(accepted?.currentOrNextEdition.tickets).toEqual(
      kind === "repaired" ? good.currentOrNextEdition.tickets : undefined,
    );
    const calls = kind === "repaired" ? 2 : 1;
    expect(score).toHaveBeenCalledTimes(calls);
    expect(f.budget.snapshot().modelCalls).toBe(calls);
    if (kind !== "fixed") {
      expect(revise).toHaveBeenCalledOnce();
      expect(revise.mock.calls[0][0]).toMatchObject({
        groups: [
          {
            path: ticketsPath,
            note: expect.stringMatching(/admission:[\s\S]*coverage:/),
          },
        ],
      });
    }
    if (kind !== "repaired") {
      expect(f.repairs.records.at(-1)).toMatchObject({
        path: ticketsPath,
        decision: { decision: "reject" },
      });
    }
    if (kind === "fixed") {
      expect(f.repairs.records).toHaveLength(1);
      expect(f.repairs.records[0].returned).toBe(false);
    }
  },
);

it.each(["fixed", "reordered", "base only", "new evidence"] as const)(
  "keeps the approved pass when the deposit fails: %s",
  async (kind) => {
    const score = rejectWhen(
      (key, batch) =>
        (key.endsWith("offer-1.admission") || key.endsWith(".coverage")) &&
        (kind !== "base only" || batch === 1),
    );
    const f = fixture(undefined, score);
    const original = ticketReply(true);
    const revisionReply = ticketReply(true);
    const revised = revisionReply.currentOrNextEdition.tickets;
    const passPrice = basePrice(fullPass.amount);
    revised.reason = "The seller lists the same prices.";
    if (kind === "reordered") {
      revised.value.variants.reverse();
    }
    if (kind === "base only") {
      revised.value = { variants: [], basePrice: passPrice };
    }
    const quote = "Full pass €130. Deposit for an existing pass €30.";
    const found = { ...passage(quote, ["tickets"]), id: "s1-tickets-0" };
    if (kind === "new evidence") {
      revised.evidenceIds = [found.id];
    }
    const { revise, validate } = f.role(
      "tickets",
      original,
      kind === "fixed" ? undefined : revisionReply,
      kind === "new evidence" ? [found] : undefined,
    );
    const tickets = await validate();
    expect(tickets?.currentOrNextEdition.tickets).toMatchObject({
      value: {
        variants: [fullPass],
        basePrice: kind === "base only" ? passPrice : null,
      },
    });
    expect(f.repairs.records[0].note).toContain("Deposit");
    expect(f.repairs.records.at(-1)?.decision?.decision).not.toBe("reject");
    expect(score).toHaveBeenCalledTimes(
      kind === "new evidence" || kind === "base only" ? 2 : 1,
    );
    if (kind === "base only") {
      expect(revise.mock.calls[0][0]).toMatchObject({
        groups: [
          { approved: { value: { variants: [fullPass], basePrice: null } } },
        ],
      });
      expect(Object.keys(score.mock.calls[1][1])).toEqual([
        `${ticketsPath}.coverage`,
      ]);
    }
    for (const [state] of score.mock.calls) {
      if (kind === "new evidence") {
        expect(JSON.parse(state.supplementalEvidence)).toMatchObject([
          {
            id: found.id,
            quote,
            source: { finalUrl: sourceUrl },
          },
        ]);
      } else {
        expect(state).not.toHaveProperty("supplementalEvidence");
      }
    }
  },
);

it("ends a failed A-B-A cycle before scoring A a second time", async () => {
  const score = rejectWhen((key) => key.startsWith(`${websitePath}.`));
  const f = fixture(undefined, score);
  const a = links(set(sourceUrl));
  const b = links(set(sourceUrl + "changed"));
  const { revise, validate } = f.role("links", a, a);
  revise.mockReturnValueOnce(b);
  const accepted = await validate();
  expect(accepted.event.website).toBeUndefined();
  expect(score).toHaveBeenCalledTimes(2);
  expect(revise).toHaveBeenCalledTimes(2);
});

it.each([
  {
    name: "stops when a rejected price only changes availability",
    corrected: false,
  },
  {
    name: "accepts a corrected pass and base price alongside a rejected repeat",
    corrected: true,
  },
])("$name", async ({ corrected }) => {
  const score = rejectWhen(
    (key, batch) =>
      batch === 1 &&
      (key.endsWith("offer-1.sale-period") || key.endsWith(".coverage")),
  );
  const f = addFixture(score, "it");
  const combined = { label: "Combined Personal", amount: 675, currency: "EUR" };
  const changed = { ...combined, availability: "available" };
  const correctedPass = { ...combined, amount: 450 };
  const original = ticketReply(true);
  original.currentOrNextEdition.tickets.value.variants[1] = combined;
  const response = ticketReply(true);
  response.currentOrNextEdition.tickets.value.variants = corrected
    ? [fullPass, changed, correctedPass]
    : [fullPass, changed];
  if (corrected) {
    response.currentOrNextEdition.tickets.value.basePrice = basePrice(450);
  }
  const { revise, validate } = f.role("tickets", original, response);
  const tickets = await validate();
  expect(tickets?.currentOrNextEdition.tickets).toMatchObject({
    value: {
      basePrice: corrected ? basePrice(450) : null,
      variants: corrected ? [fullPass, correctedPass] : [fullPass],
    },
  });
  expect(score).toHaveBeenCalledTimes(corrected ? 2 : 1);
  expect(revise).toHaveBeenCalledOnce();
  expect(revise.mock.calls[0][0]).toMatchObject({
    currentDate: date,
    citedPassages: [{ id: "s1-e1" }],
  });
  if (!corrected) {
    expect(f.repairs.records.at(-1)).toMatchObject({ retained: true });
  }
});

it.each(["repeated genre", "changed score"] as const)(
  "keeps accepted classification terms after an unsuccessful repair: %s",
  async (kind) => {
    const changed = kind === "changed score";
    const score = rejectWhen((key, _batch, output) =>
      key.includes(
        output.includes('"rock"') ? ".eventType.add." : ".genres.add.",
      ),
    );
    const f = fixture(undefined, score);
    const terms = { eventType: "festival", topics: ["music"] };
    const answer = (genre: string) =>
      classificationReply(set({ ...terms, genres: [genre] }));
    const { revise, validate } = f.role(
      "classification",
      answer("metal"),
      answer(changed ? "rock" : "metal"),
    );
    const classification = await validate();
    expect(classification?.currentOrNextEdition?.classification).toMatchObject({
      value: [
        f.f.existingTerm("event_type", "festival").id,
        f.f.existingTerm("topic", "music").id,
      ],
    });
    expect(f.repairs.records[0].note).toContain("metal");
    expect(revise).toHaveBeenCalledTimes(changed ? 2 : 1);
    expect(score).toHaveBeenCalledTimes(changed ? 2 : 1);
  },
);

it("keeps the full pass and base price when the specialist omits an available day pass", async () => {
  const acceptedChecks = new Set([
    `${ticketsPath}.offer-0.admission`,
    `${ticketsPath}.coverage`,
  ]);
  const f = fixture(
    undefined,
    rejectWhen((key) => !acceptedChecks.has(key)),
  );
  const offerText = "Full pass €130 for all three days. Friday day pass €60.";
  f.corpus.evidence = [passage(offerText, ["tickets"])];
  const proposal = ticketReply(false);
  const { revise, validate } = f.role("tickets", proposal, proposal);

  const tickets = await validate();
  expect(tickets?.currentOrNextEdition.tickets).toEqual(
    ticketReply(false).currentOrNextEdition.tickets,
  );
  expect(revise).not.toHaveBeenCalled();
});

it("uses the ingestion deadline for a ticket check", async () => {
  let now = 0;
  const budget = createResearchBudget({ durationMs: 200 }, () => now);
  const score = vi.fn<DecisionScorer>(async (_state, _questions, options) => {
    expect(options.timeoutMs).toBe(200);
    now = 200;
    return { error: "OpenRouter decision request timed out" };
  });
  const f = fixture(undefined, score, budget);
  const { revise, validate } = f.role(
    "tickets",
    ticketReply(false),
    ticketReply(false),
  );

  await expect(validate()).rejects.toMatchObject({
    diagnostic: { code: "limit_reached", stage: "validation" },
  });
  expect(budget.snapshot().modelCalls).toBe(1);
  expect(revise).not.toHaveBeenCalled();
  expect(f.repairs.records).toEqual([]);
});

it("needs the OpenRouter key even when Tickets leaves its assignment empty", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "");
  const f = fixture(undefined, scoreDecisions);
  const missingKey = {
    diagnostic: {
      code: "model_failed",
      stage: "validation",
      message: expect.stringContaining("OPENROUTER_API_KEY"),
    },
  };
  const empty = f.role("tickets", { ...diagnostics, currentOrNextEdition: {} });
  await expect(empty.validate()).rejects.toMatchObject(missingKey);
  const { revise, validate } = f.role(
    "tickets",
    ticketReply(false),
    ticketReply(false),
  );
  await expect(validate()).rejects.toMatchObject(missingKey);
  expect(f.budget.snapshot().modelCalls).toBe(0);
  expect(revise).not.toHaveBeenCalled();
});
