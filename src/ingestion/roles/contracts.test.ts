import { expect, it } from "vitest";
import { editionLanguages } from "@/catalog/domain/edition-values";
import { set } from "@/test/ingestion";
import { collectionOutputSchema } from "./research/contracts";
import { generalOutputSchema } from "./general/contracts";
import { ticketBlockSchema } from "./tickets/contracts";

const collected = { check: "identity", blocker: null, sourceIds: ["s1"] };
const blocked = {
  check: "currentOrNextEdition.fields.tickets",
  sourceIds: ["s2"],
  blocker: "The ticket page is blocked.",
};

it("retains acquisition blockers and distinct owner questions without semantic findings", () => {
  const output = {
    checks: [collected, blocked],
    unresolved: [{ message: "Which official domain is correct?" }],
  };
  expect(collectionOutputSchema.parse(output)).toEqual(output);
  const withoutCause = {
    check: blocked.check,
    sourceIds: blocked.sourceIds,
    blocker: "   ",
  };
  expect(
    collectionOutputSchema.safeParse({ checks: [withoutCause], unresolved: [] })
      .success,
  ).toBe(false);
  expect(
    collectionOutputSchema.safeParse({
      checks: [
        {
          ...blocked,
          blocker: "x".repeat(301),
        },
      ],
      unresolved: [],
    }).success,
  ).toBe(true);
});

it.each([
  { checks: [collected], unresolved: [], completionReason: "Done" },
  { checks: [{ ...collected, evidenceIds: [] }], unresolved: [] },
  { checks: [{ ...collected, finding: "verified" }], unresolved: [] },
  {
    checks: [
      {
        ...collected,
        blocker: { explanation: "The ticket page is blocked." },
      },
    ],
    unresolved: [],
  },
  {
    checks: [{ ...collected, explanation: "Already covered by the source." }],
    unresolved: [],
  },
  {
    checks: [collected],
    unresolved: [{ message: "Which domain?", editionKey: "2027" }],
  },
  {
    checks: [collected],
    unresolved: [{ message: "Which domain?", field: "website" }],
  },
])("rejects removed Research fields: %j", (output) => {
  expect(collectionOutputSchema.safeParse(output).success).toBe(false);
});

it("excludes duplicate decisions from General", () => {
  const duplicate = {
    decision: "duplicate",
    eventId: "existing",
    observedEventName: "Festival",
    reason: "Official identity matches",
    evidenceIds: ["s1-e1"],
  };
  expect(generalOutputSchema.safeParse(duplicate).success).toBe(false);
  expect(
    generalOutputSchema.safeParse({
      decision: "uncertain",
      reason: "Source identity is unclear",
      unresolved: [],
    }).success,
  ).toBe(true);
});

it("allows an unsupported past candidate to stay null without losing the supported next target", () => {
  const next = {
    editionKey: "2027",
    reason: "The official page announces the next festival.",
    evidenceIds: ["s1-e1"],
    fields: {},
  };
  const output = {
    decision: "targets",
    eventId: "existing",
    observedEventName: "Festival",
    reason: "The official identity matches.",
    evidenceIds: ["s1-e1"],
    previousEdition: null,
    currentOrNextEdition: next,
    checks: [
      {
        check: "previousCompletedEdition",
        finding: "unfinished",
        explanation:
          "The saved dates do not prove that the festival took place.",
        evidenceIds: [],
        sourceIds: [],
      },
    ],
    unresolved: [],
  };
  expect(generalOutputSchema.parse(output)).toEqual(output);
  expect(
    generalOutputSchema.safeParse({
      ...output,
      previousEdition: { ...next, editionKey: "saved-2026", evidenceIds: [] },
    }).success,
  ).toBe(false);
});

it("accepts free full-programme admission without invented ticket offers", () => {
  expect(
    ticketBlockSchema.parse({
      variants: [],
      basePrice: { kind: "free", coverage: "full_programme" },
    }),
  ).toEqual({
    variants: [],
    basePrice: { kind: "free", coverage: "full_programme" },
  });
});

it.each([
  null,
  {
    kind: "exact",
    currency: "EUR",
    minAmount: 0,
    maxAmount: 0,
    coverage: "full_programme",
  },
  {
    kind: "from",
    currency: "EUR",
    minAmount: 100,
    maxAmount: 100,
    coverage: "full_programme",
  },
])(
  "rejects empty ticket offers without an explicit free base price: %j",
  (basePrice) => {
    expect(
      ticketBlockSchema.safeParse({ variants: [], basePrice }).success,
    ).toBe(false);
  },
);

import { expectTypeOf } from "vitest";
import { z } from "zod";
import { generalFieldsSchema } from "./general/contracts";
import { ticketsOutputSchema } from "./tickets/contracts";
import { editionKeySchema } from "../research/contracts";
import { modelOutputSchema } from "../runtime/model-output";
it("exposes key syntax to the model and retains strict local validation", () => {
  const wire = modelOutputSchema(z.strictObject({ key: editionKeySchema }));
  expect(JSON.stringify(wire)).toContain("1-63 lowercase ASCII");
  expect(editionKeySchema.safeParse("edition:2027").success).toBe(false);
  expect(editionKeySchema.parse("2027-weekend-2")).toBe("2027-weekend-2");
});
it("accepts only canonical two-letter talk languages in General replies", () => {
  const parse = (languages: string[]) =>
    generalFieldsSchema.safeParse({ languages: set(languages) });
  expect(parse(["en", "pt"]).success).toBe(true);
  for (const tag of ["en-US", "en-x-custom", "yue", "EN", "iw"]) {
    expect(parse([tag]).success).toBe(false);
  }
  expect(editionLanguages.safeParse(["pt-BR"]).success).toBe(true);
});

it("prevents clearing year, schedule status and tickets", () => {
  type Fields = z.infer<typeof generalFieldsSchema>;
  type Tickets = z.infer<typeof ticketsOutputSchema>;
  expectTypeOf<NonNullable<Fields["year"]>["action"]>().toEqualTypeOf<
    "set" | "keep"
  >();
  expectTypeOf<NonNullable<Fields["scheduleStatus"]>["action"]>().toEqualTypeOf<
    "set" | "keep"
  >();
  expectTypeOf<
    NonNullable<Tickets["currentOrNextEdition"]["tickets"]>["action"]
  >().toEqualTypeOf<"set" | "keep">();
});

it("reads General questions from earlier workflows", () => {
  const unresolved = [
    undefined,
    "identity",
    "currentAnnouncement",
    "previousCompletedEdition",
    "previousEdition",
    "currentOrNextEdition",
  ].map((field) => ({
    message: "Which event or edition?",
    ...(field && { field }),
  }));
  expect(
    generalOutputSchema.parse({
      decision: "uncertain",
      reason: "The organizer is unclear.",
      unresolved,
    }).unresolved,
  ).toEqual(unresolved);
});
