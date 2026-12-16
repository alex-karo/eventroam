# Design

## TL;DR

Use the existing Decider request for each owner. Ask about each offer and changed term. Keep the approved part of a mixed result. Return the disputed items together. Stop a repeat when the proposed facts and evidence stay the same.

Keep the required classification omission check. Editor checks overall conflicts and can supply new evidence. Main and Regression measure completeness against the expected facts.

## Contracts

The [group issue](../../../src/ingestion/roles/proposal-validation.ts) carries the failed rule ID and can identify a repeat. The [validator](../../../src/ingestion/roles/semantic-validation.ts) requires a valid score for each question.

The role owns the question keys and the safe subset of a group. Keep the existing group paths, owner replies, catalog operations and review decisions.

## P0. Keep independent changes

1. Run local validation. Build one set of questions per owner and pass. Validate every required score before use. Keep the 0.80 minimum and the current stop on provider failure.
2. Check each offer with its price, currency, terms and eligibility. Check the base price separately against qualifying evidence. For a partial replacement, require a retained structured offer price or an approved base. A paid conference base needs its corresponding venue offer. Keep the saved block if the result cannot replace it.
3. Compare selected terms with the saved Edition. Check additions and removals. Decide a single choice replacement together. Keep the saved choice on failure. Respect term ancestry, reuse and catalog limits.
4. Send one correction per affected group with the disputed items and rules. If a revision drops an independently approved change, keep the approved subset and end that correction. Validate any changed result in the existing revision pass. Use only locally valid changes and preserve the ticket and term limits. A custom instruction or a group conflict can prevent partial acceptance.
5. For a fixed reply or a failed correction, use the valid subset when available. Reserve rejection for a group without a safe result. Keep the issue in the repair report. A new Editor conflict starts a fresh assessment. In the Wacken check, a disputed town also removed the country. Preserve an explicit country for an empty field when it matches the Festival baseline. Do not infer the town or point from the country.

Compare all failed values and their evidence inside one repair chain. Ignore a reworded explanation or a different order of offers or terms, unless a custom instruction can make the order significant. Include the Edition, evidence IDs, donor and relevant dependencies. An identical failure ends that correction. A new passage or a changed dependency needs review. Keep the existing return limit. Use no cross-run cache.

## P1. Check completeness and overall agreement

- Ask Reader to tag direct statements about Event type. Ask owners to account for explicit evidence even when they propose no change. Keep the required classification omission check. Measure other missing expected facts in Main and Regression.
- Editor compares the selected keys and independent identifying facts. Require a concrete material conflict and the supporting passage. Accept a resolved conflict. Repeat only for a remaining conflict or new evidence. Keep the existing ticket evidence handoff.
- Strengthen deterministic checks for Wacken admission and Snow Meadow classification. Check EuroPython name leakage and the supported Rise companion wording. Keep prior reports tied to their original expectations.

## Risks and validation

Use the existing scorer injection to count calls for mixed, maximum size, fixed and repeated replies. Check new evidence, unknown IDs, missing answers and valid withdrawals. Inspect the final plan for saved data and dependent prices. Replay stored eval outputs offline with the revised checks. Run ingestion tests, type checks and project validation.
