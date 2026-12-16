import type { CatalogAttempt } from "./attempt";
import type { IngestionData } from "./contracts";
import { canonicalQuestions } from "./groups";
import { assembleProposals, type SpecialistOutputs } from "./proposals";
import type { SpecialistContext } from "./roles/options";
import {
  specialistFailures,
  specialistRoles,
  specialistResultsSchema,
} from "./specialist-results";
import { logPreparation } from "./workflow-logging";

export function prepareSpecialistProposals(
  owned: CatalogAttempt,
  data: IngestionData,
  signal: AbortSignal,
  inputData: unknown,
) {
  const selection = owned.specialistContext;
  if (!selection || data.outcome !== null) {
    return null;
  }
  const parsed = specialistResultsSchema.safeParse(inputData);
  if (!parsed.success) {
    data.errors.push({
      code: "workflow_failed",
      stage: "workflow",
      message: "Specialist results are missing or invalid",
    });
    data.outcome = "failed";
    return null;
  }
  const results = parsed.data;
  const supplementalEvidence = specialistRoles.flatMap(
    (role) => results[role].supplementalEvidence ?? [],
  );
  const corpus = {
    ...selection.corpus,
    evidence: [...selection.corpus.evidence, ...supplementalEvidence],
  };
  data.corpus = corpus;
  for (const role of ["tickets", "classification", "links"] as const) {
    data.specialists[role] = results[role];
  }
  if (results.location.status !== "not_run") {
    data.location = results.location;
  }
  const failures = specialistFailures(results, selection.specialists);
  if (failures.length) {
    data.errors.push(...failures);
    data.unresolved.push(
      ...canonicalQuestions(
        data.location.materialized?.unresolved ?? [],
        "location",
        selection.targets,
      ),
      ...specialistRoles.flatMap((owner) => {
        const execution = results[owner];
        return execution.status === "success" && "output" in execution
          ? canonicalQuestions(
              execution.output.unresolved,
              owner,
              selection.targets,
            )
          : [];
      }),
    );
    data.outcome = "failed";
    return results;
  }
  signal.throwIfAborted();
  const { tickets, classification, links } = results;
  return assemblePreparedProposals(
    owned,
    data,
    { ...selection, corpus },
    {
      tickets: tickets.status === "success" ? tickets.output : null,
      classification:
        classification.status === "success" ? classification.output : null,
      links:
        links.status === "success"
          ? links.output
          : {
              event: { socials: {} },
              currentOrNextEdition: null,
              checks: [],
              unresolved: [],
            },
    },
  );
}

function assemblePreparedProposals(
  owned: CatalogAttempt,
  data: IngestionData,
  selection: SpecialistContext,
  outputs: SpecialistOutputs,
) {
  const oldQuestions = selection.targets.unresolved;
  data.prepared = assembleProposals({
    selection,
    ...outputs,
    location: data.location.materialized ?? {
      support: {},
      slots: {},
      previousPoints: [],
      unresolved: [],
    },
    points: data.location.points,
    returnedPaths: owned.repairs.returnedPaths,
    rejectedPaths: owned.repairs.rejectedPaths,
  });
  logPreparation(owned.trace?.log, data.prepared, selection.targets);
  if (data.prepared.status !== "continue") {
    data.outcome = "failed";
    data.errors.push(...data.prepared.diagnostics.errors);
  } else {
    data.unresolved = [
      ...data.unresolved.filter(
        (entry) =>
          !oldQuestions.some(
            (question) =>
              question.message === entry.message &&
              question.field === entry.field &&
              question.editionKey === entry.editionKey,
          ),
      ),
      ...data.prepared.value.unresolved,
    ];
  }
  return data.prepared;
}
