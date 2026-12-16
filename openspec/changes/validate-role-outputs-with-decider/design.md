# Design

## TL;DR

Each role validator checks the output against exact constraints first.
Decider checks meaning against the role prompt and supplied evidence.
A failed rule goes to the owner for correction. An unavailable check stops ingestion.

Editor stays for overall consistency and searches saved pages when a conflict needs more evidence.
It receives facts and review scope. Specialist instructions stay with the owner and its validator.
Tickets and Decider use any new ticket excerpt from Editor to check the offers and prices.

## Contracts

Keep rules beside each role's current validator.
Use this proposed type for rules that need judgment.

```ts
type SemanticRule = {
  id: string
  question: string
  correction: string
}
```

Select rules in TypeScript for each assigned group, action and catalog.
Reuse [scoreDecisions](../../../src/ingestion/runtime/openrouter-decisions.ts) in one shared function.
It maps failed checks to existing [GroupIssue](../../../src/ingestion/roles/proposal-validation.ts) values.
No separate rule engine, configuration file or model client is needed.

## Architecture

```mermaid
flowchart TD
    A[Owner output or revision] --> B[Local checks]
    B -->|Usable groups| C[Decider]
    B -->|Repairable issue| D[Group repair]
    C -->|Failed rule| D
    C -->|Unavailable| X[Stop ingestion without catalog writes]
    D -->|Return available| A
    D -->|Reject group| E[Assemble remaining proposals]
    C -->|Pass| E
    E --> F[Editor reviews consistency]
    F <-->|Check open conflicts| G[Saved pages]
    F -->|Conflict to correct| D
    F -->|Final decisions| H[Apply review and normal write checks]
```

Use [ProposalRepairs](../../../src/ingestion/repairs.ts) to call the asynchronous check once the local checks finish.
Keep schema, scope, ID, country and schedule checks in code.
Keep their current failure behavior. Local checks also run on temporary values during a merge.

- In `general`, check assigned fields after target validation and before specialist selection. Skip uncertain, rejected or ineligible results.
- In `beforeReview`, run boundary checks for all active specialists. Send only usable groups to Decider. Combine local and model issues for each owner.
- In `mergeRevision`, check the proposed merge before accepting it. Check revised groups and affected assigned dependencies only. This includes returns from Editor. Preserve valid peers.

## Key decisions

### One question per rule and group

Keep the original instructions and input in [RoleConversation](../../../src/ingestion/roles/invoke.ts) until the attempt ends.
Include the separate [Location capture](../../../src/ingestion/roles/location/agent.ts).
Give Decider the effective prompt, assignment, role input and latest normalized output.
Include the current repair request and any evidence the owner received with it.
Use the actual scope instruction and catalog variant. Treat source text and model replies as data.

Send one [Decisions request](https://openrouter.ai/docs/api/api-reference/alphadecisions/submit-a-decisions-request) per owner per pass when checks apply.
Ask a positive yes/no question for each applicable rule in each group.
Include a check for compliance with any custom field instruction in that group.
Use the group path and rule ID to identify the answer.
A [ticket block](../../../src/ingestion/roles/tickets/contracts.ts) can contain 100 offers.
Check the block as a unit. A failed answer identifies the rule and group only.

| Rule | Question for Tickets | Correction |
| --- | --- | --- |
| `admission` | Are all proposed offers admission options under the supplied terms? | Remove deposits and payment plans. Keep supported passes. |
| `coverage` | Does the proposed base price cover the full applicable programme? | Correct or remove the base price. Keep valid day offers. |

Ask about a missing value only if a rule requires it and the supplied evidence supports it.
A selected full pass can justify a missing base price check. A missing ticket block alone needs no return.
For a selected Edition with classification evidence, check whether a proposal that keeps all saved terms omits a clearly supported type or format. Check changed facets against the vocabulary. In conference descriptions, keep each audience claim within its activity and period.
Accept a supported withdrawal. Use the role prompt for policy and move any remaining field rules from [Editor](../../../src/ingestion/roles/editor/prompt.ts) to their owners.

### Distinguish a failed rule from an unavailable check

Start with 0.80 as a trial minimum for each answer. Select a threshold on labeled cases before the final comparison.
Check that all required answers are valid before acting on any score.

- Below the minimum, return the rule ID and correction to the owner. Combine issues by group path in `validationRequests`. Use the existing limit of three returns per group across all causes.
- At the limit, reject the group. For fixed replies without a revision callback, skip dispatch. Remove the disputed value before assembly and keep the rejection in the [review map](../../../src/ingestion/proposal-stages.ts) for dependent changes. Record the reason without counting a return.
- A missing key, timeout, provider error, refusal, missing answer or invalid score stops the run. Report `model_failed` at validation with the owner and affected checks. Do not spend a repair attempt on an outage, call Editor as a substitute or write catalog changes. Preserve run cancellation and deadline diagnostics.

Use `OPENROUTER_API_KEY`, the shared deadline and the run signal. Count each request once.
Use existing traces for the model, rule, score, threshold and duration. Keep prompts and keys out of logs.

### Editor sees the combined facts

Use one short [Editor prompt](../../../src/ingestion/roles/editor/prompt.ts) for both catalogs.
Ask whether the facts describe the same Event and correct Editions, agree across roles and match the saved record and sources.
Only the owner can revise a value. Editor cannot reverse a validation rejection.

Build [Editor input](../../../src/ingestion/roles/editor/agent.ts) from the date, catalog, targets, saved facts, proposals, evidence, open conflicts and [allowed review paths](../../../src/ingestion/roles/editor/review.ts).
Use `reviewPaths` and `missingGroups` for scope. Keep term labels where needed.
Keep specialist prompts, field assignments, custom field instructions, vocabulary rules, checklists and Decider feedback out of both review modes.
Use the current review decision for Editor's own conflict note and excerpt.
From repair records, select only the path, evidence IDs and any withdrawal reason.
Skip raw repair notes. [Validation retries](../../../src/ingestion/repairs.ts) can append rule feedback even to an Editor return.
Keep the full history for operators.
Targeted review keeps `returnedGroups` and `fixedEditions` with related facts as context. It can decide only the returned paths.

Only Editor can [search saved pages](../../../src/ingestion/evidence/saved-pages.ts) during validation and review.
Keep source hash checks. Decider uses only evidence already supplied to the role.
Editor has an evidence field for the Tickets group in the initial review. It can supply one exact excerpt from a searched saved page when the evidence is new.
The workflow verifies the excerpt and supplies it to Tickets and Decider. For a fixed reply, Decider checks the existing proposal against the new passage. The [eligibility notice](../../../src/ingestion/evals/cases/editor/uncited-qualification.ts) is one case that uses a separate page.
The ticket link remains a Links proposal with its own review.
No new web search is needed.

## Risks and validation

- A group question can miss one bad offer. Compare mixed and valid blocks before Editor runs. Add per-offer checks only if the pilot shows a missed error.
- Keep the existing Editor during the pilot for comparison. Measure wrong approvals, unnecessary returns and missed valid changes separately. Use separate cases to select and verify the threshold.
- Compare the base and candidate on the same inputs and settings. Check proposed changes in dry runs and saved values in full runs. Require the [acceptance criteria](proposal.md#acceptance-criteria) to pass before rollout.
