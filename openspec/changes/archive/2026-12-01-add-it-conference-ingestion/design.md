# Design

## TL;DR

The operator selects IT on add. A refresh uses the Event's saved catalog. Both catalogs use the same workflow and eight roles. Each role starts with shared instructions, then adds rules for the selected catalog and the fields requested in this run.

For example, Classification must support each new term with a source. For Festivals it looks for music genres. For IT it looks for conference topics and technologies. Editor uses the same catalog rules to check the result. A dates-only refresh skips classification.

```mermaid
flowchart LR
    A[Add note or refresh Event ID] --> B[Resolve catalog and save assignment]
    B --> C[Research and Reader collect evidence]
    C --> D[General selects Editions]
    D --> E[Specialists propose field changes]
    E --> F[Editor reviews evidence and proposals]
    F --> G[Catalog validates and previews or writes]
    G --> H[Run report]
```

For example, General can select the next Edition of a QA conference in Portugal after an Edition in Spain. Location uses evidence for the Portuguese Edition. A festival run still checks the country of the whole series.

## Contracts

Proposed inputs for [Studio and queue dispatch](../../../../src/ingestion/invocation.ts). Use `HomeScope` and Edition fields from the [catalog contract](../2026-12-01-add-it-conference-catalog/design.md#contracts).

```ts
type AddRequest = { mode: "add", input: string, homeScope?: HomeScope }
type BatchAddRequest = { inputs: string[], homeScope?: HomeScope }
```

The CLI adds `--home-scope it` on add. In Studio and the existing `add_events` tool, the optional home scope applies to the submitted note or list of notes. Omission means Festivals. The existing `refresh_events` tool accepts Event IDs as today. One refresh batch can contain both catalogs. Before queuing a custom batch, check its requested fields against every selected Event’s catalog. If any field does not apply, reject the whole batch. Both tools use the current queue and worker. [Batch tools](../../../../src/mastra/catalog-mcp.ts)

For an IT add job, store the note and scope together in the existing job input JSON. A stored string remains a festival note. Use the same job decoder at dispatch and when checking the saved run input. The operator's batch query shows the note for either stored form. [Job storage](../../../../src/ingestion/jobs/store.ts) · [Native workflow](../../../../src/ingestion/workflow.ts) · [Run persistence](../../../../src/ingestion/runs.ts) · [Batch query](../../../../src/mastra/catalog-assistant/skills/catalog-sql/references/batch-jobs.sql)

Pass the selected catalog to the create-Event operation. On refresh, use the saved catalog. The [catalog contract](../2026-12-01-add-it-conference-catalog/design.md#contracts) covers legacy drafts. The [General reply decoder](../../../../src/ingestion/roles/wire.ts) treats a null proposal as omitted. A saved value changes only with an explicit field action.

## Architecture

Resolve the home catalog at the start of the [attempt](../../../../src/ingestion/attempt.ts). An add uses its input. A refresh reads the home scope in the existing Event lookup during [input validation](../../../../src/ingestion/runs.ts). Then expand the research scope for that catalog and save both the home catalog and the resulting field assignment in the run input. The later context step loads sources and catalog facts. The [assignment builder](../../../../src/ingestion/roles/assignment.ts), all roles, repair, the report and the planner use the saved selection.

Keep one workflow graph and the current four specialist roles. Use the selected catalog and fields for the role instructions, output schema, validation, Editor review and any return to the role. The shared search tool asks for official organizer and Edition pages. The assignment supplies conference or festival search terms. Record the selected catalog and prompt versions in the run and its evals. [Workflow graph](../../../../src/ingestion/workflow.ts) · [Role prompts](../../../../src/ingestion/roles/versions.ts) · [Search instructions](../../../../src/ingestion/tools/search-web/search.ts)

| Role or step | Shared work | IT instructions and checks |
| --- | --- | --- |
| Research and Reader | Research selects pages. Reader keeps literal passages and their context. | Seek the organizer's announcement, including for an online-only Edition. Keep track headings, talk languages, attendance options, and the dates and prices that apply at the venue. |
| General | Check identity, select Editions, and propose assigned facts. | Select by date, then check attendance. Use travel dates and the organizer's stated languages of talks. |
| Classification | Describe the Event and assign canonical Edition terms with evidence. | Describe the series by its documented audience and recurring format. A track specific to one Edition supports a topic for that Edition. Use organizer evidence for its main focus or dedicated tracks. Use its purpose and audience to assess General Tech. Preserve its saved terms when new evidence gives no reason to change them. The festival rule for carrying a topic from an earlier Edition applies only to Festivals. |
| Tickets | Check admission offers, the seller's currency, and purchase conditions. | Use an individual pass for the full in-person programme as the base price. Distinguish day passes, group rates and streams. |
| Links | Verify the official site, social links and current ticket page. | On an assigned ticket link, prefer an official overview that includes venue admission. If tickets have separate pages, use the supported venue registration link. |
| Location | Verify the venue and coordinates using the sources and geocoder. | Use the selected Edition's country. A new Edition can move across a border. |
| Editor and repair | Check the evidence and return issues to the field owner. | Review conference dates, price coverage, subjects and descriptions under the same rules as the proposing role. Use these rules on the return as well. |
| Catalog | Plan, preview or write operations, and record the report and audit. | Select allowed terms and the publication policy from the parent Event. |

In the existing [research scope](../../../../src/ingestion/groups.ts), mark the fields and checks that belong to one catalog. General owns `attendanceMode` and `languages`. It uses attendance evidence to select Editions and writes the mode when the research scope includes it. Classification assigns event type, topics and technologies. The `full` and `current` presets include only applicable fields. For a custom request, identify an inapplicable field as an input error before calling a provider. On a dates-only refresh, General uses attendance to select Editions and writes only the dates. A missing value can satisfy an assessment. Checks outside the assignment cannot trigger a repair or a write.

**Missing technology.** First resolve the organizer's term and its aliases against the IT vocabulary. If a main focus or dedicated track has no match, record its spelling, organizer URL and supporting passage in the Edition's classification check. The private report already stores the explanation and the target Edition key. The check can be `verified` when the evidence is clear. The run can publish with its known terms. The operator reviews evidence from different series when adding a term to the vocabulary. After sync, the existing classification refresh can tag the current or next Edition or the most recently completed Edition. For an older Edition, add the term to its saved term IDs through a direct edit using the source in the report. [Check fields](../../../../src/ingestion/roles/contracts.ts) · [Run report](../../../../src/ingestion/report.ts) · [Refresh targets](../../../../src/ingestion/scope.ts) · [Direct edit](../../../../src/catalog/operations/direct-edit.ts) · [Vocabulary updates](../../../../docs/it-event-taxonomy.md#vocabulary-updates)

## Key decisions

**Repeated adds.** Run the [existing duplicate check](../../../../src/ingestion/research/input-duplicate.ts) once before research. Use records from the selected catalog and the same match rules for both catalogs. To add an Edition to a known series, refresh its Event ID. [Matching rules](../../../../docs/ingestion-process.md#load-catalog-context)

**Country checks.** Apply the current [early history check](../../../../src/ingestion/workflow.ts) and [General's comparison across all saved Editions](../../../../src/ingestion/roles/general/validate-targets.ts) only to Festivals. For IT, verify the Event identity and bind source evidence to the selected Edition. Keep the saved country of that Edition when supported. A new IT Edition starts with its own location evidence. Do not copy the [series country into Location](../../../../src/ingestion/roles/location/input.ts) or use it to constrain geocoding for IT. Keep the point and country consistency checks for the selected Edition. The [final refresh guard](../../../../src/ingestion/research/guards.ts) compares the saved country snapshot with the database just before write. It detects a concurrent edit and works for both catalogs.

**Conference intake.** Use the organizer's description of the main event. WordCamp Europe qualifies as a conference. Chaos Communication Camp is a standalone camp, outside the initial intake. A conference can include workshops or a hackathon. [Event type examples](../../../../docs/research/2026-12-01-it-taxonomy-coverage.md#event-type-and-technology)

General selects the ongoing or nearest announced Edition and the latest completed Edition requested by the scope. Use venue programme dates for Editions at a venue and announced dates for an entirely online Edition. Apply the attendance rule to the selected Editions. For a new online-only Edition, leave that slot empty. For a saved Edition that has moved online, set `attendanceMode` to `online_only` when the scope includes that field. Use the saved mode when the organizer gives no update. A dates-only refresh skips an Edition known to be online only. A later venue Edition cannot fill a skipped slot.

Use the reviewed attendance evidence for the create decision. If all selected Editions are skipped on add, finish before creating the Event. Unknown attendance allows normal publication. The [portal](../../add-it-conference-portal/design.md) hides a saved online-only Edition.

**Travel dates.** General stores the range in `startsOn` and `endsOn`. Include the first and last days of the in-person programme, including workshops that belong to the Edition. A later stream programme cannot keep an Edition with a venue current. [IT travel dates](../../../../docs/it-event-taxonomy.md#travel-dates-and-ticket-prices)

**Admission.** Tickets selects the ordinary individual price for the full in-person programme under the current sale terms. Compare the pass dates with the full venue programme. Keep the pass name, coverage and material terms in the base price's `qualification`. Use the seller's currency and use `from` when the organizer advertises a starting price. Other supported venue options can be saved with their own price, coverage and terms. Stream-only offers stay in source evidence.

A ticket block replaces the saved block when it has a published venue price or explicit free admission to the full venue programme. When a published price has no identifiable currency, Tickets gives the numeric amount and its literal notation. The operation planner keeps the literal price in `terms`. Ticket conditions alone preserve the saved block. An operator can correct a mistaken saved price with a [direct edit](../../../../src/catalog/operations/direct-edit.ts). [Ticket fields](../../../../src/ingestion/roles/tickets/contracts.ts)

Links applies the venue rule independently of price. If the only known ticket page sells stream access, leave a new Edition's ticket link empty. On refresh, correct a saved current link when the evidence shows it sells only stream access. Use the normal evidence rules for replacing or clearing a link. Missing evidence alone preserves a saved link. [Link instructions](../../../../src/ingestion/roles/links/prompt.ts)

Editor checks the base price and the support for each submitted venue offer. It accepts a supported set without asking for more optional variants. The [catalog](../2026-12-01-add-it-conference-catalog/design.md#vocabulary-and-publication) checks the stored price coverage.

**Publication.** Use the resolved home catalog in the [operation planner](../../../../src/ingestion/catalog-plan.ts) to call the catalog's publication check before proposing publication. Pass the proposed operations to the catalog for preview and write. The [catalog design](../2026-12-01-add-it-conference-catalog/design.md#vocabulary-and-publication) owns publication, allowed terms and direct edits.

## Ingestion evals

Use one real EuroPython 2025 case in `main/pipeline`. Capture the organizer's [programme](https://ep2025.europython.eu/) and [ticket page](https://ep2025.europython.eu/tickets/) with their provenance. Use 15 June 2025 as the research date. Fix the source pages, taxonomy and geocoder results. Start with a saved draft IT Event. Run a refresh through the normal workflow and write to a fresh in-memory catalog. [Eval guide](../../../../docs/ingestion-evals.md) · [Main case checks](../../../../src/ingestion/evals/main/context.ts)

Check the published Edition and its sources. It should show Prague, an `attendanceMode` of `hybrid`, Python and the venue dates of 14–20 July 2025. Check the €450 base price for the ordinary Combined Personal pass and its self-funded terms. Stream-only offers stay out of the saved options. Venue options beyond this pass are optional. For this case, skip the separate model call that scores descriptions. At acceptance, read the saved short and full descriptions and compare them with the organizer's programme.

Run the case three times for acceptance. Inspect the saved Edition, write receipts and private report for each run. Compare the five existing main festival cases and affected festival regressions before and after the shared prompt changes, with the same fixtures, model and settings. The CLI add and refresh check covers creation of a new Event.
