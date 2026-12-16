import {
  INGESTION_REPORT_VERSION,
  type CatalogResearchInput,
  type CatalogResearchResult,
  type IngestionData,
} from "./contracts";
import {
  assignedGroups,
  canonicalQuestions,
  proposalGroup,
  questionMatchesGroup,
  scopeGroups,
  type ProposalGroup,
} from "./groups";
import type { ResearchBudgetSnapshot, ResearchLimits } from "./runtime/budget";
import type { ResearchConfig } from "./runtime/config";
import type { SourceReadMetadata } from "./tools/read-page/contracts";
import type { ResearchQuestion } from "./research/contracts";
import type { CheckFinding } from "./roles/contracts";
import type { RepairRecord } from "./repairs";
import { preparationDiagnostics, readyCatalogPlan } from "./pipeline";
import {
  assignmentPermissions,
  buildAssignment,
  identityAndSelectionChecks,
  refreshScope,
  selectionCheck,
} from "./roles/assignment";
import { scopeLabel, normalizeScope } from "./scope";
import { PROMPT_VERSIONS } from "./roles/versions";
import { LOCATION_PROMPT_VERSION } from "./roles/location/prompt";
import type { Targets } from "./roles/general/contracts";
import { locationTextFields } from "./roles/location/contracts";

export type ReportRun = {
  runId: string;
  traceId?: string;
  input: CatalogResearchInput;
  config: Pick<ResearchConfig, "model" | "locationModel" | "reasoningEffort">;
  limits: ResearchLimits;
  repairs: readonly RepairRecord[];
  budget: ResearchBudgetSnapshot;
  started: number;
  finished: number;
};

export function buildResearchReport(
  data: Readonly<IngestionData>,
  {
    runId,
    traceId,
    input,
    config,
    limits,
    repairs,
    budget,
    started,
    finished,
  }: ReportRun,
): CatalogResearchResult {
  const {
    context,
    general,
    specialists,
    corpus,
    location,
    applied,
    errors,
    reads,
  } = data;
  const diagnostics = preparationDiagnostics(data);
  const plan = readyCatalogPlan(data);
  const outcome = data.outcome ?? "failed";
  const { researchStatus, unresolved, inputDuplicate, scopeResults } =
    assessResearch(data, input, repairs, diagnostics?.matchedEventId);
  const operations = plan?.operations ?? [];
  const receipts = applied?.operations ?? [];
  const references = applied?.references ?? {};
  const changes = (applied?.changes ?? []).flatMap((change) =>
    change.changedFields.map((field) => ({
      subject: change.editionId ?? change.eventId ?? "",
      field: field.field,
      oldValue: field.oldValue,
      newValue: field.newValue,
      explanations:
        plan?.fieldMetadata[change.operationKey]?.[field.field]?.explanations ??
        [],
    })),
  );
  const eventId =
    diagnostics?.matchedEventId ?? references.event ?? input.eventId;
  return {
    schemaVersion: INGESTION_REPORT_VERSION,
    ...(traceId ? { traceId } : {}),
    homeScope: input.homeScope ?? "festivals",
    ...(input.mode === "add" && { input: input.input }),
    scope: scopeLabel(input),
    effectiveScope:
      input.effectiveScope ?? normalizeScope(input.scope, input.homeScope),
    scopeResults,
    currentDate: context?.currentDate ?? null,
    limits,
    runId,
    mode: input.mode,
    outcome,
    researchStatus,
    ...(inputDuplicate ? { inputDuplicate } : {}),
    eventId,
    modelResponse: reportResponse(general),
    classificationResponse: reportResponse(specialists.classification),
    editorResponse: null,
    ...(repairs.length > 0 && {
      repairs: repairs.map((entry) => ({
        ...entry,
        target: {
          ...entry.target,
          eventId: entry.target.eventId ?? eventId ?? null,
        },
      })),
    }),
    editorStatus: "not_run",
    editorPromptVersion: "",
    operations,
    receipts,
    references,
    changes,
    sources: reads.map(safeSource),
    sourceSummaries: (corpus?.sources ?? []).flatMap(
      ({ finalUrl, overview }) =>
        overview ? [{ url: finalUrl, information: overview }] : [],
    ),
    errors,
    unresolved,
    eventNameMismatch: diagnostics?.eventNameMismatch ?? null,
    budget,
    locationResponse: reportResponse(location),
    locationStatus: location.status,
    locationPromptVersion: LOCATION_PROMPT_VERSION,
    locationModelVersion: config.locationModel ?? config.model,
    geocoding: {
      observations: location.observations,
      points: location.points,
    },
    modelVersion: config.model,
    reasoningEffort: config.reasoningEffort ?? null,
    promptVersion: PROMPT_VERSIONS.general,
    durationMs: finished - started,
  };
}

