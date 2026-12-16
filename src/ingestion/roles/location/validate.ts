import { isAssignedCountryCode } from "@/catalog/domain/country-codes";
import { z } from "zod";
import { atPath, locationGroupPath, record } from "../../groups";
import { pointSchema } from "../../tools/geocode/contracts";
import { editionSlotNames } from "../../research/contracts";
import type { GeocodingSession } from "../../tools/geocode/tool";
import {
  locationOutputSchema,
  locationTextFields,
  precisionSchema,
  registeredPointSchema,
  locationFieldsSchema,
  type LocationSlot,
  type RegisteredPoint,
} from "./contracts";
import type { LocationInput, LocationTarget } from "./input";

const coordinatesActionSchema = z.union([
  z.strictObject({ action: z.enum(["keep", "clear"]), reason: z.string() }),
  z.strictObject({
    action: z.literal("set"),
    value: pointSchema.extend({ precision: precisionSchema }),
    reason: z.string(),
  }),
]);
type CoordinatesAction = z.infer<typeof coordinatesActionSchema>;
const materializedSlotSchema = locationFieldsSchema.extend({
  coordinates: coordinatesActionSchema,
});
const slotEvidenceSchema = z.strictObject({
  previousEdition: z.array(z.string()).optional(),
  currentOrNextEdition: z.array(z.string()).optional(),
});
export const materializedLocationSchema = z.strictObject({
  support: slotEvidenceSchema.default({}),
  placeEvidence: slotEvidenceSchema.optional(),
  slots: z.strictObject({
    previousEdition: materializedSlotSchema.optional(),
    currentOrNextEdition: materializedSlotSchema.optional(),
  }),
  previousPoints: z.array(registeredPointSchema),
  reusedFrom: z
    .strictObject({
      previousEdition: registeredPointSchema.optional(),
      currentOrNextEdition: registeredPointSchema.optional(),
    })
    .optional(),
  unresolved: z.array(
    z.strictObject({
      message: z.string(),
      editionKey: z.string(),
      field: z.string().optional(),
    }),
  ),
});
export type MaterializedLocation = z.infer<typeof materializedLocationSchema>;
type PointContext = Pick<
  GeocodingSession,
  "points" | "targets" | "observations"
>;
export class LocationValidationError extends Error {}
export class LocationCountryConflictError extends LocationValidationError {
  constructor(readonly editionKey: string) {
    super("Location country conflicts with saved country");
  }
}
function validateText(
  plan: LocationSlot,
  target: LocationTarget,
  input: LocationInput,
) {
  const action = plan.fields.countryCode;
  let country = target.saved?.countryCode ?? null;
  if (action.action === "set") {
    country = action.value;
  }
  if (action.action === "clear") {
    country = null;
  }
  if (country && !isAssignedCountryCode(country)) {
    throw new LocationValidationError("Invalid Location country");
  }
  if (
    input.countryBaseline &&
    action.action !== "keep" &&
    country !== input.countryBaseline
  ) {
    throw new LocationCountryConflictError(target.editionKey);
  }
  for (const field of locationTextFields) {
    if (plan.fields[field].action === "clear" && !target.saved?.[field]) {
      throw new LocationValidationError("Cannot clear absent location data");
    }
  }
  return country ?? input.countryBaseline;
}
function validateSelection(
  point: RegisteredPoint,
  precision: RegisteredPoint["precision"],
  target: LocationTarget,
  targetId?: string,
) {
  const rank = precisionSchema.options.indexOf(precision);
  const oldRank = precisionSchema.options.indexOf(point.precision);
  if (point.kind === "previousPoint") {
    throw new LocationValidationError(
      "Historical points require reusePrevious",
    );
  }
  if (point.kind === "target" && (point.id !== targetId || rank <= oldRank)) {
    throw new LocationValidationError(
      "Saved target selection can only lower its own precision",
    );
  }
  if (
    point.kind === "source" &&
    (point.editionKey !== target.editionKey || rank < oldRank)
  ) {
    throw new LocationValidationError("Invalid source point or precision");
  }
  if (point.kind !== "candidate") {
    return;
  }
  if (
    (point.objectType === "locality" && precision !== "locality") ||
    (precision === "locality" && point.objectType !== "locality") ||
    (point.objectType === "region" && precision !== "region") ||
    (point.objectType === "unknown" &&
      ["exact", "approximate"].includes(precision))
  ) {
    throw new LocationValidationError(
      `Point ${point.id} is a ${point.objectType} result and cannot use ${precision} precision. Keep supported place text. Select an eligible point, keep if none applies, or clear a disproved saved point.`,
    );
  }
}

