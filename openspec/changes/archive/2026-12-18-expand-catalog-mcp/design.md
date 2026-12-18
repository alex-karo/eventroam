# Design

## TL;DR

- Add typed catalog, batch, and diagnostic reads. Use offset paging for catalog and batch reads and native store paging for logs. Reuse the catalog readers, the queue store, and Studio's open observability store.
- Reuse the existing catalog writer for draft Edition creation and version checks on direct edits.
- Codex reads a removal preview and asks the owner to approve a separate write tool through its built-in approval. The writer checks the preview again in one transaction. Audit entries and public URL reservations keep the original IDs.

## Contracts

These are proposed MCP signatures. The existing [tool registration](../../../src/mastra/catalog-mcp.ts) owns the transport. The signatures show the inputs and omit the response shapes.

```ts
type Target = { kind: "event" | "edition"; id: string };
type Page = { offset?: number; limit?: number };
type LogPage = { page?: number; perPage?: number };

type ToolInputs = {
  search_catalog: Page & { query: string; homeScope?: HomeScope };
  get_catalog_record: Target & { editionsPage?: Page };
  list_batches: Page;
  get_batch_status: { batchId: string; jobsPage?: Page; attemptsPage?: Page };
  cancel_batch: { batchId: string };
  inspect_ingestion_run: {
    ingestionRunId?: string;
    jobId?: string;
    logsPage?: LogPage;
  };
  create_edition: { eventId: string; data: CreateEditionData };
  preview_remove_catalog_record: Target;
  remove_catalog_record: { target: Target; previewDigest: string };
};
```

`CreateEditionData` uses the data from [createEdition](../../../src/catalog/operations/operation.ts). The three existing [direct edit tools](../../../src/catalog/operations/catalog-patch.ts) accept an optional `expectedVersion` on each input target. Use bounded pages with a fixed order and a next offset if there are more catalog or batch results. Return up to the requested row limit and advance the offset by returned rows. If the full response exceeds 64 KiB, require a smaller page limit at the same offset or use `query_catalog` for selected fields. Use the store's page number for logs. Bound diagnostic fields and job request excerpts. Refresh the first page if the data changes between reads.

Mastra requires an object schema at the root of each tool input. Use one strict object schema for `inspect_ingestion_run` with both ID fields optional. The input validator requires exactly one ID.

Keep the current Bearer authentication and MCP-only tool registration. Register the new tools without shared registry IDs. Mark read tools with `readOnlyHint: true` and removal with `readOnlyHint: false` and `destructiveHint: true` in the Mastra MCP annotations. Return clear tool errors for failed operations. Update the server instructions to use the typed tools for common tasks and keep `query_catalog` for flexible reads, including audit and report details.

## Catalog reads and writes

Use private catalog reads so the owner can find drafts and withdrawn records. Match name and alias substrings with Unicode case-insensitive matching and NFC normalization. Match slugs exactly. Use [normalizeCatalogUrl](../../../src/catalog/domain/urls.ts) for official URL matches. Search both catalog scopes by default. A festivals filter includes legacy Events with a null home scope. Accept a public URL on any configured public origin, including the apex origin. Remove a trailing slash from the public URL path before looking up its reservation. Use current and former path reservations to identify live owners, even if a record has no public page now. Apply the scope filter to the owner of the saved path. Return every distinct matching owner, including different records with the same official URL. Distinguish the Event ID from the Edition ID for an Edition match. Return Edition summary fields in the same object as the search result.

Reuse the saved fact, link, term, and version projections from [readResearchEvent](../../../src/catalog/read/research.ts). Page through Edition summaries on the Event card. Show each Edition ID, key, year, dates, status, version, and public path when available. Read full Edition details on its own card. Return full saved text on both card types within the response limit. Show the Edition's parent and mark link ownership, including links the Edition displays from its Event. Use the same public path rules as [resolvePublicPath](../../../src/catalog/read/public-catalog.ts) and `publicEditions`. `publicEditionById` alone omits cancelled and postponed Editions with valid pages. Pass the configured public origins from Compose to Studio. Return a public path for a routable record and its absolute URL when that scope has an origin. An empty origin gives no absolute URL. The production Studio configuration uses the same origins as the web service.

In [the direct edit transaction](../../../src/catalog/write/catalog-patch.ts), compare a supplied `expectedVersion` with the saved version before the first step. Return a stale-version error for that target on a mismatch. Calls that omit it keep their current behavior. Use the existing operation version checks for the following steps.

