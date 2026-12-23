# Design

## TL;DR

- Reuse the private catalog MCP endpoint and its maintenance control. Update one feedback row by ID. The operator directs Codex to mark processed messages as resolved.
- Set the SQLite busy timeout to 100 ms for public feedback writes. The existing 503 response lets the visitor retry with the same submission ID.
- Remove the case-sensitive URL pattern from the form. Keep browser URL validation and server-side HTTP and HTTPS validation.

## Contracts

Proposed MCP tool in `src/mastra/catalog-mcp-operations.ts`.

```ts
mark_feedback_resolved({ id: string }): { id: string; status: "resolved" }
```

The input is a UUID. A single update sets the saved status. A repeat call has the same result. An unknown ID gives a tool error. The tool uses the existing `feedback` table and does not need a migration.
