# Design

## TL;DR

Add one table in the catalog migration. Codex can read it with the existing read-only `query_catalog` tool. Public access stays unchanged.

## Contracts

Proposed addition to the catalog schema in `src/db/schema.ts`.

```sql
CREATE TABLE feedback (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL,
  type TEXT NOT NULL,
  site TEXT NOT NULL,
  event_id TEXT,
  edition_id TEXT,
  event_name TEXT,
  message TEXT,
  source_url TEXT,
  email TEXT,
  status TEXT NOT NULL DEFAULT 'new'
);
```

Use `feedback`, `suggestion` and `correction` for the type. A suggestion can have a name and a link without a comment. A future form handler will validate each type.

## Key decisions

Keep the original IDs after catalog removal, as for URL aliases. This preserves report context without blocking removal. The existing database gives Codex access without a second connection. All catalog copies can include private data. Select email only for a reply. Treat visitor text as untrusted data.
