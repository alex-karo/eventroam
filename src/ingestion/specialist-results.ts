import type { ProposalGroup } from "./groups";
import { researchErrorSchema, type ResearchError } from "./research/contracts";
import { z } from "zod";
import { ticketsOutputSchema } from "./roles/tickets/contracts";
import { classificationOutputSchema } from "./roles/classification/contracts";
import { linksOutputSchema } from "./roles/links/contracts";
import { locationExecutionSchema } from "./roles/location/execution";
import { supplementalEvidenceSchema } from "./evidence/contracts";

export const specialistRoles = [
  "tickets",
  "classification",
  "location",
  "links",
] as const;
export type SpecialistRole = (typeof specialistRoles)[number];

export function assignedSpecialists(groups: readonly ProposalGroup[]) {
  return specialistRoles.filter((role) =>
    groups.some(({ owner }) => owner === role),
  );
}

export function roleExecutionSchema<T extends z.ZodType>(output: T) {
  const common = {
    modelResponse: z
      .object({ text: z.string().nullable(), object: z.unknown() })
      .nullable(),
    responseFailed: z.literal(true).optional(),
    errors: z.array(researchErrorSchema),
    model: z.string(),
    promptVersion: z.string(),
    durationMs: z.number().nonnegative(),
    supplementalEvidence: supplementalEvidenceSchema.optional(),
  };
  return z.discriminatedUnion("status", [
    z.object({ ...common, status: z.literal("success"), output }),
    z.object({
      ...common,
      status: z.enum(["failed", "not_run"]),
      skipReason: z.string().optional(),
    }),
  ]);
}
export const specialistResultsSchema = z.object({
  tickets: roleExecutionSchema(ticketsOutputSchema),
  classification: roleExecutionSchema(classificationOutputSchema),
  links: roleExecutionSchema(linksOutputSchema),
  location: locationExecutionSchema,
});

export const specialistStateSchema = specialistResultsSchema
  .omit({ location: true })
  .partial();

export function specialistFailures(
  results: z.output<typeof specialistResultsSchema>,
  roles: readonly SpecialistRole[],
): ResearchError[] {
  const failures: ResearchError[] = [];
  for (const role of roles) {
    const { status, errors } = results[role];
    if (status !== "success") {
      if (errors.length) {
        failures.push(...errors);
      } else {
        failures.push({
          code: "workflow_failed",
          stage: "workflow",
          message: `Missing assigned ${role} result`,
        });
      }
    }
  }
  return failures;
}
