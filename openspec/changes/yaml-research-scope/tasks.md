# Tasks

Implement the [proposal](proposal.md) with the [design](design.md). The implementation starts from fresh main. Use the proposal's acceptance criteria as the behavior checklist and reuse existing coverage before adding fixtures.

## 1. Baseline and scope definition

- [x] 1.1 Record fresh main quality and workload results with the current eval runner. Save the comparison settings and complete results under the design's paired-eval rules.
- [x] 1.2 Add typed task validators from the proposal-group registry. Verify accepted and rejected inputs, defaults, and error paths before any attempt or provider work.
- [x] 1.3 Define full/current through the same validators and derive assignments from NormalizedScope. Compare preset coverage with main; verify shared selectors and stable keys under task reordering.
- [x] 1.4 Document typed input, field groups, and presets in docs/ingestion-process.md. Validate its examples against the scope schema.

## 2. Durable scope and compact reports

- [x] 2.1 Store submitted requests and fix one effective scope per attempt. Verify batches, dispatch equality, preset expansion, custom retries, legacy jobs, and preserved execution settings.
- [x] 2.2 Add compact report v9 and update its consumers. Verify scope outcomes, skipped work, v7/v8 history, and full/current/custom/null labels. Complete custom work through Studio and check that metric and trace metadata contain no task or instruction text.
- [x] 2.3 Update saved-run guidance and the catalog SQL skill. Check v7/v8/v9 queries and document deployment and rollback for custom jobs.

## 3. Assigned collection and role execution

- [x] 3.1 Derive Research and first-Reader inputs before collection. Capture inputs to verify relevant assignments and unchanged instructions. Retain current collection limits and evidence rules.
- [x] 3.2 Resolve only requested slots in General and keep bindings fixed. Verify Event-only work, selection and country guards, same-Edition rejection, and add's existing identity handling.
- [x] 3.3 Derive specialist calls, inputs, output fields, and check keys from assigned groups. Verify skipped branches, one initial call per owner, independent descriptions, and Location input and geocoding for assigned slots only.
- [x] 3.4 Update docs/source-reader.md and the role flow in docs/ingestion-process.md. Check them against stage inputs and existing corpus ownership.

## 4. Editor, returns, and completion

- [x] 4.1 Restrict the current Editor schema to assigned paths and fixed targets. Verify missingReturns, post-return decisions, correction limits, and rejection of scope expansion.
- [x] 4.2 Merge revised values, findings, and real questions together. Verify withdrawals, latest findings in both completion directions, optional absence, and preserved collection and Reader blockers. Derive Location completion from its native result.
- [x] 4.3 Apply the design's date/status rule through existing validation and returns. Verify joint correction, review of every revised group, exhausted limits, and refusal of an invalid update with an unassigned dependency.
- [x] 4.4 Update review and completion guidance in docs/ingestion-process.md. Check it against the Editor protocol and final completion results.

## 5. Allowed changes and shared refresh rules

- [x] 5.1 Enforce assignment boundaries in proposals and catalog preparation. Apply ticket-link-only and dates-only updates without Location; test two slots with Location assigned to one. Verify logical replacement changes and atomic refusal.
- [x] 5.2 Apply shared refresh rules without preset-name gates. Verify creation, assigned-target publication, source recovery, independent Event work, and current without a target. Retain add's Edition gate and execution controls.
- [x] 5.3 Document shared rules and dependency limits in docs/ingestion-process.md. Check examples against catalog preparation.

## 6. CLI, Studio, and assistant input

- [x] 6.1 Accept presets and custom objects through Studio, jobs, and the refresh assistant tool. Verify adapter input and submission guards; retain CLI full/current, add input, and assistant/queue execution controls.
- [x] 6.2 Update assistant guidance and docs/ingestion-tools.md. Check examples, preset selection, and deferred saved-ID research through existing adapter tests.

## 7. Integration and quality comparison

- [x] 7.1 Exercise input through report with deterministic fixtures. Verify the proposal's acceptance criteria across the applicable adapters.
- [x] 7.2 Run focused ingestion, adapter, assistant, queue, and report checks. Run pnpm run type-check, lint, deps:check, format:check, docs:check, and openspec:validate -- yaml-research-scope; check for stale preset-name execution gates.
- [x] 7.3 Compare quality and native workload with baseline 1.1 under the design's paired-eval rules. Check final catalog values and current Editor results. Report regressions and approved expectation changes without lowering unrelated thresholds.

## Validation result

The deterministic suite passed 1142 tests. Type checking, lint, dependency, formatting, and documentation checks passed. Two Astra review passes, cleanup, and architecture review are complete.

Model quality remains below baseline. The last complete paired run passed 25/47 cases, against 33/47 on main. It has 11 new failures and three new passes. All case inputs and model settings match. A final Research collection clarification passed 1/3 separate focused cases. These results use codex/gpt-6-luna with one repetition. The identity diagnostic expectation changed for the approved shared refresh rules and was checked on both versions; no unrelated threshold changed.

Observed failures include false unfinished assessments, false identity and temporal refusals, lost supported ticket offers, and an invalid clear of a saved participant estimate. Current return records rose from 2 to 13 across 21 cases. There is no verified cost saving. Keep this branch under review before merge. Completed task steps do not approve model quality or deployment.
