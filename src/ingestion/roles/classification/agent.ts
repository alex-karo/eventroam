import { evidencePacket } from "../../evidence/contracts";
import { fieldAssignments, specialistChecks } from "../assignment";
import { assignedChecksSchema } from "../contracts";
import { invokeSpecialist, type RoleExecution } from "../invoke";
import { z } from "zod";
import {
  editionChronology,
  roleInvocationOptions,
  targetContext,
  type RoleRuntimeOptions,
  type SpecialistContext,
  type TargetContextSelection,
  type SavedEdition,
} from "../options";
import {
  classificationReplySchema,
  classificationSlotFor,
  type ClassificationOutput,
} from "./contracts";
import {
  CLASSIFICATION_PROMPT_VERSION,
  getClassificationInstructions,
} from "./prompt";
import {
  classificationVocabulary,
  materializeClassificationReply,
} from "./terms";
import { classificationEvidenceTopics } from "./evidence";

function classificationHistory(edition: SavedEdition) {
  return {
    ...editionChronology(edition),
    terms: edition.terms.map(({ facet, slug }) => ({ facet, slug })),
  };
}
type ClassificationInput = Pick<
  SpecialistContext,
  "corpus" | "savedEvent" | "savedEditions" | "currentDate" | "terms" | "groups"
> & {
  targets: TargetContextSelection;
};

export async function runClassification(
  options: RoleRuntimeOptions,
  {
    corpus,
    targets,
    groups,
    savedEvent: saved,
    savedEditions,
    currentDate,
    terms,
  }: ClassificationInput,
): Promise<RoleExecution<ClassificationOutput>> {
  const assigned = groups.filter((g) => g.owner === "classification");
  const has = (path: string) => assigned.some((g) => g.path === path);
  const describeFestival =
    has("event.fields.description") || has("event.fields.shortDescription");
  const classifiesEditions = assigned.some((g) => g.target !== "event");
  const conference = options.homeScope === "it";
  const slot = classificationSlotFor(conference);
  const output = classificationReplySchema.omit({
    ...(!has("event.fields.description") && { description: true as const }),
    ...(!has("event.fields.shortDescription") && {
      shortDescription: true as const,
    }),
  });
  const { output: reply, ...execution } = await invokeSpecialist({
    ...roleInvocationOptions(options, "classification"),
    referenceCorpus: corpus,
    role: "classification",
    version: CLASSIFICATION_PROMPT_VERSION,
    instructions: getClassificationInstructions(
      describeFestival,
      classifiesEditions,
      conference,
    ),
    input: {
      assignment: fieldAssignments(assigned, options.homeScope),
      assignedChecks: specialistChecks("classification", groups),
      ...(classifiesEditions && {
        targets: targetContext(
          targets,
          savedEditions,
          currentDate,
          classificationHistory,
        ),
        history: saved?.editions.map(classificationHistory),
      }),
      ...(describeFestival && {
        savedDescriptions: {
          description: saved?.description ?? null,
          shortDescription: saved?.shortDescription ?? null,
        },
      }),
      ...(classifiesEditions && {
        vocabulary: classificationVocabulary(terms, options.homeScope),
      }),
      corpus: evidencePacket(corpus, classificationEvidenceTopics(assigned)),
    },
    schema: output.extend({
      checks: assignedChecksSchema(specialistChecks("classification", groups)),
      previousEdition: has("previousEdition.fields.classification")
        ? slot
        : z.null(),
      currentOrNextEdition: has("currentOrNextEdition.fields.classification")
        ? slot
        : z.null(),
    }),
  });
  if (!reply) {
    return execution;
  }
  try {
    return {
      ...execution,
      output: materializeClassificationReply(reply, savedEditions, terms),
    };
  } catch (error) {
    return {
      ...execution,
      status: "failed",
      errors: [
        {
          code: "invalid_candidate",
          stage: "research",
          message:
            error instanceof Error ? error.message : "Invalid classification",
        },
      ],
    };
  }
}
