# Proposal

## Why

Editor now checks detailed rules from several roles after proposal assembly.
For example, a deposit can pass numeric checks and appear as the admission price.
Tickets should get that error while it can still correct the proposal.

## What Changes

- Use OpenRouter `perplexity/pplx-decider-v1.3:free` in the output validators for General, Tickets, Classification, Links and Location.
- Check each role's output against its prompt, assignment, supplied evidence and rules that need judgment.
- Keep Editor for overall review only. It can search saved pages for additional evidence. Remove specialist prompts and detailed rules from both review modes.
- Keep Research, Reader, publication rules and public sites outside this change.

## Requirements

- For Festivals and IT, operators can see which field and rule caused a correction or rejection.
- Only proposals that pass the applicable checks can change the catalog.
- Editor checks whether the combined facts agree with each other, the saved record and the sources.
- Tickets and its validator decide which prices and offers to keep. Editor can find new ticket evidence on saved pages.
- If Decider cannot complete a required check, ingestion stops and reports the failure. No catalog changes are saved.

## Acceptance criteria

- Tickets receives one request to correct a block with several errors. The corrected block can retain a supported pass and exclude a deposit.
- A valid update passes. An absent optional value alone causes no return. A rejected value cannot reappear after review.
- A venue and a programme for different Editions cannot be published together.
- A restriction found only on a separate saved page prevents publication of a conflicting offer.
- A valid admission offer survives overall review when the same source also lists a separate package.
- Supported descriptions and Edition terms survive when the owner can correct an unrelated claim or leave an unknown facet open.
- If Decider is unavailable during the first check or a correction, the report identifies the failed check. Editor cannot take its place. The catalog stays unchanged.

## Impact

Add and refresh need OpenRouter access when role validation runs, even with another agent provider.
Keep the [group repair and publication rules](../../../docs/ingestion-process.md#preserve-or-replace-values) and existing report readers.
No data migration is planned.
