import { generalScopeAssignment } from "@/ingestion/roles/assignment";
import { atPath, proposalGroup, setPath } from "@/ingestion/groups";
import type { ScopeRequest } from "@/ingestion/scope";
import { Mastra } from "@mastra/core/mastra";
import { createWorkflowStorage } from "@/ingestion/runtime/workflow-storage";
import { trackFixtureWorkflowStore } from "./workflow-stores";
import { locationTextFields } from "@/ingestion/roles/location/contracts";
import type { LocationInput } from "@/ingestion/roles/location/input";
import type {
  LocationFields,
  LocationOutput,
} from "@/ingestion/roles/location/contracts";
import type { ResearchDependencies } from "@/ingestion/contracts";
import type { GenerateRole, Role } from "@/ingestion/roles/invoke";
import type { Targets } from "@/ingestion/roles/general/contracts";
import type { CheckFinding } from "@/ingestion/roles/contracts";
import type { ClassificationOutput } from "@/ingestion/roles/classification/contracts";
import { topics } from "@/ingestion/evidence/contracts";
import type { SegmentSelection } from "@/ingestion/evidence/segments";
import {
  runCatalogResearch,
  createCatalogIngestionWorkflow,
} from "@/ingestion/workflow";

export const fixtureUrl = "https://example.org/";
export const fixtureReason = "The official source states this fact.";
export const fixtureEvidence = ["s1-e1"];
export function set<T>(
  value: T,
  reason = fixtureReason,
  evidenceIds = fixtureEvidence,
) {
  return {
    action: "set" as const,
    finding: "verified" as const,
    value,
    reason,
    evidenceIds,
  };
}
export function clear(reason = fixtureReason, evidenceIds = fixtureEvidence) {
  return {
    action: "clear" as const,
    finding: "verified" as const,
    reason,
    evidenceIds,
  };
}
export function keep(reason = fixtureReason, evidenceIds: string[] = []) {
  return {
    action: "keep" as const,
    finding: "verified" as const,
    reason,
    evidenceIds,
  };
}

export function withAssignedKeeps<T>(
  answer: T,
  assignment: readonly { key: string }[],
): T {
  for (const { key } of assignment) {
    const group = proposalGroup(key);
    if (!group || (group.target !== "event" && !atPath(answer, group.target))) {
      continue;
    }
    if (!atPath(answer, group.rawPath)) {
      setPath(answer, group.rawPath, keep());
    }
  }
  return answer;
}
export function fixtureTargets(
  eventId: string | null = null,
  scope: ScopeRequest = "full",
  assignment?: { fields: readonly { key: string }[]; checks: string[] },
): Targets {
  if (!assignment) {
    const { generalGroups, checks } = generalScopeAssignment(scope);
    assignment = {
      fields: generalGroups.map(({ path }) => ({ key: path })),
      checks,
    };
  }
  const assignedFields = new Set(assignment.fields.map(({ key }) => key));
  const answer: Targets = {
    decision: "targets",
    eventId,
    observedEventName: "Example Fest",
    reason: fixtureReason,
    evidenceIds: fixtureEvidence,
    previousEdition: null,
    currentOrNextEdition: assignment.checks.includes("currentAnnouncement")
      ? {
          editionKey: "2027",
          reason: fixtureReason,
          evidenceIds: fixtureEvidence,
          fields: {
            ...(assignedFields.has("currentOrNextEdition.fields.year") && {
              year: set(2027),
            }),
            ...(assignedFields.has("currentOrNextEdition.fields.dates") && {
              dates: set({
                startsOn: "2027-07-01",
                endsOn: "2027-07-03",
                state: "confirmed" as const,
              }),
            }),
          },
        }
      : null,
    checks: fixtureChecks(assignment.checks),
    unresolved: [],
  };
  return withAssignedKeeps(answer, assignment.fields);
}
export function fixtureChecks(
  keys: string[],
  finding: CheckFinding["finding"] = "verified",
): CheckFinding[] {
  return keys.map((check) => ({
    check,
    finding,
    explanation: fixtureReason,
    evidenceIds: [],
    sourceIds: [],
  }));
}
export async function fixtureTool(
  context: Parameters<GenerateRole>[2],
  name: string,
  args: unknown,
): Promise<unknown> {
  const tool = context.tools?.[name] as {
    execute: (args: unknown, context: unknown) => Promise<unknown>;
  };
  return tool.execute(args, {});
}
export function wholeNumberedPage(page: string): SegmentSelection {
  const end = Number([...page.matchAll(/^(\d+)\|/gm)].at(-1)?.[1]);
  if (!end) {
    throw new Error("Reader fixture needs a numbered page");
  }
  return end === 1 ? 1 : { start: 1, end };
}