function reportResponse(execution?: {
  status: string;
  responseFailed?: true;
  modelResponse: { text: string | null; object: unknown } | null;
}) {
  const response = execution?.modelResponse;
  if (!response) {
    return null;
  }
  return execution.status === "success" && !execution.responseFailed
    ? { object: response.object }
    : response;
}

function assessResearch(
  data: Readonly<IngestionData>,
  input: CatalogResearchInput,
  repairs: readonly RepairRecord[],
  matchedEventId: string | undefined,
) {
  const latestRepairs = new Map(repairs.map((entry) => [entry.path, entry]));
  const { openQuestions, repairFailures } = repairQuestions(
    data.unresolved,
    latestRepairs,
  );
  const questions = [...openQuestions, ...repairFailures];
  const collection = assessCollection(data, input);
  const interpretation = assessInterpretation(data, input, questions);
  const unresolved = [...questions, ...collection.unresolved];
  const incomplete =
    repairFailures.length > 0 ||
    collection.incomplete ||
    interpretation.incomplete;
  const inputDuplicate = matchedInputDuplicate(data, input, matchedEventId);
  let researchStatus: CatalogResearchResult["researchStatus"];
  if (inputDuplicate) {
    researchStatus = "success";
  } else if (
    !data.corpus?.evidence.length ||
    data.research.status !== "success"
  ) {
    researchStatus = "failed";
  } else {
    researchStatus = incomplete ? "partial" : "success";
  }

  return {
    researchStatus,
    inputDuplicate,
    scopeResults: interpretation.scopeResults,
    unresolved: [
      ...unresolved,
      ...interpretation.unresolved.filter(
        (gap) =>
          !unresolved.some((question) => question.message === gap.message),
      ),
    ],
  };
}

function assessCollection(
  { context, research, corpus, general }: Readonly<IngestionData>,
  input: CatalogResearchInput,
) {
  const collectionChecks = research.output?.checks ?? [];
  const targets =
    general.output?.decision === "targets" ? general.output : null;
  const blockers = collectionChecks.flatMap<ResearchQuestion>(
    ({ check, blocker }) => {
      if (!blocker) {
        return [];
      }
      const group = proposalGroup(check);
      const editionKey =
        group && group.target !== "event"
          ? targets?.[group.target]?.editionKey
          : undefined;
      return [
        {
          field: check,
          ...(editionKey && { editionKey }),
          message: `${check}: ${blocker}`,
        },
      ];
    },
  );
  const missingCollectionChecks = context
    ? buildAssignment(input, context).checks.filter(
        ({ key, ...field }) =>
          !("required" in field && field.required === false) &&
          !collectionChecks.some((check) => check.check === key),
      )
    : [];
  return {
    incomplete:
      blockers.length > 0 ||
      missingCollectionChecks.length > 0 ||
      corpus?.sources.some(
        (source) => source.status === "ok" && source.processing !== "complete",
      ),
    unresolved: [
      ...blockers,
      ...(research.output
        ? missingCollectionChecks.map(({ key }) => ({
            message: `Collection check ${key} was not returned.`,
          }))
        : []),
    ],
  };
}

function assessInterpretation(
  data: Readonly<IngestionData>,
  input: CatalogResearchInput,
  questions: readonly ResearchQuestion[],
) {
  const results = scopeResults(data, input, questions);
  const unfinishedFields = results.fields.filter(
    (field) => field.required && field.interpretation !== "verified",
  );
  const roleGaps =
    data.general.output?.decision === "targets"
      ? [
          ...unfinishedFields.map((field) => ({
            message: field.explanation
              ? `${field.path}: ${field.explanation}`
              : `Interpretation check ${field.path} was not returned.`,
          })),
          ...selectionQuestions(input, data.general.output, questions),
        ]
      : [];
  return {
    scopeResults: results,
    incomplete:
      data.general.output?.decision === "uncertain" ||
      unfinishedFields.length > 0 ||
      roleGaps.length > 0,
    unresolved: roleGaps,
  };
}

