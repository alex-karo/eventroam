import { Classifier } from "@mastra/core/classifier";

export const decisionModel = "perplexity/pplx-decider-v1.3:free";
export const decisionClassifierId = "openrouter-decisions";
const requestFailed = "OpenRouter decision request failed";

class DecisionRequestError extends Error {
  constructor(status?: number) {
    super(
      status === undefined
        ? requestFailed
        : `OpenRouter returned HTTP ${status}`,
    );
  }
}

export async function scoreDecisions(
  state: Record<string, string>,
  questions: Record<string, string>,
  options: { apiKey: string; timeoutMs?: number; signal?: AbortSignal },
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
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 10_000);
  try {
    const [{ OpenRouter }, { OpenRouterError }] = await Promise.all([
      import("@openrouter/sdk"),
      import("@openrouter/sdk/models/errors"),
    ]);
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
                    entries.map(([name, instructions]) => [
                      name,
                      { type: "noul", instructions },
                    ]),
                  ),
                },
              },
              { signal: abortSignal },
            )
            .catch((error: unknown) => {
              // SDK errors can include the original request body.
              const status =
                error instanceof OpenRouterError && error.statusCode >= 400
                  ? error.statusCode
                  : undefined;
              throw new DecisionRequestError(status);
            });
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
        timeout.aborted && !options.signal?.aborted
          ? "OpenRouter decision request timed out"
          : error instanceof DecisionRequestError
            ? error.message
            : requestFailed,
    };
  }
}
