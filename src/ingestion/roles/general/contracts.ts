import { z } from "zod";
import {
  editionScalarSchemas,
  editionLanguages,
} from "@/catalog/domain/edition-values";
import { attendanceModes, scheduleStatuses } from "@/catalog/domain/vocabulary";
import {
  editionKeySchema,
  researchQuestionSchema,
} from "../../research/contracts";
import {
  change,
  assignedChecksSchema,
  reasonSchema,
  supportSchema,
} from "../contracts";

export const dateBlockSchema = z
  .object({
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    state: z.enum(["provisional", "confirmed"]),
  })
  .strict()
  .refine(
    (value) => value.endsOn >= value.startsOn,
    "End date precedes start date",
  );
export const generalFieldsSchema = z.strictObject({
  year: change(z.number().int().min(1).max(9999), false).optional(),
  dates: change(dateBlockSchema).optional(),
  attendanceMode: change(z.enum(attendanceModes)).optional(),
  languages: change(
    z.array(
      editionLanguages
        .unwrap()
        .element.regex(/^[a-z]{2}$/, "Use a two-letter lowercase language code")
        .describe("Use a two-letter lowercase language code such as en or pt."),
    ),
  ).optional(),
  scheduleStatus: change(z.enum(scheduleStatuses), false).optional(),
  displayName: change(z.string().min(1).max(250)).optional(),
  sizeEstimate: change(z.number().int().positive())
    .optional()
    .describe(
      "Assess each selected Edition independently. A cited past participant count with an explicit similar-scale expectation for this Edition can support an estimate even when no current attendance total is published. This does not establish a measured total.",
    ),
});
export const targetSchema = z.strictObject({
  reason: reasonSchema,
  evidenceIds: supportSchema
    .min(1)
    .describe(
      "Cite inspected source evidence for this target's temporal role, including saved Editions. If unsupported, return a null target instead.",
    ),
  editionKey: editionKeySchema,
  fields: generalFieldsSchema,
});
const identity = {
  eventId: z.string().min(1).nullable(),
  observedEventName: z.string().trim().min(1).max(250),
  reason: reasonSchema,
  evidenceIds: supportSchema,
};
export const festivalCountriesSchema = z
  .array(
    z.strictObject({
      countryCode: editionScalarSchemas.countryCode.unwrap().unwrap(),
      evidenceIds: supportSchema.min(1),
    }),
  )
  .max(20)
  .optional()
  .describe(
    "In refresh, list each sourced country where the target festival takes place, even without selected Edition slots. Cite inspected evidence. Use an empty list when the country is unknown or the source cannot be tied to the target festival.",
  );
export const announcementOutcomeSchema = z
  .enum(["eligible", "none", "unclear"])
  .optional()
  .describe(
    "For an assigned current or next Edition, report if the evidence establishes an eligible programme, establishes no eligible programme from the supplied sources, or leaves the selection unclear.",
  );
export const selectionCheck = {
  currentOrNextEdition: "currentAnnouncement",
  previousEdition: "previousCompletedEdition",
} as const;

export const generalQuestionsSchema = z
  .array(
    researchQuestionSchema.extend({
      field: z
        .enum([
          "identity",
          ...Object.keys(selectionCheck),
          ...Object.values(selectionCheck),
        ])
        .optional()
        .describe(
          "Use identity or the assigned selection check. Use null for a general question. Explain date conflicts in the dates decision.",
        ),
    }),
  )
  .max(30);
export const generalOutputSchema = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z
      .literal("uncertain")
      .describe(
        "Event identity cannot be confirmed, or a material identity or country conflict remains. Temporal uncertainty alone belongs to a null Edition slot in a targets decision.",
      ),
    reason: reasonSchema,
    unresolved: generalQuestionsSchema,
    festivalCountries: festivalCountriesSchema,
  }),
  z.strictObject({
    decision: z
      .literal("targets")
      .describe(
        "Event identity is confirmed. Each Edition slot can be null when its temporal role is not established.",
      ),
    ...identity,
    festivalCountries: festivalCountriesSchema,
    currentAnnouncementOutcome: announcementOutcomeSchema,
    previousEdition: targetSchema
      .nullable()
      .describe(
        "Latest actually completed Edition, or null when completion is not established. Never return an unsupported saved candidate with empty evidence. Explain a concrete conflict or unclear candidate in the assigned check.",
      ),
    currentOrNextEdition: targetSchema
      .nullable()
      .describe(
        "Ongoing or nearest announced future Edition with source support, or null if no such target is established.",
      ),
    checks: assignedChecksSchema([
      "identity",
      ...Object.values(selectionCheck),
    ]),
    unresolved: generalQuestionsSchema,
  }),
]);
export type GeneralOutput = z.infer<typeof generalOutputSchema>;
export type Targets = Extract<GeneralOutput, { decision: "targets" }>;
export type ValidatedEditionTarget = NonNullable<Targets["previousEdition"]> & {
  yearCorrectionOnly?: true;
};
export type ValidatedTargets = Targets & {
  previousEdition: ValidatedEditionTarget | null;
  currentOrNextEdition: ValidatedEditionTarget | null;
  rejectedEditionKeys?: string[];
};
