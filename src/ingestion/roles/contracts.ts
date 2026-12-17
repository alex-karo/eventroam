import { z } from "zod";
import type { topics } from "../evidence/contracts";
import { researchQuestionSchema } from "../research/contracts";

export const roleEvidenceTopics = {
  general: ["identity", "description", "dates", "status", "size", "location"],
  tickets: ["tickets", "dates", "identity", "location"],
  classification: ["classification", "description", "dates", "identity"],
  links: ["links", "tickets", "identity"],
} as const satisfies Record<string, readonly (typeof topics)[number][]>;

export const reasonSchema = z
  .string()
  .trim()
  .min(1)
  .describe(
    "Explain the decision in 1-3 short sentences, normally under 2000 characters.",
  );
export const supportSchema = z.array(z.string().min(1)).max(100);
const finding = z.enum(["verified", "unfinished"]);
export const changeSupport = {
  finding,
  sourceIds: supportSchema.optional(),
  reason: reasonSchema,
  evidenceIds: supportSchema,
};
export const keepChange = z.strictObject({
  action: z.literal("keep"),
  ...changeSupport,
});
const setChange = <T extends z.ZodType>(value: T) =>
  z.strictObject({ action: z.literal("set"), value, ...changeSupport });
const clearChange = z.strictObject({
  action: z.literal("clear"),
  ...changeSupport,
});
export function change<T extends z.ZodType>(
  value: T,
  clearable: false,
): z.ZodUnion<[ReturnType<typeof setChange<T>>, typeof keepChange]>;
export function change<T extends z.ZodType>(
  value: T,
  clearable?: true,
): z.ZodUnion<
  [ReturnType<typeof setChange<T>>, typeof clearChange, typeof keepChange]
>;
export function change<T extends z.ZodType>(value: T, clearable = true) {
  const set = setChange(value);
  return clearable
    ? z.union([set, clearChange, keepChange])
    : z.union([set, keepChange]);
}
export const checkFindingSchema = z.strictObject({
  check: z.string().min(1).max(100),
  finding,
  explanation: reasonSchema.describe(
    "State the check result in one short sentence. Add detail only for a conflict or a required next action. Do not repeat proposal reasons or list missing optional facts.",
  ),
  evidenceIds: supportSchema,
  sourceIds: z.array(z.string()).max(100),
});
export type CheckFinding = z.infer<typeof checkFindingSchema>;
export const globalQuestionsSchema = z
  .array(researchQuestionSchema.pick({ message: true }))
  .max(30);
export const questionsSchema = z.array(researchQuestionSchema).max(30);

export function assignedChecksSchema(keys: readonly string[]) {
  return z
    .array(checkFindingSchema.extend({ check: z.enum(keys) }))
    .max(40)
    .refine(
      (checks) => new Set(checks.map((c) => c.check)).size === checks.length,
      "Repeated check",
    );
}