function matchedInputDuplicate(
  data: Readonly<IngestionData>,
  input: CatalogResearchInput,
  matchedEventId: string | undefined,
) {
  const duplicate = data.context?.inputDuplicate;
  return input.mode === "add" &&
    data.outcome === "skipped" &&
    data.errors.length === 0 &&
    duplicate &&
    matchedEventId === duplicate.eventId
    ? duplicate
    : undefined;
}

function repairQuestions(
  questions: readonly ResearchQuestion[],
  latestRepairs: ReadonlyMap<string, RepairRecord>,
) {
  const openQuestions = questions.filter(({ field, editionKey, message }) => {
    const question = { field, editionKey };
    const repair = [...latestRepairs.values()].find((entry) => {
      const group = proposalGroup(entry.path);
      return (
        group && questionMatchesGroup(question, group, entry.target.editionKey)
      );
    });
    const reason = repair?.omissionReason?.trim();
    const settled =
      repair &&
      reason &&
      repair.decision?.decision !== "reject" &&
      !repair.failure &&
      repair.revision === null &&
      (editionKey === undefined || editionKey === repair.target.editionKey) &&
      message.trim() === reason;
    return !settled;
  });
  const repairFailures = [...latestRepairs.values()].flatMap(
    ({ path, target, failure, decision }) =>
      failure && decision?.decision === "reject"
        ? [
            {
              field: path,
              ...(target.editionKey && { editionKey: target.editionKey }),
              message: failure.message,
            },
          ]
        : [],
  );
  return { openQuestions, repairFailures };
}

function selectionQuestions(
  input: CatalogResearchInput,
  targets: Targets,
  unresolved: readonly ResearchQuestion[],
) {
  const permissions = assignmentPermissions(refreshScope(input));
  return identityAndSelectionChecks(permissions).flatMap((key) => {
    const question = unresolved.find(({ field }) => field === key);
    if (question) {
      return [{ message: `${key}: ${question.message}` }];
    }
    const finding = targets.checks.find((check) => check.check === key);
    return finding?.finding === "verified"
      ? []
      : [
          {
            message: finding?.explanation
              ? `${key}: ${finding.explanation}`
              : `Interpretation check ${key} was not returned.`,
          },
        ];
  });
}

function safeSource(read: SourceReadMetadata) {
  return {
    attemptedUrl: read.attemptedUrl,
    finalUrl: read.finalUrl,
    retrievedAt: read.retrievedAt,
    outcome: read.status,
    ...(read.reasonCode ? { reason: read.reasonCode } : {}),
  };
}

const optionalLocationQuestions = new Set<string>([
  ...locationTextFields.filter((field) => field !== "countryCode"),
  "coordinates",
]);

type ScopeResults = CatalogResearchResult["scopeResults"];
type EditionSlot = keyof ScopeResults["targets"];
type Interpretation = Pick<
  ScopeResults["fields"][number],
  "interpretation" | "explanation"
>;

function targetResult(
  slot: EditionSlot,
  groups: readonly ProposalGroup[],
  targets: Targets | null,
): ScopeResults["targets"][EditionSlot] {
  if (!groups.some((group) => group.target === slot)) {
    return { status: "not_requested" };
  }
  if (!targets) {
    return { status: "not_run" };
  }
  const selected = targets[slot];
  if (selected) {
    return { status: "resolved", editionKey: selected.editionKey };
  }
  const check = selectionCheck[slot];
  return {
    status: targets.checks.some(
      (finding) => finding.check === check && finding.finding === "verified",
    )
      ? "absent"
      : "unresolved",
  };
}

function locationInterpretation(
  slot: EditionSlot,
  targets: Targets | null,
  location: IngestionData["location"],
): Interpretation {
  const target = targets?.[slot];
  const complete =
    target &&
    location.status === "success" &&
    location.materialized?.slots[slot] &&
    !location.materialized.unresolved.some(
      (question) =>
        question.editionKey === target.editionKey &&
        !optionalLocationQuestions.has(question.field ?? ""),
    );
  if (complete) {
    return { interpretation: "verified" };
  }
  return {
    interpretation: location.status === "not_run" ? "not_run" : "unfinished",
  };
}

