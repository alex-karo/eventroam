# Design

## TL;DR

General checks identity and selects Edition targets before specialists start. Owners check their proposals with code and Decider. A role repairs disputed fields in the same agent run, using the same response schema. The workflow assembles the approved parts and prepares catalog operations. The Editor and its review loop are removed.

## Evidence and validation

- Tickets, Classification, Links and Location can search applicable saved pages. Search ranks useful new passages ahead of navigation. Code checks the saved page hash and binds exact passages to evidence IDs. Decider receives the verified passages available to the owner.
- General, Tickets, Classification, Links and Location use `perplexity/pplx-decider-v1.3:free`. Code checks shape, assignments, references and data constraints first. Decider checks rules that need judgment against the role instructions, input and evidence.
- Send one Decider request per owner and pass when checks apply. The first request includes all locally valid assigned groups, including missing or null proposals. Corrections check the requested groups and affected dependencies. The request can contain one question per offer, changed term or applicable rule.
- Require a valid score for each question before using any answer. A score below 0.80 asks the owner to correct the group. A missing or invalid answer or an unavailable provider stops ingestion before writes. The request uses the run signal and deadline.
- Research checks that collection blockers use an assigned field and valid source references. Retrieval status alone does not close a blocker. An unpublished optional value needs no blocker.

## Corrections and assembly

- Use one agent run per role with a single response schema and stable system instructions. Keep tool results in that run. Send one current correction message with the failed rules. Read only the requested groups and their checks and questions from the response.
- Allow up to three repair rounds. Stop a repeated failed fact with the same evidence before another Decider call when the repeat rule applies. A withdrawal needs a reason. Fixed replies use the same validation without repair rounds. Keep the final reason for a failed group in the report.
- General establishes the targets that specialists receive. Check schedule and status together and protect separate saved ranges. If only dates fail and the saved confirmed range starts in the approved year, code can keep the range and correct the year. Discard changes that depend on a rejected target or temporal premise.
- Tickets sends the run date and cited sale terms in the correction. Code retains approved offers and any approved base price. A partial replacement needs an approved base or a retained structured offer price. A paid conference base also needs the matching venue offer. Classification keeps independent approved terms within catalog limits. A custom instruction can require the whole group to pass.
- Location checks locality and venue text separately in the same Decider request. Code validates registered points, country and precision. Preserve supported locality data that fits the saved point when venue changes fail. An explicit Festival country that agrees with the bound country can fill an empty field after another place fact fails.
- Assemble validated proposals and run deterministic dependency, catalog plan and publication checks. Write the Event atomically. Preserve read support for old reports and their review fields.

## Change history

The Decider pilot kept Editor for overall review. The later change removed that review and moved evidence lookup to specialists. The scoped repair design proposed a separate correction payload from the model. The shipped workflow uses the normal role response schema for both the first proposal and corrections.

This archive combines `validate-role-outputs-with-decider`, `preserve-validated-facts`, `remove-ingestion-editor`, `scope-ingestion-replies-to-repair-groups` and `harden-ingestion-edition-and-ticket-validation`.

See the [ingestion guide](../../../../docs/ingestion-process.md#validate-the-proposal) for the current process and the [eval guide](../../../../docs/ingestion-evals.md) for case selection and comparison.
