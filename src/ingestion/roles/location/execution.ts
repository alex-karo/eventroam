import { z } from "zod";
import { supplementalEvidenceSchema } from "../../evidence/contracts";
import { geocodingObservationSchema } from "../../tools/geocode/contracts";
import { registeredPointSchema } from "./contracts";
import { materializedLocationSchema } from "./validate";

export const locationExecutionSchema = z.strictObject({
  status: z.enum(["success", "rejected", "failed", "not_run"]),
  modelResponse: z
    .strictObject({ text: z.string().nullable(), object: z.unknown() })
    .nullable(),
  responseFailed: z.literal(true).optional(),
  supplementalEvidence: supplementalEvidenceSchema.optional(),
  observations: z.array(geocodingObservationSchema),
  points: z.array(registeredPointSchema),
  materialized: materializedLocationSchema.nullable(),
  errors: z.array(
    z.strictObject({
      code: z.enum([
        "location_rejected",
        "location_failed",
        "model_failed",
        "invalid_candidate",
        "limit_reached",
        "country_conflict",
      ]),
      stage: z.enum(["location", "validation"]),
      editionKey: z.string().optional(),
      field: z.string().optional(),
      message: z.string(),
    }),
  ),
});
export type LocationExecution = z.infer<typeof locationExecutionSchema>;
export const emptyLocationExecution = (): LocationExecution => ({
  status: "not_run",
  modelResponse: null,
  observations: [],
  points: [],
  materialized: null,
  errors: [],
});