function placeValue(
  plan: LocationSlot,
  target: LocationTarget,
  field: "venueName" | "venueAddress" | "locality",
) {
  const action = plan.fields[field];
  if (action.action === "set") {
    return action.value;
  }
  return action.action === "keep" ? target.saved?.[field] : null;
}

function matchesForwardLocality(
  point: RegisteredPoint,
  plan: LocationSlot,
  target: LocationTarget,
  evidence: LocationInput["evidence"],
  session: PointContext,
) {
  const locality = placeValue(plan, target, "locality");
  if (!locality) {
    return false;
  }
  const lookup = session.observations.find(({ pointIds }) =>
    pointIds.includes(point.id),
  );
  const result = lookup?.result;
  const candidate =
    lookup && result?.status === "success" && result.direction === "forward"
      ? result.candidates[lookup.pointIds.indexOf(point.id)]
      : undefined;
  const names =
    candidate?.name || candidate?.locality
      ? [candidate.name, candidate.locality]
      : [point.label?.split(",")[0]];
  const normalize = (value: string) =>
    value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const town = normalize(locality);
  const aliases = names.map((name) => normalize(name ?? "")).filter(Boolean);
  return (
    aliases.includes(town) ||
    evidence.some((item) => {
      const entry = record(item);
      if (
        typeof entry?.id !== "string" ||
        !plan.evidenceIds.includes(entry.id) ||
        typeof entry.quote !== "string"
      ) {
        return false;
      }
      const quote = normalize(entry.quote);
      return (
        quote.includes(town) && aliases.some((alias) => quote.includes(alias))
      );
    })
  );
}

function validateForwardPoint(
  point: RegisteredPoint,
  precision: RegisteredPoint["precision"],
  plan: LocationSlot,
  target: LocationTarget,
  evidence: LocationInput["evidence"],
  session: PointContext,
  unresolved: MaterializedLocation["unresolved"],
): CoordinatesAction | undefined {
  if (point.kind !== "candidate") {
    return;
  }
  if (
    (precision === "exact" || precision === "approximate") &&
    !placeValue(plan, target, "venueName") &&
    !placeValue(plan, target, "venueAddress")
  ) {
    throw new LocationValidationError(
      "A precise forward point needs a venue name or address for this Edition.",
    );
  }
  if (
    precision === "locality" &&
    !matchesForwardLocality(point, plan, target, evidence, session)
  ) {
    const reason = "The forward result does not match the confirmed locality.";
    unresolved.push({
      field: "coordinates",
      message: reason,
      editionKey: target.editionKey,
    });
    return { action: "keep", reason };
  }
}

function materializePoint(
  plan: LocationSlot,
  target: LocationTarget,
  slot: (typeof editionSlotNames)[number],
  country: string | null,
  session: PointContext,
  result: Pick<MaterializedLocation, "previousPoints" | "unresolved">,
  evidence: LocationInput["evidence"],
): CoordinatesAction {
  const coords = plan.coordinates;
  const saved = target.saved;
  if (
    coords.action === "keep" &&
    saved?.latitude != null &&
    saved.countryCode &&
    country &&
    country !== saved.countryCode
  ) {
    return {
      action: "clear",
      reason: "The saved point belongs to the previous country.",
    };
  }
  if (coords.action === "keep" || coords.action === "clear") {
    if (coords.action === "clear" && saved?.latitude == null) {
      throw new LocationValidationError(
        `${slot}: Cannot clear absent coordinates`,
      );
    }
    return coords;
  }
  const id =
    coords.action === "reusePrevious"
      ? session.targets[slot]?.previousPointId
      : coords.pointId;
  const point = id ? session.points.get(id) : undefined;
  if (!point) {
    throw new LocationValidationError("Unknown Location point");
  }
  if (point.countryCode && country && point.countryCode !== country) {
    throw new LocationValidationError("Point country conflicts with target");
  }
  let precision = point.precision;
  if (coords.action === "reusePrevious") {
    if (point.kind !== "previousPoint") {
      throw new LocationValidationError("Invalid historical previousPoint");
    }
    result.previousPoints.push(point);
  } else {
    precision = coords.precision;
    validateSelection(
      point,
      precision,
      target,
      session.targets[slot]?.targetId,
    );
    const fallback = validateForwardPoint(
      point,
      precision,
      plan,
      target,
      evidence,
      session,
      result.unresolved,
    );
    if (fallback) {
      return fallback;
    }
  }
  return {
    action: "set",
    reason: coords.reason,
    value: { latitude: point.latitude, longitude: point.longitude, precision },
  };
}
/** Validate ownership and references. The agent owns factual assessment. */
export function validateLocation(
  raw: unknown,
  input: LocationInput,
  session: PointContext,
  returnedPaths?: ReadonlySet<string>,
): MaterializedLocation {
  const result = validateLocationReply(raw, input, session, returnedPaths);
  if (result.status === "rejected") {
    throw new LocationValidationError("Location rejected the item");
  }
  return result.materialized;
}

