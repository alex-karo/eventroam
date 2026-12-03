import { assignedGroups } from "./groups";
import { editorReplySchema } from "./roles/editor/validate";
import { reviewScope } from "./roles/editor/review";
import { type ReviewDecision } from "./roles/editor/contracts";
import { fixtureReview } from "@/test/ingestion";
import { expect, it } from "vitest";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { applyCatalogItem } from "@/catalog/write/apply-operation";
import { readResearchCatalog } from "@/catalog/read/research";
import { loadResearchContext } from "./research/context";
import { validateGeneral } from "./roles/general/validate-targets";
import { assembleProposals, applyReview } from "./proposals";
import { generalOutputSchema } from "./roles/general/contracts";
import { ticketsOutputSchema } from "./roles/tickets/contracts";
import { classificationOutputSchema } from "./roles/classification/contracts";
import { linksOutputSchema } from "./roles/links/contracts";
import type { Targets } from "./roles/general/contracts";
import type { TicketsOutput } from "./roles/tickets/contracts";
import type { FrozenCorpus } from "./evidence/contracts";
import { resolveSavedEditions } from "./roles/options";
import { buildAssignment, specialistChecks } from "./roles/assignment";
import { prepareCatalogPlan } from "./catalog-plan";
import { modelOutputSchema } from "./runtime/model-output";

function fixture(returnedPaths?: ReadonlySet<string>) {
  const db = testDatabase();
  const f = testFixtures(db.client);
  const event = f.event({ canonicalName: "Example Festival" });
  const edition = f.edition(event, { editionKey: "2027", editionYear: 2027 });
  const terms = f.festivalTerms();
  terms.forEach((term) => f.assignTerm(edition, term));
  const input = { mode: "refresh" as const, eventId: event.id, actor: "test" };
  const context = loadResearchContext(db.client, input, "2026-10-31T12:00:00Z");
  const corpus: FrozenCorpus = {
    version: "frozen",
    sources: [
      {
        id: "s1",
        attemptedUrl: "https://example.org/",
        finalUrl: "https://example.org/",
        retrievedAt: "2026-10-31T00:00:00Z",
        status: "ok",
        method: "http",
        processing: "complete",
        limitations: [],
      },
    ],
    evidence: [
      {
        id: "s1-e1",
        sourceId: "s1",
        quote: "Example Festival 2027",
        span: { start: 0, end: 21 },
        context: [],
        topics: ["identity", "classification"],
        editionClues: ["2027"],
        uncertainty: null,
        anchors: [],
      },
    ],
  };
  const targets: Targets = {
    decision: "targets",
    eventId: event.id,
    observedEventName: event.canonicalName,
    reason: "Official identity",
    evidenceIds: ["s1-e1"],
    previousEdition: null,
    currentOrNextEdition: {
      editionKey: "2027",
      reason: "Future Edition",
      evidenceIds: ["s1-e1"],
      fields: {},
    },
    checks: [],
    unresolved: [],
  };
  const validation = {
    currentDate: context.currentDate,
    input,
    corpus,
    savedEvent: context.catalog[0],
  };
  const selection = (scope?: "current") => {
    const savedEvent = context.catalog[0];
    const checked = validateGeneral(targets, {
      ...validation,
      input: { ...input, scope },
      savedEvent,
    });
    if (checked.status !== "continue") {
      throw new Error("Fixture target rejected");
    }
    return {
      targets: checked.value,
      corpus,
      savedEvent,
      savedEditions: resolveSavedEditions(savedEvent, checked.value),
      terms: context.terms,
      groups: assignedGroups(scope, checked.value),
    };
  };
  const assemble = (
    selected = terms.map((term) => term.id),
    evidenceIds: string[] = [],
    reuseFrom?: { editionKey: string; reason: string },
    tickets: TicketsOutput | null = null,
  ) =>
    assembleProposals({
      selection: selection(),
      returnedPaths,
      points: [],
      location: { slots: {}, support: {}, previousPoints: [], unresolved: [] },
      tickets,
      links: {
        event: { socials: {} },
        currentOrNextEdition: {},
        omitted: [],
        checks: [],
        unresolved: [],
      },
      classification: {
        previousEdition: null,
        currentOrNextEdition: {
          classification: {
            action: "set",
            value: selected,
            reason: "Retain observed terms",
            evidenceIds,
            ...(reuseFrom ? { reuseFrom } : {}),
          },
        },
        checks: [],
        unresolved: [],
      },
    });
  return {
    input,
    context,
    validation,
    corpus,
    targets,
    terms,
    selection,
    assemble,
    f,
    event,
    client: db.client,
  };
}
it("keeps the proposed order and explains the removal of an indirect ancestor to Editor", () => {
  const f = fixture();
  const parent = f.f.term();
  const child = f.f.term({ parentId: parent.id });
  const leaf = f.f.term({ parentId: child.id });
  const other = f.f.term();
  f.context.terms = loadResearchContext(f.client, f.input).terms;
  const result = f.assemble([other.id, parent.id, leaf.id], ["s1-e1"]);
  expect(result).toMatchObject({
    status: "continue",
    value: {
      plan: {
        currentOrNextEdition: {
          fields: {
            classification: {
              value: [other.id, leaf.id],
              reason: `Retain observed terms Removed selected ancestor terms ${parent.id}; retained descendant terms ${other.id}, ${leaf.id}.`,
            },
          },
        },
      },
    },
  });
});

