import { editionRulesFor } from "@/catalog/domain/edition-publication";
import { hasRequiredScheduleDates } from "@/catalog/domain/edition-rules";
import type { MaterializedLocation } from "./roles/location/validate";
import {
  assertPlanScope,
  type ApplicationPlan,
  type AcceptedProposals,
} from "./proposals";
import { createHash, randomUUID } from "node:crypto";
import {
  normalizeCatalogLinks,
  normalizeCatalogUrl,
  sameNormalizedCatalogLinks,
} from "@/catalog/domain/urls";
import {
  maxCatalogSlugLength,
  type CatalogOperation,
  type CatalogOperationMeta,
  type CatalogPrice,
} from "@/catalog/operations/operation";
import type { ResearchCatalog } from "./research/context";
import type { CatalogResearchInput } from "./contracts";
import { assignedGroups, locationGroupPath } from "./groups";
import { refreshScope } from "./roles/assignment";
import { editionSlotNames } from "./research/contracts";
import type { z } from "zod";
import type { ticketBlockSchema } from "./roles/tickets/contracts";
import {
  diagnosticsOnly,
  type PlanDiagnostics,
  type StageResult,
} from "./stage";
import { majorToMinor } from "./roles/tickets/money";
type CombinedEditionPlan = NonNullable<
  ApplicationPlan["currentOrNextEdition"]
> & {
  fields: Partial<
    NonNullable<MaterializedLocation["slots"]["currentOrNextEdition"]>
  >;
  locationEvidence?: { place?: string[]; coordinates?: string[] };
};
type CombinedPlan = Omit<ApplicationPlan, (typeof editionSlotNames)[number]> &
  Record<(typeof editionSlotNames)[number], CombinedEditionPlan | null>;
type Event = ResearchCatalog[number];
type DraftOperation = CatalogOperation extends infer Op
  ? Op extends CatalogOperation
    ? Omit<Op, keyof CatalogOperationMeta | "expectedVersion">
    : never
  : never;
type Term = {
  id: string;
  facet: string;
  slug: string;
  parentId?: string | null;
};
type FieldDecision = { reason: string; evidenceIds?: string[] };
type FieldDecisions = Record<string, FieldDecision[]>;
type FieldMetadata = { explanations: string[]; evidenceIds: string[] };
type EditionPatch = Extract<
  CatalogOperation,
  { kind: "updateEdition" }
>["data"];
type AddOperation = (
  draft: DraftOperation,
  decisions?: FieldDecisions,
  expectedVersion?: number,
  tempKey?: string,
) => void;
export type ReadyCatalogPlan = AcceptedProposals & {
  operations: CatalogOperation[];
  fieldMetadata: Record<string, Record<string, FieldMetadata>>;
};
function slug(value: string): string {
  const ascii = value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, maxCatalogSlugLength)
    .replace(/-$/, "");
  return (
    ascii ||
    `event-${createHash("sha256").update(value.normalize("NFKC")).digest("hex").slice(0, 12)}`
  );
}
function mayPublish(
  record: Pick<Event, "publicationState"> | undefined,
  republish: boolean | undefined,
): boolean {
  return (
    !record ||
    record.publicationState === "draft" ||
    (record.publicationState === "withdrawn" && !!republish)
  );
}
function fieldName(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}
function adder(
  result: ReadyCatalogPlan,
  input: CatalogResearchInput,
): AddOperation {
  return (draft, decisions = {}, expectedVersion, tempKey) => {
    const operationKey = randomUUID();
    result.operations.push({
      ...draft,
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
      ...(tempKey ? { tempKey } : {}),
      operationKey,
      actor: input.actor,
      ...(input.initiatedBy ? { initiatedBy: input.initiatedBy } : {}),
    } as CatalogOperation);
    for (const [field, actions] of Object.entries(decisions)) {
      const fields = (result.fieldMetadata[operationKey] ??= {});
      fields[field] = {
        explanations: actions.map(({ reason }) => reason),
        evidenceIds: actions.flatMap(({ evidenceIds }) => evidenceIds ?? []),
      };
    }
  };
}
function catalogBasePrice(
  value: z.infer<typeof ticketBlockSchema>["basePrice"],
): CatalogPrice | null {
  if (!value) {
    return null;
  }
  if (value.kind === "free") {
    return {
      kind: "free",
      minMinor: 0,
      maxMinor: 0,
      coverage: "full_programme",
      ...(value.qualification ? { qualification: value.qualification } : {}),
    };
  }
  return {
    kind: value.kind,
    currency: value.currency,
    minMinor: majorToMinor(value.minAmount, value.currency),
    maxMinor: majorToMinor(value.maxAmount, value.currency),
    coverage: "full_programme",
    ...(value.qualification ? { qualification: value.qualification } : {}),
  };
}
type FieldAction<T> = FieldDecision &
  ({ action: "set"; value: T } | { action: "clear" | "keep" });