function boundFestivalCountry(
  input: LocationInput,
  slot: (typeof editionSlotNames)[number],
  target: LocationTarget,
  plan: LocationSlot,
) {
  const country = input.countryBaseline;
  if (
    target.saved ||
    input.homeScope === "it" ||
    plan.fields.countryCode.action !== "keep" ||
    !country ||
    !isAssignedCountryCode(country)
  ) {
    return;
  }
  const { data: evidenceIds } = z
    .array(z.string())
    .min(1)
    .safeParse(atPath(input.selection, `${slot}.evidenceIds`));
  if (evidenceIds) {
    return {
      countryCode: {
        action: "set" as const,
        value: country,
        reason: "Use the country of the matched Festival.",
      },
      evidenceIds,
    };
  }
}

function requirePlaceEvidence(
  plan: LocationSlot,
  evidence: LocationInput["evidence"],
  wasReturned?: boolean,
) {
  const ids = new Set(
    evidence.flatMap((item) =>
      item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      typeof item.id === "string"
        ? [item.id]
        : [],
    ),
  );
  if (
    plan.evidenceIds.some((id) => !ids.has(id)) ||
    (!wasReturned &&
      locationTextFields.some(
        (field) => plan.fields[field].action !== "keep",
      ) &&
      !plan.evidenceIds.length)
  ) {
    throw new LocationValidationError(
      "Location changes need applicable supplied evidence references",
    );
  }
}

export function validateLocationReply(
  raw: unknown,
  input: LocationInput,
  session: PointContext,
  returnedPaths?: ReadonlySet<string>,
):
  | { status: "rejected"; reason: string }
  | { status: "success"; materialized: MaterializedLocation } {
  const { decision } = locationOutputSchema.parse(raw);
  if (decision.status === "rejected") {
    return { status: "rejected", reason: decision.reason };
  }
  const result: MaterializedLocation = {
    support: {},
    slots: {},
    previousPoints: [],
    unresolved: [],
  };
  for (const slot of editionSlotNames) {
    const target = input[slot],
      plan = decision[slot];
    if (!target && !plan) {
      continue;
    }
    if (!target || !plan) {
      throw new LocationValidationError(
        "Location target does not match the accepted slot",
      );
    }
    const country = validateText(plan, target, input);
    requirePlaceEvidence(
      plan,
      input.evidence,
      returnedPaths?.has(locationGroupPath(slot)),
    );
    const selectedPoint =
      plan.coordinates.action === "select"
        ? session.points.get(plan.coordinates.pointId)
        : undefined;
    const inherited = boundFestivalCountry(input, slot, target, plan);
    const placeIds = inherited
      ? [...new Set([...plan.evidenceIds, ...inherited.evidenceIds])]
      : plan.evidenceIds;
    const placeEvidence = (result.placeEvidence ??= {});
    placeEvidence[slot] = placeIds;
    result.support[slot] = [
      ...new Set([
        ...placeIds,
        ...(selectedPoint?.kind === "source"
          ? (selectedPoint.evidenceIds ?? [])
          : []),
      ]),
    ];
    const coordinates = materializePoint(
      plan,
      target,
      slot,
      country,
      session,
      result,
      input.evidence,
    );
    result.slots[slot] = {
      ...plan.fields,
      ...(inherited && { countryCode: inherited.countryCode }),
      coordinates,
    };
    if (plan.coordinates.action === "reusePrevious") {
      result.reusedFrom ??= {};
      result.reusedFrom[slot] = result.previousPoints.at(-1)!;
    }
    result.unresolved.push(
      ...plan.unresolved.map(({ field, message }) => ({
        editionKey: target.editionKey,
        message,
        ...(field ? { field } : {}),
      })),
    );
  }
  return { status: "success", materialized: result };
}
