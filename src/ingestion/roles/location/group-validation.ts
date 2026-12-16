import {
  atPath,
  locationGroupPath,
  record,
  type ProposalGroup,
} from "../../groups";
import { editionSlotNames } from "../../research/contracts";
import type { GeocodingSession } from "../../tools/geocode/tool";
import {
  checkGroups,
  validateProposalBoundary,
  type GroupValidationInput,
  failProposal,
  RepairFailure,
  requireKnownReferences,
} from "../proposal-validation";
import type { SemanticRule } from "../semantic-validation";
import {
  locationSlotSchema,
  locationTextFields,
  type LocationSlot,
} from "./contracts";
import type { LocationInput, LocationTarget } from "./input";
import { LocationCountryConflictError, validateLocation } from "./validate";

const localityRule: SemanticRule = {
  id: "edition-locality",
  question:
    "Check only locality, administrativeArea and countryCode for the target Edition. An official ticket or travel passage that gives a town as the destination for attending this Edition establishes its locality. A passage for another year does not establish this Edition's locality without evidence of venue continuity. A town found only in the Event name, or a town named only for an airport, transfer stop, hotel or office, is insufficient. If the locality is empty and the evidence establishes it, require set. No venue, address or map point is required. Accept the bound Festival country or the country of the selected matching forward result when a source establishes the place. Keep is appropriate if there is no supported change. Clear requires evidence against the saved value.",
  correction:
    "Check ticket and travel passages for a town named as the destination for this Edition. Set and cite the supported town, or keep the saved value if no change is supported. Preserve supported venue text.",
};

const venueRule: SemanticRule = {
  id: "edition-venue",
  question:
    "Check only venueName and venueAddress. For set, require evidence that the place represents this Edition and is a festival site or hosts the programme. A heading such as Festival Address or a contact, tourist, arrival or registration office is insufficient on its own. An address that also serves those purposes is valid when the source identifies it as the actual festival site. For an Edition spread across several venues, accept keep on empty venue fields unless the source identifies a venue or site that represents the Edition. Apply the role rules for documented venue continuity. Keep is appropriate if there is no supported change. Clear requires evidence against the saved value.",
  correction:
    "Preserve the supported locality and country. Keep unsupported venue fields unchanged. Set a venue or address only if the cited source links it to the Edition site or programme.",
};

export function locationSemanticRules(
  group: ProposalGroup,
  proposal: unknown,
): readonly SemanticRule[] {
  if (group.field !== "location" || proposal == null) {
    return [];
  }
  return [localityRule, venueRule];
}

const keepAfterRejection = {
  action: "keep" as const,
  reason: "Preserve the saved value after a location validation failure.",
};

export function rejectedLocationSlot() {
  const reason = "The returned group did not pass validation";
  return {
    fields: Object.fromEntries(
      locationTextFields.map((field) => [field, { action: "keep", reason }]),
    ),
    coordinates: { action: "keep", reason },
    evidenceIds: [],
    unresolved: [],
  };
}

function fitsSavedLocality(
  fields: LocationSlot["fields"],
  saved: LocationTarget["saved"],
) {
  const placeFields = [
    "locality",
    "administrativeArea",
    "countryCode",
  ] as const;
  return placeFields.every((field) => {
    const action = fields[field];
    return (
      action.action === "keep" ||
      (action.action === "set" &&
        (!saved?.[field] || saved[field] === action.value))
    );
  });
}

function retainedLocationFields(
  proposal: LocationSlot["fields"],
  failed: ReadonlySet<string>,
  saved: LocationTarget["saved"],
  input: LocationInput,
): LocationSlot["fields"] {
  const { countryCode, locality, administrativeArea, venueName, venueAddress } =
    proposal;
  const retainBoundCountry =
    !saved?.countryCode &&
    input.homeScope !== "it" &&
    countryCode.action === "set" &&
    countryCode.value === input.countryBaseline;
  const compatibleLocality = fitsSavedLocality(proposal, saved);
  const hasSavedPoint = saved?.latitude != null;
  const localityApproved =
    !failed.has(localityRule.id) && (!hasSavedPoint || compatibleLocality);
  const venueApproved =
    !failed.has(venueRule.id) && !hasSavedPoint && compatibleLocality;
  return {
    venueName: keepAfterRejection,
    venueAddress: keepAfterRejection,
    locality: keepAfterRejection,
    administrativeArea: keepAfterRejection,
    countryCode: retainBoundCountry ? countryCode : keepAfterRejection,
    ...(venueApproved && { venueName, venueAddress }),
    ...(localityApproved && { locality, administrativeArea, countryCode }),
  };
}