Call the existing writer to create a draft Edition. Require the parent Event ID and a stable Edition key. On a conflict with a live Edition, return its ID when available so Codex can inspect it after a lost response. In the shared creation operation, also check the public path under the parent's current slug and scope against URL reservations. This prevents a new draft with a key that belongs to a removed identity. Use the existing field and link tools for additional facts. Keep the existing publication checks and use the current publish tool for a separate publication action.

## Queue and diagnostics

List recent batches in reverse creation order with a stable ID tie-breaker. Include batch ID, time, mode, saved apply or preview setting, and job counts. The owner can compare candidates after a lost response and inspect the saved requests before another submission. Keep the existing lost-response guidance for ambiguous matches.

Read job counts before joining attempts. Return a page of jobs and a separate page of attempts in the same SQLite snapshot as the counts. Link each attempt to its job ID. This also keeps results bounded for jobs with many retries. Return the job ID, position, saved request summary, actual job status, and each attempt ID, time, status, and saved result. Include the Event ID and refresh scope or a bounded add note excerpt. Validate each saved request separately. If a request is invalid, mark its summary as unreadable. Keep its saved ID, position, status, and attempts, include the job in the counts, and continue reading the other jobs. Use `query_catalog` for the full input if needed. Done means processing ended. Stored job states do not establish queue health. For report versions 7, 8, and 9, return the saved outcome and research status when available. Read detailed changes and error summaries through attempt diagnostics or `query_catalog`. Mark absent, invalid, and unsupported reports. Use the existing [pending-job cancellation](../../../src/ingestion/jobs/store.ts), including the counts and unknown-batch behavior of Studio chat. Require an explicit owner request to cancel.

Read from the open observability domain in Studio. Resolve an attempt from its durable ingestion run ID. Use the saved trace ID when available, or find the root span by the exact durable ID in its session ID or ingestion run metadata. This also supports a running attempt with no final report. Verify that the trace belongs to that attempt. For a job ID, return job-level logs, its batch ID, and a bounded list of attempt IDs. Use the saved job ID for this read even if the request is invalid. Use batch status for the full attempt history.

