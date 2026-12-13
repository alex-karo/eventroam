import { decisionModel, scoreDecisions } from "../runtime/openrouter-decisions";

export const descriptionFields = ["description", "shortDescription"] as const;
type Field = (typeof descriptionFields)[number];
type FormatResult = number | "missing" | "not_applicable" | "unavailable";

export const minimumDescriptionFormat = 0.8;

export type DescriptionFormat = {
  model: string;
  fields: Record<Field, FormatResult>;
  error?: string;
};

export async function assessDescriptionFormat(
  reference: string | undefined,
  texts: Partial<Record<Field, string | null>> | undefined,
): Promise<DescriptionFormat> {
  const initial = reference ? "missing" : "not_applicable";
  const result: DescriptionFormat = {
    model: decisionModel,
    fields: { description: initial, shortDescription: initial },
  };
  if (!reference) {
    return result;
  }

  const state: { reference: string } & Partial<Record<Field, string>> = {
    reference,
  };
  const questions: Partial<Record<Field, string>> = {};
  for (const field of descriptionFields) {
    const text = texts?.[field]?.trim();
    if (text) {
      state[field] = text;
      questions[field] =
        `Does ${field} give a broadly accurate impression of the festival's current format compared with the reference?`;
      result.fields[field] = "unavailable";
    }
  }
  if (!Object.keys(questions).length) {
    return result;
  }

  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    return { ...result, error: "OPENROUTER_API_KEY is missing" };
  }
  const decision = await scoreDecisions(state, questions, { apiKey });
  if ("error" in decision) {
    return { ...result, error: decision.error };
  }
  result.model = decision.model;
  for (const field of descriptionFields) {
    if (!questions[field]) {
      continue;
    }
    const score = decision.scores[field];
    if (score === undefined) {
      result.error = "OpenRouter returned an invalid or missing answer";
    } else {
      result.fields[field] = score;
    }
  }
  return result;
}
