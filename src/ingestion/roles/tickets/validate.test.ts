import { expect, it, vi } from "vitest";
import { proposalGroup } from "../../groups";
import { bindEvidence, type Source } from "../../evidence/contracts";
import { createResearchBudget } from "../../runtime/budget";
import {
  decisionModel,
  type scoreDecisions,
} from "../../runtime/openrouter-decisions";
import type { GroupValidationInput } from "../proposal-validation";
import { validateRoleSemantics } from "../semantic-validation";
import {
  ticketSetSchema,
  ticketsOutputSchema,
  type TicketsOutput,
} from "./contracts";
import {
  mergeApprovedTickets,
  retainedTicketChange,
  ticketsSemanticRules,
  validateTicketsReply,
} from "./validate";

const group = proposalGroup("currentOrNextEdition.fields.tickets")!;
const festival: GroupValidationInput["ctx"] = {
  corpus: { version: "fixture", sources: [], evidence: [] },
  currentDate: "2027-01-01",
  input: { mode: "add", homeScope: "festivals" },
  targets: null,
  savedEvent: undefined,
  terms: [],
};
const conference: GroupValidationInput["ctx"] = {
  ...festival,
  input: { ...festival.input, homeScope: "it" },
};
type Change = Extract<
  TicketsOutput["currentOrNextEdition"]["tickets"],
  { action: "set" }
>;
const ordinary = { label: "Full pass", amount: 130, currency: "EUR" };
const day = { label: "Day pass", amount: 60, currency: "EUR" };
const deposit = { label: "Deposit", amount: 30, currency: "EUR" };
const ordinaryBase = {
  kind: "exact",
  currency: "EUR",
  minAmount: 130,
  maxAmount: 130,
  coverage: "full_programme",
} as const;

function ticketChange(
  variants: Change["value"]["variants"],
  basePrice: Change["value"]["basePrice"] = null,
): Change {
  return {
    action: "set",
    finding: "verified" as const,
    reason: "The organizer lists these offers.",
    evidenceIds: ["s1-e1"],
    value: { variants, basePrice },
  };
}

it("checks all 100 allowed offers and the base price in one request", async () => {
  const variants = Array.from({ length: 100 }, (_, index) => ({
    ...ordinary,
    label: `Offer ${index + 1}`,
  }));
  const change = ticketChange(variants, ordinaryBase);
  const rejected = `${group.path}.offer-99.admission`;
  const score = vi.fn<typeof scoreDecisions>(async (_state, questions) => ({
    model: decisionModel,
    scores: Object.fromEntries(
      Object.keys(questions).map((key) => [key, key === rejected ? 0 : 1]),
    ),
  }));
  const budget = createResearchBudget();
  const failures = await validateRoleSemantics(
    "tickets",
    {
      groups: [group],
      ctx: festival,
      reply: {
        raw: {
          currentOrNextEdition: { tickets: change },
          unresolved: [],
        },
        schema: ticketsOutputSchema,
        instructions: "Select supported admission.",
        input: "{}",
      },
    },
    { budget, score },
    new AbortController().signal,
  );
  expect(score).toHaveBeenCalledOnce();
  expect(budget.snapshot().modelCalls).toBe(1);
  const questions = score.mock.calls[0][1];
  expect(Object.keys(questions)).toHaveLength(101);
  expect(questions[rejected]).toContain("value.variants[99]");
  expect(questions[`${group.path}.coverage`]).toContain("value.basePrice");
  expect(failures).toMatchObject([
    {
      ruleId: "offer-99.admission",
      rule: expect.stringContaining('offer 100 "Offer 100"'),
    },
  ]);
  const failed = new Set(
    failures.flatMap(({ ruleId }) => (ruleId ? [ruleId] : [])),
  );
  expect(retainedTicketChange(group, change, failed, festival)?.value).toEqual({
    variants: variants.slice(0, 99),
    basePrice: ordinaryBase,
  });
});

it("keeps the approved offer when the deposit and base fail", () => {
  expect(
    retainedTicketChange(
      group,
      ticketChange([ordinary, deposit], {
        ...ordinaryBase,
        minAmount: 30,
        maxAmount: 30,
      }),
      new Set(["offer-1.admission", "coverage"]),
      festival,
    )?.value,
  ).toEqual({ variants: [ordinary], basePrice: null });
});

it("keeps one approved mandatory package when a second package fails", () => {
  const full = { ...ordinary, label: "Full pass with accommodation" };
  const extra = { ...day, label: "Day pass with accommodation" };
  expect(
    retainedTicketChange(
      group,
      ticketChange([full, extra]),
      new Set(["offer-1.admission"]),
      festival,
    )?.value,
  ).toEqual({ variants: [full], basePrice: null });
});

it("keeps an independently supported festival base with an approved day offer", () => {
  expect(
    retainedTicketChange(
      group,
      ticketChange([day, deposit], ordinaryBase),
      new Set(["offer-1.admission"]),
      festival,
    )?.value,
  ).toEqual({ variants: [day], basePrice: ordinaryBase });
});

it("drops a conference base if its venue offer fails, even with another offer at that price", () => {
  const short = { ...day, amount: ordinary.amount };
  expect(
    retainedTicketChange(
      group,
      ticketChange([ordinary, short], ordinaryBase),
      new Set(["offer-0.admission"]),
      conference,
    )?.value,
  ).toEqual({ variants: [short], basePrice: null });
});

