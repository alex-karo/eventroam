import { evidencePacket } from "../../evidence/contracts";
import { fieldAssignments, specialistChecks } from "../assignment";
import { roleEvidenceTopics, assignedChecksSchema } from "../contracts";
import { invokeSpecialist } from "../invoke";
import { z } from "zod";
import {
  editionChronology,
  roleInvocationOptions,
  targetContext,
  type RoleRuntimeOptions,
  type SavedEvent,
  type SpecialistContext,
  type TargetContextSelection,
} from "../options";
import { linksOutputSchema } from "./contracts";
import { LINKS_PROMPT_VERSION, linksInstructions } from "./prompt";

type LinksInput = Pick<
  SpecialistContext,
  "corpus" | "savedEditions" | "currentDate" | "groups"
> & {
  targets: TargetContextSelection;
  savedEventLinks: SavedEvent["links"] | undefined;
};

export function runLinks(
  options: RoleRuntimeOptions,
  {
    corpus,
    targets,
    groups,
    savedEventLinks,
    savedEditions,
    currentDate,
  }: LinksInput,
) {
  const assignedChecks = specialistChecks("links", groups);
  const assigned = groups.filter((g) => g.owner === "links");
  const has = (field: string) => assigned.some((g) => g.field === field);
  const event = linksOutputSchema.shape.event;
  const socials = event.shape.socials.pick(
    Object.fromEntries(
      Object.keys(event.shape.socials.shape)
        .filter((key) => has(`links.socials.${key}`))
        .map((key) => [key, true]),
    ) as Record<keyof typeof event.shape.socials.shape, true>,
  );
  const permissions = { fields: assigned.map((g) => g.path) };
  return invokeSpecialist({
    ...roleInvocationOptions(options, "links"),
    referenceCorpus: corpus,
    role: "links",
    version: LINKS_PROMPT_VERSION,
    instructions: linksInstructions,
    input: {
      assignment: fieldAssignments(assigned, options.homeScope),
      assignedChecks,
      targets: targetContext(targets, savedEditions, currentDate, (saved) => ({
        ...editionChronology(saved),
        links: saved.links,
      })),
      permissions,
      savedEventLinks,
      corpus: evidencePacket(corpus, roleEvidenceTopics.links, {
        anchors: true,
      }),
    },
    schema: linksOutputSchema.extend({
      checks: assignedChecksSchema(assignedChecks),
      event: has("links.website")
        ? event.extend({ socials })
        : event.omit({ website: true }).extend({ socials }),
      currentOrNextEdition:
        has("links.tickets") && targets.currentOrNextEdition
          ? linksOutputSchema.shape.currentOrNextEdition
          : z.null(),
    }),
  });
}
