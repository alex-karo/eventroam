import type { HomeScope } from "@/catalog/domain/vocabulary";
import { z } from "zod";
import { proposalGroups, scopeDefinition } from "./groups";
import type { generalFieldsSchema } from "./roles/general/contracts";
import type { linksOutputSchema } from "./roles/links/contracts";

export type Preset = "full" | "current";
export type EditionSelector = "currentOrNext" | "latestCompleted";
export type EventScopeField =
  | "description"
  | "shortDescription"
  | "links.website"
  | `links.socials.${keyof typeof linksOutputSchema.shape.event.shape.socials.shape}`;
export type EditionScopeField =
  | keyof typeof generalFieldsSchema.shape
  | "classification"
  | "location"
  | "tickets"
  | "links.tickets";
export type ScopeTask = { instruction?: string; required?: boolean } & (
  | { target: "event"; fields: EventScopeField[] }
  | { target: EditionSelector; fields: EditionScopeField[] }
);
export type ScopeDefinition = { version: 1; tasks: ScopeTask[] };
export type ScopeRequest = Preset | ScopeDefinition;
export type ScopeLabel = Preset | "custom" | null;
export type NormalizedScope = {
  version: 1;
  tasks: (ScopeTask & { required: boolean })[];
};

const eventFields = proposalGroups
  .filter((g) => g.target === "event")
  .map((g) => g.field as EventScopeField);
const editionFields = proposalGroups
  .filter((g) => g.target === "currentOrNextEdition")
  .map((g) => g.field as EditionScopeField);
const common = {
  instruction: z
    .string()
    .max(4000)
    .refine((s) => s.trim().length > 0, "Instruction must not be blank")
    .optional(),
  required: z.boolean().optional(),
};
export const presetSchema = z.enum(["full", "current"]);
export const scopeDefinitionSchema = z
  .strictObject({
    version: z.literal(1),
    tasks: z
      .array(
        z.discriminatedUnion("target", [
          z.strictObject({
            target: z.literal("event"),
            fields: z.array(z.enum(eventFields)).min(1).max(40),
            ...common,
          }),
          z.strictObject({
            target: z.enum(["currentOrNext", "latestCompleted"]),
            fields: z.array(z.enum(editionFields)).min(1).max(40),
            ...common,
          }),
        ]),
      )
      .min(1)
      .max(40),
  })
  .superRefine((scope, ctx) => {
    const seen = new Set<string>();
    scope.tasks.forEach((task, i) =>
      task.fields.forEach((field, j) => {
        const path = ["tasks", i, "fields", j];
        const key = `${task.target}:${field}`;
        if (seen.has(key)) {
          ctx.addIssue({
            code: "custom",
            path,
            message: "Repeated target and field",
          });
        }
        seen.add(key);
        if (
          task.target === "latestCompleted" &&
          ["tickets", "links.tickets"].includes(field)
        ) {
          ctx.addIssue({
            code: "custom",
            path,
            message: "Tickets require currentOrNext",
          });
        }
      }),
    );
  });
export const scopeRequestSchema = z
  .union([presetSchema, scopeDefinitionSchema])
  .superRefine((scope, ctx) => {
    if (JSON.stringify(scope).length > 12000) {
      ctx.addIssue({
        code: "custom",
        message: "Scope exceeds the input limit",
      });
    }
  });
export function normalizeScope(
  request: ScopeRequest = "full",
  homeScope: HomeScope = "festivals",
): NormalizedScope {
  const definition = scopeDefinitionSchema.parse(
    scopeDefinition(scopeRequestSchema.parse(request), homeScope),
  );
  for (const task of definition.tasks) {
    for (const field of task.fields) {
      const group = proposalGroups.find((group) => group.field === field);
      if (group?.homeScope && group.homeScope !== homeScope) {
        throw new Error(
          `Field ${field} does not apply to the ${homeScope} catalog`,
        );
      }
    }
  }
  return {
    ...definition,
    tasks: definition.tasks.map((task) => ({
      ...task,
      required: task.required ?? true,
    })),
  };
}
export function scopeLabel(input: {
  mode: string;
  scope?: ScopeRequest;
}): ScopeLabel {
  if (input.mode === "add") {
    return null;
  }
  if (typeof input.scope === "object") {
    return "custom";
  }
  return input.scope ?? "full";
}
