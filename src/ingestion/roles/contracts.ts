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
export const changeSupport = {
  reason: reasonSchema,
  evidenceIds: supportSchema,
};
const setChange = <T extends z.ZodType>(value: T) =>
  z.strictObject({ action: z.literal("set"), value, ...changeSupport });
const clearChange = z.strictObject({
  action: z.literal("clear"),
  ...changeSupport,
});
export function change<T extends z.ZodType>(
  value: T,
  clearable: false,
): ReturnType<typeof setChange<T>>;
export function change<T extends z.ZodType>(
  value: T,
  clearable?: true,
): z.ZodUnion<[ReturnType<typeof setChange<T>>, typeof clearChange]>;
export function change<T extends z.ZodType>(value: T, clearable = true) {
  const set = setChange(value);
  return clearable ? z.union([set, clearChange]) : set;
}
export const checkFindingSchema = z.strictObject({
  check: z.string().min(1).max(100),
  finding: z
    .enum(["verified", "unfinished"])
    .describe(
      "Verified means interpretation of the supplied evidence is settled, including an unchanged or unknown value when no change is supported. Unfinished needs a concrete unresolved conflict or candidate applicability. Source acquisition limits are recorded separately.",
    ),
  explanation: reasonSchema.describe(
    "State the check result in one short sentence. Add detail only for a conflict or a required next action. Do not repeat proposal reasons or list missing optional facts.",
  ),
  evidenceIds: supportSchema,
  sourceIds: z.array(z.string()).max(100),
});
export const checksSchema = z.array(checkFindingSchema).max(40);
export type CheckFinding = z.infer<typeof checkFindingSchema>;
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
