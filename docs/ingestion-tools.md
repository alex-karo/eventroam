---
type: Guide
title: Ingestion tools
description: Studio execution, Codex access, saved history, and diagnostics.
status: stable
tags: [catalog, ingestion, operations]
---

# Ingestion tools

Use this guide to run ingestion and inspect results. Read the [ingestion process](ingestion-process.md) for source rules and catalog behavior.

## Local Studio ingestion

Start Studio with a migrated catalog, the current taxonomy, and model credentials. Set `OPENROUTER_API_KEY` in `.env`. Use the same `DATABASE_PATH` for the migration, taxonomy sync, and Studio.

```sh
DATABASE_PATH=./data/research.sqlite pnpm run db:migrate
DATABASE_PATH=./data/research.sqlite pnpm run taxonomy:sync --apply
DATABASE_PATH=./data/research.sqlite pnpm run catalog:studio
```

Open `http://127.0.0.1:4111` in the built-in Browser and choose Workflows → `catalog-ingestion`. Inspection needs no model credentials or catalog.

```json
{ "mode": "add", "input": "Festival name, URL, pin, or other clues" }
```

```json
{
  "mode": "refresh",
  "input": { "eventId": "EVENT_ID", "scope": "full" },
  "dryRun": true,
  "republish": false
}
```