it.each([true, false])(
  "resolves owner field names before merging questions (Edition key: %s)",
  (withEditionKey) => {
    const f = fixture();
    const question = (message: string, field: string) => ({
      message,
      editionKey: "2027",
      field,
    });
    f.targets.unresolved = [question("General question", "sizeEstimate")];
    const selection = f.selection();
    const result = assembleProposals({
      selection,
      points: [],
      tickets: {
        currentOrNextEdition: {},
        checks: [],
        unresolved: [
          withEditionKey
            ? question("Tickets question", "tickets")
            : { field: "tickets", message: "Tickets question" },
        ],
      },
      classification: {
        previousEdition: null,
        currentOrNextEdition: null,
        checks: [],
        unresolved: [question("Classification question", "classification")],
      },
      links: {
        event: { socials: {} },
        currentOrNextEdition: {},
        omitted: [],
        checks: [],
        unresolved: [
          withEditionKey
            ? question("Links question", "tickets")
            : { field: "tickets", message: "Links question" },
        ],
      },
      location: {
        slots: {},
        support: {},
        previousPoints: [],
        unresolved: [question("Location question", "location")],
      },
    });
    expect(result.status).toBe("continue");
    if (result.status !== "continue") {
      return;
    }
    const expected = [
      ["General", "sizeEstimate"],
      ["Tickets", "tickets"],
      ["Classification", "classification"],
      ["Links", "links.tickets"],
      ["Location", "location"],
    ].map(([role, field]) => {
      const value = question(
        `${role} question`,
        `currentOrNextEdition.fields.${field}`,
      );
      return !withEditionKey && (role === "Tickets" || role === "Links")
        ? { field: value.field, message: value.message }
        : value;
    });
    expect(result.value.unresolved).toEqual(expected);
    expect(result.value.plan.unresolved).toEqual(expected);
    expect(selection.targets.unresolved).toEqual([
      question("General question", "sizeEstimate"),
    ]);
  },
);
it("rejects unassigned Event IDs and unsupported identity", () => {
  const f = fixture();
  expect(
    validateGeneral(f.targets, {
      ...f.validation,
      input: { mode: "add" },
    }).status,
  ).toBe("reject");
  const unknown = { ...f.targets, eventId: "outside" };
  expect(validateGeneral(unknown, f.validation).status).toBe("reject");
  expect(
    validateGeneral({ ...f.targets, evidenceIds: ["unknown"] }, f.validation)
      .status,
  ).toBe("reject");
  expect(
    validateGeneral(
      { decision: "uncertain", reason: "Identity unclear", unresolved: [] },
      { ...f.validation, input: { mode: "add" } },
    ).status,
  ).toBe("reject");
});
it.each([
  ["2027-07-03T22:59:59Z", "continue", "reject"],
  ["2027-07-03T23:00:00Z", "reject", "continue"],
])(
  "uses the saved Edition time zone to validate temporal roles at %s",
  (currentDate, currentStatus, previousStatus) => {
    const { targets, validation } = fixture();
    Object.assign(validation.savedEvent.editions[0], {
      startsOn: "2027-07-02",
      endsOn: "2027-07-03",
      timeZone: "Europe/Lisbon",
    });
    const context = { ...validation, currentDate };
    expect(validateGeneral(targets, context).status).toBe(currentStatus);
    expect(
      validateGeneral(
        {
          ...targets,
          previousEdition: targets.currentOrNextEdition,
          currentOrNextEdition: null,
        },
        context,
      ).status,
    ).toBe(previousStatus);
  },
);
it("checks and retains evidence when assembling Classification changes", () => {
  const returnedPaths = new Set<string>();
  const f = fixture(returnedPaths);
  const value = [f.terms[0].id];
  expect(f.assemble().status).toBe("continue");
  expect(f.assemble(value).status).toBe("reject");
  expect(f.assemble(value, ["unknown"]).status).toBe("reject");

  const [identity] = f.corpus.evidence;
  const cited = { ...identity, id: "s1-e2" };
  f.corpus.evidence.push(cited, { ...identity, id: "s1-e3" });
  expect(f.assemble(value, [cited.id])).toHaveProperty("value.basis.evidence", [
    identity,
    cited,
  ]);

  returnedPaths.add("currentOrNextEdition.fields.classification");
  expect(f.assemble(value)).toHaveProperty(
    "value.plan.currentOrNextEdition.fields.classification",
    expect.objectContaining({ value, evidenceIds: [] }),
  );
  expect(f.targets.currentOrNextEdition!.fields).toEqual({});
});
it("rejects cross-role fields and removed reference fields", () => {
  const f = fixture();
  expect(
    generalOutputSchema.safeParse({ ...f.targets, pointRefs: [] }).success,
  ).toBe(false);
  expect(
    generalOutputSchema.safeParse({ ...f.targets, event: { links: {} } })
      .success,
  ).toBe(false);
  expect(
    ticketsOutputSchema.safeParse({
      currentOrNextEdition: {
        tickets: {
          action: "set",
          reason: "Price",
          evidenceIds: ["s1-e1"],
          value: {
            variants: [
              {
                label: "Pass",
                amount: 100,
                currency: "EUR",
                url: "https://example.org/buy",
              },
            ],
            basePrice: null,
          },
        },
      },
      checks: [],
      unresolved: [],
    }).success,
  ).toBe(false);
  expect(
    classificationOutputSchema.safeParse({
      previousEdition: null,
      currentOrNextEdition: null,
      status: "success",
      checks: [],
      unresolved: [],
    }).success,
  ).toBe(false);
  expect(
    linksOutputSchema.safeParse({
      event: { socials: {} },
      currentOrNextEdition: {},
      tickets: {},
      omitted: [],
      checks: [],
      unresolved: [],
    }).success,
  ).toBe(false);
});
it("Editor decisions have exact fixed keys and cannot replace values", () => {
  const f = fixture();
  const p = f.assemble();
  if (p.status !== "continue") {
    throw new Error("Rejected fixture");
  }
  const input = reviewScope(
    p.value,
    assignedGroups(undefined, p.value.targets),
    new Map(),
    () => true,
  );
  const schema = editorReplySchema(input);
  const raw = fixtureReview(input);
  const missingPath = "event.fields.links.socials.instagram";
  const missingRequest = { path: missingPath, note: "Use the cited URL." };
  expect(schema.safeParse(raw).success).toBe(true);
  expect(
    schema.safeParse({ ...raw, missingReturns: [missingRequest] }).success,
  ).toBe(true);
  const classificationPath = "currentOrNextEdition.fields.classification";
  expect(input.reviewPaths).toContainEqual({
    path: classificationPath,
    allowed: ["approve", "return"],
  });
  expect(input.missingGroups).toContain(missingPath);
  expect(modelOutputSchema(schema)).toMatchObject({
    required: ["decisions", "missingReturns"],
    properties: {
      decisions: {
        required: input.reviewPaths.map(({ path }) => path),
        properties: {
          item: { properties: { decision: { enum: ["approve", "reject"] } } },
        },
      },
      missingReturns: {
        items: { properties: { path: { enum: input.missingGroups } } },
      },
    },
  });
  const lastScope = reviewScope(
    p.value,
    assignedGroups(undefined, p.value.targets),
    new Map([[classificationPath, 3]]),
    () => true,
  );
  expect(lastScope.reviewPaths).toContainEqual({
    path: classificationPath,
    allowed: ["approve", "reject"],
  });
  const fixedScope = reviewScope(
    p.value,
    assignedGroups(undefined, p.value.targets),
    new Map(),
    () => false,
  );
  expect(fixedScope.reviewPaths.map(({ path }) => path)).toEqual(
    input.reviewPaths.map(({ path }) => path),
  );
  expect(fixedScope.missingGroups).toEqual([]);
  expect(
    fixedScope.reviewPaths.every(({ allowed }) => !allowed.includes("return")),
  ).toBe(true);
  const fixedSchema = editorReplySchema(fixedScope);
  expect(fixedSchema.safeParse(fixtureReview(fixedScope)).success).toBe(true);
  expect(modelOutputSchema(fixedSchema)).toMatchObject({
    required: ["decisions"],
  });
  const { item, ...withoutItem } = raw.decisions;
  for (const invalid of [
    { ...raw, unresolved: [] },
    { ...raw, decisions: withoutItem },
    { ...raw, decisions: { ...raw.decisions, [missingPath]: item } },
    {
      ...raw,
      decisions: { ...raw.decisions, item: { ...item, value: "replacement" } },
    },
    {
      ...raw,
      decisions: { ...raw.decisions, item: { ...item, decision: "return" } },
    },
    { ...raw, decisions: { ...raw.decisions, item: { ...item, note: "   " } } },
    {
      ...raw,
      decisions: {
        ...raw.decisions,
        [classificationPath]: { ...item, decision: "reject" },
      },
    },
    { ...raw, missingReturns: [{ ...missingRequest, path: "unassigned" }] },
    {
      ...raw,
      missingReturns: [{ ...missingRequest, path: classificationPath }],
    },
    { ...raw, missingReturns: [{ ...missingRequest, decision: "approve" }] },
    { ...raw, missingReturns: [missingRequest, missingRequest] },
  ]) {
    expect(schema.safeParse(invalid).success).toBe(false);
  }
});

