# Design

## TL;DR

- The catalog-assistant selects `full` or `current`, or builds typed tasks from the owner's request. Tasks name fields and one of three targets. Instructions are optional. Standard field rules apply without an instruction.
- Code validates and fixes one effective scope per attempt. It derives each stage's fields, instructions, checks, and allowed changes from that scope. Agents receive only the work and context they need.
- Keep the current workflow stages, explicit role inputs, frozen corpus, parallel specialist branches, and Editor protocol. Skip model and geocoding work for unassigned fields. A task does not start a separate workflow or model call.
- Bind requested Edition selectors once to the existing two slots. Apply the same creation, publication, and source recovery rules to presets and custom scope. Event-only work needs no Edition and preserves publication state.
- Keep collection blockers separate from interpretation. A completed assessment can leave a value unchanged. Returns update values, findings, and real questions together. Compact report v9 records the effective scope and outcomes; v7/v8 history keeps its original meaning.

The [proposal](proposal.md) owns requirements and acceptance criteria. Rebuild on fresh `main`, inspected at `e6e8114a`. Current behavior comes from code, tests, and the [ingestion process](../../../docs/ingestion-process.md). The removed implementation and its evals are evidence for regression checks, not an implementation template.

## Contracts

The following scope types are proposed. Extend the existing [invocation](../../../src/ingestion/invocation.ts), [input](../../../src/ingestion/contracts.ts), and [job](../../../src/ingestion/jobs/store.ts) contracts.

```ts
type Preset = "full" | "current";
type EditionSelector = "currentOrNext" | "latestCompleted";
type ScopeTask = {
  instruction?: string;
  required?: boolean;
} & (
  | { target: "event"; fields: EventScopeField[] }
  | { target: EditionSelector; fields: EditionScopeField[] }
);
type ScopeDefinition = { version: 1; tasks: ScopeTask[] };
type ScopeRequest = Preset | ScopeDefinition;
type ScopeLabel = Preset | "custom" | null;
type NormalizedScope = {
  version: 1;
  tasks: (ScopeTask & { required: boolean })[];
};
```

The owner gives an ordinary request. The assistant selects a preset or builds the object before submission. This uses the existing assistant; it adds no scope-generation agent or model pass. Direct Studio and job input can supply the same object. The CLI keeps only `--scope full|current`, with full as the default. Add rejects external scope and uses the full definition internally.

For example, this request assigns only the full Event description:

```json
{
  "version": 1,
  "tasks": [{ "target": "event", "fields": ["description"] }]
}
```

Different tasks can share a selector and still have different instructions or required values:

```json
{
  "version": 1,
  "tasks": [
    {
      "target": "currentOrNext",
      "fields": ["dates", "scheduleStatus"],
      "instruction": "Check the current programme dates and any cancellation or postponement."
    },
    {
      "target": "currentOrNext",
      "fields": ["sizeEstimate"],
      "required": false
    }
  ]
}
```

The field vocabulary uses the existing [proposal groups](../../../src/ingestion/groups.ts). Code owns exact field types and validators.

Extend those group entries with the scope field metadata needed for validation and assignment. Derive the field vocabulary, owners, and paths from that registry. Keep one inventory of supported fields.

| Entity  | Fields                                                                                                                                                          | Meaning                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Event   | `description`, `shortDescription`                                                                                                                               | Independent text assignments.                                                                         |
| Event   | `links.website`, `links.socials.instagram`, `links.socials.facebook`, `links.socials.youtube`, `links.socials.tiktok`, `links.socials.x`, `links.socials.other` | Independent public link slots.                                                                        |
| Edition | `year`, `displayName`, `scheduleStatus`, `sizeEstimate`                                                                                                         | Separate field assignments.                                                                           |
| Edition | `dates`                                                                                                                                                         | Complete start/end pair and date certainty.                                                           |
| Edition | `classification`                                                                                                                                                | Complete classification replacement.                                                                  |
| Edition | `location`                                                                                                                                                      | Coherent venue, address, locality, administrative area, country, and coordinates. Excludes time zone. |
| Edition | `tickets`                                                                                                                                                       | Complete ticket block. Excludes the ticket link.                                                      |
| Edition | `links.tickets`                                                                                                                                                 | Official ticket overview link.                                                                        |

An instruction adds detail to standard field rules. It cannot add permissions, change execution rules, or prove a fact. Preserve supplied instructions in every applicable stage input and return. Omitted instructions stay omitted. `required` defaults to true and applies to each listed field. Use separate tasks for different instructions or required values. Optional fields use evidence found during assigned work without extra discovery. Existing rules for optional detailed address and precise coordinates still apply inside the location group.

