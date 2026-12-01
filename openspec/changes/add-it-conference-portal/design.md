# Design

## TL;DR

The request host selects the catalog in the existing web application. The same list and map display its public editions. On IT, visitors choose broad or narrow topics in **Topics** and specific technologies in **Tech**. Visitors search by travel dates and can check the price for the full in-person programme. The server applies edition visibility before it sends any data. Each detail page has one address on its Event's home host.

## Contracts

The [catalog design](../add-it-conference-catalog/design.md) owns the Event home scope, Edition fields, vocabulary and publication rules. After the catalog change, portal development can use fixtures while ingestion work proceeds. The portal filters known online-only Editions on public reads. The [taxonomy](../../../docs/proposals/it-event-taxonomy.md) defines the terms.

Proposed IT response for `GET /api/discovery`, alongside the existing [festival response and summary](../../../src/catalog/read/contracts.ts).

```ts
type ItDiscoveryCatalog = {
  topics: Array<{ slug: string; name: string; parentSlug: string | null }>
  technologies: Array<{ slug: string; name: string; aliases?: string[] }>
  summaries: Array<Omit<DiscoverySummary, "genres" | "formats"> & {
    technologies: string[]
  }>
}
```

The two lists contain the IT vocabulary for URL validation. Each summary holds only the canonical slugs assigned to that Edition. The IT Edition detail response includes `languages` for the languages of talks. The preview and detail responses include `attendanceMode` from the Edition. Public responses select display fields explicitly. Private source evidence stays in the catalog.

## Catalog reads and addresses

Extend [host selection](../../../src/site/site.ts) with `PUBLIC_IT_ORIGIN`, defaulting to `http://it.localhost:3000`. Use the selected catalog for the first page response, its browser refresh at `/api/discovery`, the preview at `/api/discovery/[id]`, and the sitemap. A preview ID from another catalog returns 404. The apex continues to serve the project pages.

Extend the existing `publicEditionConditions` with a catalog argument. Use this one condition in both the discovery and public catalog reads. It checks the Event's home scope, both publication states and the Edition's date range. For IT, exclude an Edition when its `attendanceMode` is `online_only`. An Edition with a null mode remains eligible. The first page, map, list, discovery API, preview by ID, series history, detail page and sitemap all use those reads. Generate metadata and Event JSON-LD only for a visible detail record. A series needs at least one visible Edition. Discovery and preview also omit cancelled and postponed Editions. Their public historical detail URLs can still open. [Public catalog reads](../../../src/catalog/read/public-catalog.ts) · [Discovery reads](../../../src/catalog/read/discovery.ts)

Use the stored alias to find the Event or Edition and its owning catalog. For a known detail path on another supported host, check the target in its home catalog before redirecting to its current address. A hidden target returns 404 at both current and old paths. A preview ID is local to the request host. Existing alias identities and globally reserved Event slugs support this lookup. Build canonical and social URLs, eligible Event JSON-LD URLs, and sitemap entries from the home origin. The IT root has its own canonical URL. Filtered results use the existing normalized URL and indexing rules.

Use the existing general Eventroam image for social previews on IT. When descriptive text is missing, use the Event name and its conference context wherever a description is required. Apply this to visible text, page metadata, and Event JSON-LD. The [description fallback](../../../src/site/event-description.ts) uses the Event’s home catalog.

## Discovery and detail pages

On IT, put the topic tree in **Topics** and the flat technology list in **Tech**. Use the shared term picker. Offer terms used by visible IT discovery Editions and include the parents of those topics. Keep a saved selection visible and removable even if it now has zero matches. Each panel has its own search. Search matches term names and, in Tech, aliases. Store canonical choices in repeatable `topic` and `technology` URL parameters on IT. The festival toolbar uses its own Topic and Music panels. Its More panel keeps Format.

Reuse the [filter model](../../../src/features/discovery/model/discovery.ts) for direct links, filter previews and applied results. Use the existing topic matching rule. A parent matches a directly assigned topic or any of its children. A child matches only its own branch. Match any selection within each group. When both groups have selections, the same Edition must match both. Empty groups add no condition.