Mastra stores log data and correlation fields separately. The application logger already supplies the attempt ID in `data.runId`. The queue logger supplies `data.jobId`. In the [existing observability exporter](../../../src/ingestion/runtime/observability/runtime.ts), set `correlationContext.sessionId` for known application events to the attempt ID, if present, or the job ID for queue events. The attempt ID takes precedence for events that include both IDs. This uses the same durable attempt ID as the trace root and makes the native session ID filter work with tracing disabled. Keep the existing workflow run IDs and trace correlation. Use the existing loggers. Read logs by session ID and verify log ownership. Older logs without this session ID remain available in Studio. Mark log coverage as incomplete. See the [diagnostic guide](../../../docs/ingestion-tools.md#local-trace-inspection) for current IDs and failure metadata.

Return a bounded timeline with step name, duration, status, and safe failure fields. Mark a shortened timeline and include its trace ID for Studio inspection. Return application log time, level, event name, and selected diagnostic fields. Use `listLogs` with its native zero-based page and page size. First filter by exact correlation ID in the store, then return only allowed application events. Return the next native page when the store has more rows, even if the current page has no visible entries. Keep the same page size while reading more pages. Bound each projected log entry and the page size so all allowed entries on a fetched page fit in the response. Allow only known application event messages and safe diagnostic fields. Keep native SDK messages, arbitrary span properties, raw prompts, provider response bodies, and stack traces in Studio. Distinguish disabled recording, missing data, and storage failure when the evidence permits. Keep the saved report summary, including changed field names and available safe error codes and stages, available when diagnostic storage fails.

## Removal

```mermaid
sequenceDiagram
    participant Codex
    participant Owner
    participant MCP
    participant Catalog
    Codex->>MCP: Read removal preview
    MCP->>Catalog: Read target and its impact
    MCP-->>Codex: Preview and digest
    Codex->>Owner: Show preview and request tool approval
    Owner->>Codex: Approve once
    Codex->>MCP: Remove target with preview digest
    MCP->>Catalog: Check preview and save deletion and audit together
    MCP-->>Codex: Removal receipt
```

### Codex approval

Use the native [Codex tool approval settings](https://github.com/openai/codex/blob/main/codex-rs/config/src/mcp_types.rs). Use the existing configured MCP server key. The current owner's server is `eventroam_tools`. Apply these settings to the effective Codex configuration and start a new session.

```toml
approval_policy = "on-request"
approvals_reviewer = "user"

[mcp_servers.eventroam_tools.tools.remove_catalog_record]
approval_mode = "prompt"
```

The MCP instructions tell Codex to show the full preview before the write, use its returned digest, and stop on decline. The owner approves each removal once. The existing MCP Bearer token authorizes the write on the server. Manual approval is a Codex client control. Other clients with the token can call the writer directly with a valid preview, and an automatic reviewer can approve on the owner's behalf. Document the required manual settings and the token's deletion capability. The workflow needs only the two MCP tools.

A local check with Codex CLI 0.166.0 used its app-server, a synthetic model response, and an isolated HTTP MCP fixture. With these settings, the app-server emitted `mcpServer/elicitation/request` with the tool name and input before any `tools/call`. Decline produced zero calls. Accept produced one call. The check covered the call order. After implementation, the CLI check used the real MCP transport on an isolated Studio fixture with the `eventroam_tools` server key and a saved preview digest. Decline sent zero removal calls. Accept sent one call and removed the fixture Event. The owner deferred the desktop client check until after deployment. Configure manual approval before deployment. After deployment, follow the [desktop approval check](../../../docs/ingestion-tools.md#remove-a-duplicate-record) against an isolated fixture before the first live removal.

### Preview and deletion

Read the preview in one SQLite snapshot. Use one deterministic removal summary for preview and the transaction check. It includes the target identity and version, all Editions to delete, link and term assignment counts, and changes to public visibility. For Edition removal, include the parent identity and version and the sibling state needed to determine whether the Event page will remain visible. Refuse a preview whose complete summary exceeds the output limit. Generate a digest from the sorted summary and relevant IDs and versions. Return the digest with the summary. The preview needs no stored request state.

In one immediate write transaction, use `remove:v1:<digest>` as the audit operation key. If a receipt for that key already exists, check that its target matches and return it. A digest covers one target and one approved state. Otherwise, check the target and compute the summary again. Reject a digest mismatch and require a new preview. Reject a pending or running refresh job for the affected Event. Check the saved refresh inputs with the existing job parser. Refuse removal if an active refresh input is unreadable and the affected Event cannot be determined. A saved running job may resume after a restart. The owner can cancel pending jobs from Codex.

Reuse the [existing refresh baseline check](../../../src/ingestion/research/guards.ts) in the catalog write transaction. It rejects a missing Event or a changed set of Edition IDs or countries. A direct refresh that read the records before deletion thus fails at its write stage. The catalog writer already checks target existence and versions for updates. Queue submission also checks that the refresh Event exists. The new removal check prevents conflicts with saved pending and running refresh jobs.

Delete the live links and term assignments of the removed records. Delete the approved Editions and then their Event when the Event is the target. Save the deletion audit and receipt information in the same transaction. Use one audit row per deleted identity, under the same operation key. Record a deletion change and the last saved subject version plus one. The rows identify the removal target and deleted Edition IDs. Read the receipt from these rows. Earlier audit rows and ingestion reports retain their original subjects.

The current [schema](../../../src/db/schema.ts) links `catalog_changes` and `url_aliases` to live catalog rows with foreign keys. A migration makes those subject IDs historical references. Keep the audit-to-run foreign key, the public path keys, and the immutable history and alias triggers. Keep foreign keys on for live relationships. Extend [the shared alias validator](../../../src/catalog/write/validate-values.ts) to check that the Event exists for every new alias and that any Edition belongs to it. This replaces the removed live-owner foreign keys for new alias writes. The [public path resolver](../../../src/catalog/read/public-catalog.ts) requires a live, visible target. Keep the path reservations for removed records so another identity cannot claim an old address.

## Risks and validation

- Check the migration on a genuine pre-change catalog with published aliases and audit rows. Check foreign key integrity, preserved rows, and immutable history and aliases. Check that normal alias creation rejects a missing live owner. Update the migration count and the existing rollback fixtures that assume migration `0011` is the latest migration.
- Check the Codex approval flow through native MCP transport, including decline, approve once, and the manual reviewer setting. Check a stale preview after changes to the target, parent, or dependent Edition set, and with a newly queued refresh job. Check a committed removal after a lost response.
- Check both public catalogs after removal. Earlier and current paths of removed records return 404. Removing the last routable Edition hides the Event page. New Edition creation and publication cannot reuse a reserved path.
- Use saved attempts with several report versions, a malformed report, a job with no attempt, and missing observability data. Check correlation, redaction, record counts, and report fallback through MCP. With logging enabled and tracing disabled, check two jobs in one batch, one of which fails before an attempt because its saved request is invalid. Find that job through batch status and read its logs by job ID. Check a page of hidden native logs followed by an allowed application event. Extend the existing [MCP transport test](../../../src/mastra/catalog-mcp.test.ts) as tools are added. Check tool discovery, registration only through MCP, and both diagnostic call forms. Reject diagnostics with both IDs or with neither ID.