function approved(prepared: Parameters<typeof reviewScope>[0]) {
  const { reviewPaths } = reviewScope(
    prepared,
    assignedGroups(undefined, prepared.targets),
    new Map(),
    () => true,
  );
  return new Map<string, ReviewDecision>(
    reviewPaths.map(({ path }) => [
      path,
      { path, decision: "approve", note: "Explicit fixture review" },
    ]),
  );
}

function rejectPath(
  review: Map<string, ReviewDecision>,
  path: string,
  note: string,
) {
  review.set(path, { path, decision: "reject", note });
}

it("builds concrete assignments with current exclusions", () => {
  const f = fixture();
  const current = buildAssignment({ ...f.input, scope: "current" }, f.context);
  expect(current).not.toHaveProperty("mode");
  expect(current).not.toHaveProperty("scope");
  expect(current.sourcePolicy.discoveryAllowed).toBe(true);
  expect(current.permissions).toEqual({
    eventFields: false,
    previousEdition: false,
    currentOrNextEdition: true,
  });
  expect(buildAssignment(f.input, f.context).permissions.eventFields).toBe(
    true,
  );
  const prepared = f.assemble();
  if (prepared.status !== "continue") {
    throw new Error("Rejected fixture");
  }
  const groups = assignedGroups("current", f.targets);
  const scope = reviewScope(prepared.value, groups, new Map(), () => true);
  const paths = [
    ...scope.reviewPaths.map(({ path }) => path),
    ...scope.missingGroups,
  ];
  expect(paths.some((path) => path.startsWith("event.fields."))).toBe(false);
  expect(
    editorReplySchema(scope).safeParse({
      ...fixtureReview(scope),
      missingReturns: [
        {
          path: "event.fields.links.website",
          note: "Check the official site.",
        },
      ],
    }).success,
  ).toBe(false);
});

