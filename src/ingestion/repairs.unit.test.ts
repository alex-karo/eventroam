import { expect, it, vi } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import {
  approveRoleDecisions,
  fixtureChecks,
  fixtureTargets,
  fixtureUrl as sourceUrl,
  clear,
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
const diagnostics = { checks: [], unresolved: [] };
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
  const proposals = new Map<
    keyof typeof schemas,
    {
      reply: RoleProposal;
      answer?: ReturnType<typeof revision>;
    }
  >();
  function capture(
    owner: keyof typeof schemas,
    raw: unknown,
    output?: unknown,
    supplementalEvidence?: RoleProposal["supplementalEvidence"],
  ) {
    const reply = {
      raw,
      schema: schemas[owner],
      instructions: "Use the supplied evidence for the assigned fields.",
      input: '{"assignment":"Test fields"}',
      supplementalEvidence,
    };
    const answer = revision(output);
    proposals.set(owner, {
      reply,
      answer: output === undefined ? undefined : answer,
    });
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
    const { reply, answer } = proposal;
    if (!answer) {
      return (await validateFixedRoleReply(validation, reply, signal)).output;
    }
    const rounds = validation.validate(reply, signal);
    let step = await rounds.next();
    while (!step.done) {
      step = await rounds.next(answer(step.value));
    }
    return step.value.output;
  }
  return {
    capture,
    raw: (owner: keyof typeof schemas) => proposals.get(owner)?.reply.raw,
    budget,
    corpus,
    repairs,
    targets,
    async general() {
      const current = context();
      const validation = generalValidation(repairs, current);
      const output = await complete("general", validation);
      return { targets: validation.targets, output };
    },
    async validate() {
      const base = context();
      const current = {
        ...base,
        targets,
        groups: assignedGroups(input.scope, targets),
        savedEditions: resolveSavedEditions(base.savedEvent, targets),
      };
      const run = (owner: "tickets" | "classification" | "links") =>
        complete(owner, specialistValidation(repairs, owner, current));
      const tickets = (await run("tickets")) as TicketsOutput | undefined;
      const classification = (await run("classification")) as
        ClassificationReply | undefined;
      const linksReply = await run("links");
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

function revision(output: unknown) {
  return vi.fn<(input: unknown) => unknown>().mockReturnValue(output);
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
    const revise = f.capture("general", original, corrected);
    if (kind === "changed date certainty") {
      await expect(f.general()).rejects.toThrow("General temporal target");
      expect(score).not.toHaveBeenCalled();
      expect(revise).not.toHaveBeenCalled();
      return;
    }
    const { targets, output } = await f.general();
    expect(targets).toMatchObject({
      status: "continue",
      value: {
        currentOrNextEdition: corrected.currentOrNextEdition,
        ...(unknown
          ? { previousEdition: null, rejectedEditionKeys: [saved.editionKey] }
          : { previousEdition: { editionKey: saved.editionKey } }),
      },
    });
    expect(output).toHaveProperty("previousEdition.fields", {});
    expect(score).toHaveBeenCalledTimes(peer ? 2 : 1);
    for (const [, questions] of score.mock.calls) {
      expect(Object.keys(questions)).not.toContain(
        "previousEdition.fields.dates.programme-dates",
      );
    }
    expect(revise).toHaveBeenCalledTimes(unknown ? 3 : peer ? 1 : 0);
    if (unknown) {
      const statusPath = "previousEdition.fields.scheduleStatus";
      expect(output).toHaveProperty(
        "checks",
        corrected.checks.filter(({ check }) => check !== statusPath),
      );
      expect(f.repairs.records.at(-1)).toMatchObject({
        path: statusPath,
        decision: { decision: "reject" },
        failure: { message: expect.stringContaining("unknown evidence") },
      });
    }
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
    if (kind !== "valid") {
      const field = kind === "unknown evidence" ? "evidenceIds" : "sourceIds";
      const other =
        kind === "outside scope"
          ? {
              ...links(set(sourceUrl, undefined, ["missing"]), set(ticketLink)),
              unresolved: [
                { field: websitePath, message: "Check another site." },
              ],
            }
          : fixed;
      revise.mockReturnValueOnce({
        ...other,
        checks: [{ ...fixtureChecks([websitePath])[0], [field]: ["missing"] }],
      });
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
    const previousPath = "previousEdition.fields.classification";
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
    const { classification } = await f.validate();
    expect(classification).toEqual({
      ...diagnostics,
      previousEdition: {},
      currentOrNextEdition:
        kind === "excess" ? {} : { classification: set([festival.id]) },
      unresolved:
        kind === "omit" ? [{ ...fixed.unresolved[0], editionKey: "2026" }] : [],
    });
    if (kind === "excess") {
      expect(f.repairs.records.at(-2)).toMatchObject({
        failure: { field: previousPath, code: "invalid_plan" },
        decision: { path: previousPath, decision: "reject" },
      });
    } else if (kind === "invalid peer") {
      expect(revise.mock.calls[1][0]).toMatchObject({
        groups: [{ path: previousPath }],
      });
    } else {
      expect(f.repairs.records[0].omissionReason).toBe(reason);
    }
    const diagnostic = "classification.value.eventType:invalid_type";
    expect(revise).toHaveBeenCalledTimes(kind === "omit" ? 1 : 3);
    expect(revise.mock.calls[0][0]).toMatchObject({
      groups: [previousPath, classificationPath].map((path) => ({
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
    const revise = f.capture(
      "classification",
      classificationReply(classification),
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
    const revise = f.capture("classification", original, revised);
    if (kind === "unknown evidence") {
      revise.mockReturnValueOnce(
        classificationReply(set({ genres }, undefined, ["missing"])),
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
    const revise = f.capture("general", raw, corrected);
    const result = f.general();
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
    const score = rejectWhen((key) => key === `${path}.edition-terms-omission`);
    const f = fixture(undefined, score);
    const term = f.f.existingTerm("event_type", "festival");
    if (kind !== "no evidence") {
      f.corpus.evidence[0].topics.push("classification");
    }
    const revise = f.capture(
      "classification",
      classificationReply(
        kind === "unchanged"
          ? set({ eventType: null, format: null })
          : undefined,
      ),
      classificationReply(set({ eventType: term.slug })),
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
  const path = classificationPath;
  const topicRule = `${path}.edition-topic-omission`;
  const score = rejectWhen((key) => key === topicRule);
  const f = fixture(undefined, score);
  const term = f.f.existingTerm("event_type", "festival");
  f.corpus.evidence[0].topics.push("classification");
  const answer = classificationReply(set({ eventType: term.slug }));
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
    const score = rejectWhen(
      (key, batch) =>
        batch === 1 &&
        (key.endsWith(".admission") || key.endsWith(".coverage")),
    );
    const f = fixture(undefined, score);
    const revise = f.capture(
      "tickets",
      bad,
      { fixed: undefined, repaired: good, exhausted: bad }[kind],
    );
    const { tickets: accepted } = await f.validate();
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
    if (kind === "omitted peer") {
      revised.value.variants.shift();
    }
    if (kind === "base only") {
      revised.value = { variants: [], basePrice: passPrice };
    }
    const quote = "Full pass €130. Deposit for an existing pass €30.";
    const found = { ...passage(quote, ["tickets"]), id: "s1-tickets-0" };
    if (kind === "new evidence") {
      revised.evidenceIds = [found.id];
    }
    const revise = f.capture(
      "tickets",
      original,
      kind === "fixed" ? undefined : revisionReply,
      kind === "new evidence" ? [found] : undefined,
    );
    const { tickets } = await f.validate();
    expect(tickets?.currentOrNextEdition.tickets?.value).toEqual({
      variants: [fullPass],
      basePrice: kind === "base only" ? passPrice : null,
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
  const revise = f.capture("links", a, a);
  revise.mockReturnValueOnce(b);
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
  const revise = f.capture("tickets", original, response);
  const { tickets } = await f.validate();
  expect(tickets?.currentOrNextEdition.tickets?.value).toEqual({
    basePrice: corrected ? basePrice(450) : null,
    variants: corrected ? [fullPass, correctedPass] : [fullPass],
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
  const f = fixture(
    undefined,
    rejectWhen((key) => !acceptedChecks.has(key)),
  );
  const offerText = "Full pass €130 for all three days. Friday day pass €60.";
  f.corpus.evidence = [passage(offerText, ["tickets"])];
  const proposal = ticketReply(false);
  const revise = f.capture("tickets", proposal, proposal);

  const { tickets } = await f.validate();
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
  const missingKey = {
    diagnostic: {
      code: "model_failed",
      stage: "validation",
      message: expect.stringContaining("OPENROUTER_API_KEY"),
    },
  };
  f.capture("tickets", { ...diagnostics, currentOrNextEdition: {} });
  await expect(f.validate()).rejects.toMatchObject(missingKey);
  const revise = f.capture("tickets", ticketReply(false), ticketReply(false));
  await expect(f.validate()).rejects.toMatchObject(missingKey);
  expect(f.budget.snapshot().modelCalls).toBe(0);
  expect(revise).not.toHaveBeenCalled();
});