/** These answers use the current role contracts. Each override is one role response. */
export function fixtureRoleGenerator(
  responses: Partial<Record<Role, unknown | GenerateRole>> = {},
): GenerateRole {
  return async (role, prompt, call) => {
    const data = JSON.parse(prompt);
    if (role in responses) {
      const response = responses[role];
      return typeof response === "function"
        ? response(role, prompt, call)
        : response;
    }
    if (role === "reader") {
      return {
        overview: "Explicit fixture source",
        coverage: { found: [], notPublished: [] },
        topics: [...topics],
        statedYears: [],
        limitations: [],
        evidence: [
          { quote: wholeNumberedPage(data.page), topics: [...topics] },
        ],
      };
    }
    if (role === "research") {
      await fixtureTool(call, "inspectPage", {
        url: data.knownLinks[0]?.url ?? fixtureUrl,
      });
      return {
        checks: data.checks.map(({ key }: { key: string }) => ({
          check: key,
          sourceIds: ["s1"],
          blocker: null,
        })),
        unresolved: [],
      };
    }
    if (role === "general") {
      const { identityContext, fields } = data.assignment;
      const result = fixtureTargets(identityContext.eventId, undefined, {
        fields,
        checks: data.assignedChecks,
      });
      result.observedEventName =
        identityContext.requestedName ?? result.observedEventName;
      return result;
    }
    if (role === "tickets") {
      return withAssignedKeeps(
        { currentOrNextEdition: {}, unresolved: [] },
        data.assignment,
      );
    }
    if (role === "classification") {
      const assigned = (slot: string) =>
        data.assignment.some(
          ({ target }: { target: string }) => target === slot,
        );
      return withAssignedKeeps(
        {
          previousEdition: assigned("previousEdition") ? {} : null,
          currentOrNextEdition: assigned("currentOrNextEdition") ? {} : null,
          unresolved: [],
        },
        data.assignment,
      );
    }
    return withAssignedKeeps(
      {
        event: { socials: {} },
        currentOrNextEdition: data.targets?.currentOrNextEdition ? {} : null,
        unresolved: [],
      },
      data.assignment,
    );
  };
}
export function fixtureDescriptionRole(
  texts: Pick<ClassificationOutput, "description" | "shortDescription">,
): GenerateRole {
  return async (role, prompt, call) => ({
    ...((await fixtureRoleGenerator()(
      role,
      prompt,
      call,
    )) as ClassificationOutput),
    ...texts,
  });
}

export const generateFixtureLocation: NonNullable<
  ResearchDependencies["generateLocation"]
> = async (prompt) => fixtureLocationPlan(JSON.parse(prompt));
export function fixtureLocationPlan(input: LocationInput): LocationOutput {
  const slot = (name: "previousEdition" | "currentOrNextEdition") =>
    input[name]
      ? {
          fields: Object.fromEntries(
            locationTextFields.map((key) => [
              key,
              { action: "keep", reason: "Preserve saved place" },
            ]),
          ) as LocationFields,
          coordinates: {
            action: "keep" as const,
            reason: "Preserve saved point",
          },
          evidenceIds: [],
          unresolved: [],
        }
      : null;
  return {
    decision: {
      status: "ready",
      previousEdition: slot("previousEdition"),
      currentOrNextEdition: slot("currentOrNextEdition"),
    },
  };
}
export const approveRoleDecisions: NonNullable<
  ResearchDependencies["scoreRoleDecisions"]
> = async (_state, questions) => ({
  model: "fixture",
  scores: Object.fromEntries(Object.keys(questions).map((key) => [key, 1])),
});

export function fixtureDependencies(
  responses: Parameters<typeof fixtureRoleGenerator>[0] = {},
) {
  return {
    scoreRoleDecisions: approveRoleDecisions,
    generateRole: fixtureRoleGenerator(responses),
    generateLocation: generateFixtureLocation,
    readPage: (async (url, { budget }) => {
      budget.consumePage();
      return {
        attemptedUrl: url,
        finalUrl: url,
        retrievedAt: "2026-11-01T00:00:00Z",
        method: "http",
        status: "ok",
        markdown:
          "Example Fest 2027, July 1–3, Lisbon, Portugal. [Official website](https://example.org/)",
      };
    }) satisfies NonNullable<ResearchDependencies["readPage"]>,
  };
}
export async function runFixtureResearch(
  input: Parameters<typeof runCatalogResearch>[0],
  deps: ResearchDependencies,
) {
  const storage =
    deps.workflowStorage ?? createWorkflowStorage({ path: ":memory:" });
  try {
    return await runCatalogResearch(input, {
      scoreRoleDecisions: approveRoleDecisions,
      ...deps,
      workflowStorage: storage,
    });
  } finally {
    if (!deps.workflowStorage) {
      await storage.close();
    }
  }
}
export const createFixtureIngestionWorkflow: typeof createCatalogIngestionWorkflow =
  (resolve, options) => {
    const workflow = createCatalogIngestionWorkflow(async (...args) => {
      const resolved = await resolve(...args);
      return {
        ...resolved,
        deps: { scoreRoleDecisions: approveRoleDecisions, ...resolved.deps },
      };
    }, options);
    const storage = createWorkflowStorage({
      path: ":memory:",
      onFailure: workflow.historyControl.recoverHistory,
    });
    const host = new Mastra({
      workflows: { "catalog-ingestion": workflow },
      storage,
      logger: false,
      loggerOptions: { export: false },
    });
    trackFixtureWorkflowStore({ close: () => host.shutdown() });
    return host.getWorkflow("catalog-ingestion");
  };