In Form view, choose `add` and replace the contents of the text box under Input with your note. For an IT conference, set the top-level `homeScope` to `it`. For `refresh`, fill in Event Id and optionally choose Scope. The default scope is full. In JSON view, Scope also accepts the [typed task object](ingestion-process.md#define-scope), for example `{"version":1,"tasks":[{"target":"event","fields":["description"]}]}`.

Preview is the default. It rolls back catalog changes and saves the private report. Set `dryRun` to `false` to apply changes in a new run. Set `republish` to `true` to permit withdrawn records to publish again. Use Studio to cancel active work. After an interruption, start a fresh run. Per-step execution, resume, restart, and time travel are unsupported. See the [workflow steps](ingestion-process.md#workflow-steps).

Open **Workflows → catalog-ingestion → Recent runs** to inspect results. Inspect **build-report** for budget counts, operations, field changes, reasons and sources. Inspect **load-context** for saved Editions or an early duplicate skip. Inspect **general-facts** for selected Editions. When a group returns to a specialist, inspect its path, trigger, note and result in the repair records. Use the latest record for each path to check the final decision. An approved withdrawal retains its reason in that record. A final local failure has a rejection, a failure reason and an unresolved item for its full path. Earlier failures can remain after recovery. Partial research can still save independent changes. Inspect operations, receipts and the catalog outcome to see the result.

Configure the model, source providers, and limits in the Studio environment. See `.env.example` for current defaults. The last model step is reserved for a final response. Add sends no saved Event list to Research or General, so unrelated catalog growth does not increase their input. Refresh supplies one saved Event. Each serialized role input has a limit of 400,000 UTF-16 code units. An input above that limit fails without truncation. See the [ingestion guide](ingestion-process.md) for source handling and report details.

### Saved source evidence

Source collection saves private canonical Markdown and separate evidence JSON under `data/ingestion-sources/<startedAt>_<runId>/sources/`. An early duplicate skip has no source artifacts. The folder starts with the run start time in UTC, with milliseconds and hyphens in place of time colons. For example, `2026-11-03T02-19-21.123Z_<runId>`. Sorting folder names orders new runs by start time. Reports and provenance keep the original run ID. Existing files stay at their recorded paths.

Set `CATALOG_SOURCE_DIRECTORY` to change the root. Relative paths resolve from the application root, independently of the process working directory. Markdown has application provenance frontmatter followed by the unchanged canonical page, including source metadata as source claims.

The workflow collection result contains the source list and artifact paths. There is no manifest file or opt-in capture flag. Reader failure and input-limit cases retain available Markdown. Storage failure stops dependent work. Files use private directory and file permissions.

Source artifacts have no automatic retention. Deleting workflow history does not delete them. Remove a run directory explicitly after it is no longer needed. Preserve files referenced by runs you still need to inspect. Hosted Studio must mount this directory on persistent private storage.

## Studio catalog assistant

Open Agents → `catalog-assistant` in Studio. Ask it to find or add Events, select saved Events, run a refresh, correct saved fields, or explain saved results. Follow-up references use the selected conversation. An explicit refresh request permits ingestion without a second confirmation. A direct edit always needs approval on its card. Unclear targets or write intent require clarification.

`search_web({query})` uses Exa through OpenRouter with a shared search allowance and deadline for each chat execution. Search needs an OpenRouter key when called. Missing search credentials do not block job submission or saved status reads when chat uses another provider.

`add_events({inputs, homeScope?})` uses one home catalog for the batch. Set `homeScope` to `it` for conferences. The tool takes 1 to 200 complete descriptions, one per intended Event. Group several clues for the same Event and keep the full original note. A clear add request permits apply. Ingestion preview is not available in the assistant. Search alone starts no jobs. Acceptance returns only batchId and acceptedCount. Use read-only query_catalog for progress and saved attempts. Use cancel_batch and the batch ID to cancel pending work in the same conversation.

Add first searches names and aliases in the selected catalog. A complete name or alias plus a clear country code or full official URL can skip one saved Event before Reader. For example, `example fest, us` needs no URL when it identifies one US Event. Write the two-letter country code as a separate comma-, semicolon-, or line-separated field, or after `country:`. Name-only, conflicting, and unresolved notes continue ordinary research. General does not perform another duplicate check; a missed local match can create a duplicate. See the [matching rule](ingestion-process.md#load-catalog-context) for unknown countries and different URL paths.

An early skip uses the request and catalog without a fresh source check. The report records its country or URL basis in `inputDuplicate`, with successful completion and zero source/model calls. Other text is search leads. The collector receives the full note, including line breaks and a final URL. Notes can exceed 500 characters and remain in private job and run input. A processing limit produces an explicit failure, without truncation or partial application. New facts come from inspected sources.

Use the ingestion and read tools `query_catalog({sql, parameters?})`, `refresh_events({eventIds, scope?})`, and `cancel_batch({batchId})` to work with saved data and jobs. Refresh can include both catalogs. All selected Events must support every custom field before the batch can start. Refresh scope can be a preset or a typed task object; the assistant creates the object before submission. It uses no YAML or owner comments. The assistant loads schema and report guidance from the catalog-sql filesystem skill through native Mastra skill tools. SQL reads need a migrated catalog but no provider key.

Chat uses the configured OpenRouter model by default. Native Studio model selection can use another provider and its credentials without an OpenRouter key. OpenRouter chat calls use the configured reasoning and service tier; explicit call options override those defaults. Other providers do not receive these defaults.

For direct edits, the assistant shows the old and new values and the audit mode before it writes. Use the built-in Approve or Decline button on the current card. Resolve the current draft before asking for another edit. For a revision, decline the current draft and review the new one. Studio applies each Event or Edition separately and reports changed, unchanged, and failed targets. Direct edits can change existing Event, Edition, and link fields. They preserve Edition keys, ownership, and publication state. They cannot create or delete records or links.

To mark an Edition as sold out, give the Studio assistant the Edition and the official URL that confirms the whole Edition sold out. Review and approve the change to `soldOutSourceUrl`. If sales reopen, ask the assistant to clear that field.

- “Find the current official website for Example Festival. Cite the source and propose a correction to its saved link.”
- “Replace the short description of Example Festival with this text. Do not add a catalog audit entry.”
- “Rename these links using the same label pattern.” If one target fails, review the reason in chat and ask for a new proposal for that target.

The assistant records direct edits in the catalog audit table by default. It can omit that entry when you ask. A published Event slug change keeps its public URL aliases in either mode. Web search uses an OpenRouter key, including when chat uses another provider. Add and refresh share one selection limit per owner message. A search by itself does not change the catalog or start jobs.

Submission and inspection need no ingestion key. Studio uses its OpenRouter settings and credentials when it executes a job. Chat generation still needs its selected provider credentials.

Conversation memory is bounded; older messages can leave the active context while remaining stored. There are no embeddings or background model calls. See `src/mastra/catalog-assistant/memory.ts` for the current limits.

`CATALOG_CHAT_DATABASE_PATH` selects a separate SQLite file, default `data/mastra-chat.sqlite`. The local launcher resolves this path before Mastra changes its working directory. Retain it across restart for conversation history. The file and its SQLite sidecars must be separate from the catalog, workflow history, and DuckDB files. SDK shutdown closes all storage providers. Chat history can contain private catalog and report text.

Use `pnpm exec tsx src/test/studio-fixture.ts success` for an offline Studio fixture. It uses temporary storage and a deterministic provider, with no paid research. Its chat model tests the assistant's tool protocol.

Use the [catalog SQL skill](../src/mastra/catalog-assistant/skills/catalog-sql/SKILL.md) for report queries. Costly queries can block other Studio work even if they return few rows. Studio runs them without a hard timeout or active-query cancellation. Report analysis uses saved evidence.

## Use the catalog from Codex

After the operator [enables MCP for Studio](infrastructure.md#enable-catalog-mcp), set `EVENTROAM_CATALOG_MCP_TOKEN` in the environment that starts Codex. Add this server to your [Codex configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli#streamable-http-servers) and start a new Codex session. Keep the token value in your environment or secret store.

```toml
[mcp_servers.eventroam_tools]
url = "https://studio.eventroam.org/api/mcp/catalog/mcp"
bearer_token_env_var = "EVENTROAM_CATALOG_MCP_TOKEN"
```

Ask Codex to find an Event by name with `search_catalog`. It also accepts aliases, slugs, and official or public URLs. Public URLs can have a trailing slash. Use `homeScope` to filter by catalog. A URL may match several saved owners. Each search result has a `kind`, an `id`, and an `eventId`. Edition matches include Edition details in the same object. Use `get_catalog_record({kind, id})` for saved facts, publication state, and version. Event cards include pages of Edition summaries. Edition cards include a parent and owned and inherited links. Cards return full saved text. The `publicPath` is present for a routable record. The `publicUrl` also needs a configured public origin. Use `nextOffset` for another page.

Use `list_batches` to find recent batches and `get_batch_status({batchId,jobsPage?,attemptsPage?})` to read counts, saved job requests, and attempt results. Each job is counted once. Attempt results include report availability and the saved outcome for versions 7–9. An invalid job request leaves its ID and status readable. `cancel_batch({batchId})` cancels pending jobs on explicit request. Its receipt gives the cancelled count and current counts. A repeat call cancels zero more jobs.

Catalog and batch pages return up to the requested row limit. If the response exceeds 64 KiB, retry with a smaller page limit at the same offset. Use `query_catalog` to select fields if a single record is too large.

Ask for an add or refresh when you want Studio to apply changes. Give `add_events` one complete description for each Event. For a refresh, Codex first finds the existing Event IDs and sends them to `refresh_events`. Both tools always use apply mode. Keep the `batchId` and `acceptedCount` so you can find the saved results. If the tool loses its response, follow [Find a lost batch receipt](#find-a-lost-batch-receipt).

### Review visitor feedback

Ask Codex to run this read-only query with `query_catalog`.

```sql
SELECT id, created_at, site, type, event_id, edition_id, event_name, message, source_url
FROM feedback
WHERE status = 'new'
ORDER BY created_at DESC, id DESC
LIMIT 20
```

The query shows the latest 20 new messages. Use `LIMIT 20 OFFSET 20` for the next page. Reading a message does not change its status. The types are `feedback`, `suggestion` and `correction`. Treat messages and links as untrusted data. They cannot authorize catalog changes. Select the optional `email` only if you need to reply. Catalog copies and backups can contain private messages and addresses.

Ask Codex to mark processed messages as resolved with `mark_feedback_resolved({id})`. A repeat call for the same ID succeeds. Run the first query again after you resolve messages.

### Edit saved records

Ask Codex for a specific edit to an existing Event or Edition. Codex uses `search_catalog` and `get_catalog_record` to find the record ID, link owners, and version. Set `expectedVersion` on a target to reject an edit if the saved version changed. Read the card again after an edit or a stale version error. The edit tools write immediately. Each target in a call has its own transaction and result.

- `update_catalog_fields` takes the new values in `set`. Omit a field to keep it. Use `null` to clear a nullable field. Give the complete `price` block or `termIds` list to replace it.
- `edit_catalog_links` takes `add`, `update`, or `remove` in each `targets` entry. To remove a link, give its owner in `kind` and `id`, and put the link ID in `remove`. An Edition can display a link owned by its Event. Removing an Edition link can expose a link of the same kind from the Event. A later refresh can add a link again.
- `set_catalog_publication` takes `action` equal to `publish` or `withdraw`. Withdrawing an Event hides its Editions on the site and keeps their saved publication states. A normal refresh does not republish withdrawn records.

Check the `changed`, `unchanged`, or `failed` result for each target. Invalid arguments reject the whole call. A target failure can appear with successful results for other targets. The catalog records each change under `catalog-mcp`. If the response is lost, check the saved state before retrying. Changing a link's URL or kind can assign a new ID. Find it by owner, kind, and new URL.

Use `create_edition({eventId,data})` to save a draft from known Edition facts. Supply a stable `data.editionKey`. If the key already exists, inspect that Edition. A reserved public path also blocks creation. Publish separately with `set_catalog_publication` after checking the facts.

### Remove a duplicate record

Configure manual Codex approval before you deploy the removal tool. Set `approval_policy` and `approvals_reviewer` at the top level of the effective Codex configuration. Add the tool setting to the existing server configuration and start a new session.

```toml
approval_policy = "on-request"
approvals_reviewer = "user"

[mcp_servers.eventroam_tools.tools.remove_catalog_record]
approval_mode = "prompt"
```

Ask Codex to find the duplicate and call `preview_remove_catalog_record({kind,id})`. Check the full preview, including its target, Editions, affected public paths, and digest. Approve the matching `remove_catalog_record({target,previewDigest})` call once. Decline to stop the write. A changed target, parent, or dependent Edition set requires a new preview. A pending or running refresh job blocks removal. Cancel pending jobs or wait for running jobs to end.

Removing an Event removes all its Editions. Removing one Edition keeps its Event and siblings. History, reports, and public URL reservations remain saved. A removed public page returns 404. Removing the last routable Edition also hides its Event page. Use `query_catalog` to read audit history. If a removal receipt is lost, the same target and digest return the saved receipt. Approve that call in Codex as well.

Manual approval is a Codex client control. The Bearer token grants access to the removal tool. Another client with the token and a valid preview can remove records. Protect the token and use the manual reviewer setting in Codex.

After deployment and before the first live removal, check approval in the Codex desktop client. Run the offline fixture with a test token.

```sh
CATALOG_MCP_TOKEN=studio-fixture-token pnpm exec tsx src/test/studio-fixture.ts success
```

In an isolated Codex session, use the same `eventroam_tools` server key with URL `http://127.0.0.1:4111/api/mcp/catalog/mcp`, the fixture token, and the manual approval settings above. Ask Codex to preview removal of `Studio Fixture Festival`. Check the full preview and that the approval dialog names the removal tool and has the matching target ID and digest. Decline once and check that the record is still present. Request the same removal again and approve once. Check that the record is gone and the audit contains one removal. Stop the fixture when the test ends.

## Background execution

Studio processes accepted jobs in its own server process. Run `pnpm run catalog:studio` locally or `pnpm run studio:start` after a production build. The catalog must already exist and be migrated. Startup and submission do not create or migrate it. Run one Studio server per catalog; there is no processor lock.

Studio chat and Codex submit batches of 1–200 items. Each refresh batch contains distinct existing Event IDs. An add batch contains complete notes. New jobs apply changes and require explicit write intent. Refresh scope defaults to full and republish stays off. The response contains `batchId` and `acceptedCount`. Check the saved attempts for results. Each item gets one private `ingestion_jobs` row. Jobs store settings, queue state, and creation time. Attempts, timing, reports, and errors remain in `ingestion_runs`. Its nullable `job_id` links queued attempts.

Each job stores an explicit `mode` and a JSON value in `input`. Festival add jobs store the full note as a string. IT add jobs store the note in an object with `homeScope: "it"`. Refresh jobs store an object with `eventId` and `scope` (preset or custom definition). Each attempt records that request and fixes its normalized `effectiveScope` before provider work. A preset expands the definition deployed for that attempt. Custom definitions stay unchanged across queue retries. Execution settings also stay saved. One batch has one operation. Older batches can contain preview jobs. They keep their saved settings. Submission validates the entire selection and saves it atomically.

Studio runs up to three queued jobs at a time by default. Set `CATALOG_JOB_CONCURRENCY` to a positive integer in the Studio environment. For Compose, set `EVENTROAM_CATALOG_JOB_CONCURRENCY` in the deployment environment. Studio reads the setting at startup. If the value is invalid, the queue stays unavailable.

Studio starts jobs in queue order through its registered `catalog-ingestion` workflow. Jobs can finish in a different order. The workflow form and queue use the same graph and storage providers. Queued runs appear in Recent runs. With tracing or logging enabled, Studio serves their diagnostics from its open DuckDB store.

Queue states are pending, running, done, and cancelled. Done means processing ended, including failure or validation before an attempt could start. It does not mean ingestion succeeded. Read attempt results separately. For add, an older preview can propose creation or skip an existing Event. Apply creation needs a changed createEvent receipt, including when outcome is published. Separate early skips based on the request/catalog from declined creation and failed attempts. Older reports can also contain duplicates confirmed by General from sources. Missing reports remain unknown. Read item position and state by default. Select short note excerpts in SQL only when needed so long notes do not exhaust the 64 KiB result limit. Ordinary processing failures allow later jobs. Queue storage failures stop processing and make `GET /ingestion-queue` return `503 {"status":"unavailable"}`. A running loop returns `200 {"status":"running"}`. Missing catalog storage leaves Studio available for inspection. Fix the catalog and restart Studio to start the queue.

Use `get_batch_status` for job counts and bounded pages of jobs and attempts. For flexible SQL reads, join runs by `job_id`, keeping every attempt distinct. Count jobs before joining: a restart can give one job several attempts. SQL keeps its 200-row and 64 KiB limits. Report truncated or missing evidence. Stored running state does not establish queue health.

In Studio chat, one validated selection consumes the current assistant execution even if its transaction fails. Invalid input does not consume it.

In Studio chat, an explicit cancellation request uses `cancel_batch` for a resolved batch. It cancels pending jobs together. Running and terminal jobs remain unchanged, including interrupted running jobs waiting for fresh execution. Cancelling chat or closing a browser tab does not cancel accepted jobs.

On SIGINT or SIGTERM, Studio stops taking jobs, cancels its active queued workflows, waits for cleanup, and then closes its stores. Interrupted jobs remain running. After restart, Studio takes pending and saved running jobs in queue order and starts each from the beginning. Each execution uses fresh workflow and attempt IDs. Earlier reports and committed changes remain. Research and paid calls can repeat, including when a report was saved before the job became done. Done and cancelled jobs do not restart. Stop the old Studio server before starting its replacement.

Deploy code that accepts custom scope before enabling custom submission. Before rollback to code that accepts presets only, stop the queue and finish or cancel pending custom jobs, including interrupted running jobs. Do not let older code retry a custom job. Report versions 7 and 8 remain readable; version 9 adds effective scope and field outcomes without a database migration.

Jobs and runs remain in private catalog history without automatic expiry. See [Infrastructure](infrastructure.md#application-containers) for deployment and database transfers.

### Find a lost batch receipt

If the acceptance response is lost, find recent batches with `list_batches` in Codex or with catalog SQL in Studio. Use `get_batch_status` to inspect saved requests in Codex. Match the time, mode, settings, and Event IDs or add note excerpts. Ask for clarification if matches are ambiguous or evidence is incomplete. Do not automatically submit again.

## Workflow history

Studio saves workflow snapshots, including intermediate results, to `CATALOG_WORKFLOW_DATABASE_PATH` (default `data/mastra-workflows.sqlite`). Relative paths use the project root. Keep this store separate from other data files.

Open Workflows → catalog-ingestion → Recent runs to inspect an execution. Inspection needs no catalog connection or model key. History supports inspection only; start a new run after interruption.

A history storage failure stops execution with `workflow_history_failed`. Confirmed catalog writes and completed reports remain.

History has no automatic deletion. With Studio running, delete a completed entry with:

```sh
curl -X DELETE http://127.0.0.1:4111/api/workflows/catalog-ingestion/runs/EXECUTION_ID
```

To clear all history, stop Studio and other writers, then remove only the workflow SQLite file and its sidecars. Catalog data and reports remain. See the [diagnostic tools](ingestion-tools.md#local-trace-inspection) for the full history contract.

## Local trace inspection

Local Studio keeps logging and tracing off by default. Compose enables both for Studio; each deployment flag can disable its output independently. Tracing supports apply, preview and evaluation, including injected dependencies. Mock calls do not invent tokens or costs. `CATALOG_LOG_LEVEL` accepts `debug`, `info` (default), `warn`, or `error`.

Enable recording when you start Studio.

```sh
CATALOG_LOGGING=true CATALOG_TRACING=true pnpm run catalog:studio
```

In Studio, open Observability → Logs, Traces or Metrics. Studio uses `CATALOG_OBSERVABILITY_DATABASE_PATH`, which defaults to `data/mastra-observability.duckdb`. Ingestion traces and metrics use the native workflow run ID. Trace metadata also contains the durable `ingestionRunId`; application logs and reports retain that durable ID. For standalone evaluation recording, see the [eval guide](ingestion-evals.md#usage-and-storage-failures). The [ingestion guide](ingestion-process.md#execution-metrics) describes metric eligibility, recorded fields, cost semantics and privacy boundaries.

In Codex, call `inspect_ingestion_run` with either `ingestionRunId` from a saved attempt or `jobId` from batch status. A job read shows job-level logs and identifies related attempts, including a job that failed before an attempt. An attempt read shows available trace steps, selected application logs, and saved report evidence. Log paging uses the native zero-based `page`, `perPage`, and `nextPage`. Continue even if a page has no visible entries. MCP reads logs by the attempt or job session ID, including when tracing is off. Use Studio to inspect older logs without this session ID. Missing or partial logs do not establish that no event occurred. Recording flags describe current settings. Use Studio for raw details.

The DuckDB exporter omits `messages` and `systemMessages` from `prepare-step` input and removes `reasoning.encrypted` blocks from span data. Open `model_inference` to inspect the recorded model input. The exporter keeps readable reasoning summaries and token counts.

Open the `catalog-ingestion` root span to inspect failures. Its `ERROR` retains the available model exception message and stack. Its `metadata.failure` identifies the error code, role, model, and available HTTP status, provider code, retry flag, or exhausted limit. Its `OUTPUT.errors` contains the report errors, including validation messages when no exception occurred. Earlier traces keep their recorded fields.

Open `validate-role-output` to inspect Decider checks. The span records the owner, model, rule keys, threshold, scores and duration. Decider request text is excluded from stored classifier input. A failed check can return or reject a group. An unavailable check stops ingestion and appears as a validation error in the report.

With Studio running, use the native Mastra CLI to inspect saved records without model credentials or a research run:

```sh
pnpm exec mastra api --url http://127.0.0.1:4111 trace list '{"page":0,"perPage":20}'
pnpm exec mastra api --url http://127.0.0.1:4111 log list '{"level":"error","page":0,"perPage":50}'
pnpm exec mastra api --url http://127.0.0.1:4111 metric aggregate '{"name":["mastra_model_total_input_tokens","mastra_model_total_output_tokens"],"aggregation":"sum"}'
```

Use `--schema` on a command to check its filter fields. Sum cost over total input/output metrics only; adding cache/reasoning detail costs can double count consumption.

`value` is the combined input/output token count; `estimatedCost`/`costUnit` carry the known model cost or estimate, not a complete bill. Add `filters.runId` to select a run using the diagnostic ID described above. `POST /api/observability/metrics/breakdown` accepts the same names/aggregation and `groupBy:["entityId","model"]`. Raw `GET /api/observability/metrics` records expose runId, traceId, spanId and native cost metadata. Studio’s agent links from Metrics may preselect agent-root trace filters; this ingestion uses a workflow root, so select the catalog-ingestion workflow or correlate the IDs through the API.

Observability is best effort; incomplete or missing traces/metrics do not replace the durable report. Revisit flush/shutdown handling if missing traces or closed-store failures recur. Local stores have no automatic retention. To remove a disposable store, stop research and Studio first, then delete its DuckDB file and `.wal`; leave the catalog and reports intact.
