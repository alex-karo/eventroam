# Proposal

## Why

A visitor who can travel to a nearby country needs a way to find an IT conference by date, place, and subject. Eventroam already offers a list and a map for festivals. Give conference visitors the same way to plan a trip.

## What Changes

- Launch an English IT conference catalog at `it.eventroam.org` with worldwide coverage.
- Use the existing discovery page and detail pages. Give IT separate **Topics** and **Tech** panels. Put **Tech** in the position that **Music** has on Festivals.
- Publish conference URLs and the IT sitemap on the new host. The portal uses the [catalog contract](../add-it-conference-catalog/proposal.md). The [ingestion change](../add-it-conference-ingestion/proposal.md) supplies conference records for launch.

## Requirements

- Visitors can browse in-person and hybrid IT conferences. A conference with unknown attendance can appear. An edition known to be online only is outside the public catalog.
- Visitors can choose a broad topic, a narrower topic, a technology, or a combination alongside the existing place and date filters. This release has no attendance filter. A broad topic includes its narrower topics. Product, UX and UI, and QA conferences can appear with a topic alone.
- The list, map, preview, and detail page use one Edition date range. When the organizer gives separate in-person and online dates, visitors search by the in-person dates.
- The preview and detail page show known attendance and the price of one ordinary ticket for the full in-person programme, when available. The Edition page lists the prices and terms of other in-person ticket options.
- The detail page shows the location, languages of the talks, and organizer links when available.
- Each public conference and edition has a canonical address on the IT host. Each catalog serves its own discovery results, detail records, and sitemap entries.

## Acceptance criteria

- A visitor can select Testing & QA and find a QA conference with no technology tag. Software Engineering finds Editions tagged directly with it or with a narrower topic such as Mobile Development. Mobile Development finds only Editions tagged with that topic.
- AI & Machine Learning finds both Machine Learning and Applied AI. Choosing Machine Learning alone leaves out Editions tagged only with Applied AI.
- Searching for JS finds the JavaScript choice when a visible Edition uses it. Choosing a topic and a technology requires a match on the same Edition. A topic from one year and a technology from another year do not produce a match. A saved URL with a single known, unused technology keeps the selection and shows zero matches.
- A hybrid conference with coordinates appears once in the list and at its location on the map. Its preview and detail page show Hybrid, the same date range, and the in-person price even when the stream is free. A conference without coordinates can still appear in the full list.
- A visitor finds the Helsinki Edition for 8–12 March. A search for its separate online dates of 7–9 April omits that Edition from the shared discovery results.
- If only a group rate or a shorter pass is available, the preview omits the price and keeps its usual link to the Edition. The Edition page identifies the individual full-programme price as unknown and shows the available offers with the seller's currency, days covered, tax and purchase conditions when known.
- A public conference with unknown attendance appears in the IT catalog. For a series with both a public in-person edition and an online-only edition, the visitor can open the in-person edition. The list, map, series history, discovery API and sitemap omit the online-only edition. Its current and old detail addresses and its preview ID return 404. A series with only hidden editions also returns 404 and has no sitemap entry.
- An old public conference URL and the same public detail path on another supported host lead to the current IT URL. Each site's discovery API and sitemap contain records from that catalog. A saved festival URL with a music genre still opens its festival results.

## Impact

The change affects the public website, discovery API, search indexing, and host configuration. The [IT taxonomy](../../../docs/proposals/it-event-taxonomy.md) supplies the terms for conference discovery.