Reject the invalid inputs listed in the proposal before an attempt or provider call. This includes repeated target/field pairs within or across tasks. Tickets and ticket links accept only `currentOrNext`. Saved-ID selection is deferred. The invocation fixes the Event; scope cannot select another Event. Existing context and submission limits apply to the complete object. Reject oversized input instead of shortening or splitting it.

Normalization retains task order, fields, targets, and supplied instructions. It makes required values explicit. Derived assignments are views of this definition, not another editable scope. Use no request IDs, target indices, preset overrides, effect controls, text parser, or new runtime dependency.

## Architecture

```mermaid
flowchart TD
    Input[Assistant / Studio / CLI] --> Validate[Validate preset or typed tasks]
    Validate --> Jobs[Optional queue: save submitted request]
    Validate --> Attempt[Attempt: normalize and save effective scope]
    Jobs --> Attempt
    Attempt --> Collect[Research and Reader: assigned collection]
    Collect --> General[General: identity and requested slots]
    General --> Roles[Parallel branches: run assigned owners only]
    Roles --> Review[Prepare proposals / Editor / bounded returns]
    Review --> Catalog[Prepare allowed operations / atomic writer]
    Attempt --> Report[Compact v9 report]
    Review --> Report
    Catalog --> Report
```

Keep [workflow.ts](../../../src/ingestion/workflow.ts) as the graph and lifecycle owner. Extend the current stage owners:

| Owner                                                                                                                                 | Scope work                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [attempt.ts](../../../src/ingestion/attempt.ts), invocation, and jobs                                                                 | Validate the request, save it, and fix the effective definition before external work.                               |
| [assignment.ts](../../../src/ingestion/roles/assignment.ts) and proposal groups                                                       | Derive field permissions, instructions, check keys, requested slots, and applicable owners.                         |
| [collect-stage.ts](../../../src/ingestion/research/collect-stage.ts) and collection                                                   | Give Research and the first Reader the relevant assignment. Keep cache, page binding, freeze, budgets, and metrics. |
| [workflow-roles.ts](../../../src/ingestion/workflow-roles.ts) and role inputs                                                         | Resolve requested slots and call only eligible owners with explicit inputs.                                         |
| [proposal-stages.ts](../../../src/ingestion/proposal-stages.ts), repairs, and Editor                                                  | Validate assigned groups, merge returns, and review the resulting values.                                           |
| [catalog-plan.ts](../../../src/ingestion/catalog-plan.ts) and [catalog-write-stage.ts](../../../src/ingestion/catalog-write-stage.ts) | Check allowed effective changes and retain the atomic catalog writer.                                               |
| [report.ts](../../../src/ingestion/report.ts)                                                                                         | Assess latest field results and build the compact scope-aware report.                                               |

Replace preset-name permission branches with scope-derived assignments. Keep add identity handling and its existing early duplicate check. Add must not regain a saved Event list in Research or General. Keep workflow history, deadlines, cancellation, resource ownership, and stage metrics in their current owners. No extra planner or general stage abstraction is needed.

## Key decisions

### Keep typed scope in code and give agents concrete work

The effective definition is the authority for all stages and writes. Each role input contains its relevant fields, supplied instructions, required values, checks, boundaries, and fixed bindings when available. It does not need the complete scope object or the preset name. Keep the current explicit role-input approach and prompt sections.

Research and the first Reader receive their assignments before source navigation. Reader keeps the whole numbered page and literal segment binding. It extracts assigned facts and context needed for identity, selection, source meaning, or an observed country contradiction. Scope does not crop stored evidence or make page silence prove absence.

General confirms identity, keeps country guards, and resolves only requested temporal selectors. Event-only work does no temporal selection. After binding, later calls and returns keep the same concrete targets. Saved facts supply context, not fresh source proof.

Each assigned owner receives all its eligible work in one initial call. Unassigned parallel branches return the existing skipped result without a model call. Description-only work invokes Classification without Edition taxonomy or vocabulary; Tickets, Links, Location, and geocoding do not run. Link-only work does not invoke Tickets. Keep relevant source and saved context; scope is not a reason to drop qualifications or country evidence.

Project Location targets from the assigned location group in each bound slot. Its inputs, initial geocoding, and target validation include only those slots. Other saved Editions can still supply donor context. In catalog preparation, require a Location result only for an assigned location group; reject a result for an unassigned group. Keep the other selected Edition fields eligible without a Location result.

Typed tasks reuse existing object input and JSON storage. Free text alone would leave field permissions to interpretation. YAML would add a format and parser without a manual-file consumer. Do not introduce either path.

### Bind named selectors once and keep write permissions separate

| Selector          | Existing slot          |
| ----------------- | ---------------------- |
| `latestCompleted` | `previousEdition`      |
| `currentOrNext`   | `currentOrNextEdition` |