function valueOf<T>(action: FieldAction<T> | undefined): T | null | undefined {
  if (action?.action === "set") {
    return action.value;
  }
  if (action?.action === "clear") {
    return null;
  }
  return undefined;
}
function planInvalid(
  result: PlanDiagnostics,
  field: string,
  message: string,
): StageResult<never> {
  result.validationIssues = [
    { code: "invalid_plan", field, stage: "validation" },
  ];
  result.errors.push({
    code: "invalid_plan",
    stage: "validation",
    field,
    message,
  });
  return { status: "reject", diagnostics: diagnosticsOnly(result) };
}
function linksToOperations(
  add: AddOperation,
  owner: { type: "event" | "edition"; id: string },
  previous: Event["links"],
  version: number,
  slots: Record<string, FieldAction<string> | undefined>,
) {
  const proposed = Object.entries(slots).filter(
    (entry): entry is [string, FieldAction<string>] =>
      !!entry[1] && entry[1].action !== "keep",
  );
  if (!proposed.length) {
    return;
  }
  const replaced = new Set(proposed.map(([kind]) => kind));
  const links = previous
    .filter((link) => !replaced.has(link.kind))
    .map(({ kind, url, label, official }) => ({ kind, url, label, official }));
  const previousByKind = Map.groupBy(previous, ({ kind }): string => kind);
  const decisions: FieldDecision[] = [];
  for (const [kind, action] of proposed) {
    const savedLinks = normalizeCatalogLinks(previousByKind.get(kind) ?? []);
    const replacement: typeof links = [];
    if (action.action === "set") {
      const url = normalizeCatalogUrl(action.value);
      const saved = savedLinks.find((link) => link.url === url);
      replacement.push({
        kind: kind as Event["links"][number]["kind"],
        url,
        label: saved?.label ?? null,
        official: true,
      });
    }
    links.push(...replacement);
    const changed = !sameNormalizedCatalogLinks(savedLinks, replacement);
    decisions.push({
      reason: action.reason,
      evidenceIds: changed ? action.evidenceIds : undefined,
    });
  }
  add({ kind: "replaceLinks", owner, links }, { links: decisions }, version);
}
function fieldsToValues({ fields, locationEvidence }: CombinedEditionPlan) {
  const values: EditionPatch = {};
  const decisions: FieldDecisions = {};
  const set = <K extends keyof EditionPatch>(
    field: K,
    value: EditionPatch[K],
    action: FieldDecision,
  ) => {
    values[field] = value;
    decisions[fieldName(field)] = [action];
  };
  if (fields.year?.action === "set") {
    set("editionYear", fields.year.value, fields.year);
  }
  const dates = valueOf(fields.dates);
  if (dates !== undefined) {
    set("startsOn", dates?.startsOn ?? null, fields.dates!);
    set("endsOn", dates?.endsOn ?? null, fields.dates!);
    set("dateState", dates?.state ?? "unknown", fields.dates!);
  }
  const coords = valueOf(fields.coordinates);
  if (coords !== undefined) {
    const decision = {
      reason: fields.coordinates!.reason,
      evidenceIds: locationEvidence?.coordinates,
    };
    set("latitude", coords?.latitude ?? null, decision);
    set("longitude", coords?.longitude ?? null, decision);
    set("coordinatePrecision", coords?.precision ?? "unknown", decision);
  }
  if (fields.scheduleStatus?.action === "set") {
    set("scheduleStatus", fields.scheduleStatus.value, fields.scheduleStatus);
  }
  const attendance = valueOf(fields.attendanceMode);
  if (attendance !== undefined) {
    set("attendanceMode", attendance, fields.attendanceMode!);
  }
  const languages = valueOf(fields.languages);
  if (languages !== undefined) {
    set("languages", languages ?? [], fields.languages!);
  }
  const size = valueOf(fields.sizeEstimate);
  if (size !== undefined) {
    set("sizeEstimate", size, fields.sizeEstimate!);
  }
  const displayName = valueOf(fields.displayName);
  if (displayName !== undefined) {
    set("displayName", displayName, fields.displayName!);
  }
  for (const field of [
    "venueName",
    "venueAddress",
    "locality",
    "administrativeArea",
    "countryCode",
  ] as const) {
    const action = fields[field];
    const value = valueOf(action);
    if (value !== undefined) {
      set(field, value, {
        reason: action!.reason,
        evidenceIds: locationEvidence?.place,
      });
    }
  }
  return { values, decisions };
}
function omitOnlineConferenceEditions(
  plan: CombinedPlan,
  event: Event | undefined,
  groups: ReturnType<typeof assignedGroups>,
) {
  for (const slot of editionSlotNames) {
    const proposed = plan[slot];
    if (!proposed) {
      continue;
    }
    const saved = event?.editions.find(
      (edition) => edition.editionKey === proposed.editionKey,
    );
    const assigned = groups.some(
      (group) => group.target === slot && group.field === "attendanceMode",
    );
    if (
      (!saved && valueOf(proposed.fields.attendanceMode) === "online_only") ||
      (!assigned && saved?.attendanceMode === "online_only")
    ) {
      plan[slot] = null;
    }
  }
}

