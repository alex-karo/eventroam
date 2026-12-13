import { Classifier } from "@mastra/core/classifier";
import { OpenRouter } from "@openrouter/sdk";
import { OpenRouterError } from "@openrouter/sdk/models/errors";

export const decisionModel = "perplexity/pplx-decider-v1.3:free";
export const decisionClassifierId = "openrouter-decisions";

class DecisionHttpError extends Error {
  constructor(status: number) {
    super(`OpenRouter returned HTTP ${status}`);
  }
}

export async function scoreDecisions(
  state: Record<string, string>,
  questions: Record<string, string>,
  options: { apiKey: string; timeoutMs?: number; signal?: AbortSignal },
): Promise<
  { model: string; scores: Partial<Record<string, number>> } | { error: string }
> {
  const typedQuestions = Object.fromEntries(
    Object.entries(questions).map(([name, instructions]) => [
      name,
      { type: "boolean" as const, instructions },
    ]),
  );
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 10_000);
  try {
    const openrouter = new OpenRouter({
      apiKey: options.apiKey,
      retryConfig: { strategy: "none" },
    });
    const classifier = new Classifier({
      id: decisionClassifierId,
      model: {
        specificationVersion: "v4",
        provider: "openrouter",
        modelId: decisionModel,
        supportedQuestionTypes: ["boolean"],
        async doDecide({ abortSignal }) {
          const { model, answers, usage } = await openrouter.alpha.decisions
            .create(
              {
                decisionsRequest: {
                  model: decisionModel,
                  state,
                  questions: Object.fromEntries(
                    Object.entries(questions).map(([name, instructions]) => [
                      name,
                      { type: "noul", instructions },
                    ]),
                  ),
                },
              },
              { signal: abortSignal },
            )
            .catch((error: unknown) => {
              if (error instanceof OpenRouterError && error.statusCode >= 400) {
                throw new DecisionHttpError(error.statusCode);
              }
              throw new Error("OpenRouter decision request failed");
            });
          return {
            response: { modelId: model },
            warnings: [],
            usage: {
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
            },
            answers: Object.fromEntries(
              Object.keys(questions).map((name) => {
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
      abortSignal: options.signal
        ? AbortSignal.any([options.signal, timeout])
        : timeout,
    });
    const scores = Object.fromEntries(
      Object.entries(decision.answers).flatMap(([name, answer]) =>
        answer.type === "boolean" ? [[name, answer.probability]] : [],
      ),
    );
    return { model: decision.response.modelId, scores };
  } catch (error) {
    return {
      error:
        error instanceof DecisionHttpError
          ? error.message
          : "OpenRouter decision request failed",
    };
  }
}
