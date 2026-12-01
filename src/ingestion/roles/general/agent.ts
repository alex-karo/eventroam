import { evidencePacket } from "../../evidence/contracts";
import { scopeGroups } from "../../groups";
import { z } from "zod";
import { roleEvidenceTopics, assignedChecksSchema } from "../contracts";
import { invokeRole } from "../invoke";
import {
  buildAssignment,
  generalChecks,
  refreshScope,
  fieldAssignments,
} from "../assignment";
import {
  editionChronology,
  roleInvocationOptions,
  type RoleOptions,
} from "../options";
import {
  generalOutputSchema,
  targetSchema,
  generalFieldsSchema,
} from "./contracts";
import {
  GENERAL_PROMPT_VERSION,
  generalInstructions,
  conferenceGeneralInstructions,
} from "./prompt";

export function runGeneral(options: RoleOptions) {
  const savedEvent = options.context.catalog.at(0);
  const { identityTask, identityContext, currentDate, permissions } =
    buildAssignment(options.input, options.context);
  const scope = refreshScope(options.input);
  const groups = scopeGroups(scope);
  const checks = generalChecks(scope);
  const [uncertain, selected] = generalOutputSchema.options;
  const target = (slot: "previousEdition" | "currentOrNextEdition") => {
    if (!permissions[slot]) {
      return z.null();
    }
    const fields = groups
      .filter((g) => g.target === slot && g.owner === "general")
      .map((g) => g.field);
    return targetSchema
      .extend({
        fields: generalFieldsSchema.pick(
          Object.fromEntries(fields.map((f) => [f, true])) as Record<
            keyof typeof generalFieldsSchema.shape,
            true
          >,
        ),
      })
      .nullable()
      .describe(selected.shape[slot].description!);
  };
  const it = options.input.homeScope === "it";
  const schema = z.discriminatedUnion("decision", [
    it ? uncertain.omit({ festivalCountries: true }) : uncertain,
    (it ? selected.omit({ festivalCountries: true }) : selected).extend({
      previousEdition: target("previousEdition"),
      currentOrNextEdition: target("currentOrNextEdition"),
      checks: assignedChecksSchema(checks),
    }),
  ]);
  return invokeRole({
    ...roleInvocationOptions(options, "general"),
    role: "general",
    version: GENERAL_PROMPT_VERSION,
    instructions: it ? conferenceGeneralInstructions : generalInstructions,
    input: {
      assignment: {
        identityTask,
        identityContext,
        currentDate,
        permissions,
        fields: fieldAssignments(
          groups.filter((g) => g.owner === "general"),
          options.input.homeScope,
        ),
      },
      assignedChecks: checks,
      savedEvent: savedEvent && {
        id: savedEvent.id,
        canonicalName: savedEvent.canonicalName,
        aliases: savedEvent.aliases,
        version: savedEvent.version,
        publicationState: savedEvent.publicationState,
        links: savedEvent.links
          .filter((link) => link.official)
          .map(({ kind, url }) => ({ kind, url })),
        editions: savedEvent.editions.map((edition) => ({
          ...editionChronology(edition),
          id: edition.id,
          eventId: edition.eventId,
          version: edition.version,
          displayName: edition.displayName,
          dateState: edition.dateState,
          timeZone: edition.timeZone,
          sizeEstimate: edition.sizeEstimate,
          ...(it && {
            attendanceMode: edition.attendanceMode,
            languages: edition.languages,
          }),
          countryCode: edition.countryCode,
          locality: edition.locality,
          venueName: edition.venueName,
          venueAddress: edition.venueAddress,
          publicationState: edition.publicationState,
        })),
      },
      corpus: evidencePacket(
        options.corpus,
        it
          ? [...roleEvidenceTopics.general, "tickets"]
          : roleEvidenceTopics.general,
      ),
    },
    schema,
  });
}
