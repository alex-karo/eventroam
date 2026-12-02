# Proposal

## Why

An operator can submit a candidate to Eventroam today. The workflow asks festival questions and the catalog publishes the Event under Festivals. An operator needs to use the same tools for an IT conference, including one about product management, design or testing.

## What Changes

- Use the [IT catalog contract](../2026-12-01-add-it-conference-catalog/design.md#contracts) to select the catalog on add and use the saved catalog on refresh.
- Use the conference vocabulary and evidence from the organizer to describe an IT Edition. Keep the existing workflow for research, review, preview and write.
- Start with a supplied conference candidate. Candidate discovery is a separate decision. The [IT portal](../../add-it-conference-portal/proposal.md) owns public display.

## Requirements

- An operator can submit IT conferences through the CLI, Studio, or the existing batch add tool. A batch refresh uses the home catalog of each Event ID.
- A run applies the common checks and the checks for the selected catalog. A targeted refresh respects the requested fields.
- The operator can add a later Edition of the same conference in a different country through a normal refresh.
- An add checks for duplicates within the selected catalog using the existing match rules.
- Research can record attendance mode and talk languages and assign topics and technologies from organizer evidence.
- An operator can find a missing technology from an Edition's programme in its private run report. The Edition can publish with its known terms.
- An operator can save one date range for the full in-person programme.
- An operator can record a link for venue admission and the ordinary ticket price for one person to attend the full in-person programme. Other confirmed venue options can keep their prices and conditions.
- Intake selects the ongoing or nearest announced Edition before it checks attendance. In-person and hybrid conferences qualify. Unknown attendance mode and missing IT labels allow normal publication.

## Acceptance criteria

- In a batch with an IT conference and a festival, a `full` or `current` refresh uses the fields for each Event’s catalog. If the operator explicitly requests `languages` for that batch, the request fails and creates no jobs.
- An operator can preview a supplied hybrid conference, apply the change and refresh the same Event. Its catalog stays IT. In-person workshops on 18 and 21 May and talks on 19 and 20 May give one range of 18–21 May.
- A conference in Helsinki on 8–12 March with a separate online programme on 7–9 April keeps 8–12 March as its Edition dates.
- For a hybrid Edition with separate venue and stream ticket pages, the public ticket link leads to venue admission. A shared official ticket overview that includes venue admission also qualifies. If the only known page sells stream access, a new Edition can publish without a ticket link.
- When the only in-person offer starts at €949 plus VAT for two days and requires at least three tickets, the saved offer keeps those terms. The individual full-programme price is unknown.
- A refresh with only ticket conditions preserves the saved price. A newly confirmed venue price with no identifiable currency can be saved as literal text. Explicit free admission for the full in-person programme can also replace a saved price.
- A QA, product or design conference with the usual public dates, year and country can publish with unknown attendance mode and no technology or language.
- A programme with dedicated frontend and backend tracks gets both topics. Separate tracks on model training and AI applications qualify for Machine Learning and Applied AI. An Edition can keep a broad topic when the programme supports only that topic.
- The first dedicated track in an unlisted technology gives the operator a private finding with the Edition, the name and the source. The Edition can publish with its known terms. Once the operator approves a new term under the [five-series rule](../../../../docs/it-event-taxonomy.md#vocabulary-updates) or adds an alias for an existing term, a classification refresh can tag the current or next Edition or the most recently completed Edition. For older Editions the operator can use the [catalog direct edit](../2026-12-01-add-it-conference-catalog/design.md#vocabulary-and-publication).
- Refreshing a QA conference can add its next Edition in Portugal after an Edition in Spain. Both Editions keep their own country. A festival refresh still reports a conflict between Edition countries.
- With a same-name festival and IT conference in the catalog, an IT add that matches the saved conference under the existing rules returns its Event ID as skipped. A matching festival alone allows IT research to proceed.
- If the nearest announced Edition is online only, intake skips it without substituting a later Edition at a venue. If the organizer moves the saved next Edition online, a normal refresh records the change on that Edition.
- A date-only refresh updates the requested dates and preserves the saved classification. The same festival input as before still uses the festival publication rules.

## Impact

The change affects add and refresh inputs, queued jobs and research assignments. It depends on the [IT catalog](../2026-12-01-add-it-conference-catalog/proposal.md). The [IT taxonomy](../../../../docs/it-event-taxonomy.md) defines the terms.