Keep these slots across General, specialists, Location point references, proposal paths, returns, and reports. Tasks that share a selector share one binding. Task order does not identify a target. Error paths can still use array positions to identify invalid input. Reject different selectors that bind to the same Edition.

Use the current evidence, frozen-date, local-day, uncertainty, and durable-key rules. Selection may need facts that scope does not permit the writer to change. Unrequested slots do no selection. Arbitrary saved-ID selection and historical ticket extraction remain deferred; do not substitute another selector.

Use each proposal group's existing path as its field key for collection, interpretation, Editor, returns, and reports. Derive keys from the group registry and remove fixed check aliases. Examples are `event.fields.description` and `currentOrNextEdition.fields.dates`. Keep `identity` and requested slot-selection checks separate from field checks. Reordering tasks preserves these keys.

### Preserve collection blockers and settle field work correctly

Keep the current [Research output](../../../src/ingestion/roles/research/contracts.ts): check key, source IDs, and a nullable acquisition blocker. A null blocker means no known acquisition gap, not that the evidence proves a value. Research owner questions remain separate messages. General and specialists keep interpretation findings and source support. Derive allowed check keys in output schemas from assigned work.

Each field has its own result, even when several fields share a task. Assessing a required field does not require inventing or changing its value. A verified unchanged value or a supported conclusion that no change is available completes interpretation. A missing proposal alone proves nothing. Unknown optional details must not become new discovery, fabricated questions, or unfinished required work. Unassigned fields create no missing checks.

Required field checks determine field completion. Keep real identity, source acquisition, and interpretation blockers. A verified interpretation cannot remove an independent collection blocker. Keep collection and interpretation separate under the same field key. Do not use a blanket success fallback to clear partial results.

Keep main's conservative processing rule: a readable source with incomplete processing leaves the attempt partial, even when all collection blockers are null or no check cites that source. Current source data cannot prove that unread text is unrelated. Keep those limitations in diagnostics and add no source-relevance classifier. Missing optional facts alone are not extraction problems and must not become Reader limitations. Reuse the existing uncited-limited-source test and pair it with optional absence without a processing limitation.

### Keep the current Editor protocol and merge complete revisions

Keep [Editor required decisions and missingReturns](../../../src/ingestion/roles/editor/validate.ts). Its generated schema contains exact paths and allowed actions. Initial absent groups are not ordinary approval decisions. An empty missing-return list accepts the absence of a concrete correction. A return for a missing group needs a supported missing fact, not an unknown optional value alone. After a return, that group needs a decision even when the owner validly withdraws it.

Keep the current normalization to flat decisions, single correction attempt, selective saved-page checks, and per-group return allowance. Filter both review paths and missing groups to assigned work and fixed targets. Editor supplies no replacement values and cannot expand scope. Invalid replies must not be silently trimmed or converted into approvals.

A return updates the requested value, matching interpretation finding, and real open questions together. Use the matching check explanation for an omitted revision's reason and keep it in existing repair history. Do not add a synthetic unresolved question just to explain a completed omission. Reuse current approved-withdrawal handling; add no parallel completion store. Other field findings, target bindings, and independent questions remain intact.

Location keeps its existing complete-group decisions and diagnostics. Its unchanged result uses the current keep actions. Code derives its field completion from that execution; Location needs no new check-finding reply format.

Proposal assembly, targeted review, and final reporting must read the latest merged General and specialist outputs. A repaired unfinished check can complete; a new unfinished check can make research partial. Reports must not read stale initial findings. Keep original replies only where current diagnostics require them.

When dates and scheduleStatus are both assigned, use [hasRequiredScheduleDates](../../../src/catalog/domain/edition-rules.ts) to check their effective saved and proposed values before Editor and after returns. For example, clearing dates while keeping scheduled status needs correction. Return inconsistent groups together through the existing General return flow. Editor reviews every revised group, including a related group added by this check. Existing per-group limits apply; an exhausted group produces a diagnostic. If a needed field is unassigned, the final atomic guard refuses the invalid proposal. This is one rule for this field pair, with no dependency registry or extra retry allowance. A check only at the writer would prevent invalid data but lose automatic correction.

### Make presets task data and apply shared refresh rules

| Assignment | Event fields                                     | Edition selectors                                     |
| ---------- | ------------------------------------------------ | ----------------------------------------------------- |
| `full`     | Both descriptions and all supported shared links | Both selectors; no historical tickets or ticket links |
| `current`  | None                                             | `currentOrNext`                                       |
| Custom     | Only listed fields                               | Only listed selectors                                 |

Ship presets through the same validators and field registry. Preserve their field coverage, required checks, opportunistic work, and current guards. The name grants no extra execution permission. An adjusted preset is a complete custom object before submission. Add uses full internally, with its current early duplicate skip and Edition prerequisite.

