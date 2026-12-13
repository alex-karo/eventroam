import { Classifier } from "@mastra/core/classifier";
import { z } from "zod";

export const decisionModel = "perplexity/pplx-decider-v1.3:free";
export const decisionClassifierId = "openrouter-decisions";

const tokenCount = z.number().int().nonnegative().optional().catch(undefined);
const decisionResponse = z.object({
  model: z.string(),
  answers: z.record(z.string(), z.unknown()),
  usage: z
    .object({ input_tokens: tokenCount, output_tokens: tokenCount })
    .optional()
    .catch(undefined),
});
const yesNoAnswer = z.object({
  type: z.literal("noul"),
  noul: z.number().min(0).max(1),
});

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
    const classifier = new Classifier({
      id: decisionClassifierId,
      model: {
        specificationVersion: "v4",
        provider: "openrouter",
        modelId: decisionModel,
        supportedQuestionTypes: ["boolean"],
        async doDecide({ questions, abortSignal }) {
          const response = await fetch(
            "https://openrouter.ai/api/alpha/decisions",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${options.apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: decisionModel,
                state,
                questions: Object.fromEntries(
                  Object.entries(questions).map(([name, { instructions }]) => [
                    name,
                    { type: "noul", instructions },
                  ]),
                ),
              }),
              signal: abortSignal,
            },
          );
          if (!response.ok) {
            throw new DecisionHttpError(response.status);
          }
          const decision = decisionResponse.safeParse(
            await response.json().catch(() => undefined),
          );
          if (!decision.success) {
            throw new Error("OpenRouter returned an invalid decision response");
          }
          const { model, answers, usage } = decision.data;
          return {
            response: { modelId: model },
            warnings: [],
            usage: {
              inputTokens: usage?.input_tokens,
              outputTokens: usage?.output_tokens,
            },
            answers: Object.fromEntries(
              Object.keys(questions).map((name) => {
                const probability = yesNoAnswer.safeParse(answers[name]).data
                  ?.noul;
                return [
                  name,
                  probability === undefined
                    ? { type: "refusal" as const }
                    : { type: "boolean" as const, probability },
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
