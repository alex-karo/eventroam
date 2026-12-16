# Tasks

## 1. Pilot Tickets

- [x] 1.1 Record the base revision, settings and results of `pnpm run catalog:eval --editor-only` and `pnpm run catalog:eval --case roskilde --case europython-2025`. Reserve these cases for the final comparison.
- [x] 1.2 Connect [group rules](design.md#one-question-per-rule-and-group) to initial Tickets output and merged revisions. Keep the current Editor during the pilot. With an offline scorer, verify that two failed rules cause one return, a corrected pass survives and a rejected block stays out of review. Cover the return limit and fixed replies.
- [x] 1.3 Simulate an unavailable Decider on the initial check and after an Editor return. Check missing and invalid answers, cancellation and timeout. Verify a safe diagnostic, correct call counts, no fallback and no catalog writes. Document the key requirement and failure behavior in the [process guide](../../../docs/ingestion-process.md).

## 2. Measure the pilot

- [x] 2.1 Compare labeled valid and invalid ticket blocks before Editor runs. Include a deposit beside a valid pass, day offers, unknown currency, IT venue access and an optional omission. Record false approvals, unnecessary returns, time and calls. Check the threshold boundary and select a trial minimum for the other roles.

## 3. Move the remaining rules to their owners

- [x] 3.1 Apply the shared check to General, Classification and Links. Verify programme dates, IT languages, independent descriptions, changed terms and unsupported clears. Check that custom instructions reach the validator and unassigned fields get no questions.
- [x] 3.2 Connect Location through its separate capture. Verify venue versus office, a supported town point and an invalid point ID. Review field rule coverage for both catalogs, test withdrawals and fix the threshold before the final comparison. Update the validation and repair guide.

## 4. Keep only the overall Editor review

- [x] 4.1 Replace the detailed Editor prompts and restrict both review inputs to [overall review](design.md#editor-sees-the-combined-facts). Update prompt versions and existing [scope](../../../src/ingestion/scope.test.ts), prompt and repair checks. Verify that specialist instructions and validation feedback stay out of both requests, even after a validation retry on an Editor return.
- [x] 4.2 Check a cross-Edition conflict. Replay the fixed eligibility case with an offer that matches the cited passage. Verify that Editor finds the separate saved restriction and Decider can exclude the offer. Keep the original fixture for the comparison. Use a [repair test](../../../src/ingestion/repairs.test.ts) with a revision callback to check that the owner receives the excerpt, Decider checks the revision and independent changes survive. Update role ownership, architecture views and the [eval guide](../../../docs/ingestion-evals.md).
- [x] 4.3 Run `pnpm run type-check`, `pnpm run test src/ingestion`, `pnpm run docs:check` and `pnpm run openspec:validate`. Repeat 1.1 with the same settings. Report both revisions, wrong writes, missed updates, repairs, failures, calls, cost and duration. Verify the [acceptance criteria](proposal.md#acceptance-criteria).