function findingExplanation(
  homeScope: CatalogResearchInput["homeScope"],
  field: ProposalGroup["field"],
  corpus: IngestionData["corpus"],
  finding: CheckFinding | undefined,
  question: ResearchQuestion | undefined,
) {
  if (field.startsWith("links.") && finding && question) {
    return [...new Set([question.message, finding.explanation])].join("\n");
  }
  if (homeScope !== "it" || field !== "classification" || !finding || !corpus) {
    return question?.message ?? finding?.explanation;
  }
  // Keep source passages in the private check when a repair rewrites its explanation.
  const citations = corpus.evidence
    .filter((item) => finding.evidenceIds.includes(item.id))
    .map((item) => {
      const source = corpus.sources.find(({ id }) => id === item.sourceId)!;
      return `${source.finalUrl} — ${item.quote}`;
    });
  return [
    ...new Set(
      [question?.message, finding.explanation, ...citations].filter(Boolean),
    ),
  ].join("\n");
}

function fieldInterpretation(
  group: ProposalGroup,
  targets: Targets | null,
  targetResults: ScopeResults["targets"],
  data: Readonly<IngestionData>,
  questions: readonly ResearchQuestion[],
  homeScope: CatalogResearchInput["homeScope"],
): Interpretation {
  if (
    group.target !== "event" &&
    targetResults[group.target].status === "absent"
  ) {
    return { interpretation: "verified" };
  }
  if (group.owner === "location") {
    return locationInterpretation(group.target, targets, data.location);
  }
  const execution =
    group.owner === "general" ? data.general : data.specialists[group.owner];
  const output = execution?.output as
    { checks?: CheckFinding[]; unresolved?: ResearchQuestion[] } | undefined;
  const finding = output?.checks?.find((c) => c.check === group.path);
  const question = canonicalQuestions(
    output?.unresolved ?? [],
    group.owner,
    targets ?? undefined,
  ).find(
    (q) =>
      questionMatchesGroup(
        q,
        group,
        group.target === "event"
          ? undefined
          : targets?.[group.target]?.editionKey,
      ) &&
      questions.some(
        (open) =>
          open.field === q.field &&
          open.editionKey === q.editionKey &&
          open.message === q.message,
      ),
  );
  const explanation = findingExplanation(
    homeScope,
    group.field,
    data.corpus,
    finding,
    question,
  );
  return {
    interpretation: question ? "unfinished" : (finding?.finding ?? "not_run"),
    ...(explanation && { explanation }),
  };
}

function scopeResults(
  data: Readonly<IngestionData>,
  input: CatalogResearchInput,
  questions: readonly ResearchQuestion[],
): ScopeResults {
  const scope = refreshScope(input);
  const groups = scopeGroups(scope);
  const targets =
    data.general.output?.decision === "targets" ? data.general.output : null;
  const targetResults = {
    previousEdition: targetResult("previousEdition", groups, targets),
    currentOrNextEdition: targetResult("currentOrNextEdition", groups, targets),
  };
  const fields = groups.map((group) => {
    const collection = data.research.output?.checks.find(
      (c) => c.check === group.path,
    );
    return {
      path: group.path,
      required: group.required ?? true,
      collection: collection
        ? { sourceIds: collection.sourceIds, blocker: collection.blocker }
        : null,
      ...fieldInterpretation(
        group,
        targets,
        targetResults,
        data,
        questions,
        input.homeScope,
      ),
    };
  });
  const assigned = assignedGroups(scope, targets ?? undefined);
  const roleResult = (
    role: "tickets" | "classification" | "links" | "location",
  ) => ({
    status:
      role === "location"
        ? data.location.status
        : (data.specialists[role]?.status ?? "not_run"),
    ...(!assigned.some((group) => group.owner === role) && {
      skipReason: groups.some((g) => g.owner === role)
        ? "No resolved assigned target"
        : "No assigned fields",
    }),
  });
  return {
    targets: targetResults,
    fields,
    roles: {
      tickets: roleResult("tickets"),
      classification: roleResult("classification"),
      links: roleResult("links"),
      location: roleResult("location"),
    },
  };
}
