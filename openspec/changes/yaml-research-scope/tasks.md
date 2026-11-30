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

The deterministic suite passed 1142 tests. Type checking, lint, dependency, formatting, documentation, and OpenSpec checks passed. Review findings from the quality work were fixed. No eval source, fixture, scorer, expectation, or threshold changed during these fixes.

The latest full comparison passed 62/69 cases against 54/69 on fresh main `52bf9f3e`. Both runs used codex/gpt-6-luna, one repetition, and the same model settings and limits.

| Group | Main | Current |
| --- | --- | --- |
| Main workflows | 3/5 | 3/5 |
| Regression workflows | 25/32 | 30/32 |
| Editor | 7/10 | 9/10 |
| Location | 11/13 | 12/13 |
| Reader | 3/3 | 3/3 |
| Classification | 5/6 | 5/6 |

All 69 results have their expected scores and no task errors. The main workflow checks found 24/29 required facts and 35/42 additional facts, against 23/29 and 30/42 on main. Native traces and final operations were checked in addition to scores. Paired repeats of eight selected cases passed 23/24 against 20/24 on main, with three repetitions per case. The two new full-run failures passed all six repeats. One ticket repeat still lost a supported base price after a false Editor correction. These samples do not prove equal quality for every field or a stable error rate.

Case inputs match except for the removal of an unused scope property in the 13 direct Location fixtures. The earlier identity diagnostic expectation change remains limited to the approved shared refresh rules. No unrelated threshold changed. The quality fixes preserve typed scope, full/current presets, fixed targets, identity and country guards, and independent source limits.

No monetary saving is verified. Native totals for the full comparison are 3,488,205 input tokens and 170,537 output tokens, against 3,315,738 and 135,779 on main. Model steps fell from 591 to 558. Native cost rows are absent. Aggregate quality is above the measured main baseline; remaining model errors and individual fact losses are recorded in the trace analysis.
