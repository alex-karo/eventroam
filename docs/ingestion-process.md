---
type: Guide
title: Ingestion process
description: Research, field decisions, publication, and report interpretation.
status: stable
tags: [catalog, ingestion]
---

# Ingestion process

Ingestion adds or refreshes festivals and IT conferences. The owner can use local or hosted Studio. Hosted Studio requires external ingress authentication and one owner for its DuckDB file. See [application containers](infrastructure.md#application-containers) for commands and settings.

## Process at a glance

Open the [architecture map](../README.md#architecture) for **Festival ingestion**. Select **Sequence** to see how Research uses page summaries and links to choose the next page, then compare the default preview with an explicit apply. From **Reader**, open **Evidence and proposal validation** to follow the selected passages through General, the specialists, and validation.

1. [Start a run](#start-a-run) — choose a new Event or a saved Event ID.
2. [Load catalog context](#load-catalog-context) — get current facts and saved links.
3. [Research and propose facts](#research-and-propose-facts) — read pages and suggest edition-specific changes.
   - [Find and read sources](#find-and-read-sources)
   - [Choose facts and editions](#choose-facts-and-editions)
   - [Preserve or replace values](#preserve-or-replace-values)
   - [Search saved pages and repair proposals](#search-saved-pages-and-repair-proposals)
4. [Validate the proposal](#validate-the-proposal) — check structure and data rules.
5. [Preview or apply](#preview-or-apply) — inspect a dry run or save a fresh run.
6. [Save changes](#save-changes) — write each Event atomically and handle publication.
7. [Review the report](#review-the-report) — see changes, sources, and unresolved questions.

## Workflow steps

Each attempt uses this fixed Mastra graph. Workflow retries and restart are disabled.

| Step                                             | Responsibility                                                                                                                                                        |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialize-run`, `load-context`                 | Validate the request and create the durable attempt. Check add notes for a known Event before source work. Load saved facts only for a refresh target.                |
| `read-initial-source`                            | Save the initial source and run Reader.                                                                                                                               |
| `collect-sources`                                | Research chooses sources; freeze the source list and evidence after admitted work settles.                                                                            |
| `general-facts`                                  | General confirms source identity and binds Edition selectors. Its validator checks the proposed facts before specialist selection. Only add retains the Edition gate. |
| `tickets`, `classification`, `location`, `links` | Assigned owners use the frozen corpus and shared deadline. They can look up exact passages in saved pages. Unassigned branches return `not_run`.                      |
| `assemble-proposals`                             | Assemble validated proposals. Attach saved values and point records.                                                                                                  |
| `prepare-catalog-plan`                           | Validate the combined plan and prepare operations.                                                                                                                    |
| `apply-catalog-item`                             | Preview or atomically apply operations.                                                                                                                               |
| `build-report`, `finalize-run`                   | Save the report, return a bounded summary, and release owned resources.                                                                                               |

Workflow results retain source artifact references, evidence, each actual role response, and preparation results. Full Markdown stays in private files. The source list is part of the collection result; there is no separate manifest. All admitted work must settle before freeze and finalization. No role starts another collection after freeze. A required role failure prevents all catalog writes.

## Inspect saved runs

In Studio, open Workflows → catalog-ingestion → Recent runs. The private workflow store retains previews and apply runs after process exit, independently of logs and traces. It retains input, step progress, results, and execution/ingestion IDs; inspection needs no catalog connection or model credentials. See [storage and cleanup](ingestion-tools.md#workflow-history).

The UI can show which steps reached a saved result, research findings, Location decisions, geocoding observations, prepared operations, and confirmed writes where saved. Workflow success, research status, Location status, catalog outcome, and report persistence status remain separate. Native success does not certify the other results. Token and cost totals require optional observability.

The UI shows the last saved state and accumulated results, not every snapshot revision or unsaved work. A stopped process may leave `running`. A history failure stops work. If the catalog commit succeeded before its snapshot failed, use the saved report and audit records to confirm writes. Start a fresh attempt after an interruption.

Saved state keeps current allowed model text and Location/geocoding results. Full source Markdown, credentials, prompts, provider transport data, raw exceptions, and separate request context are excluded. History covers the selected host and store only; previous reports receive no backfill.

## Start a run

Select `add` or `refresh` in the [Studio workflow form](ingestion-tools.md#local-studio-ingestion). Check the [credentials for role validation](#validate-the-proposal). Use the [job queue](ingestion-tools.md#background-execution) to apply changes to several Events in one batch.

`add` checks for a saved Event before source collection. A recognized existing Event returns `skipped` and its ID without changes; use `refresh` to update it. Add uses full internally and rejects an external scope. It still needs a selected Edition or a saved Edition with `scheduled` or `announced` status before specialist work.

Refresh accepts `full` (default), `current`, or a typed task object. All refresh requests use the same rules for selection, creation, recovery, publication and atomic writes. The database must exist and be migrated. `check` is unsupported.

### Define scope

```json
{
  "version": 1,
  "tasks": [
    {
      "target": "event",
      "fields": ["description"],
      "instruction": "Describe the current outdoor format."
    },
    {
      "target": "currentOrNext",
      "fields": ["dates", "scheduleStatus"]
    }
  ]
}
```

Each task selects `event`, `currentOrNext` (ongoing, then nearest announced future), or `latestCompleted`. General binds each requested Edition selector once. Tasks that share a selector share that binding. The two selectors cannot bind the same Edition. No saved ID, array index or request ID selects an Edition.

| Target                  | Fields                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Event                   | `description`, `shortDescription`, `links.website`, `links.socials.instagram`, `links.socials.facebook`, `links.socials.youtube`, `links.socials.tiktok`, `links.socials.x`, `links.socials.other` |
| Either Edition selector | `year`, `displayName`, `scheduleStatus`, `sizeEstimate`, `dates`, `classification`, `location`                                                                                                     |
| `currentOrNext` only    | `tickets`, `links.tickets`                                                                                                                                                                         |

`dates` is the complete date pair and certainty. Classification, location and tickets are complete logical groups. Location does not include time zone; tickets does not include the ticket link. Descriptions and public link slots are independent.

`required` defaults to true. It means that the field needs an assessment; a supported unchanged or absent value can complete it. False uses facts found during assigned work, causes no extra discovery, and does not make research partial for absence alone. Optional `instruction` adds detail for the assigned fields. It grants no extra permission and passes unchanged to relevant agents and returns.

Input validation rejects unknown keys or versions, empty tasks or fields, duplicate target/field pairs, invalid target/field combinations and blank instructions before an attempt or provider call. Limits are 40 tasks, 40 fields per task, 4,000 UTF-16 code units per instruction and 12,000 for the serialized definition. Batch validation rejects the whole batch without jobs.

The presets are task definitions. Full covers Event descriptions and public links, both Edition selectors, and current-or-next tickets and ticket link. Current covers only current-or-next Edition fields. No preset name grants extra execution permissions. A current request with no target can finish unchanged; unresolved selection remains partial. Event-only work needs no Edition and preserves publication state. See [ingestion tools](ingestion-tools.md#local-studio-ingestion) for execution controls.

### IT conference fields

General owns `attendanceMode` and `languages`. Both fields apply to IT Editions. General returns two-letter lowercase codes for the languages of talks. Full and current presets select the fields for each catalog. A custom request with an inapplicable field fails before research.

For a specific ongoing or future Edition in an add request, assess that Edition. For other requests, select the ongoing or nearest announced Edition by date. Use the organizer's venue programme dates, including workshops and sprints, for an Edition with a venue. Use the announced dates for an entirely online Edition. Then check attendance. Skip a new online-only Edition without using a later one in its place. Update a saved Edition that moves online when the assignment includes attendance. When attendance is outside the assignment, skip an online-only Edition. Unknown attendance, talk languages or technology labels allow normal publication.

Classification uses [conference topics and technologies](it-event-taxonomy.md). For a main technology or dedicated track without a matching term, read the spelling, organizer URL and passage in the Edition's private classification check. After a taxonomy sync, refresh classification to apply the new term.

Tickets uses the ordinary individual pass for the full venue programme. A self-funded personal pass can qualify. Keep the seller's currency, coverage dates, buyer eligibility, tax terms and sale cutoff when known. Other supported venue offers are optional. A published venue price or explicit free admission to the full venue programme can replace the ticket block. Ticket conditions alone preserve it. A published price with unknown currency stays in the offer terms. Stream-only offers stay in source evidence. Links uses a ticket overview with venue admission or the venue registration page.

## Load catalog context

`refresh` loads current facts and saved links for its selected Event. `add` checks for duplicates locally and loads taxonomy, without loading saved Events or Edition history into research context. The attempt saves the submitted request, home catalog and normalized field assignment before external work. Add defaults to Festivals. Refresh reads the saved Event catalog and treats a legacy draft with no catalog as Festivals. Duplicate and vocabulary lookups use this catalog. Every stage derives its permissions from that scope. Research and the first Reader receive field assignments before collection; there is no model planning pass.

Before Reader or any source or model call, add checks the complete saved Event name and aliases in the note. Country and URL are optional extra signals. One name candidate with a matching known country can return `skipped` without a URL. A full official Event URL can resolve a name candidate when country is absent or unknown. A name alone or shared hostname is insufficient. Missing country keeps a candidate in consideration. Conflicting signals, conflicting saved countries, and unresolved candidates continue ordinary research.

Country input uses an assigned two-letter code as a complete comma-, semicolon-, or line-separated field, or after `country:`. Case does not matter. For example, `example fest, us` can skip one saved US Event. Text inside matched names and URL tokens supplies no country code. Other country wording stays available for ordinary research. Several explicit countries prevent an early skip.

The check compares full official Event URLs, including social links. A different path, such as saved `https://example.com/` and supplied `https://example.com/en/index`, does not block a unique name-and-country match. A shared host alone cannot resolve a match. An exact URL for a different Event is a conflict.

This local check reads names, country codes, and relevant link fields. An early match loads no full catalog or Edition history. It trusts the note and saved catalog without fresh source confirmation. Incorrect input or different Events with the same name and country can cause a wrong skip. Use refresh to update an existing Event. If the shortcut does not apply, the full original note reaches ordinary collection. Unresolved adds send no saved Event list to Research or General. General establishes source identity and selects Editions; it does not check the catalog for duplicates. A missed local match can lead to a duplicate Event. The local check does not prove uniqueness.

## Research and propose facts

A supported announcement with a complete current programme date range uses `scheduled`, including replacement or provisional dates. Without a complete range it uses `announced`. An active cancellation uses `cancelled`. An announced postponement with no complete replacement range uses `postponed`; saved dates can be the old dates. A postponement alone does not justify clearing those saved dates. Once a complete replacement range is supported, the same Edition uses `scheduled`. `EventRescheduled` with current dates does not mean `postponed`. Keep the move and its evidence in the proposal or review reason. `dateState` records the certainty of the stored range, not whether it is the old or replacement range.

### Find and read sources

For an existing Event, the run first reads a saved official-site link, or another saved link if needed. Research completes relevant known and linked page reads before using `searchWeb`. Search needs remaining budget and one question the inspected pages leave open.

- Find an official source if no inspected official page confirms the Event.
- Resolve incompatible dates for the same programme. A notice that replaces earlier dates resolves the conflict.

A full programme range reported in the overview or coverage completes date collection. Reader gives each date correction its own coverage label with the confirmed range and the range it replaces or rejects. General uses the collected sources to select the Edition. An explicit notice from the organizer that the next Edition is unannounced or its dates will follow closes the date question. Gather ticket, programme, and other optional details from known and linked pages.

Description collection covers the current format, main parts of the programme, distinct features, and the participant role if a source indicates one. Stop when the available facts explain the format in full. After each batch, read more for description only to fill a named gap, resolve a real conflict, or check a specific lead for a core format or setting change. Do not read every programme area, values page or translation for more examples. Identity, country guards and other assigned fields keep their own requirements.

For requested history, read known or linked pages for the previous programme before closing the history check. Follow the official archive or gallery if it leads to a dated recap or photo page. Past ticket pages, news reports, photo archives and recap videos can show that the programme took place.

Collect the country, town, venue, address and coordinates from inspected pages. When the town is known and the site or address is still missing, give useful venue, travel and contact links priority over general news and translations. An office, hotel or parking area qualifies only if the source places the programme there. Publication requires an established country. Town, venue, address and coordinates are optional.

The `searchWeb` description asks for at most one call per model step. A repeat needs an open question and a different likely source. Use search highlights as leads and read destination pages for evidence. Search and page reads share the run limits. A fatal collection error blocks further requests to the search provider. Search uses the OpenRouter Exa plugin in its default mode.

Research must copy supplied and returned URLs exactly into `inspectPage`. It must not shorten, translate or rewrite their paths.

`readPage` retrieves Markdown, including supported My Maps points, source labels and years. Collection saves this text and gives it to Reader. Research receives a compact `inspectPage` result with the source identity, overview, page coverage, navigation leads, retrieval and processing outcomes, limitations and remaining budget. Coverage names collected information and explicit statements of nonpublication. Location coverage distinguishes a collected festival venue/address from only a town, country or office. Research does not seek the same place again merely because the short label omits its literal value or Edition year; Location checks the full quotation. Page silence is unknown. This helps Research choose pages; it does not support catalog changes or remove required checks. Research does not receive the page body. Reader extracts evidence without choosing a venue or Edition. A readable page can still have a limitation, so inspect its reason code and notices.

See the [source reader guide](source-reader.md) for extraction, Firecrawl fallback, map support, caching, response limits, and checks.

### Choose facts and editions

General checks Event identity and selects Editions. It gives a separate check for identity and each assigned Edition slot so that it can explain an empty slot. General, Tickets, Classification and Links give one decision for each assigned field. Each decision includes an action, a reason, a finding, evidence IDs and optional source IDs. Use `set` for a supported value, `keep` to leave a value unchanged or unknown, and `clear` for a supported removal where permitted. A missing decision does not record a check.

Use `verified` for a settled decision. Use `unfinished` for a specific conflict or unclear candidate, even if part of the decision has support. Explain the issue in the field reason. Use `unresolved` for questions outside individual field decisions. Code determines the execution status and report outcome.

A missing optional value can remain unknown without failure. An unfinished required check makes usable research partial. A source acquisition blocker or a readable page with incomplete processing remains a separate limitation, including when no proposal cites that page. If General cannot confirm Event identity after useful collection, research remains partial, the catalog outcome is failed and no changes are prepared or written. Failed required output or no usable evidence stops writes. Source-verified values can remain useful after an unrelated retrieval failure.

### Agent contracts

| Agent          | Input and prompt purpose                                                                                                                                                                     | Output                                                                                                                                                   | Tools                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Research       | Concrete collection instructions, permitted sources, checks, page overviews, page coverage and remaining budget. No raw mode or scope.                                                       | Check keys, source IDs and nullable source acquisition blockers; distinct owner questions.                                                               | `inspectPage`, permitted `searchWeb`   |
| Reader         | One whole canonical page with numbered segments and extraction instructions.                                                                                                                 | Page overview, found information, explicit nonpublication, topics, years and segment selections. Code restores the literal passages and derives anchors. | None                                   |
| General        | Source evidence and assigned permissions. Add supplies the original request. Refresh supplies one saved Event with its chronology.                                                            | Source identity or uncertain decision, fixed Edition targets and common facts.                                                                           | None                                   |
| Tickets        | Current or next target, saved ticket block and ticket evidence.                                                                                                                              | One complete replacement for the observed offers and base price, or `keep`.                                                                              | `searchSavedSource`                    |
| Classification | Assigned fields and relevant evidence. Edition classification also receives fixed targets, saved terms, history and vocabulary. Description-only work receives none of that Edition context. | Assigned term groups and independent description proposals. Term reuse includes an earlier Edition key and a continuity reason.                          | `searchSavedSource`                    |
| Location       | Fixed targets, saved places, literal evidence, registered points and prepared reverse context.                                                                                               | Complete place decisions and registered point selection.                                                                                                 | `searchSavedSource`, forward `geocode` |
| Links          | Fixed public slots, saved links, permissions and link evidence. No Tickets output.                                                                                                           | Decisions for the Event website, social links and current or next Edition ticket link.                                                                   | `searchSavedSource`                    |

See [agent code and ownership](project-structure.md#ingestion-ownership), [proposal assembly](../src/ingestion/proposals.ts), and [catalog preparation](../src/ingestion/catalog-plan.ts). Code assigns an evidence ID to each bound quotation. Proposed facts and repair records refer to those IDs.

Research reports source acquisition separately from interpretation. Each assigned check has a key, source IDs, `blocker` and `blockerBasis`. A blocker gives the exact URL of an unread lead, the ID of an inspected source with a retrieval or processing limit, or the permitted discovery question that remains open. Code checks the assigned field and source references. A blocker with a valid source reference can stay open after successful retrieval and complete processing. Use null when collection is complete. An unpublished optional value, such as a separate Edition name, does not need a blocker. An actual source blocker remains open even when a specialist can verify an independent fact. Missing required collection checks make research partial. The report lists each open check and its cause. Use separate questions for owner decisions.

Decision reasons, owner questions, source summaries and diagnostics use length guidance in field descriptions instead of hard character limits. The same rule applies to Reader overviews, coverage labels, scope hints, uncertainty, year labels and limitations. Required nonempty text, exact source binding, catalog field validation and context budgets still apply.

Reader returns only `quote` and `topics` for self-contained evidence. It adds `context`, `editionClues` and `uncertainty` together when any is needed. Code fills empty metadata when it binds the passages. An invalid context selection discards the whole evidence item. Reader keeps the official ticket overview link even when the source also links to individual offers. General receives its identity task, field permissions, check keys and relevant saved facts, without other roles' instructions, prices, taxonomy or coordinates. Links lists ambiguous candidate URLs in the field reason and explains the issue. It ignores routine navigation and unrelated links.

### Choose the refresh target

General receives the fixed date, saved Edition keys, dates and time zones, relevant literal evidence, and concrete field permissions. A sale block for the next Edition gives no evidence about dates of a past Edition. It chooses the latest actually completed Edition and the ongoing Edition, otherwise the nearest supported announced future Edition. Keys stay stable across date corrections. Different realizations in one year can have separate keys. Saved history supplies context, not source proof.

Ongoing wins through the inclusive local final day; otherwise select the nearest supported future start. Ties, overlaps, uncertain ordering/matching remain unresolved. A sole future year-only announcement can qualify. Keys remain stable across corrected dates/years.

Several programme periods of one realization use one key, the first start date, and the last end date. The inclusive range includes gaps and remains ongoing during those gaps. Distinct realizations can share a year. Saved statuses do not exclude candidates without inspected evidence.

Any source that shows a past Edition took place is enough, such as a news report, photo archive, clearly labelled recap video link or a record of actual gate admissions, including repeat entries. `EventRescheduled` metadata alone does not contradict completion. A completed programme with a complete date range uses `scheduled`, including when the saved status needs correction from `postponed`. Completion determines the previous slot; `completed` is not a schedule status. An active cancellation or a postponement without replacement dates is excluded from current/next, even when saved dates are in the future. If no eligible candidate remains, that slot is null and excluded saved Editions stay unchanged. Supported replacements retain the matched key.

Each refresh establishes source identity under its assignment. A supported venue, locality or programme change within the saved country does not alone contradict Event identity or require full refresh. An absent saved locality is unknown. Source evidence must still establish the Event name and association. If a material identity or country conflict remains, refresh stops before editing and asks for a separate catalog correction.

Source recovery can use an inspected official page. It can correct the Event website only when `links.website` is assigned. An unresolved material identity contradiction blocks writes and publication. Useful findings can remain partial when a conflict blocks writes.

### Preserve or replace values

Ticket variants need an observed price, explicit availability or concrete admission terms. A category name or a link to an unread checkout alone cannot establish an offer. The Tickets validator can return the whole block for an unsupported variant. Tickets can remove the variant or withdraw the block. Supported unknown-price offers remain valid.

General owns common Edition facts, including attendance. Record the year and count qualifications in the attendance reason. Specialists own their fixed fields. A proposed change carries evidence IDs and a reason. Omission preserves saved data. A permitted clear needs affirmative support. New targets need source support. Role validators check the applicable field rules. Only the owner can revise its proposal.

Dates, each ticket block, classification, and each location bundle are separate validation groups. An identity failure stops the item. Rejection of a temporal premise removes that target and dependent changes. Rejection of an optional group preserves its saved values. A complete target can still qualify for publication after optional proposals fail. The location check receives the registered points and geocoding results, including unsuccessful lookups. A place name alone does not establish a map point.

Classification supplies one vocabulary slug for `eventType` and `format`, and lists of slugs for `topics`, `genres` and `cultures`. An omitted or null field keeps its saved terms. An empty list clears a field that accepts a list. Added or removed terms need source evidence. If evidence refutes a saved type or format and supports no replacement, Classification marks the field `unfinished` and explains the conflict in its reason. The application resolves slugs to term IDs. Explicit `reuseFrom: { editionKey, reason }` identifies an eligible earlier saved Edition of this Event and explains continuity. It need not be the nearest Edition. Preparation validates facets before removing redundant ancestors and records a deterministic explanation.

When the selected Edition's programme is unclear, a current official source can support a topic if it states that a substantial activity is a regular part of the Event's programme and current sources give no evidence of a change. Cite that statement and apply the vocabulary requirements. If the programme evidence describes only an earlier Edition, the selected Edition's official name must clearly name the topic. Cite the name and the earlier programme and explain the inference. The current Edition's validation checks whether an empty topic selection omits an established programme activity. An omitted topic does not invalidate approved changes to other facets.

Classification reviews only assigned description fields, even when no Edition is selected. Classification normally writes three to five sentences about the current format and atmosphere for the detailed text. A shorter full description can cover the format and the programme features that define it. The short text uses one or two sentences. It uses the present tense and omits the festival name from both texts. Use the latest known format unless sources announce a change. Explain evidence gaps in the field reason. Leave dates, lineups, prices, directions, attendance and one-time details in Edition data. Each description has its own proposal and validation result.

For conferences, keep each audience claim within the scope of its source. For example, experience levels stated for past workshops apply to those workshops. When a claim has no support, revise or remove it and keep the supported programme text.

Tickets processes only `currentOrNextEdition`, including an ongoing festival. Historical ticket blocks stay unchanged. A supported replacement contains supported ordinary admission variants and a nullable base price. Payment-plan offers and terms are excluded. Their details do not require owner questions or keep ticket checks unfinished. Admission prices are not calculated from payments. Concessions, day tickets and upgrades cannot establish the full-programme base price. The latest applicable official terms can replace the whole saved block even when they support a day ticket and no base price. No supported replacement preserves the saved block. If all admission requires accommodation, show one clearly labeled full-programme package and leave the base price empty. Prefer the lowest available price among packages with the same material conditions. New ingestion offers have no URL field. Other catalog operations retain their offer URL support.

Model amounts use major units and validated uppercase currency codes. Base-price conversion to minor units uses each currency's precision without rounding. Variant amounts stay in major units. Tickets uses the seller's currency for each published price. When the currency is implicit, the sale market and price notation can establish the local currency. Tickets explains inferred or corrected currencies in the proposal reason and cites the source. If the currency is unknown, the literal price stays in the offer terms. A separate qualifying price can establish the base price. If the seller shows the same offer in several currencies, its primary published price can establish the base price. The Tickets validator checks support for the proposed amounts and currency in the initial proposal and in revisions. Availability and qualifications belong to each offer. Closed sales do not imply sold out.

Tickets aims for 10 words per offer in the public terms when the material conditions fit. It keeps facts that affect ticket choice. It always includes a short note when the seller restricts who can buy, and gives exact amounts or rates for extra charges when known.

Links works independently from Tickets. It owns one Event website, social slots, and one current-or-next ticket link. Prefer an applicable official page that lists the Edition's admission options, even when its purchase buttons lead to checkout. Without an overview, use the main entry named by the organizer or the only supported destination. Repeated anchors count as one destination. Keep a working equivalent link. If direct evidence shows that a saved link is wrong, replace it or clear it if there is no supported replacement. Unread checkout can be a supported link but cannot prove a price. Preserve meaningful query parameters. Historical ticket links remain unchanged.

### Search saved pages and repair proposals

Tickets, Classification, Links, and Location can call `searchSavedSource` before their first proposal. Use the tool for a specific missing or conflicting fact in the role's assignment. It reads only the listed saved pages. Each assigned role can make two searches and get up to three literal results per search. Search ranks substantive new passages ahead of navigation. Code checks the saved page hash and binds the exact text, adjacent context, and links. The role cites the evidence ID from the tool. Decider receives the verified passages in the role's validation request. Role repairs can cite them.

The workflow checks targets, country conflicts, and references before it accepts proposals. An unknown evidence ID in a field decision or selection check fails that group before Decider. A reply without a JSON object fails the groups requested in that repair round. The role can repair these groups within the shared three rounds. If a group still fails, the workflow drops the disputed changes and keeps independent approved data. Unknown references in the Event identity or country claims stop the run.

General, Tickets, Classification, Links, and Location each use one agent run. They use the same response schema and system instructions for the first proposal and for up to three repair rounds. The run keeps the role's tool results. The role sees one repair message per round, with each distinct note once per field. The message includes any approved part of a returned group. The workflow reads only the requested decisions and any requested Edition selection check and related questions. It keeps approved fields and records the reason for each return. It runs code checks before Decider on the original proposal and each repair. To withdraw a field change, return `keep` with a reason. The saved value stays in place. If a correction repeats previously failed facts and evidence, it stops before the next Decider call. Ticket returns include the run date, cited passages and approved prices. The validator carries approved offers and any approved base price into the reply and checks the new or corrected parts. It skips any offer whose price repeats a failed sale-period check, even if its availability changes. It checks other corrections in the same round. Fixed replies use the code and Decider checks without repair rounds.

A locally valid ticket or classification proposal can keep an independent part after a failed correction. A paid conference base needs its corresponding venue offer. A partial ticket replacement needs an approved base or a retained priced offer. When the terms and cited evidence show the same dollar price without a currency code, local validation can keep the literal price in the terms and remove the unpaired amount before Decider checks the offer. A failed term replacement keeps the saved choice. A custom field instruction can require the whole group to pass. When a schedule field still fails at the end of validation, General excludes the Edition from specialist work. If dates are the only rejected schedule field and the saved confirmed range starts in the approved year, General can still pass that year correction to the catalog. The remaining proposals pass publication and atomic write checks.

## Resolve location

Location runs in parallel with Tickets, Classification and Links after General. It receives only slots assigned `location`, evidence, saved places and the saved detailed description when available. Saved history can supply a reuse donor. Other selected slots cause no Location or geocoding work. Code prepares reverse context for a saved target point, or its unique eligible earlier `previousPoint`. Forward queries belong to Location.

All Location requests share six geocoding calls, a cache, cancellation and the run deadline. Location has eight model steps plus two when it can search saved pages. `CATALOG_LOCATION_MODEL` defaults to the normal model. Missing credentials return bounded unavailable context.

For a new current or upcoming Edition with no usable point, code can look up the town when Location skips the lookup or a venue lookup is unavailable or returns no candidates. The proposal must cite evidence and set the town and country. A single matching locality in that country can supply a point.

Each addressed slot returns keep, set or clear for every text field. Coordinate actions are keep, clear, select a registered `pointId`, or `reusePrevious`. The latter needs no point ID: code binds the supplied earlier point to its Edition, version, pair and precision and rechecks it in the write transaction. Missing or ambiguous earlier points cannot be reused. Keep preserves the target. For a new Festival Edition with a bound country, it fills that country even when other place changes fail.

Source coordinate pairs remain beside their literal object and year context. Reverse results describe nearby objects and never create a replacement point. Unknown or wrong-target point IDs fail validation. Precise points need venue support; a city result cannot become an exact venue point. Missing optional coordinates do not force geocoding. If the sources confirm a town and no venue represents the Edition, a town point can replace a saved point that represents only one venue. A usable town point needs no separate venue question unless a concrete issue remains. After a confirmed move or an error in the saved venue point, keep the question open if the venue point is still unknown.

Decider checks the locality, administrative area and country separately from the venue name and address in one request. A ticket passage that gives the town as the destination for this Edition can support the locality. An office address alone cannot support the venue. If venue changes still fail at the repair limit, the workflow can keep approved locality data that is compatible with the saved point. If locality changes fail, it can keep approved venue text when there is no saved point and the rejected proposal does not conflict with the saved locality, administrative area, or country. Code checks point references, country and precision. A forward locality point must match the Edition locality. A cited passage can support a different spelling when it contains each full name in a separate mention. If the names do not match, code keeps the saved point or leaves the point empty and records an open question. A precise forward point requires a venue name or address.

When an independent source establishes the Edition place, a matching selected forward geocoding candidate can supply its absent country. Location explicitly sets `countryCode` from that candidate and cites the place evidence. The Location validator checks the place evidence for the selected point. The workflow enforces the saved country baseline. If another place fact fails, an explicit country that matches the Festival baseline can still fill an empty country. This rule supplies no town or point. The source passage need not repeat the country name. A query country filter alone is not evidence. This rule does not establish a venue, address or administrative area. Without an established place or an assigned candidate country, the country stays unknown.

## Validate the proposal

The system checks shape, fixed keys and assigned fields. Role schemas and proposal assembly reject unassigned field decisions and selection checks. Catalog preparation checks logical groups before it builds replacement operations; saved sibling links and fields stay intact. An accepted Edition needs Location output only if its location group is assigned. Dates-only and ticket-link-only work can apply without Location. The two slots bound returned Editions. Saved context has no Edition-count limit.

After the local checks, General, Tickets, Classification, Links, and Location use PPLX Decider for rules that need judgment. Decider checks all assigned groups in the first request, including missing decisions, null proposals and decisions to keep saved values. It compares each decision with the original role instructions, input, and supplied evidence. It checks each revised group and its applicable assigned dependencies before the workflow accepts the revision. One request per owner and pass contains all applicable questions. Tickets checks each offer and the base price separately. The same request checks the applicable sale period for each paid conference offer. Classification checks each term addition or removal and each single-choice replacement. A score below the required minimum returns the group with the failed rule and a correction. An affected group can receive several corrections in one return.

Owners check the supplied Reader passages for missing facts. For a required Edition classification with relevant passages, Decider checks an unchanged event type or festival format independently of other term changes. It asks for a correction when the passages clearly support a missing or changed term. It also checks an empty topic selection for a current or next festival Edition. Main and Regression evals measure completeness for expected facts.

General checks each assigned Edition slot before specialists start. Its first request to Decider also checks Event identity. If Decider rejects the identity, ingestion stops before specialist work and records an open identity question. Event-only work uses General's identity decision without a separate request. General returns a slot for correction if its effective date contradicts its temporal role. For an empty slot, Decider checks the selection explanation and looks for clear source evidence of an eligible Edition. Saved dates alone do not establish eligibility. Edition selection and field corrections share three rounds. If a slot still fails validation after the third round, the report marks it unresolved and ingestion skips that slot and its dependent fields. Independently accepted data can proceed through the publication and write checks.

A returned role keeps its original messages and gets the requested group paths. It replies in its usual response format. Field repairs keep the selected Event and Editions. A return has no tools.

An unreadable first reply gets one format correction within the same three-round limit. The workflow calls Decider once it has an initial proposal it can read.

Set `OPENROUTER_API_KEY` for these checks, even when another provider runs the agents. If Decider returns HTTP 429 during validation, ingestion retries up to three times. It uses `Retry-After` when valid and waits 0.5, 1, or 2 seconds otherwise. It skips a retry if the wait would reach or exceed the run deadline. Each retry counts as a model call.

If Decider is still unavailable or gives an invalid or missing answer to a required question, ingestion stops before catalog writes. The report records `model_failed` in validation with the owner and affected checks. The workflow keeps its standard cancel and run-deadline diagnostics.

For Festivals, conflicting saved countries fail before source or model calls (`country_baseline_conflict`). General cites the countries where sources place the festival, even when both Edition slots are empty. The system compares those countries with the saved Edition countries before operation preparation. A conflict stops the whole refresh (`country_conflict`). The report names the countries and links to the source. Final Location actions also fail if they replace or clear a known country. Correcting a saved country requires a separate authorized correction.

For IT, General checks conference identity and Location uses the country of the selected Edition. A new Edition can move to another country. Location requires source evidence that a past venue or point still applies before reusing it for the selected Edition. Each selected point must agree with its Edition country.

For both catalogs the apply transaction rechecks every saved Edition ID/country; concurrent baseline changes abort all writes. The writer checks data rules, versions, and publication requirements. It can reject an invalid date, but it cannot tell whether a valid date is factually correct.

An unsupported historical status can leave the past Edition unresolved while a supported current Edition continues. A year correction keeps the saved weekend separate from other saved weekends. A postponed Edition without replacement dates is absent from current selection.

When dates and schedule status are both assigned, General checks the effective saved-plus-proposed pair during initial validation and after returns. Invalid pairs return together within the three repair rounds for General. If a dependency is unassigned, scope is not expanded. Before writing, ingestion checks the proposed schedule status and dates together with any saved values the plan keeps. If a `scheduled` Edition would lack a start or end date, the run reports `invalid_plan` and saves no catalog changes.

New Event slugs come from their names. If an Event or a reserved public URL already uses the generated slug, the writer adds a hyphen and four lowercase letters or digits. It checks the full slug for availability before it saves the Event. The report shows the base slug in the proposed operation and the selected slug in the catalog changes.

## Preview or apply

By default, the writer previews changes. It rolls back catalog facts, versions, and audit entries. The private run row and preview report persist. A previewed new Event ID exists only in the report. The row’s `event_id` stays null. `--apply` starts a new research run, so its result can differ. Review the apply report too.

## Save changes

Changes for one Event are saved together or rolled back together. If one proposed value fails validation, no other proposed change for that Event is saved. A normal update keeps a published record published. Complete accepted Editions can publish under their home catalog rules; incomplete ones stay drafts. Event-only work preserves Event and Edition publication states.

Use the [publication rules](../src/catalog/domain/edition-publication.ts) to check why an Edition can publish or must stay a draft.

## Review the report

Use [saved source evidence](ingestion-tools.md#saved-source-evidence) to inspect canonical pages and Reader output. Keep these artifacts private.

The report separates Research and Location status from the catalog outcome. It includes field changes with reasons, errors by stage, unresolved questions, retrieval history, limits, and budget counts. Source summaries contain the source URL and Reader overview. An unresolved question for a Research blocker records the check key in `field` and the selected Edition key when available for that field. Add and refresh retain the fixed run date and effective scope. Refresh has the scalar label `full`, `current` or `custom`; add has null.

An early add skip has optional `inputDuplicate` with the Event ID, matched name or alias, and supporting `countryCode` or full `officialUrl`. Older reports can omit this field. Here, `researchStatus: "success"` means the early rule completed. The workflow skips source collection and all proposal roles. Source lists, model responses, operations, receipts, and changes are empty, and page, search, and model-call counts are zero. The durable attempt completes with the existing Event ID in preview and apply. This report records a request/catalog match. Older reports can contain a General duplicate decision from inspected sources; new runs check duplicates only before source collection. Failed and missing reports remain distinct.

Report version 9 keeps the response `object` for General, Classification, and Location. Earlier reports can contain an Editor decision. For response errors, it also keeps available `text`. Inspect workflow history for successful reply text when the provider returned it. The report can record each return with its path, owner, trigger, note and available result. A final group failure has an exact-path unresolved item and makes research partial, even if the original role check was verified. An earlier failure that later recovers remains in repair history without making research partial by itself. A run can complete with partial research and saved independent changes. Its catalog outcome, operations and receipts describe the actual result. The workflow releases the native conversation when the attempt ends. Reports and workflow history keep the decisions and evidence used in the attempt. Omitted facts preserve saved values. Actual mutations and reasons also appear in the writer audit. No-op checks create no audit.

Version 9 also records the effective scope, per-field collection and interpretation results, selector bindings or absence, and skipped owner work. Field keys use proposal paths, for example `event.fields.description`. Versions 7 and 8 remain unchanged and receive no backfill.

Every started attempt has a private `ingestion_runs` row and durable `runId`. Studio saves the final report automatically. Open the workflow's build-report step to inspect an ordinary report. An early report is in load-context and the final saved state. The catalog SQL skill supports report versions 7, 8 and 9. See the [report contract](../src/ingestion/contracts.ts) for the current shape.

With `--apply`, success and partial results use the atomic writer. A failed required check stops the run before catalog writes. Partial alone exits zero, as does a skipped duplicate add. A failed run exits nonzero. A write failure rolls back the entire Event item. The report retains research status, prepared operations, available reply objects, source summaries, any name mismatch, and the write error. Applied `changes` stays empty; a separate proposed diff is not required. A partial result with no changes remains visibly partial/unchanged.

All model roles, including Location, retry explicit OpenRouter `provider_unavailable` errors up to three times. The base delays are 10, 30, and 90 seconds. Mastra uses the provider's `Retry-After` delay, capped at 30 seconds, if it is longer than the base delay. Each role can also retry once per model run when the API returns a success status with an empty body or a body that cannot be parsed as JSON. The retry uses the same step, deadline, and prior tool results. The model call count includes retries.

Research defaults to 15 ordinary model steps, with tools disabled on the last step to reserve a final response. Set `CATALOG_MAX_AGENT_STEPS` for Studio to change that allowance. Reader checks a configurable whole-page input allowance with a reserve. Topic packets have a bounded input size and fail explicitly on overflow. Source-size/output limits, search safeguards and deadlines still apply. Linked pages have no traversal-depth limit. Provider context-window rejection is reported as a model failure.

Public details show the ticket category, amount, currency, terms and availability for each saved offer. For conferences these offers include venue admission. Offer URLs, stream-only evidence and research explanations stay in private run history. Unknown category availability has no badge. Discovery and details never derive a global sold-out/closed label from variants.

Reports contain no application token or cost totals and no usage-completeness flag. `report.budget` holds search, page, model-call, elapsed-time and remaining-limit counters.

Inspect available token and estimated cost metrics in Mastra Observability. Treat missing metrics as unknown.

Lifecycle status (`running`, `completed`, `failed`) is separate from research status and catalog outcome. Partial/no-op and skipped attempts complete; research, validation, writer, or unexpected workflow failures finalize failed.

A late `workflow_failed` exits nonzero. Use the saved report and audit history to check for committed changes.

A start-write failure aborts before research. A finalization failure reports `run_persistence_failed` with the run ID and any available result. The command exits nonzero. Earlier commits remain and other refresh targets continue.

Abrupt interruption may leave a running row with null report, finish time, and final statistics, even after a catalog commit. That means completion is unknown. A rerun researches current state with a new runId and does not alter the earlier row. Event association is nullable and survives catalog deletion; use report operations’ `operationKey` to correlate saved audit changes.

## Evaluate ingestion

Use the [eval guide](ingestion-evals.md#run-evals) to test ingestion against fixed sources in a disposable catalog. Run cases with `pnpm run catalog:eval` and inspect saved experiments in Studio.

## Inspect local agent traces

Logs and traces help diagnose execution. They are optional and best effort. They do not replace the durable run report or writer audit. See [Ingestion tools](ingestion-tools.md#local-trace-inspection) for recording, queries, and cleanup.

- Set `CATALOG_TRACING=true` for traces and native metrics. Set `CATALOG_LOGGING=true` independently for application and native SDK logs. Local commands keep both off by default. Compose enables both for Studio.
- For separate eval runs with diagnostics, see the [eval guide](ingestion-evals.md#usage-and-storage-failures).
- Studio traces use the native workflow `runId`. Trace metadata retains the durable `ingestionRunId`, which matches the `runId` in application logs and saved reports. A missing trace does not mean the catalog write failed.
- Inspect retrieval status and reason codes separately from tool execution status. A completed tool can return a failed retrieval. Native technical success does not verify facts or catalog changes.
- The workflow root has the fixed name `catalog-ingestion`. Metadata identifies the Event, mode, native workflow run ID and durable ingestion run ID, with experiment IDs when available. Output copies `researchStatus`, `locationStatus`, and catalog `outcome` alongside the legacy `editorStatus` field. Workflow steps and the report hold phase, validation and Edition details.
- Keep diagnostics private. Native spans and SDK logs can retain prompts, messages, model responses, tool results and errors. Mastra's standard `SensitiveDataFilter` redacts supported span secret fields; arbitrary text and logs have no general redaction guarantee. The application does not attach configuration credentials. Canonical source files are required private artifacts.

In Studio trace lists, use **Columns → Add metadata column** to show `eventName`, `scope`, and `outcome`. Add runs use the requested name and null scope. Refresh runs use the saved canonical name after context loads; their scope is `full`, `current` or `custom`. Root metadata and metric dimensions contain only that scalar label, never task or instruction text. Authorized native history and reports retain the effective scope. Outcome comes from the available final report. For an apply run, `published` means the run published an Event or Edition. For a dry run, it means the preview passed publication checks; catalog changes were rolled back. Outcome does not describe the current publication state of every record. Old traces are not rewritten.

Native tool spans retain their standard results. Application logs retain retrieval status, reason codes, method, URLs, caching and processing coverage. The workflow records initial source inspection as a separate step. No processor restores custom span fields after SDK completion.

Pino writes JSON to stderr and Mastra forwards calls to Studio Logs. Delivery uses native Mastra behavior. Events outside SDK contexts can have no top-level correlation; application log data retains the durable `runId`. Completed model commentary and returned reasoning are separate events, each limited to 4,000 Unicode code points. Studio assistant tools use the same logging configuration without enabling chat traces.

The workflow ends its root after report construction, settles children, then attempts flush before shutdown. Studio keeps its store open across attempts. SDK observability warnings and errors use native messages; application lifecycle guards retain fixed codes. Telemetry remains best effort and does not change model requests, budgets, retries, catalog writes, reports, scoring or exit status. See the [diagnostic tools](ingestion-tools.md#local-trace-inspection) and `src/ingestion/runtime/` for the contract and implementation.

### Execution metrics

Native metrics describe eligible agent, model, and tool operations. They do not provide a complete ingestion bill. Logging-only runs retain timestamped events, not native operation durations or token totals.

- Missing usage or pricing is unknown. Mock calls do not invent tokens or costs.
- Group model usage by `entityId` and `model` to distinguish Decider from the role agents.
- Sum cost only over `mastra_model_total_input_tokens` and `mastra_model_total_output_tokens`. Cache and reasoning details are subsets; adding their costs can double count usage.
- Cost uses provider-reported charges when available, including zero, or available SDK pricing estimates. Studio includes the reported `usage.cost` for each completed OpenRouter search request in Model Cost. This amount includes model inference and the Exa search.
- Cancellation and HTTP failure can leave partial usage. Metric presence does not prove a complete bill.
- Reports keep budget counters and do not calculate replacement cost totals. Historical runs are not backfilled.

Use the [total-token query](ingestion-tools.md#local-trace-inspection) to inspect saved metrics without running research. The store has no automatic retention.

## Inspect ingestion metrics in PostHog

Set `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST` in production
Studio. Leave them empty for local runs.
Use `run_id` to link stage events to the durable ingestion run. Filter by
`mode`, `scope`, and `dry_run` to compare equivalent runs.

| Event                              | How to read it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ingestion_research_finished`      | Average `pages_read` for unique URLs read successfully per run, including the initial source. Average `searches_completed` for completed provider searches per run. A completed search can return zero candidates. For coverage, sum `checks_with_evidence` and divide by the sum of `assigned_checks` on events that have `checks_with_evidence`. This includes zero coverage and excludes runs without a valid summary. Show the share of events with a valid summary next to coverage. A covered check has no blocker and cites a page with bound evidence. |
| `ingestion_reader_finished`        | One event per canonical page that reaches Reader. For `complete` or `limited` pages, average `evidence_count` and `marked_percent` to give each page equal weight. For the share of all processed text, divide the sum of `marked_utf16_units` by the sum of `page_utf16_units` and multiply by 100. Marked area includes quotes and context. Overlapping ranges count once. Skipped and failed pages have no coverage value.                                                                                                                                  |
| `ingestion_catalog_write_finished` | For actual catalog changes, filter by `dry_run=false` and sum `changed_operations`. Use `outcome` to group write results, including `unchanged` and `failed`. `changed_operation_kinds` lists the kind of each changed operation.                                                                                                                                                                                                                                                                                                                              |

Events contain counts, fixed values, and technical IDs. They use no person
profiles. The SDK sends queued events in the background when the queue reaches
20 events or its 10-second timer expires. When the sender starts to shut down,
it drops new events and gives the SDK up to two seconds to send pending events.
Delivery is best effort. Use the catalog audit for confirmed writes when a
stage event is missing. Eval experiments do not send stage events.

## Add research notes

Add accepts one complete free-text note per Event. The [early duplicate check](#load-catalog-context) can use a complete name or alias with country or URL support to skip a saved Event. Other notes reach Research and General in full. General and Decider use the note to identify the requested Event and any specific ongoing or future Edition. Tentative details serve as clues. Catalog facts need inspected evidence.

A map page that repeats a supplied pin, or a reverse lookup that names its city, does not establish where the festival takes place. Without independent place evidence or a supported point, coordinates stay empty. If another source confirms only the Edition city, Location can use a registered city point with locality precision and leave the venue unresolved.

## Studio catalog chat

Use the [catalog assistant](ingestion-tools.md#studio-catalog-assistant) to find and add Events, refresh saved Events, and inspect reports. See [Background execution](ingestion-tools.md#background-execution) for batch progress and cancellation.
