import { z } from "zod";
import { scopes } from "@/catalog/domain/vocabulary";
import { addInputSchema } from "./add-input";

export const eventIdSchema = z.string().trim().min(1).max(500);
export { presetSchema as refreshScopeSchema } from "./scope";
import { scopeRequestSchema } from "./scope";

export const homeScopeSchema = z.enum(scopes);
export const addJobNoteSchema = z.strictObject({
  input: addInputSchema,
  homeScope: homeScopeSchema.optional(),
});
const addTarget = addJobNoteSchema.extend({ mode: z.literal("add") });
const refreshTarget = z.strictObject({
  mode: z.literal("refresh"),
  input: z.strictObject({ eventId: eventIdSchema, scope: scopeRequestSchema }),
});

export const ingestionTargetSchema = z.discriminatedUnion("mode", [
  addTarget,
  refreshTarget,
]);

export const studioIngestionInputSchema = z
  .strictObject({
    mode: z.enum(["add", "refresh"]),
    homeScope: homeScopeSchema.optional(),
    input: z.union([
      addTarget.shape.input,
      refreshTarget.shape.input.extend({
        scope: scopeRequestSchema.default("full"),
      }),
    ]),
    dryRun: z.boolean().default(true),
    republish: z.boolean().default(false),
  })
  .refine(
    ({ mode, input, homeScope }) =>
      ingestionTargetSchema.safeParse({
        mode,
        input,
        ...(homeScope && { homeScope }),
      }).success,
    { path: ["input"], message: "Input does not match the ingestion mode" },
  );
