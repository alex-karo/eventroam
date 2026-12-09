import type { MCPServer } from "@mastra/mcp";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import {
  patchFieldsInput,
  patchLinksInput,
  patchPublicationInput,
  patchTargetResult,
  type PatchResult,
} from "@/catalog/operations/catalog-patch";
import {
  patchFields,
  patchLinks,
  patchPublication,
} from "@/catalog/write/catalog-patch";
import { openDatabase } from "@/db/connection";

const outputSchema = z.strictObject({
  targets: z.array(patchTargetResult),
  error: z
    .strictObject({
      code: z.enum(["invalid_arguments", "catalog_unavailable"]),
      message: z.string(),
      issues: z
        .array(z.strictObject({ path: z.string(), message: z.string() }))
        .optional(),
    })
    .optional(),
});

type EditReceipt = z.output<typeof outputSchema>;
type McpTool = NonNullable<
  ConstructorParameters<typeof MCPServer>[0]["tools"]
>[string];

function editingTool<T extends z.ZodType>(
  description: string,
  schema: T,
  apply: (client: Database, input: z.output<T>) => PatchResult[],
) {
  const tool = {
    description,
    // Let execute validate the original values. Mastra can retry failed input after removing nulls.
    inputSchema: {
      "~standard": {
        ...schema["~standard"],
        validate: (value: unknown) => ({ value }),
      },
    },
    outputSchema,
    execute: async (value: unknown): Promise<EditReceipt> => {
      const input = schema.safeParse(value);
      if (!input.success) {
        return {
          targets: [],
          error: {
            code: "invalid_arguments",
            message: "Correct the arguments and try again",
            issues: input.error.issues
              .slice(0, 10)
              .map(({ path, message }) => ({
                path: path.map(String).join("."),
                message: message.slice(0, 300),
              })),
          },
        };
      }
      let client;
      try {
        ({ client } = openDatabase(undefined, { fileMustExist: true }));
      } catch {
        return {
          targets: [],
          error: {
            code: "catalog_unavailable",
            message: "The catalog could not be opened",
          },
        };
      }
      try {
        return { targets: apply(client, input.data) };
      } finally {
        client.close();
      }
    },
  };
  // Mastra accepts Standard Schema on MCP-only tools, but its anonymous tool type omits it.
  return tool as McpTool;
}

export const catalogEditingTools = {
  update_catalog_fields: editingTool(
    "Set Event or Edition fields by ID. Omit fields to keep them. Use null to clear a nullable field. Use the complete price block or term list to replace it.",
    patchFieldsInput,
    (client, { targets }) => patchFields(client, targets),
  ),
  edit_catalog_links: editingTool(
    "Add, update, or remove saved links by Event or Edition ID. For deletion, send remove with link IDs. Use one or more actions per target. Use update with the link ID and new values to change its URL.",
    patchLinksInput,
    (client, { targets }) => patchLinks(client, targets),
  ),
  set_catalog_publication: editingTool(
    "Publish or unpublish Events and Editions by ID. Use withdraw to remove a published target from the site. Withdrawing an Event hides its Editions on the site.",
    patchPublicationInput,
    patchPublication,
  ),
};
