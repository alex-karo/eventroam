# Design

## TL;DR

- One native dialog serves general feedback, event suggestions and corrections. The project footer and catalog menus open it. Empty catalog results offer suggestions, and Event and Edition pages offer corrections.
- The public route checks each submission and stores it in the existing SQLite catalog. A short lock wait lets the visitor retry with the same draft.
- The owner reads feedback through `query_catalog` and resolves messages through the authenticated catalog MCP endpoint.

## Contracts

The public route in `src/app/api/feedback/route.ts` accepts this body at `POST /api/feedback`.

```ts
type Submission = { id: string; email?: string; website?: string } & (
  | { type: "feedback"; message: string }
  | { type: "suggestion"; eventName: string; sourceUrl: string; message?: string }
  | { type: "correction"; path: string; message: string; sourceUrl?: string }
);
```

The route returns 204 after storage, 4xx for rejected requests and 503 when storage is unavailable. The server validates HTTP and HTTPS links without regard to case. The browser uses its standard URL field.

The catalog MCP tool in `src/mastra/catalog-mcp-operations.ts` takes the message UUID.

```ts
mark_feedback_resolved({ id: string }): { id: string; status: "resolved" }
```

## Key decisions

- Migration `0013_feedback` adds one table to the existing catalog. Its initial status is `new`. The resolution tool sets one row to `resolved`. The table keeps Event and Edition IDs after catalog removal so operators can still see the original context.
- The public route checks host and origin, limits request bodies to 16 KiB and rejects a filled bot field. The write transaction resolves correction paths and verifies that the target is public and on the same site.
- The form reuses the submission ID for an unchanged draft. The table primary key prevents duplicate rows. Public feedback writes use a 100 ms SQLite busy timeout. The backup marker pauses public and Studio writes.
- Feedback stays in private catalog storage. The site stores links as text and keeps form data out of analytics and logs. The privacy page explains operator access, optional email and retention. Visitor content is untrusted data. The owner authorizes status changes and selects the email field only for replies.
