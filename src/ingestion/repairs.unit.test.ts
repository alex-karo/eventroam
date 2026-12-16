import { expect, it, vi } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  approveRoleDecisions,
  fixtureChecks,
  fixtureTargets,
  set,
} from "@/test/ingestion";
import type { CatalogResearchInput } from "./contracts";
import { bindEvidence, type FrozenCorpus } from "./evidence/contracts";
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
import { createResearchBudget } from "./runtime/budget";
import { decisionModel, scoreDecisions } from "./runtime/openrouter-decisions";

const sourceUrl = "https://example.org/";
const date = "2026-11-01T00:00:00Z";
const websitePath = "event.fields.links.website";
const ticketsPath = "currentOrNextEdition.fields.tickets";
const ticketLink = "https://example.org/tickets";
const diagnostics = { checks: [], unresolved: [] };
const schemas = {
  classification: classificationReplySchema,
  general: generalOutputSchema,
  links: linksOutputSchema,
  tickets: ticketsOutputSchema,
} satisfies Partial<Record<GroupOwner, RoleProposal["schema"]>>;
type DecisionScorer = typeof scoreDecisions;

function conversation(owner: keyof typeof schemas, raw: unknown): RoleProposal {
  return {
    raw,
    schema: schemas[owner],
    instructions: "Use the supplied evidence for the assigned fields.",
    input: '{"assignment":"Test fields"}',
  };
}

function links(website?: unknown, tickets?: unknown) {
  return {
    event: { website, socials: {} },
    currentOrNextEdition: { tickets },
    ...diagnostics,
  };
}

function repairFixture(
  input: CatalogResearchInput,
  getContext: () => ResearchContext,
  score = approveRoleDecisions,
  budget = createResearchBudget(),
) {
  const targets = fixtureTargets(input.eventId);
  const body = "Example Fest, July 2027.";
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
    evidence: bindEvidence(
      "s1",
      body,
      {
        evidence: [{ quote: body, topics: ["identity", "dates"] }],
        limitations: [],
      },
      sourceUrl,
    ).evidence,
  };
  const signal = new AbortController().signal;
  const repairs = new ProposalRepairs({ budget, score });
  const context = () => {
    const { catalog, currentDate, terms } = getContext();
    return { corpus, currentDate, terms, savedEvent: catalog[0], input };
  };
  const targeted = () => {
    const base = context();
    return {
      ...base,
      targets,
      groups: assignedGroups(input.scope, targets),
      savedEditions: resolveSavedEditions(base.savedEvent, targets),
    };
  };
  const proposals = new Map<
    keyof typeof schemas,
    { reply: RoleProposal; answer?: ReturnType<typeof revision> }
  >();
  function fixed(owner: keyof typeof schemas, raw: unknown) {
    proposals.set(owner, { reply: conversation(owner, raw) });
  }
  function capture(
    owner: keyof typeof schemas,
    raw: unknown,
    output: unknown,
    supplementalEvidence?: RoleProposal["supplementalEvidence"],
  ) {
    const reply = { ...conversation(owner, raw), supplementalEvidence };
    const answer = revision(output);
    proposals.set(owner, { reply, answer });
    return answer;
  }
  async function complete(
    owner: keyof typeof schemas,
    validation: RoleValidation,
  ) {
    const proposal = proposals.get(owner);
    if (!proposal) {
      return;
    }
    if (!proposal.answer) {
      return (await validateFixedRoleReply(validation, proposal.reply, signal))
        .output;
    }
    const rounds = validation.validate(proposal.reply, signal);
    let step = await rounds.next();
    while (!step.done) {
      step = await rounds.next(await proposal.answer(step.value));
    }
    return step.value.output;
  }
  return {
    capture,
    fixed,
    raw: (owner: keyof typeof schemas) => proposals.get(owner)?.reply.raw,
    budget,
    corpus,
    repairs,
    targets,
    async general() {
      const current = context();
      const validation = repairs.forGeneral(current);
      const output = await complete("general", validation);
      return { targets: validation.targets, output };
    },
    async validate() {
      const current = targeted();
      const tickets = (await complete(
        "tickets",
        repairs.forSpecialist("tickets", current),
      )) as TicketsOutput | undefined;
      const classification = (await complete(
        "classification",
        repairs.forSpecialist("classification", current),
      )) as ClassificationReply | undefined;
      const linksReply = await complete(
        "links",
        repairs.forSpecialist("links", current),
      );
      return {
        tickets: tickets ?? null,
        classification: classification
          ? materializeClassificationReply(
              classification,
              current.savedEditions,
              current.terms,
            )
          : null,
        links: linksOutputSchema.parse(linksReply ?? links()),
      };
    },
  };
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
  let context = loadResearchContext(client, input, date);
  return {
    ...repairFixture(input, () => context, score, budget),
    event,
    f,
    loadContext() {
      context = loadResearchContext(client, input, date);
    },
  };
}

