import { z } from "zod";
import { editionKeySchema } from "../../research/contracts";
import {
  change,
  changeSupport,
  checksSchema,
  questionsSchema,
  reasonSchema,
} from "../contracts";

export const classificationFacets = [
  ["eventType", "event_type"],
  ["format", "format"],
  ["topics", "topic"],
  ["genres", "genre"],
  ["cultures", "culture"],
  ["technologies", "technology"],
] as const;

export const maxClassificationTerms = 50;
const classificationChange = z.strictObject({
  action: z.literal("set"),
  value: z.array(z.string().min(1)).max(maxClassificationTerms),
  ...changeSupport,
  reuseFrom: z
    .strictObject({ editionKey: editionKeySchema, reason: reasonSchema })
    .optional(),
});
const classificationSlot = z
  .strictObject({ classification: classificationChange.optional() })
  .nullable();
export const classificationOutputSchema = z.strictObject({
  description: change(
    z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .describe(
        "Current format and atmosphere in three to five sentences. Omit the Event name.",
      ),
  ).optional(),
  shortDescription: change(
    z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .describe("Current format in one or two sentences. Omit the Event name."),
  ).optional(),
  previousEdition: classificationSlot,
  currentOrNextEdition: classificationSlot,
  checks: checksSchema,
  unresolved: questionsSchema,
});
export type ClassificationOutput = z.infer<typeof classificationOutputSchema>;

const slug = z.string().min(1);
const slugs = z.array(slug).max(maxClassificationTerms).nullish();
const classificationReplyChange = classificationChange.extend({
  value: z.strictObject({
    eventType: slug.nullish(),
    format: slug.nullish(),
    topics: slugs,
    technologies: slugs,
    genres: slugs,
    cultures: slugs,
  }),
});
export function classificationSlotFor(conference: boolean) {
  const values = classificationReplyChange.shape.value;
  const change = conference
    ? classificationReplyChange.omit({ reuseFrom: true }).extend({
        value: values.pick({
          eventType: true,
          topics: true,
          technologies: true,
        }),
      })
    : classificationReplyChange.extend({
        value: values.omit({ technologies: true }),
      });
  return z.strictObject({ classification: change.optional() }).nullable();
}

export const classificationReplySchema = classificationOutputSchema.extend({
  previousEdition: classificationSlotFor(false),
  currentOrNextEdition: classificationSlotFor(false),
});
export type ClassificationReply = Omit<
  ClassificationOutput,
  "previousEdition" | "currentOrNextEdition"
> &
  Record<
    "previousEdition" | "currentOrNextEdition",
    { classification?: ClassificationReplyChange } | null
  >;
export type ClassificationReplyChange = z.infer<
  typeof classificationReplyChange
>;