For every refresh, an assigned temporal target can reuse a saved Edition or create a supported Edition under the fixed Event. Existing creation rules, record defaults, and identity metadata apply. Missing assigned prerequisites leave that target unresolved; they do not add fields. Invalid final proposals still prevent all item writes.

Apply normal publication rules to accepted assigned Edition targets, including unchanged eligible targets. Parent Event publication can follow under existing catalog rules. Do not evaluate unrelated saved Editions for publication. Event-only scope preserves publication state. Preview and the separate republish control remain stronger limits. Assistant and queue submission remain apply-only with republish off; direct CLI and Studio keep their current preview controls.

Allow source recovery when assigned work needs it, within current discovery and search limits. Recovery does not permit a website write unless that field is assigned. Keep already implemented recovery behavior instead of adding another preset-specific path.

Remove the selected-or-qualifying-saved Edition gate only for refresh. Independent supported Event work remains eligible when an Edition is absent or unresolved. Current with no usable target makes no changes and distinguishes absence from unresolved work. Identity uncertainty and observed or concurrent country conflicts still stop the whole item, including when Location is unassigned. Add retains its Edition prerequisite.

Validate scope at proposal preparation and catalog preparation. Check logical changes inside replacement operations so preserved sibling links do not count as new work. Keep complete-group rules, evidence references, country and donor guards, operation validators, audit records, receipts, and atomic writes. Do not add policy flags, separate publication controls, or automatic dependency expansion.

### Save the submitted request and keep compact report history

Jobs and attempt input retain the submitted preset name or custom object. Existing dispatch and attempt checks compare it by value with Event and execution settings. Keep task order, field order, instructions, and required values. Custom retries use that saved object without asking the assistant to rebuild it.

Each attempt expands a preset from the deployed definition at its start. A fresh attempt can use a newer preset. Legacy name-only jobs follow the same path. No legacy preset adapter or pinned preset registry is needed. Normalize custom input under its scope version. Unsupported input fails before an attempt or external work. Temporal selectors still use execution-time evidence and the attempt's frozen date.

Save the normalized definition directly in existing attempt JSON before external work. Later preset changes cannot change that attempt. There is no catalog migration, scope table, or hash registry.

Main already writes compact report v8. New scope reports use v9; do not reuse v8 for a different shape. V9 adds the effective definition, outcomes under the existing slot names, field checks, and role skip reasons. Keep separate collection and interpretation results. A failure before selection records not-run, not absence. Keep current source overviews, response-text rules, duration, and native trace correlation. Full stage replies and source artifacts remain in native workflow history; do not copy them into another scope report structure.

The bounded [Studio result](../../../src/ingestion/workflow-result.ts), [stage metrics](../../../src/ingestion/runtime/observability/stage-metrics.ts), and [trace metadata](../../../src/ingestion/runtime/tracing/run.ts) use ScopeLabel. A refresh uses full, current, or custom; add uses null. The default refresh label is full. Derive the label from the submitted request. Keep tasks and instructions in the authorized attempt inputs, relevant role inputs, native history, and v9 report. Do not copy them into metric properties or trace metadata. Verify that custom scope completes the Studio result schema and that instruction text is absent from those metadata sinks.

Keep v7/v8 history readable in its original form. Update evaluation and SQL consumers for v9 without inventing old scope data. Use existing native traces and stage metrics for work and cost; add no cost-accounting system. Deploy input adapters, worker, and consumers together. Stop queue processing before rollback to a worker that cannot read custom scope, and keep a pre-deploy backup.

## Risks and validation

Use the [proposal acceptance criteria](proposal.md#acceptance-criteria) as the behavior checklist. The decisions above explain the added checks and their reasons. Each [task](tasks.md) includes focused verification. Reuse existing coverage before adding fixtures.

Before implementation, record a fresh main baseline with current eval cases and scorers. Run the main group and affected regressions, including Editor and previously passing cases. Old failed-case lists are investigation evidence, not the current baseline. Use current TypeScript cases and final catalog changes for quality checks; do not restore old JSON fixtures or score initial descriptions as final values.

Compare baseline and implementation with the same fixture/scorer revision, model, reasoning effort, frozen date, limits, and repeat count. If a case or scorer must change for the approved shared rules, document the reason and rerun both sides. Do not lower unrelated thresholds. Record complete quality results, calls, returns, input/output tokens, cache use, and available native costs. Fewer returns alone do not prove quality or cost savings. Existing baseline failures remain visible; investigate new failures rather than attributing every old failure to scope.

Reuse meaningful deterministic tests from main and the removed implementation before adding fixtures. Page deduplication, smaller models, cross-run reuse, saved-ID research, historical tickets, and fixed savings targets remain outside this change.
