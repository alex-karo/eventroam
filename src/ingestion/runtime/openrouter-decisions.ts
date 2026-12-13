import { z } from "zod";

export const decisionModel = "perplexity/pplx-decider-v1.3:free";

const decisionResponse = z.object({
  model: z.string(),
  answers: z.record(z.string(), z.unknown()),
});
const yesNoAnswer = z.object({
  type: z.literal("noul"),
  noul: z.number().min(0).max(1),
});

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
      { type: "noul", instructions },
    ]),
  );
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 10_000);
  try {
    const response = await fetch("https://openrouter.ai/api/alpha/decisions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: decisionModel,
        state,
        questions: typedQuestions,
      }),
      signal: options.signal
        ? AbortSignal.any([options.signal, timeout])
        : timeout,
    });
    if (!response.ok) {
      return { error: `OpenRouter returned HTTP ${response.status}` };
    }
    const decision = decisionResponse.parse(await response.json());
    const scores = Object.fromEntries(
      Object.keys(questions).flatMap((name) => {
        const answer = yesNoAnswer.safeParse(decision.answers[name]);
        return answer.success ? [[name, answer.data.noul]] : [];
      }),
    );
    return { model: decision.model, scores };
  } catch {
    return { error: "OpenRouter decision request failed" };
  }
}
