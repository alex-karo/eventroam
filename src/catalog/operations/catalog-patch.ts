import { z } from "zod";
import { publicationStates } from "@/catalog/domain/vocabulary";
import {
  catalogPriceBlockSchema,
  editionUpdateSchema,
  eventUpdateSchema,
  linkValueSchema,
  termIdsSchema,
} from "./operation";

const id = z.string().min(1).max(200);
const target = { kind: z.enum(["event", "edition"]), id };
const editTarget = {
  ...target,
  expectedVersion: z.number().int().positive().optional(),
};

function distinct(values: readonly string[]) {
  return new Set(values).size === values.length;
}

function batch<T extends z.ZodType<{ kind: "event" | "edition"; id: string }>>(
  schema: T,
) {
  return z
    .array(schema)
    .min(1)
    .max(200)
    .refine(
      (targets) => distinct(targets.map(({ kind, id }) => `${kind}:${id}`)),
      "Include each Event or Edition only once",
    );
}

function hasFields(value: object) {
  return Object.keys(value).length > 0;
}

const fieldsTarget = z.discriminatedUnion("kind", [
  z.strictObject({
    ...editTarget,
    kind: z.literal("event"),
    set: eventUpdateSchema.refine(hasFields, "Set at least one field"),
  }),
  z.strictObject({
    ...editTarget,
    kind: z.literal("edition"),
    set: editionUpdateSchema
      .extend({
        price: catalogPriceBlockSchema
          .optional()
          .describe("Replace the complete Edition price block"),
        termIds: termIdsSchema
          .refine(distinct, "Use distinct term IDs")
          .optional()
          .describe("Replace the complete list of Edition term IDs"),
      })
      .refine(hasFields, "Set at least one field"),
  }),
]);

const linksTarget = z
  .strictObject({
    ...editTarget,
    add: z.array(linkValueSchema).min(1).max(30).optional(),
    update: z
      .array(
        z.strictObject({
          id,
          set: linkValueSchema
            .partial()
            .refine(hasFields, "Set at least one link field"),
        }),
      )
      .min(1)
      .max(30)
      .optional(),
    remove: z.array(id).min(1).max(30).optional(),
  })
  .refine(
    ({ add, update, remove }) => !!(add || update || remove),
    "Supply add, update, or remove",
  )
  .refine(
    ({ update, remove }) =>
      distinct([...(update?.map(({ id }) => id) ?? []), ...(remove ?? [])]),
    "Include each link ID only once across update and remove",
  );

export const patchFieldsInput = z.strictObject({
  targets: batch(fieldsTarget),
});
export const patchLinksInput = z.strictObject({ targets: batch(linksTarget) });
export const patchPublicationInput = z.strictObject({
  action: z.enum(["publish", "withdraw"]),
  targets: batch(z.strictObject(editTarget)),
});

const targetError = z.strictObject({
  code: z.enum([
    "target_not_found",
    "stale_version",
    "link_not_found",
    "link_wrong_owner",
    "link_conflict",
    "invalid_change",
    "write_failed",
  ]),
  message: z.string(),
});

const appliedTarget = z.strictObject({
  ...target,
  status: z.enum(["changed", "unchanged"]),
  changedFields: z.array(z.string()).optional(),
  links: z
    .strictObject({
      add: z.array(
        z.strictObject({
          id,
          kind: linkValueSchema.shape.kind,
          url: z.string(),
        }),
      ),
      update: z.array(z.strictObject({ id, previousId: id })),
      removed: z.array(id),
    })
    .optional(),
  publicationState: z.enum(publicationStates).optional(),
});

export const patchTargetResult = z.union([
  appliedTarget,
  z.strictObject({
    ...target,
    status: z.literal("failed"),
    error: targetError,
  }),
]);

export type PatchFieldsTarget = z.output<typeof fieldsTarget>;
export type PatchLinksTarget = z.output<typeof linksTarget>;
export type PatchPublication = z.output<typeof patchPublicationInput>;
export type PatchTarget = PatchPublication["targets"][number];
export type PatchResult = z.output<typeof patchTargetResult>;
export type PatchDetails = Omit<
  z.output<typeof appliedTarget>,
  keyof PatchTarget | "status"
>;
export type PatchTargetError = z.output<typeof targetError>;