function generalFixture() {
  return repairFixture({ mode: "add", actor: "test" }, () => ({
    catalog: [],
    knownLinks: [],
    terms: [],
    currentDate: date,
  }));
}

function revision(output: unknown) {
  return vi
    .fn<(input: unknown) => Promise<unknown>>()
    .mockResolvedValue(output);
}

it.each([
  "repeat",
  "unknown evidence",
  "supported omission",
  "unrelated question",
] as const)("checks the Tickets return boundary: %s", async (kind) => {
  const f = fixture();
  const raw = {
    ...diagnostics,
    currentOrNextEdition: {
      tickets: set({ variants: [], basePrice: null }, "Empty offers", [
        kind === "unknown evidence" ? "missing" : "s1-e1",
      ]),
    },
  };
  const question = {
    field: kind === "unrelated question" ? "tickets" : ticketsPath,
    message: "No applicable price.",
  };
  const omitted = {
    ...diagnostics,
    currentOrNextEdition: {},
    checks:
      kind === "supported omission"
        ? [{ ...fixtureChecks([ticketsPath])[0], evidenceIds: ["s1-e1"] }]
        : [],
    unresolved: [question],
  };
  const revise = f.capture(
    "tickets",
    raw,
    kind === "repeat" || kind === "unknown evidence" ? raw : omitted,
  );
  const result = f.validate();
  if (kind === "supported omission") {
    expect((await result).tickets).toEqual({
      ...omitted,
      unresolved: [{ ...question, editionKey: "2027" }],
    });
    expect(f.repairs.records[0]).toMatchObject({
      path: ticketsPath,
      omissionReason: omitted.checks[0].explanation,
      evidence: [expect.objectContaining({ id: "s1-e1" })],
    });
  } else {
    const message = {
      repeat: "empty offer list",
      "unknown evidence": "unknown evidence",
      "unrelated question": "exact group",
    }[kind];
    expect((await result).tickets?.currentOrNextEdition).toEqual({});
    expect(f.repairs.records.at(-1)).toMatchObject({
      path: ticketsPath,
      failure: {
        field: ticketsPath,
        message: expect.stringContaining(message),
      },
      decision: { path: ticketsPath, decision: "reject" },
    });
    expect(revise.mock.calls[1][0]).toMatchObject({
      groups: [
        {
          path: ticketsPath,
          note: expect.stringContaining(message),
        },
      ],
    });
  }
  expect(revise).toHaveBeenCalledTimes(kind === "supported omission" ? 1 : 3);
});