it("keeps specialist check order and Editor group order", () => {
  const f = fixture();
  const input = { ...f.input, scope: "full" as const };
  const targets: Targets = {
    ...f.targets,
    previousEdition: {
      editionKey: "2026",
      reason: "Latest completed Edition",
      evidenceIds: ["s1-e2"],
      fields: {},
    },
  };
  const groups = assignedGroups(input.scope, targets);
  expect(specialistChecks("classification", groups)).toEqual([
    "previousEdition.fields.classification",
    "currentOrNextEdition.fields.classification",
    "event.fields.description",
    "event.fields.shortDescription",
  ]);
  expect(specialistChecks("links", groups)).toEqual([
    "event.fields.links.website",
    "event.fields.links.socials.instagram",
    "event.fields.links.socials.facebook",
    "event.fields.links.socials.youtube",
    "event.fields.links.socials.tiktok",
    "event.fields.links.socials.x",
    "event.fields.links.socials.other",
    "currentOrNextEdition.fields.links.tickets",
  ]);
  expect(specialistChecks("tickets", groups)).toEqual([
    "currentOrNextEdition.fields.tickets",
  ]);
  expect(
    groups
      .filter(({ owner }) => owner === "classification")
      .map(({ path }) => path),
  ).toEqual([
    "event.fields.description",
    "event.fields.shortDescription",
    "previousEdition.fields.classification",
    "currentOrNextEdition.fields.classification",
  ]);
});

