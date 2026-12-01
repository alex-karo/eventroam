import { assignedGroups } from "../../groups";
import { fieldAssignments } from "../assignment";
import { z } from "zod";
import {
  scopes,
  scheduleStatuses,
  type HomeScope,
} from "@/catalog/domain/vocabulary";
import type { SpecialistContext } from "../options";
import { editionSlotNames } from "../../research/contracts";
import { proposedChronology } from "../../research/guards";
import { evidencePacket } from "../../evidence/contracts";
import { precisionSchema } from "./contracts";
import { previousPoint } from "./geometry";
const placeSchema = z.strictObject({
  venueName: z.string().nullable(),
  venueAddress: z.string().nullable(),
  locality: z.string().nullable(),
  administrativeArea: z.string().nullable(),
  countryCode: z.string().nullable(),
});
export const savedLocationSchema = placeSchema.extend({
  id: z.string(),
  eventId: z.string(),
  editionKey: z.string(),
  version: z.number().int().positive(),
  editionYear: z.number().int().nullable(),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  scheduleStatus: z.enum(scheduleStatuses),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  coordinatePrecision: z.enum(["unknown", ...precisionSchema.options]),
});

const targetSchema = z.strictObject({
  editionKey: z.string(),
  editionYear: z.number().int().nullable(),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  scheduleStatus: z.enum(scheduleStatuses),
  saved: savedLocationSchema.nullable(),
  previousPoint: savedLocationSchema.nullable(),
});
export const locationInputSchema = z.strictObject({
  homeScope: z.enum(scopes).optional(),
  festival: z.strictObject({
    name: z.string(),
    summary: z.string().nullable(),
    format: z.array(z.string()),
  }),
  assignment: z.array(z.json()).optional(),
  currentDate: z.string(),
  countryBaseline: z.string().nullable(),
  sources: z.array(
    z.strictObject({ url: z.string(), information: z.string() }),
  ),
  history: z.array(savedLocationSchema),
  evidence: z.array(z.json()),
  selection: z.json(),
  previousEdition: targetSchema.nullable(),
  currentOrNextEdition: targetSchema.nullable(),
});
export type LocationInput = z.infer<typeof locationInputSchema>;
export type LocationTarget = z.infer<typeof targetSchema>;
export const locationEvidenceTopics = [
  "location",
  "description",
  "dates",
  "identity",
] as const;

type LocationEvidence = Pick<
  SpecialistContext,
  | "targets"
  | "corpus"
  | "currentDate"
  | "savedEditions"
  | "savedEvent"
  | "scope"
> & { homeScope?: HomeScope };

export function buildLocationInput({
  targets,
  corpus,
  currentDate,
  scope,
  savedEditions,
  savedEvent: event,
  homeScope,
}: LocationEvidence): LocationInput {
  const history =
    event?.editions.map((edition) =>
      savedLocationSchema.strip().parse(edition),
    ) ?? [];
  const packet = evidencePacket(corpus, locationEvidenceTopics);
  const groups = assignedGroups(scope, targets).filter(
    (group) => group.owner === "location",
  );
  const isConference = (homeScope ?? event?.homeScope) === "it";
  const result: LocationInput = {
    ...(isConference && { homeScope: "it" }),
    festival: {
      name: targets.observedEventName,
      summary: event?.description ?? null,
      format: [],
    },
    assignment: fieldAssignments(
      groups,
      homeScope ?? event?.homeScope ?? undefined,
    ),
    currentDate,
    countryBaseline: isConference
      ? null
      : (history.find((edition) => edition.countryCode)?.countryCode ?? null),
    sources: corpus.sources
      .filter((source) => source.overview)
      .map((source) => ({
        url: source.finalUrl,
        information: source.overview!,
      })),
    history,
    evidence: packet.evidence,
    selection: {
      reason: targets.reason,
      evidenceIds: targets.evidenceIds,
      unresolved: targets.unresolved,
      ...Object.fromEntries(
        editionSlotNames.map((slot) => [
          slot,
          targets[slot]
            ? {
                editionKey: targets[slot].editionKey,
                reason: targets[slot].reason,
                evidenceIds: targets[slot].evidenceIds,
              }
            : null,
        ]),
      ),
    },
    previousEdition: null,
    currentOrNextEdition: null,
  };
  for (const slot of editionSlotNames) {
    const selected = targets[slot];
    if (!selected || !groups.some((group) => group.target === slot)) {
      continue;
    }
    const edition = savedEditions[slot];
    const saved = edition ? savedLocationSchema.strip().parse(edition) : null;
    const status = selected.fields.scheduleStatus;
    const target: LocationTarget = {
      editionKey: selected.editionKey,
      ...proposedChronology(selected, edition),
      scheduleStatus:
        status?.action === "set"
          ? status.value
          : (saved?.scheduleStatus ?? "announced"),
      saved,
      previousPoint: null,
    };
    target.previousPoint = previousPoint(
      {
        ...target,
        id: saved?.id ?? `$${slot}`,
        eventId: event?.id ?? "$event",
        latitude: saved?.latitude ?? null,
        longitude: saved?.longitude ?? null,
      },
      history,
    );
    result[slot] = target;
  }
  return locationInputSchema.parse(result);
}