/** Prepare one combined plan after both agents have completed validation. */
export function prepareCatalogPlan(
  validated: AcceptedProposals,
  catalog: ResearchCatalog,
  input: CatalogResearchInput,
  terms: Term[],
): StageResult<ReadyCatalogPlan> {
  const result: ReadyCatalogPlan = {
    ...structuredClone(validated),
    operations: [],
    fieldMetadata: {},
  };
  const location = result.location;
  const plan: CombinedPlan = structuredClone(result.plan);
  const groups = assignedGroups(refreshScope(input), result.targets);
  try {
    assertPlanScope(plan, location, groups);
  } catch (error) {
    return planInvalid(result, "scope", (error as Error).message);
  }
  for (const slot of editionSlotNames) {
    const needsLocation =
      !!plan[slot] && groups.some((g) => g.path === locationGroupPath(slot));
    if (needsLocation !== !!location.slots[slot]) {
      return planInvalid(result, slot, "Location target mismatch");
    }
    if (plan[slot]) {
      plan[slot].fields = { ...plan[slot].fields, ...location.slots[slot] };
      plan[slot].locationEvidence = {
        place: location.placeEvidence?.[slot],
        coordinates: location.support[slot],
      };
    }
  }
  const event = catalog.find((item) => item.id === result.matchedEventId);
  if (input.homeScope === "it") {
    omitOnlineConferenceEditions(plan, event, groups);
    if (!event && !plan.previousEdition && !plan.currentOrNextEdition) {
      return { status: "skip", diagnostics: diagnosticsOnly(result) };
    }
  }
  const add = adder(result, input);

  const eventRef = event?.id ?? "$event";
  prepareEvent(
    plan.event!,
    event,
    result.eventName,
    result.targets.evidenceIds,
    input.homeScope,
    add,
  );
  let willPublishEdition = false;
  for (const [index, slot] of editionSlotNames.entries()) {
    const edition = plan[slot];
    if (!edition) {
      continue;
    }
    const outcome = prepareEdition(
      edition,
      index,
      event,
      eventRef,
      input,
      terms,
      add,
    );
    if (outcome === "missing-schedule-dates") {
      return planInvalid(
        result,
        `${slot}.fields.dates`,
        `Edition ${edition.editionKey} needs a start date and an end date for status scheduled.`,
      );
    }
    if (outcome === "publish") {
      willPublishEdition = true;
    }
  }
  if (
    (plan.previousEdition || plan.currentOrNextEdition) &&
    mayPublish(event, input.republish) &&
    (willPublishEdition ||
      event?.editions.some(
        (edition) => edition.publicationState === "published",
      ))
  ) {
    add({ kind: "publishEvent", id: eventRef }, {}, event?.version ?? 1);
  }
  return { status: "continue", value: result };
}