it("rejects unknown classification reuse and removes reuse after its target is rejected", () => {
  const f = fixture();
  const selected = f.terms.map((term) => term.id);
  expect(
    f.assemble(selected, ["s1-e1"], {
      editionKey: "outside",
      reason: "Continuity",
    }).status,
  ).toBe("reject");
  f.f.edition(f.event, {
    editionKey: "2025",
    editionYear: 2025,
    startsOn: "2025-06-01",
    endsOn: "2025-06-03",
  });
  const updated = loadResearchContext(f.client, f.input, f.context.currentDate);
  f.context.catalog = updated.catalog;
  f.targets.previousEdition = {
    editionKey: "2025",
    reason: "Completed festival",
    evidenceIds: ["s1-e1"],
    fields: {},
  };
  const prepared = f.assemble(selected, ["s1-e1"], {
    editionKey: "2025",
    reason: "Source confirms continuity",
  });
  if (prepared.status !== "continue") {
    throw new Error("Fixture rejected");
  }
  const review = approved(prepared.value);
  rejectPath(review, "previousEdition.target", "Wrong festival year");
  const accepted = applyReview(prepared.value, review);
  expect(accepted.status).toBe("continue");
  if (accepted.status !== "continue") {
    throw new Error("Review rejected");
  }
  expect(accepted.value.plan.previousEdition).toBeNull();
  expect(accepted.value.plan.currentOrNextEdition?.editionKey).toBe("2027");
  expect(
    accepted.value.plan.currentOrNextEdition?.fields.classification,
  ).toBeUndefined();
});

function freeTickets(evidenceIds: string[]): TicketsOutput {
  return ticketsOutputSchema.parse({
    currentOrNextEdition: {
      tickets: {
        action: "set",
        value: {
          variants: [],
          basePrice: { kind: "free", coverage: "full_programme" },
        },
        reason: "The official page confirms free admission with no tickets.",
        evidenceIds,
      },
    },
    checks: [],
    unresolved: [],
  });
}

it.each([{ evidenceIds: [] }, { evidenceIds: ["unknown"] }])(
  "requires source support for free admission without offers: %j",
  ({ evidenceIds }) => {
    const f = fixture();
    expect(
      f.assemble(undefined, [], undefined, freeTickets(evidenceIds)).status,
    ).toBe("reject");
  },
);