it("preserves a paid conference base when its venue offer survives", () => {
  expect(
    retainedTicketChange(
      group,
      ticketChange([ordinary, day], ordinaryBase),
      new Set(["offer-1.admission"]),
      conference,
    )?.value,
  ).toEqual({ variants: [ordinary], basePrice: ordinaryBase });
});

it("keeps free full-programme admission when its only variant fails", () => {
  const basePrice = { kind: "free", coverage: "full_programme" } as const;
  expect(
    retainedTicketChange(
      group,
      ticketChange([deposit], basePrice),
      new Set(["offer-0.admission"]),
      festival,
    )?.value,
  ).toEqual({ variants: [], basePrice });
});

it.each(["Buy at least 3 tickets.", "1\u202f200,50\nAt the door."])(
  "does not infer a replacement price from these terms after the priced offer fails: %s",
  (terms) => {
    const text = { label: "Group pass", terms };
    const change = ticketChange([text, deposit]);
    expect(
      retainedTicketChange(
        group,
        change,
        new Set(["offer-1.admission"]),
        festival,
      ),
    ).toBeUndefined();
    expect(ticketsSemanticRules(group, ticketChange([text]))).toMatchObject([
      { id: "offer-0.admission" },
      {
        id: "coverage",
        question: expect.stringContaining("literal numeric admission price"),
      },
    ]);
  },
);

it("does not keep a paid base alone or use a subset after an assignment failure", () => {
  const change = ticketChange([ordinary], ordinaryBase);
  for (const rule of ["offer-0.admission", "custom-instruction"]) {
    expect(
      retainedTicketChange(group, change, new Set([rule]), festival),
    ).toBeUndefined();
  }
});

it("keeps approved ticket fields and evidence while adding a corrected offer", () => {
  const retained = ticketChange([ordinary], ordinaryBase);
  retained.sourceIds = ["s1"];
  const revision = {
    ...ticketChange([{ ...ordinary, terms: "Different terms" }, day]),
    evidenceIds: ["s2-e1"],
    sourceIds: ["s2"],
  };
  const merged = mergeApprovedTickets(retained, revision, festival.corpus);
  expect(merged).toMatchObject({
    value: { variants: [ordinary, day], basePrice: ordinaryBase },
    evidenceIds: [...retained.evidenceIds, "s2-e1"],
    sourceIds: ["s1", "s2"],
  });
  expect(ticketsSemanticRules(group, merged, festival, retained)).toMatchObject(
    [{ id: "offer-1.admission" }],
  );
  const keep = {
    action: "keep",
    evidenceIds: [],
    finding: "unfinished",
    reason: "The rest of the offers are still disputed.",
  };
  expect(mergeApprovedTickets(retained, keep, festival.corpus)).toMatchObject({
    ...retained,
    finding: "unfinished",
    reason: expect.stringContaining("Kept the supported ticket details"),
  });
});

it("keeps a verified literal price with unknown currency after removing its failed peer", () => {
  const literal = {
    label: "Full admission and lift pass",
    terms: "Published price $620.70",
  };
  const change = ticketChange([
    literal,
    { label: "Unverified upgrade", terms: "Published price $60" },
  ]);
  expect(
    retainedTicketChange(
      group,
      change,
      new Set(["offer-1.admission"]),
      festival,
    )?.value,
  ).toEqual({
    basePrice: null,
    variants: [literal],
  });
});

it.each([true, false])(
  "normalizes an unqualified dollar price only with literal support (%s)",
  (cited) => {
    const source: Source = {
      id: "s1",
      attemptedUrl: "https://example.org/",
      finalUrl: "https://example.org/",
      retrievedAt: "2027-01-01",
      method: "http",
      status: "ok",
      processing: "complete",
      limitations: [],
    };
    const quote = cited
      ? "Festival ticket $620.70 per person."
      : "Festival ticket $600.00 per person.";
    const { evidence } = bindEvidence(
      "s1",
      quote,
      {
        evidence: [{ quote, topics: ["tickets"] }],
        limitations: [],
      },
      source.finalUrl,
    );
    const literal = {
      label: "Festival ticket",
      terms: "Published price $620.70 per person.",
    };
    const proposal = ticketChange([{ ...literal, amount: 620.7 }]);
    const reply = {
      schema: ticketsOutputSchema,
      raw: {
        currentOrNextEdition: { tickets: proposal },
        unresolved: [],
      },
    };
    const corpus = { version: "fixture" as const, evidence, sources: [source] };
    const result = validateTicketsReply({
      reply,
      groups: [group],
      ctx: {
        ...festival,
        corpus,
      },
    });
    if (cited) {
      expect(
        ticketSetSchema.parse(
          ticketsOutputSchema.parse(result.parsed.data).currentOrNextEdition
            .tickets,
        ).value.variants[0],
      ).toEqual(literal);
      expect(result.issues).toEqual([]);
      const approved = ticketChange([literal]);
      expect(
        mergeApprovedTickets(
          approved,
          { ...proposal, evidenceIds: [] },
          corpus,
        ),
      ).toEqual(approved);
    } else {
      expect(result.issues[0]?.rule).toContain(
        "Amount and currency must be supplied together",
      );
    }
  },
);