function prepareEvent(
  plan: NonNullable<ApplicationPlan["event"]>,
  event: Event | undefined,
  canonicalName: string,
  identityEvidence: string[],
  homeScope: CatalogResearchInput["homeScope"],
  add: AddOperation,
) {
  const eventRef = event?.id ?? "$event";
  const data: {
    description?: string | null;
    shortDescription?: string | null;
  } = {};
  const decisions: FieldDecisions = {};
  for (const [field, column] of [
    ["description", "description"],
    ["shortDescription", "short_description"],
  ] as const) {
    const change = plan.fields[field];
    if (change) {
      data[field] = valueOf(change);
      decisions[column] = [change];
    }
  }
  if (!event) {
    add(
      {
        kind: "createEvent",
        data: {
          slug: slug(canonicalName),
          canonicalName,
          ...(homeScope === "it" && { homeScope }),
          ...data,
        },
        slugOnConflict: "suffix",
      },
      {
        canonical_name: [
          { reason: plan.reason!, evidenceIds: identityEvidence },
        ],
        ...decisions,
      },
      undefined,
      "event",
    );
  } else if (Object.keys(data).length) {
    add({ kind: "updateEvent", id: eventRef, data }, decisions, event.version);
  }
  linksToOperations(
    add,
    { type: "event", id: eventRef },
    event?.links ?? [],
    event?.version ?? 1,
    {
      official_site: plan.fields.links?.website,
      ...plan.fields.links?.socials,
    },
  );
}

function addTicketOperation(
  decision: CombinedEditionPlan["fields"]["tickets"],
  id: string,
  version: number,
  homeScope: CatalogResearchInput["homeScope"],
  add: AddOperation,
) {
  const tickets = valueOf(decision);
  if (tickets === undefined) {
    return;
  }
  const hasAdmissionPrice =
    tickets?.basePrice != null ||
    tickets?.variants.some(({ amount }) => amount !== undefined);
  if (homeScope === "it" && !hasAdmissionPrice) {
    return;
  }
  const variants = tickets?.variants ?? [];
  add(
    {
      kind: "replacePriceBlock",
      id,
      priceDetails:
        homeScope === "it"
          ? variants.map(({ amount, ...offer }) =>
              amount === 0 || offer.currency !== undefined
                ? { ...offer, amount }
                : offer,
            )
          : variants,
      basePrice: catalogBasePrice(tickets?.basePrice ?? null),
    },
    Object.fromEntries(
      [
        "price_details",
        "price_kind",
        "price_currency",
        "price_min_minor",
        "price_max_minor",
        "price_coverage",
        "price_qualification",
      ].map((field) => [field, [decision!]]),
    ),
    version,
  );
}

function prepareEdition(
  edition: CombinedEditionPlan,
  index: number,
  event: Event | undefined,
  eventRef: string,
  input: CatalogResearchInput,
  terms: Term[],
  add: AddOperation,
): "missing-schedule-dates" | "publish" | "prepared" {
  const key = edition.editionKey;
  const saved = event?.editions.find((item) => item.editionKey === key);
  const id = saved?.id ?? `$edition_${index}`;
  const version = saved?.version ?? 1;
  const { values, decisions } = fieldsToValues(edition);
  const next = { ...saved, ...values };
  if (
    !hasRequiredScheduleDates(next.scheduleStatus, next.startsOn, next.endsOn)
  ) {
    return "missing-schedule-dates";
  }
  if (!saved) {
    add(
      {
        kind: "createEdition",
        eventId: eventRef,
        data: { editionKey: key, ...values },
      },
      {
        ...decisions,
        edition_key: [
          { reason: edition.reason!, evidenceIds: edition.evidenceIds },
        ],
      },
      undefined,
      id.slice(1),
    );
  } else if (Object.keys(values).length) {
    add({ kind: "updateEdition", id, data: values }, decisions, version);
  }
  const assigned = valueOf(edition.fields.classification);
  const nextTerms =
    assigned === undefined
      ? (saved?.terms.map((term) => term.id) ?? [])
      : (assigned ?? []);
  if (assigned !== undefined) {
    add(
      { kind: "replaceTerms", id, termIds: nextTerms },
      { terms: [edition.fields.classification!] },
      version,
    );
  }
  addTicketOperation(edition.fields.tickets, id, version, input.homeScope, add);
  linksToOperations(add, { type: "edition", id }, saved?.links ?? [], version, {
    ticketing: edition.fields.links?.tickets,
  });
  if (
    mayPublish(saved, input.republish) &&
    editionRulesFor(input.homeScope ?? event?.homeScope ?? null).isPublishable(
      next,
      terms.filter((term) => nextTerms.includes(term.id)),
    )
  ) {
    add({ kind: "publishEdition", id }, {}, version);
    return "publish";
  }
  return "prepared";
}
