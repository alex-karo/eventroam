import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import type { Collection } from "../../evidence/collection";
import type { SourceSession } from "../../tools/session";
import {
  searchWebInputSchema,
  searchWebOutputSchema,
} from "../../tools/search-web/contracts";
import type { buildAssignment } from "../assignment";
import { invokeRole } from "../invoke";
import type { RoleOptions } from "../options";
import { buildCollectionOutputSchema } from "./contracts";
import { RESEARCH_PROMPT_VERSION, researchInstructions } from "./prompt";

export async function collectResearch(
  options: Pick<RoleOptions, "budget" | "config" | "deps" | "tracing"> & {
    assignment: ReturnType<typeof buildAssignment>;
    collection: Collection;
    sourceSession: SourceSession;
  },
) {
  const { assignment } = options;
  const search = createTool({
    id: "searchWeb",
    description:
      "Find an official source while Event identity is unconfirmed, or resolve incompatible dates for the same programme. Read useful known and linked pages first. Do not search for missing field values or proof of absence. Returns candidate URLs, titles and excerpts. Max 1 call per step.",
    inputSchema: searchWebInputSchema,
    outputSchema: z.union([
      searchWebOutputSchema,
      z.strictObject({
        outcome: z.enum(["not_permitted", "collection_failed"]),
      }),
    ]),
    execute: async ({ query }, context) => {
      if (!assignment.sourcePolicy.discoveryAllowed) {
        return { outcome: "not_permitted" as const };
      }
      options.collection.signal.throwIfAborted();
      if (options.collection.fatal) {
        return { outcome: "collection_failed" as const };
      }
      const span = context?.tracingContext?.currentSpan;
      const correlation = {
        stage: "source",
        tool: true,
        toolCallId: context?.agent?.toolCallId,
        ...(span?.isValid ? { traceId: span.traceId, spanId: span.id } : {}),
      };
      const log = options.tracing?.log?.child(correlation);
      log?.info("Tool call started", { tool: "searchWeb", query });
      const result = await options.sourceSession.searchWeb(
        query,
        correlation,
        span?.isValid && options.tracing
          ? { parent: span, diagnose: options.tracing.diagnose }
          : undefined,
      );
      log?.info("Tool call finished", {
        tool: "searchWeb",
        candidateCount: result.candidates.length,
      });
      return { ...result, remaining: options.budget.remaining() };
    },
  });
  return invokeRole({
    role: "research",
    version: RESEARCH_PROMPT_VERSION,
    instructions:
      assignment.homeScope === "it"
        ? researchInstructions +
          "\nFor a current Edition assignment, find the organizer's ongoing or next announced Edition, even when it is online only. Read programme, venue, track and admission pages within the assigned fields. A conference can change country."
        : researchInstructions,
    input: {
      ...assignment,
      inspectedPages: options.collection.navigationPages(),
      remaining: options.budget.remaining(),
    },
    schema: buildCollectionOutputSchema(
      assignment.checks.map(({ key }) => key),
    ),
    budget: options.budget,
    config:
      options.config.reasoningEffort === "low"
        ? { ...options.config, reasoningEffort: "medium" as const }
        : options.config,
    signal: options.collection.signal,
    tracing: options.tracing,
    generate: options.deps.generateRoles?.research ?? options.deps.generateRole,
    tools: { inspectPage: options.collection.tool, searchWeb: search },
    steps: options.budget.limits.agentSteps,
  });
}
