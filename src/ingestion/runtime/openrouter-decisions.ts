import { setTimeout as wait } from "node:timers/promises";
import { Classifier } from "@mastra/core/classifier";
import type { ResearchBudget } from "./budget";

export const decisionModel = "perplexity/pplx-decider-v1.2";
export const decisionInputCostPerMillion = 0.02;
export const decisionClassifierId = "openrouter-decisions";
const requestFailed = "OpenRouter decision request failed";
const requestTimedOut = "OpenRouter decision request timed out";

class DecisionRequestError extends Error {}

function retryDelay(headers: Headers, attempt: number): number {
  const value = headers.get("Retry-After")?.trim() ?? "";
  if (/^\d+$/.test(value)) {
    return Number(value) * 1000;
  }
  const date = /\d{2}:\d{2}:\d{2}/.test(value) ? Date.parse(value) : NaN;
  return Number.isNaN(date)
    ? 500 * 2 ** attempt
    : Math.max(0, date - Date.now());
}

export async function scoreDecisions(
  state: Record<string, string>,
  questions: Record<string, string>,
  {
    apiKey,
    timeoutMs = 10_000,
    signal,
    budget,
  }: {
    apiKey: string;
    timeoutMs?: number;
    signal?: AbortSignal;
    budget?: ResearchBudget;
  },
): Promise<
  { model: string; scores: Partial<Record<string, number>> } | { error: string }
> {
  const entries = Object.entries(questions);
  const typedQuestions = Object.fromEntries(
    entries.map(([name, instructions]) => [
      name,
      { type: "boolean" as const, instructions },
    ]),
  );
  try {
    const { HTTPClient, OpenRouter } = await import("@openrouter/sdk");
    let failedResponse: Response | undefined;
    const openrouter = new OpenRouter({
      apiKey,
      retryConfig: { strategy: "none" },
      httpClient: new HTTPClient().addHook("response", (response) => {
        // Keep the HTTP status even when the SDK cannot decode the error body.
        if (response.status >= 400) {
          failedResponse = response;
        }
      }),
    });
    const decisionsRequest = {
      model: decisionModel,
      state,
      questions: Object.fromEntries(
        entries.map(([name, instructions]) => [
          name,
          { type: "noul" as const, instructions },
        ]),
      ),
    };
    async function requestDecision(abortSignal?: AbortSignal) {
      for (let attempt = 0; ; attempt++) {
        abortSignal?.throwIfAborted();
        const remaining = budget?.remaining().durationMs ?? Infinity;
        const timeout = AbortSignal.timeout(
          Math.ceil(Math.min(timeoutMs, remaining)),
        );
        const requestSignal = abortSignal
          ? AbortSignal.any([abortSignal, timeout])
          : timeout;
        // The caller records the first request.
        if (attempt > 0) {
          budget?.consumeModelCall();
        } else {
          budget?.assertTime();
        }
        try {
          return await openrouter.alpha.decisions.create(
            { decisionsRequest },
            { signal: requestSignal },
          );
        } catch {
          // SDK errors can include the original request body.
        } finally {
          requestSignal.throwIfAborted();
        }
        const response = failedResponse;
        failedResponse = undefined;
        const delay =
          response?.status === 429
            ? retryDelay(response.headers, attempt)
            : undefined;
        if (
          delay === undefined ||
          !budget ||
          attempt === 3 ||
          delay >= budget.remaining().durationMs
        ) {
          throw new DecisionRequestError(
            response
              ? `OpenRouter returned HTTP ${response.status}`
              : requestFailed,
          );
        }
        await wait(delay, undefined, { signal: abortSignal });
      }
    }

    const classifier = new Classifier({
      id: decisionClassifierId,
      model: {
        specificationVersion: "v4",
        provider: "openrouter",
        modelId: decisionModel,
        supportedQuestionTypes: ["boolean"],
        async doDecide({ abortSignal }) {
          const { model, answers, usage } = await requestDecision(abortSignal);
          return {
            response: { modelId: model },
            warnings: [],
            usage,
            answers: Object.fromEntries(
              entries.map(([name]) => {
                const answer = answers[name];
                return [
                  name,
                  answer?.type === "noul" &&
                  answer.noul >= 0 &&
                  answer.noul <= 1
                    ? { type: "boolean" as const, probability: answer.noul }
                    : { type: "refusal" as const },
                ];
              }),
            ),
          };
        },
      },
    });
    const decision = await classifier.decide({
      state,
      questions: typedQuestions,
      maxRetries: 0,
      abortSignal: signal,
    });
    const scores = Object.fromEntries(
      Object.entries(decision.answers).flatMap(([name, answer]) =>
        answer.type === "boolean" ? [[name, answer.probability]] : [],
      ),
    );
    return { model: decision.response.modelId, scores };
  } catch (error) {
    if (
      error instanceof DOMException &&
      error.name === "TimeoutError" &&
      !signal?.aborted
    ) {
      return { error: requestTimedOut };
    }
    return {
      error:
        error instanceof DecisionRequestError ? error.message : requestFailed,
    };
  }
}
