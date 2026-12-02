import {
  evidencePacket,
  topics,
  type FrozenCorpus,
} from "../../evidence/contracts";
import { savedPages } from "../../evidence/saved-pages";
import {
  assignedGroups,
  proposalGroup,
  type ProposalGroup,
} from "../../groups";
import type { PreparedProposals } from "../../proposals";
import type { RepairRecord } from "../../repairs";
import {
  assignmentPermissions,
  refreshScope,
  fieldAssignments,
} from "../assignment";
import { invokeRole, type RoleExecution } from "../invoke";
import { roleInvocationOptions, type RoleOptions } from "../options";
import { replyReferences } from "../proposal-validation";
import type { ReviewOutput, ReviewScope } from "./contracts";
import { EDITOR_PROMPT_VERSION, getEditorInstructions } from "./prompt";
import { groupProposal } from "./review";
import { editorReplySchema, validateEditorReply } from "./validate";

function selectReviewEvidence(
  corpus: FrozenCorpus,
  cited: ReadonlySet<unknown>,
  scope: ReviewScope,
) {
  const reviewsProgramme = [
    ...scope.reviewPaths.map(({ path }) => path),
    ...scope.missingGroups,
  ].some((path) => proposalGroup(path)?.owner === "classification");
  const evidence = corpus.evidence.filter(
    (item) =>
      cited.has(item.id) ||
      (reviewsProgramme &&
        (item.topics.includes("classification") ||
          item.topics.includes("description"))),
  );
  return evidencePacket({ ...corpus, evidence }, topics, {
    anchors: true,
    includeSourceUrl: false,
  }).evidence;
}

export async function runEditor(
  options: RoleOptions,
  prepared: PreparedProposals,
  scope: ReviewScope,
  repairs: RepairRecord[],
  targetedGroups?: readonly ProposalGroup[],
): Promise<RoleExecution<ReviewOutput>> {
  const { sourceFiles, tools } = await savedPages(
    options.corpus,
    options.signal,
  );
  const { evidence: proposalEvidence, ...basis } = prepared.basis;
  const cited = new Set([
    ...(targetedGroups ? [] : proposalEvidence.map(({ id }) => id)),
    ...repairs.flatMap(({ original, evidence }) => [
      ...replyReferences(original, "evidenceIds"),
      ...(evidence?.map(({ id }) => id) ?? []),
    ]),
  ]);
  const returnedGroups = [];
  for (const group of targetedGroups ?? []) {
    const evidenceIds =
      group.owner === "location"
        ? prepared.location.support[group.target]
        : undefined;
    for (const id of evidenceIds ?? []) {
      cited.add(id);
    }
    returnedGroups.push({
      path: group.path,
      proposal: groupProposal(prepared, group) ?? null,
      ...(evidenceIds?.length && { evidenceIds }),
    });
  }
  const schema = editorReplySchema(scope);
  const needsVocabulary = [
    ...scope.reviewPaths.map(({ path }) => path),
    ...scope.missingGroups,
  ].some((path) => proposalGroup(path)?.field === "classification");
  const { output: reply, ...execution } = await invokeRole({
    ...roleInvocationOptions(options, "editor"),
    role: "editor",
    version: EDITOR_PROMPT_VERSION,
    instructions: getEditorInstructions(
      Boolean(targetedGroups),
      options.input.homeScope === "it",
    ),
    input: {
      currentDate: options.context.currentDate,
      assignment: fieldAssignments(
        assignedGroups(refreshScope(options.input), prepared.targets),
        options.input.homeScope,
      ),
      permissions: assignmentPermissions(refreshScope(options.input)),
      sourceFiles,
      ...scope,
      repairs: repairs.map(({ evidence, ...repair }) => ({
        ...repair,
        ...(evidence && { evidenceIds: evidence.map(({ id }) => id) }),
      })),
      ...(targetedGroups && {
        returnedGroups,
        fixedEditions: {
          previousEdition: prepared.targets.previousEdition,
          currentOrNextEdition: prepared.targets.currentOrNextEdition,
        },
      }),
      ...(needsVocabulary && { vocabulary: options.context.terms }),
      prepared: {
        ...(!targetedGroups && {
          plan: prepared.plan,
          location: prepared.location,
        }),
        unresolved: prepared.unresolved,
        identity: {
          eventId: prepared.targets.eventId,
          observedEventName: prepared.targets.observedEventName,
          reason: prepared.targets.reason,
          evidenceIds: prepared.targets.evidenceIds,
        },
        basis,
      },
      evidence: selectReviewEvidence(options.corpus, cited, scope),
    },
    schema,
    validateReply: (reply) => validateEditorReply(schema, reply),
    tools,
    steps: 6,
  });
  if (!reply) {
    return execution;
  }
  const output: ReviewOutput = {
    decisions: [
      ...Object.entries(reply.decisions).map(([path, decision]) => ({
        path,
        ...decision,
      })),
      ...(reply.missingReturns ?? []).map((request) => ({
        ...request,
        decision: "return" as const,
      })),
    ],
  };
  return {
    ...execution,
    output,
    modelResponse: {
      text: execution.modelResponse?.text ?? null,
      object: output,
    },
  };
}