it("writes reviewed free admission without ticket offers", () => {
  const f = fixture();
  const quote =
    "Admission to the full 2027 programme is free. No tickets are needed.";
  f.corpus.evidence.push({
    ...f.corpus.evidence[0],
    id: "s1-e2",
    quote,
    span: { start: 22, end: 22 + quote.length },
    topics: ["tickets"],
  });
  const prepared = f.assemble(undefined, [], undefined, freeTickets(["s1-e2"]));
  if (prepared.status !== "continue") {
    throw new Error("Free admission proposal rejected");
  }
  expect(prepared.value.basis.evidence.map((item) => item.id)).toContain(
    "s1-e2",
  );
  const accepted = applyReview(prepared.value, approved(prepared.value));
  if (accepted.status !== "continue") {
    throw new Error("Free admission review rejected");
  }
  const keep = { action: "keep" as const, reason: "Preserve saved location" };
  const unresolved = { message: "Venue is unknown", editionKey: "2027" };
  accepted.value.unresolved.push(unresolved);
  const location = {
    ...accepted.value.location,
    unresolved: [unresolved],
    slots: {
      currentOrNextEdition: {
        venueName: keep,
        venueAddress: keep,
        locality: keep,
        administrativeArea: keep,
        countryCode: keep,
        coordinates: keep,
      },
    },
  };
  const plan = prepareCatalogPlan(
    { ...accepted.value, location },
    f.context.catalog,
    f.input,
    f.context.terms,
  );
  if (plan.status !== "continue") {
    throw new Error("Free admission catalog plan rejected");
  }
  expect(plan.value.unresolved).toEqual(accepted.value.unresolved);
  expect(
    plan.value.operations.find(
      (operation) => operation.kind === "replacePriceBlock",
    ),
  ).toMatchObject({
    priceDetails: [],
    basePrice: {
      kind: "free",
      minMinor: 0,
      maxMinor: 0,
      coverage: "full_programme",
    },
  });
  applyCatalogItem(f.client, plan.value.operations);
  expect(readResearchCatalog(f.client)[0].editions[0]).toMatchObject({
    priceDetails: [],
    priceKind: "free",
    priceMinMinor: 0,
    priceMaxMinor: 0,
    priceCoverage: "full_programme",
  });
});

it("keeps approved Location reuse when only donor classification is rejected", () => {
  const f = fixture();
  const result = f.assemble();
  if (result.status !== "continue") {
    throw new Error("Fixture rejected");
  }
  const p = result.value;
  p.plan.previousEdition = {
    editionKey: "2025",
    fields: {
      classification: {
        action: "set",
        value: f.terms.map((t) => t.id),
        reason: "Programme",
        evidenceIds: ["s1-e1"],
      },
    },
  };
  const keep = { action: "keep" as const, reason: "Preserve" };
  const donor = {
    id: "donor",
    kind: "previousPoint" as const,
    editionKey: "2025",
    editionId: "old",
    version: 1,
    latitude: 38,
    longitude: -8,
    precision: "exact" as const,
  };
  const place = {
    venueName: keep,
    venueAddress: keep,
    locality: keep,
    administrativeArea: keep,
    countryCode: {
      action: "set" as const,
      value: "PT",
      reason: "Same country",
    },
    coordinates: {
      action: "set" as const,
      value: { latitude: 38, longitude: -8, precision: "exact" as const },
      reason: "Same venue",
    },
  };
  p.location = {
    support: {},
    slots: { currentOrNextEdition: place },
    previousPoints: [donor],
    reusedFrom: { currentOrNextEdition: donor },
    unresolved: [],
  };
  const review = approved(p);
  rejectPath(review, "previousEdition.fields.classification", "Wrong genre");
  const accepted = applyReview(p, review);
  expect(accepted.status).toBe("continue");
  if (accepted.status !== "continue") {
    throw new Error("Review rejected");
  }
  expect(accepted.value.location.slots.currentOrNextEdition).toEqual(place);
  expect(accepted.value.location.reusedFrom?.currentOrNextEdition).toEqual(
    donor,
  );
});

it.each(["description", "shortDescription", "description check"] as const)(
  "rejects a current-scope %s that reaches proposal assembly",
  (field) => {
    const { selection } = fixture();
    const result = assembleProposals({
      selection: selection("current"),
      points: [],
      location: { slots: {}, support: {}, previousPoints: [], unresolved: [] },
      tickets: null,
      links: {
        event: { socials: {} },
        currentOrNextEdition: {},
        omitted: [],
        checks: [],
        unresolved: [],
      },
      classification: {
        previousEdition: null,
        currentOrNextEdition: {},
        ...(field !== "description check" && {
          [field]: {
            action: "clear",
            reason: "Unsupported text",
            evidenceIds: ["s1-e1"],
          },
        }),
        checks:
          field === "description check"
            ? [
                {
                  check: "event.fields.description",
                  finding: "verified",
                  explanation: "The festival is open-air.",
                  evidenceIds: ["s1-e1"],
                  sourceIds: ["s1"],
                },
              ]
            : [],
        unresolved: [],
      },
    });
    expect(result).toMatchObject({
      status: "reject",
      diagnostics: {
        errors: [
          {
            message: `Field is outside the assignment: event.fields.${field === "description check" ? "description" : field}`,
          },
        ],
      },
    });
  },
);
