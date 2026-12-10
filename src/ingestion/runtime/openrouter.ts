import { randomUUID } from "node:crypto";
import type {
  AgentExecutionOptions,
  AgentInstructions,
} from "@mastra/core/agent";
import {
  StreamErrorRetryProcessor,
  type ProcessAPIErrorArgs,
} from "@mastra/core/processors";
import type { ResearchLogger } from "./logging";
import type { ResearchBudget } from "./budget";
import type { ResearchConfig } from "./config";
import { isIncompleteModelResponse } from "./model-errors";

export const MAX_PROVIDER_UNAVAILABLE_RETRIES = 3;
export const MAX_INCOMPLETE_RESPONSE_RETRIES = 1;

/** Ordinary model calls have no web plugin. Discovery is isolated in searchWeb. */
export function createResearchModel(
  config: Pick<ResearchConfig, "apiKey" | "model" | "codexProxyUrl">,
) {
  if (config.model.startsWith("codex/")) {
    if (!config.codexProxyUrl) {
      throw new Error("CODEX_PROXY_URL is required for Codex models");
    }
    return {
      id: config.model as `codex/${string}`,
      url: config.codexProxyUrl,
      apiKey: config.apiKey,
      api: "responses" as const,
    };
  }
  if (config.model.startsWith("opencode-go/")) {
    return {
      id: config.model as `opencode-go/${string}`,
      apiKey: config.apiKey,
      headers: {
        "User-Agent": "eventroam-evals/1.0",
        "x-opencode-session": randomUUID(),
      },
    };
  }
  return {
    id: `openrouter/${config.model}` as const,
    apiKey: config.apiKey,
  };
}

export function researchProviderOptions(
  config: Pick<ResearchConfig, "model" | "reasoningEffort" | "serviceTier">,
) {
  if (config.model.startsWith("codex/")) {
    return {
      openai: {
        store: false,
        ...(config.reasoningEffort && {
          reasoningEffort: config.reasoningEffort,
        }),
      },
      openrouter: {},
    };
  }
  if (config.model.startsWith("opencode-go/")) {
    return {
      openai: {
        ...(config.reasoningEffort && {
          reasoningEffort: config.reasoningEffort,
        }),
      },
      openrouter: {},
    };
  }
  return {
    openai: {},
    openrouter: {
      ...(config.reasoningEffort && {
        reasoning: { effort: config.reasoningEffort },
      }),
      ...(config.serviceTier && {
        service_tier: config.serviceTier,
      }),
    },
  };
}

export function createResearchModelOptions(
  config: ResearchConfig,
  options: { instructions: string; cacheInstructions?: boolean },
) {
  const model = createResearchModel(config);
  let instructions: AgentInstructions = options.instructions;
  const providerOptions: AgentExecutionOptions["providerOptions"] =
    researchProviderOptions(config);
  if (options.cacheInstructions && model.id.startsWith("openrouter/")) {
    instructions = {
      role: "system",
      content: options.instructions,
      providerOptions: {
        openrouter: { cacheControl: { type: "ephemeral" } },
      },
    };
    // Disable automatic boundaries so dynamic input stays outside the cache.
    providerOptions.openrouter = {
      ...providerOptions.openrouter,
      prompt_cache_options: { mode: "explicit" },
    };
  }
  return { model, instructions, providerOptions };
}

export function modelResponseRetry(
  budget: ResearchBudget,
  options: {
    retryUnavailable: boolean;
    reserveResponseRetry?: () => boolean;
    onRetry: () => void;
  },
  log?: ResearchLogger,
) {
  // Mastra resets retryCount after a successful step.
  let unavailableRetries = 0;
  let responseRetries = 0;
  const unavailable = new StreamErrorRetryProcessor({
    maxRetries: MAX_PROVIDER_UNAVAILABLE_RETRIES,
    delayMs: ({ retryCount }) => 10_000 * 3 ** retryCount,
    matchers: [
      {
        match: isProviderUnavailable,
        onRetry: ({ delayMs }) => {
          unavailableRetries += 1;
          options.onRetry();
          log?.warn("Provider retry scheduled", {
            providerCode: "provider_unavailable",
            retryAttempt: unavailableRetries,
            delayMs,
            remaining: budget.remaining(),
          });
        },
      },
    ],
  });
  return {
    id: "ingestion-model-response-retry",
    async processAPIError(args: ProcessAPIErrorArgs) {
      if (args.abortSignal?.aborted || budget.remaining().durationMs <= 0) {
        return;
      }
      if (options.retryUnavailable && isProviderUnavailable(args.error)) {
        return unavailable.processAPIError({
          ...args,
          retryCount: unavailableRetries,
        });
      }
      if (
        responseRetries >= MAX_INCOMPLETE_RESPONSE_RETRIES ||
        !isIncompleteModelResponse(args.error) ||
        options.reserveResponseRetry?.() === false
      ) {
        return;
      }
      responseRetries += 1;
      options.onRetry();
      log?.warn("Provider retry scheduled", {
        providerCode: "incomplete_model_response",
        retryAttempt: responseRetries,
        delayMs: 0,
        remaining: budget.remaining(),
      });
      return { retry: true };
    },
  };
}

function isProviderUnavailable(error: unknown): boolean {
  type ProviderError = { metadata?: { error_type?: unknown } };
  let current = error;
  for (
    let depth = 0;
    depth < 5 && current && typeof current === "object";
    depth += 1
  ) {
    const item = current as {
      data?: ProviderError & { error?: ProviderError };
      cause?: unknown;
    };
    const data = item.data?.error ?? item.data;
    if (data?.metadata?.error_type === "provider_unavailable") {
      return true;
    }
    current = item.cause;
  }
  return false;
}