export function retainedLocationChange(
  group: ProposalGroup,
  proposal: unknown,
  failed: ReadonlySet<string>,
  ctx: GroupValidationInput["ctx"],
) {
  if (
    group.owner !== "location" ||
    !failed.size ||
    [...failed].some((id) => id !== localityRule.id && id !== venueRule.id)
  ) {
    return;
  }
  const input = ctx.location?.input;
  if (!input) {
    return;
  }
  const target = input[group.target];
  if (!target) {
    return;
  }
  const parsed = locationSlotSchema.safeParse(proposal);
  if (!parsed.success) {
    return;
  }
  const slot = parsed.data;
  const fields = retainedLocationFields(
    slot.fields,
    failed,
    target.saved,
    input,
  );
  if (locationTextFields.every((field) => fields[field].action === "keep")) {
    return;
  }
  return {
    ...slot,
    fields,
    coordinates: keepAfterRejection,
    unresolved: slot.unresolved.filter(({ field }) => field !== "coordinates"),
  };
}

export function keepsLocationChanges(retained: unknown, revision: unknown) {
  return locationTextFields.every((field) => {
    const kept = record(atPath(retained, `fields.${field}`));
    const revised = record(atPath(revision, `fields.${field}`));
    return (
      kept?.action === "keep" ||
      (kept?.action === revised?.action && kept?.value === revised?.value)
    );
  });
}

type Slot = (typeof editionSlotNames)[number];
export type LocationValidationContext = {
  input: LocationInput;
  session: Pick<GeocodingSession, "points" | "targets" | "observations">;
};
function countryConflict(error: LocationCountryConflictError): never {
  throw new RepairFailure({
    code: "country_conflict",
    stage: "validation",
    editionKey: error.editionKey,
    field: "countryCode",
    message: error.message,
  });
}

function checkLocationBoundary(
  raw: unknown,
  slot: Slot,
  { input, session }: LocationValidationContext,
) {
  const plan = atPath(raw, `decision.${slot}`);
  if (atPath(raw, "decision.status") !== "ready" || !record(plan)) {
    failProposal(
      "Location target does not match the accepted slot",
      undefined,
      "location_failed",
    );
  }
  const action = record(atPath(plan, "fields.countryCode"));
  if (
    input.countryBaseline &&
    action &&
    (action.action === "clear" ||
      (action.action === "set" &&
        typeof action.value === "string" &&
        action.value !== input.countryBaseline))
  ) {
    countryConflict(new LocationCountryConflictError(input[slot]!.editionKey));
  }
  const coords = record(atPath(plan, "coordinates"));
  if (
    coords?.action === "reusePrevious" &&
    !session.targets[slot]?.previousPointId
  ) {
    failProposal("Unknown Location point", undefined, "location_failed");
  }
}

export function materializeLocationReply(
  raw: unknown,
  { input, session }: LocationValidationContext,
  returnedPaths?: ReadonlySet<string>,
  only?: Slot,
) {
  if (only) {
    const other = editionSlotNames.find((slot) => slot !== only)!;
    return validateLocation(
      { decision: { ...record(atPath(raw, "decision")), [other]: null } },
      { ...input, [other]: null },
      session,
      returnedPaths,
    );
  }
  return validateLocation(raw, input, session, returnedPaths);
}

export function validateLocationGroups(options: GroupValidationInput) {
  validateProposalBoundary("location", options);
  const { reply, ctx, returnedPaths, only } = options;
  const location = ctx.location!;
  requireKnownReferences(
    "location",
    reply.raw,
    "pointId",
    [...location.session.points.keys()],
    "Location point",
  );
  if (
    editionSlotNames.some(
      (slot) =>
        !location.input[slot] && atPath(reply.raw, `decision.${slot}`) != null,
    )
  ) {
    failProposal(
      "Location proposal for an absent target",
      undefined,
      "location_failed",
    );
  }
  return checkGroups(
    "location",
    options,
    (group) => {
      if (group.owner !== "location") {
        return;
      }
      try {
        materializeLocationReply(
          reply.raw,
          location,
          returnedPaths,
          group.target,
        );
      } catch (error) {
        if (error instanceof LocationCountryConflictError) {
          countryConflict(error);
        }
        return error instanceof Error
          ? error.message
          : "Invalid Location group";
      }
    },
    () => {
      for (const slot of editionSlotNames) {
        if (
          location.input[slot] &&
          (!only ||
            only.has(locationGroupPath(slot)) ||
            atPath(reply.raw, `decision.${slot}`) != null)
        ) {
          checkLocationBoundary(reply.raw, slot, location);
        }
      }
    },
  );
}