Use the shared name search, More, month strip, apply and clear actions. Visitors use the map to set the location area. A new IT visit with no saved camera or applied filters uses the detected country for the first fit when it has mapped IT results. Otherwise use the normal results fit. The shared map supplies the area for the **Follow map** list and counts. On a flat map it uses the rectangle between panels and controls. Turning Follow map off, or losing the map, restores all matches, including Editions without coordinates. The preview opens the detail page in a new tab. Returning to the original tab keeps the selection and map view. A hybrid Edition has one location. The date filters and all views use its stored Edition range.

Use conference labels on the IT header, cards, and detail pages. Show the Edition's topics and technologies in the [selected preview](../../../src/features/discovery/components/selected-preview.tsx), where Festivals shows genres. Show the label for the saved attendance mode once in the preview and on the detail page. Omit the label when attendance is unknown. The portal has no attendance filter control or URL parameter. Show known talk languages and organizer links on the edition page. Run the genre-based [similar festivals](../../../src/catalog/read/similar-festivals.ts) query only on Festivals.

In the preview, show the base price for one person to attend the full in-person programme when known. Include the currency for a paid pass. When the base price is unknown, omit the price row. The usual Edition link opens the detail page. There, show the base price and its saved qualification, or indicate that the individual price is unknown when other offers exist. Use the existing ticket section for each offer's price, days covered, tax and purchase conditions. Keep “from” visible for a quoted starting price. [Public ticket fields](../../../src/catalog/read/contracts.ts)

## Website tests

Use the current website test runner with `it.localhost:3137` as its IT host. Seed its temporary catalog with published and draft records for both hosts. Include a topic-only QA conference, a hybrid QA Edition with Kubernetes, a visible Edition with unknown attendance, and an Edition without coordinates. Reserve the old paths of both a visible and a hidden Edition so tests can distinguish hidden records from unknown URLs. Use an explicit date range that includes the fixture conferences. Catalog read and page response tests cover the preview, redirects, aliases, sitemap and metadata. Check that the series history omits online-only Editions, their reserved URLs return 404, and each host serves its own discovery results. Include a series with only hidden Editions. Component and filter tests cover parent and child choices, unused terms in saved URLs, aliases, same-Edition matches, ticket text, and map selection. [Website tests](../../../docs/testing.md) · [Test catalog setup](../../../scripts/run-e2e.mjs)

Add two browser scenarios on these fixtures.

1. On the IT host, choose Testing & QA under Topics and find a conference with just that topic. In Tech, search for `K8s` and apply Kubernetes as well. Only the hybrid QA conference with that technology remains. Open its preview and detail in a new tab. Check the in-person price, travel dates and canonical IT address. Return to the original tab and check the filters and selection. Open the saved filter URL again and check the same result.
2. Visit an old public IT Edition address on the Festivals host. Follow the redirect to its current IT address. Check that the destination shows the expected conference Edition.

Use the normal token-free setup. Run the discovery scenario on desktop and mobile. Run the cross-host redirect scenario once on desktop. Check the March venue dates and the separate April online dates once in the shared discovery filter test. The map uses the filtered results. The existing browser tests cover the shared map camera. Check a real IT marker during launch. [Festival filter tests](../../../e2e/festivals-filters.spec.ts) · [Shared map tests](../../../e2e/real-map.spec.ts)

## Release

Roll out a compatible catalog schema, vocabulary, and writer before the web version that reads the new fields. Deploy compatible [IT ingestion](../add-it-conference-ingestion/proposal.md) and publish one upcoming IT conference with a known venue and coordinates before enabling public routing.

Set the IT origin in Compose and Komodo for the [existing web service](../../../docs/infrastructure.md#public-website-configuration). Configure the production and local Mapbox token origins under the [map token policy](../../../docs/decisions/002-runtime-and-tooling.md). Point DNS and Caddy at the web service. Open the conference marker over HTTPS, check the map tiles, and check robots and the IT sitemap. Serve the shared privacy page and its per-origin analytics choice. Link the new host from the project site after these checks.