it.each(["size", "dates", "target"] as const)(
  "only returns General validation errors with a fixed Edition: %s",
  async (kind) => {
    const f = generalFixture();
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
    const revise = f.capture("general", raw, fixed);
    if (kind === "size") {
      await expect(f.general()).resolves.toMatchObject({
        targets: { status: "continue", value: fixed },
        output: fixed,
      });
      expect(revise.mock.calls[0][0]).toMatchObject({
        groups: [{ path: "currentOrNextEdition.fields.sizeEstimate" }],
      });
    } else {
      await expect(f.general()).rejects.toThrow(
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
  "omits only valid uncited repeats of saved General facts: %s",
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
    f.loadContext();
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
    const expected = structuredClone(original);
    expected.previousEdition!.fields = {};
    const statusPath = "previousEdition.fields.scheduleStatus";
    if (kind === "repairable peer") {
      original.currentOrNextEdition!.fields.sizeEstimate = set(-1);
      expected.currentOrNextEdition!.fields.sizeEstimate = set(2000);
    }
    if (kind === "unknown citation") {
      expected.checks = expected.checks.filter(
        ({ check }) => check !== statusPath,
      );
    }
    const revise = f.capture("general", original, {
      ...expected,
      previousEdition: original.previousEdition,
    });
    if (kind === "changed date certainty") {
      await expect(f.general()).rejects.toThrow("General temporal target");
      expect(score).not.toHaveBeenCalled();
    } else {
      const validated =
        kind === "unknown citation"
          ? {
              ...expected,
              previousEdition: null,
              rejectedEditionKeys: [saved.editionKey],
            }
          : expected;
      await expect(f.general()).resolves.toMatchObject({
        targets: { status: "continue", value: validated },
      });
      expect(f.raw("general")).toEqual(expected);
      expect(score).toHaveBeenCalledTimes(kind === "repairable peer" ? 2 : 1);
      for (const [, questions] of score.mock.calls) {
        expect(Object.keys(questions)).not.toContain(
          "previousEdition.fields.dates.programme-dates",
        );
      }
    }
    if (kind === "unknown citation") {
      expect(f.repairs.records.at(-1)).toMatchObject({
        path: statusPath,
        decision: { decision: "reject" },
        failure: { message: expect.stringContaining("unknown evidence") },
      });
    }
    expect(revise).toHaveBeenCalledTimes(
      {
        unchanged: 0,
        "changed date certainty": 0,
        "repairable peer": 1,
        "unknown citation": 3,
      }[kind],
    );
  },
);

it.each([
  "valid",
  "unknown evidence",
  "unknown source",
  "outside scope",
] as const)(
  "checks Links revisions before merging the requested group: %s",
  async (kind) => {
    const f = fixture(kind === "outside scope" ? "current" : "full");
    const original = links(
      kind === "outside scope" ? undefined : set("bad-url"),
      set(kind === "outside scope" ? "bad-url" : ticketLink),
    );
    const repairedWebsite = set(sourceUrl, undefined, []);
    const fixed = links(repairedWebsite, 12);
    const revise = f.capture("links", original, fixed);
    if (kind === "unknown evidence" || kind === "unknown source") {
      const field = kind === "unknown evidence" ? "evidenceIds" : "sourceIds";
      revise.mockImplementationOnce(
        revision({
          ...fixed,
          checks: [
            { ...fixtureChecks([websitePath])[0], [field]: ["missing"] },
          ],
        }),
      );
    }
    if (kind === "outside scope") {
      revise.mockImplementationOnce(
        revision({
          ...links(set(sourceUrl, undefined, ["missing"]), set(ticketLink)),
          checks: [
            { ...fixtureChecks([websitePath])[0], sourceIds: ["missing"] },
          ],
          unresolved: [{ field: websitePath, message: "Check another site." }],
        }),
      );
    }
    if (kind === "valid" || kind === "unknown evidence") {
      await expect(f.validate()).resolves.toMatchObject({
        links: links(repairedWebsite, set(ticketLink)),
      });
      expect(revise.mock.calls[0][0]).toMatchObject({
        groups: [
          { path: websitePath, note: expect.stringContaining("event.website") },
        ],
      });
      if (kind === "unknown evidence") {
        expect(f.repairs.records[0].failure).toMatchObject({
          field: websitePath,
          message: expect.stringContaining("unknown evidence"),
        });
      }
    } else if (kind === "outside scope") {
      expect((await f.validate()).links).toEqual(
        links(undefined, set(ticketLink)),
      );
    } else {
      await expect(f.validate()).rejects.toThrow("unknown source");
      expect(f.raw("links")).toEqual(original);
      expect(f.repairs.records[0].failure?.message).toContain("unknown source");
    }
    expect(revise).toHaveBeenCalledTimes(kind === "unknown evidence" ? 2 : 1);
  },
);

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
  const revise = f.capture("general", raw, raw);

  await expect(f.general()).resolves.toMatchObject({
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
    f.loadContext();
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
    const revise = f.capture(
      "general",
      raw,
      kind === "repaired" ? corrected : raw,
    );

    await expect(f.general()).resolves.toMatchObject({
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
  f.loadContext();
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
  const revise = f.capture("general", raw, raw);

  const result = await f.general();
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
  const tickets = f.capture("tickets", invalidTickets, invalidTickets);
  const link = f.capture("links", links(set("bad-url")), links(set(sourceUrl)));
  const result = await f.validate();
  expect(result.tickets?.currentOrNextEdition).toEqual({});
  expect(result.links).toEqual(links(set(sourceUrl)));
  expect(tickets).toHaveBeenCalledTimes(3);
  expect(link).toHaveBeenCalledOnce();
  expect(f.repairs.records.at(-1)).toMatchObject({ path: websitePath });
  expect(f.repairs.records.at(-1)?.failure).toBeUndefined();
});

it.each(["omit", "excess", "invalid peer"] as const)(
  "batches Classification conflicts: %s",
  async (kind) => {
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
    f.loadContext();
    const previousPath = "previousEdition.fields.classification";
    const currentPath = "currentOrNextEdition.fields.classification";
    const answer = (classification: unknown) => ({
      previousEdition: { classification: set(classification) },
      currentOrNextEdition: { classification: set(classification) },
      ...diagnostics,
    });
    const raw = answer({ eventType: [festival.slug, gathering.slug] });
    const reason = "The previous type remains uncertain.";
    const fixed = {
      ...answer({ eventType: festival.slug }),
      previousEdition: {},
      unresolved: [{ field: previousPath, message: reason }],
    };
    const revise = f.capture(
      "classification",
      raw,
      kind === "invalid peer"
        ? {
            ...fixed,
            previousEdition: raw.previousEdition,
            checks: fixtureChecks([previousPath]),
          }
        : kind === "excess"
          ? raw
          : fixed,
    );
    const diagnostic = "classification.value.eventType:invalid_type";
    if (kind === "excess") {
      expect((await f.validate()).classification).toMatchObject({
        previousEdition: {},
        currentOrNextEdition: {},
      });
      expect(f.repairs.records.at(-2)).toMatchObject({
        failure: { field: previousPath, code: "invalid_plan" },
        decision: { path: previousPath, decision: "reject" },
      });
    } else if (kind === "invalid peer") {
      expect((await f.validate()).classification).toEqual({
        ...fixed,
        checks: [],
        unresolved: [],
        currentOrNextEdition: { classification: set([festival.id]) },
      });
      expect(revise.mock.calls[1][0]).toMatchObject({
        groups: [{ path: previousPath }],
      });
    } else {
      expect((await f.validate()).classification).toEqual({
        ...fixed,
        currentOrNextEdition: { classification: set([festival.id]) },
        unresolved: [{ ...fixed.unresolved[0], editionKey: "2026" }],
      });
      expect(f.repairs.records[0].omissionReason).toBe(reason);
    }
    expect(revise).toHaveBeenCalledTimes(kind === "omit" ? 1 : 3);
    expect(revise.mock.calls[0][0]).toMatchObject({
      groups: [previousPath, currentPath].map((path) => ({
        path,
        note: expect.stringContaining(diagnostic),
      })),
    });
  },
);

it.each(["term", "reuse Edition"] as const)(
  "returns an unknown Classification %s with correction instructions",
  async (kind) => {
    const f = fixture();
    const term = f.f.existingTerm("event_type", "festival");
    const path = "currentOrNextEdition.fields.classification";
    const unknown = kind === "term" ? term.slug : "2090";
    const fixed = {
      previousEdition: null,
      currentOrNextEdition: { classification: set({ eventType: term.slug }) },
      ...diagnostics,
    };
    const classification =
      kind === "term"
        ? set({ genres: [unknown] })
        : {
            ...set({ eventType: term.slug }),
            reuseFrom: { editionKey: unknown, reason: "Same format." },
          };
    const revise = f.capture(
      "classification",
      { ...fixed, currentOrNextEdition: { classification } },
      fixed,
    );

    expect((await f.validate()).classification).toEqual({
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
    expect(f.repairs.records[0].note).toContain("omit the group with a reason");
  },
);

it.each(["uncited removal", "unknown slug", "unknown evidence"] as const)(
  "checks %s in a Classification group returned by its validator",
  async (kind) => {
    const f = fixture();
    const path = "currentOrNextEdition.fields.classification";
    const edition = f.f.edition(f.event, {
      editionKey: "2027",
      editionYear: 2027,
    });
    const term = f.f.existingTerm("event_type", "festival");
    const genre = f.f.term();
    f.f.assignTerm(edition, term);
    f.f.assignTerm(edition, genre);
    f.loadContext();
    const original = {
      previousEdition: null,
      currentOrNextEdition: {
        classification: set({ genres: ["initial-unknown-genre"] }),
      },
      ...diagnostics,
    };
    const genres = kind === "unknown slug" ? ["unknown-term"] : [];
    const evidenceIds = kind === "unknown evidence" ? ["missing"] : [];
    const change = set({ genres }, undefined, evidenceIds);
    const revised = {
      ...original,
      currentOrNextEdition: { classification: change },
    };
    const revise = f.capture("classification", original, revised);

    if (kind === "unknown evidence") {
      revise.mockImplementationOnce(revision(revised));
      revise.mockImplementation(
        revision({
          ...revised,
          currentOrNextEdition: {
            classification: set({ genres }, undefined, []),
          },
        }),
      );
    }

    if (kind === "uncited removal" || kind === "unknown evidence") {
      expect((await f.validate()).classification).toEqual({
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
        expect(f.raw("classification")).toEqual(revised);
      }
    } else {
      expect((await f.validate()).classification).toMatchObject({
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

it.each(["valid", "past end date"] as const)(
  "returns an invalid assigned schedule pair for correction: %s",
  async (kind) => {
    const f = generalFixture();
    const raw = structuredClone(f.targets);
    raw.currentOrNextEdition!.fields.scheduleStatus = set("scheduled");
    delete raw.currentOrNextEdition!.fields.dates;
    const corrected = structuredClone(f.targets);
    corrected.currentOrNextEdition!.fields.scheduleStatus = set("scheduled");
    if (kind === "past end date") {
      corrected.currentOrNextEdition!.fields.dates = set({
        startsOn: "bad-date",
        endsOn: "2026-10-25",
        state: "confirmed",
      });
    }
    const revise = f.capture("general", raw, corrected);
    const result = f.general();
    if (kind === "valid") {
      await expect(result).resolves.toMatchObject({
        targets: { status: "continue" },
        output: corrected,
      });
    } else {
      await expect(result).rejects.toThrow("Current or next Edition has ended");
    }
    expect(revise).toHaveBeenCalledOnce();
    expect(f.repairs.records.map(({ path }) => path).sort()).toEqual(
      [
        "currentOrNextEdition.fields.dates",
        "currentOrNextEdition.fields.scheduleStatus",
      ].sort(),
    );
  },
);

it("excludes a new Edition after three failed rounds for dates and schedule status", async () => {
  const f = generalFixture();
  const raw = structuredClone(f.targets);
  raw.currentOrNextEdition!.fields.scheduleStatus = set("scheduled");
  const invalid = structuredClone(raw);
  delete raw.currentOrNextEdition!.fields.dates;
  invalid.currentOrNextEdition!.fields.dates = {
    action: "clear",
    reason: "Dates withdrawn",
    evidenceIds: ["s1-e1"],
  };
  const revise = f.capture("general", raw, invalid);
  const { targets } = await f.general();
  expect(revise).toHaveBeenCalledTimes(3);
  expect(targets).toMatchObject({
    status: "continue",
    value: {
      currentOrNextEdition: null,
      rejectedEditionKeys: [raw.currentOrNextEdition!.editionKey],
    },
  });
});

function ticketReply(includeDeposit: boolean) {
  const full = { label: "Full pass", amount: 130, currency: "EUR" };
  const deposit = { label: "Deposit", amount: 30, currency: "EUR" };
  return {
    ...diagnostics,
    currentOrNextEdition: {
      tickets: set({
        variants: includeDeposit ? [full, deposit] : [full],
        basePrice: {
          kind: "exact",
          currency: "EUR",
          minAmount: includeDeposit ? 30 : 130,
          maxAmount: includeDeposit ? 30 : 130,
          coverage: "full_programme",
        },
      }),
    },
  };
}

it.each(["omitted", "unchanged", "no evidence"] as const)(
  "checks edition classification without term changes: %s",
  async (kind) => {
    const path = "currentOrNextEdition.fields.classification";
    const score = vi.fn<DecisionScorer>(async (_state, questions) => ({
      model: decisionModel,
      scores: Object.fromEntries(
        Object.keys(questions).map((question) => [
          question,
          question === `${path}.edition-terms-omission` ? 0 : semanticMinimum,
        ]),
      ),
    }));
    const f = fixture(undefined, score);
    const term = f.f.existingTerm("event_type", "festival");
    if (kind !== "no evidence") {
      f.corpus.evidence[0].topics.push("classification");
    }
    const base = { ...diagnostics, previousEdition: null };
    const revise = f.capture(
      "classification",
      {
        ...base,
        currentOrNextEdition:
          kind === "unchanged"
            ? { classification: set({ eventType: null, format: null }) }
            : {},
      },
      {
        ...base,
        currentOrNextEdition: { classification: set({ eventType: term.slug }) },
      },
    );

    const { classification } = await f.validate();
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
        classification?.currentOrNextEdition?.classification?.value,
      ).toEqual([term.id]);
      expect(revise).toHaveBeenCalledOnce();
      expect(score).toHaveBeenCalledTimes(2);
      expect(f.repairs.records[0]).toMatchObject({
        path,
        trigger: "validation",
        note: expect.stringMatching(
          /edition-terms-omission:.*eventType.*s1-e1/,
        ),
      });
    }
  },
);

it("keeps an approved festival type when a supported programme topic is missing", async () => {
  const path = "currentOrNextEdition.fields.classification";
  const topicRule = `${path}.edition-topic-omission`;
  const score = vi.fn<DecisionScorer>(async (_state, questions) => ({
    model: decisionModel,
    scores: Object.fromEntries(
      Object.keys(questions).map((question) => [
        question,
        question === topicRule ? 0 : semanticMinimum,
      ]),
    ),
  }));
  const f = fixture(undefined, score);
  const term = f.f.existingTerm("event_type", "festival");
  f.corpus.evidence[0].topics.push("classification");
  const answer = {
    ...diagnostics,
    previousEdition: null,
    currentOrNextEdition: { classification: set({ eventType: term.slug }) },
  };
  f.capture("classification", answer, answer);

  const { classification } = await f.validate();

  expect(score).toHaveBeenCalledOnce();
  expect(score.mock.calls[0][1]).toHaveProperty([topicRule]);
  expect(classification?.currentOrNextEdition?.classification?.value).toEqual([
    term.id,
  ]);
  expect(f.repairs.records[0]).toMatchObject({ path, retained: true });
});

it.each(["repaired", "exhausted", "fixed"] as const)(
  "handles two failed ticket rules in one group: %s",
  async (kind) => {
    const bad = ticketReply(true);
    const good = ticketReply(false);
    let checks = 0;
    const score = vi.fn<DecisionScorer>(async (_state, questions) => {
      checks++;
      return {
        model: decisionModel,
        scores: Object.fromEntries(
          Object.keys(questions).map((question) => [
            question,
            (question.endsWith(".admission") ||
              question.endsWith(".coverage")) &&
            (kind !== "repaired" || checks === 1)
              ? 0
              : semanticMinimum,
          ]),
        ),
      };
    });
    const f = fixture(undefined, score);
    const revise =
      kind === "fixed"
        ? undefined
        : f.capture("tickets", bad, kind === "repaired" ? good : bad);
    if (!revise) {
      f.fixed("tickets", bad);
    }

    const { tickets: accepted } = await f.validate();
    expect(accepted?.currentOrNextEdition.tickets).toEqual(
      kind === "repaired" ? good.currentOrNextEdition.tickets : undefined,
    );
    const calls = kind === "repaired" ? 2 : 1;
    expect(score).toHaveBeenCalledTimes(calls);
    expect(f.budget.snapshot().modelCalls).toBe(calls);
    if (revise) {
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

it.each([
  "fixed",
  "repeat",
  "reordered",
  "omitted peer",
  "base only",
  "new evidence",
] as const)(
  "keeps the approved pass when the deposit fails: %s",
  async (kind) => {
    let scored = false;
    const score = vi.fn<DecisionScorer>(async (_state, questions) => ({
      model: decisionModel,
      scores: Object.fromEntries(
        Object.keys(questions).map((key) => [
          key,
          (key.endsWith("offer-1.admission") || key.endsWith(".coverage")) &&
          (kind !== "base only" || !scored)
            ? 0
            : 1,
        ]),
      ),
    }));
    const f = fixture(undefined, score);
    const original = ticketReply(true);
    const revisionReply = ticketReply(true);
    const revised = revisionReply.currentOrNextEdition.tickets;
    revised.reason = "The seller lists the same prices.";
    if (kind === "reordered") {
      revised.value.variants.reverse();
    }
    if (kind === "omitted peer") {
      revised.value.variants.shift();
    }
    if (kind === "base only") {
      revised.value.variants = [];
      revised.value.basePrice =
        ticketReply(false).currentOrNextEdition.tickets.value.basePrice;
    }
    if (kind === "new evidence") {
      const quote = "Full pass €100. Deposit for an existing pass €10.";
      const [passage] = bindEvidence(
        "s1",
        quote,
        { evidence: [{ quote, topics: ["tickets"] }], limitations: [] },
        sourceUrl,
      ).evidence;
      const found = { ...passage, id: "s1-tickets-0" };
      f.corpus.evidence.push(found);
      revised.evidenceIds = [found.id];
      f.capture("tickets", original, revisionReply, [found]);
    } else if (kind === "fixed") {
      f.fixed("tickets", original);
    } else if (kind === "base only") {
      const revise = f.capture("tickets", original, ticketReply(false));
      revise.mockImplementationOnce(async (input) => {
        scored = true;
        expect(input).toMatchObject({
          groups: [
            {
              approved: {
                value: {
                  variants: [
                    original.currentOrNextEdition.tickets.value.variants[0],
                  ],
                  basePrice: null,
                },
              },
            },
          ],
        });
        return revisionReply;
      });
    } else {
      f.capture("tickets", original, revisionReply);
    }
    const { tickets } = await f.validate();
    expect(tickets?.currentOrNextEdition.tickets?.value).toEqual({
      variants: [original.currentOrNextEdition.tickets.value.variants[0]],
      basePrice:
        kind === "base only"
          ? ticketReply(false).currentOrNextEdition.tickets.value.basePrice
          : null,
    });
    expect(f.repairs.records[0].note).toContain("Deposit");
    expect(f.repairs.records.at(-1)?.decision?.decision).not.toBe("reject");
    expect(score).toHaveBeenCalledTimes(
      kind === "new evidence" || kind === "base only" ? 2 : 1,
    );
    if (kind === "base only") {
      expect(Object.keys(score.mock.calls[1][1])).toEqual([
        `${ticketsPath}.coverage`,
      ]);
    }
    for (const [state] of score.mock.calls) {
      if (kind === "new evidence") {
        expect(JSON.parse(state.supplementalEvidence)).toMatchObject([
          {
            id: "s1-tickets-0",
            quote: "Full pass €100. Deposit for an existing pass €10.",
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
  const score = vi.fn<DecisionScorer>(async (_state, questions) => ({
    model: decisionModel,
    scores: Object.fromEntries(
      Object.keys(questions).map((key) => [
        key,
        key.startsWith(`${websitePath}.`) ? 0 : 1,
      ]),
    ),
  }));
  const f = fixture(undefined, score);
  const a = links(set(sourceUrl));
  const b = links(set(sourceUrl + "changed"));
  const revise = f.capture("links", a, a);
  revise.mockImplementationOnce(revision(b));
  const { links: accepted } = await f.validate();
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
  const score = vi.fn<DecisionScorer>(async (_state, questions) => ({
    model: decisionModel,
    scores: Object.fromEntries(Object.keys(questions).map((key) => [key, 1])),
  }));
  score.mockImplementationOnce(async (_state, questions) => ({
    model: decisionModel,
    scores: Object.fromEntries(
      Object.keys(questions).map((key) => [
        key,
        key.endsWith("offer-1.sale-period") || key.endsWith(".coverage")
          ? 0
          : 1,
      ]),
    ),
  }));
  const f = repairFixture(
    { mode: "add", actor: "test", homeScope: "it" },
    () => ({
      catalog: [],
      knownLinks: [],
      terms: [],
      currentDate: date,
    }),
    score,
  );
  const original = ticketReply(true);
  original.currentOrNextEdition.tickets.value.variants[1] = {
    label: "Combined Personal",
    amount: 675,
    currency: "EUR",
  };
  const response = structuredClone(original);
  const ticketBlock = response.currentOrNextEdition.tickets.value;
  const offers = ticketBlock.variants;
  offers[1] = {
    ...offers[1],
    availability: "available",
  } as (typeof offers)[number];
  const correctedPass = {
    label: "Combined Personal",
    amount: 450,
    currency: "EUR",
  };
  if (corrected) {
    offers.push(correctedPass);
    ticketBlock.basePrice = {
      ...ticketBlock.basePrice,
      minAmount: 450,
      maxAmount: 450,
    };
  }
  const revise = f.capture("tickets", original, response);

  const { tickets } = await f.validate();
  expect(tickets?.currentOrNextEdition.tickets?.value).toEqual({
    basePrice: corrected ? ticketBlock.basePrice : null,
    variants: corrected ? [offers[0], correctedPass] : [offers[0]],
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
    const score = vi.fn<DecisionScorer>(async (state, questions) => ({
      model: decisionModel,
      scores: Object.fromEntries(
        Object.keys(questions).map((key) => [
          key,
          key.includes(
            state.output.includes('"rock"')
              ? ".eventType.add."
              : ".genres.add.",
          )
            ? 0
            : 1,
        ]),
      ),
    }));
    const f = fixture(undefined, score);
    const terms = { eventType: "festival", topics: ["music"] };
    const answer = (genre: string) => ({
      ...diagnostics,
      previousEdition: null,
      currentOrNextEdition: {
        classification: set({ ...terms, genres: [genre] }),
      },
    });
    const revise = f.capture(
      "classification",
      answer("metal"),
      answer(changed ? "rock" : "metal"),
    );
    const { classification } = await f.validate();
    expect(classification?.currentOrNextEdition?.classification?.value).toEqual(
      [
        f.f.existingTerm("event_type", "festival").id,
        f.f.existingTerm("topic", "music").id,
      ],
    );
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
  const f = fixture(undefined, async (_state, questions) => ({
    model: decisionModel,
    scores: Object.fromEntries(
      Object.keys(questions).map((key) => [
        key,
        acceptedChecks.has(key) ? 1 : 0,
      ]),
    ),
  }));
  const offerText = "Full pass €130 for all three days. Friday day pass €60.";
  f.corpus.evidence = bindEvidence(
    "s1",
    offerText,
    { evidence: [{ quote: offerText, topics: ["tickets"] }], limitations: [] },
    sourceUrl,
  ).evidence;
  const proposal = ticketReply(false);
  const revise = f.capture("tickets", proposal, proposal);

  const { tickets } = await f.validate();
  expect(tickets?.currentOrNextEdition.tickets?.value).toEqual({
    variants: [{ label: "Full pass", amount: 130, currency: "EUR" }],
    basePrice: {
      kind: "exact",
      currency: "EUR",
      minAmount: 130,
      maxAmount: 130,
      coverage: "full_programme",
    },
  });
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
  const revise = f.capture("tickets", ticketReply(false), ticketReply(false));

  await expect(f.validate()).rejects.toMatchObject({
    diagnostic: { code: "limit_reached", stage: "validation" },
  });
  expect(budget.snapshot().modelCalls).toBe(1);
  expect(revise).not.toHaveBeenCalled();
  expect(f.repairs.records).toEqual([]);
});

it("needs the OpenRouter key even when Tickets leaves its assignment empty", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "");
  const f = fixture(undefined, scoreDecisions);
  f.fixed("tickets", { ...diagnostics, currentOrNextEdition: {} });
  await expect(f.validate()).rejects.toMatchObject({
    diagnostic: {
      code: "model_failed",
      stage: "validation",
      message: expect.stringContaining("OPENROUTER_API_KEY"),
    },
  });

  const revise = f.capture("tickets", ticketReply(false), ticketReply(false));
  await expect(f.validate()).rejects.toMatchObject({
    diagnostic: {
      code: "model_failed",
      stage: "validation",
      message: expect.stringContaining("OPENROUTER_API_KEY"),
    },
  });
  expect(f.budget.snapshot().modelCalls).toBe(0);
  expect(revise).not.toHaveBeenCalled();
});
