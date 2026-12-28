# Design

## TL;DR

- Add `/by-country` to the Festivals and IT hosts. The catalog menu on the search page links to the index. The index groups countries that have public Editions.
- Match each table row to the saved country of one Edition. Use the same publication rules as the Edition page. Link each row to that Edition and show only terms for its catalog.
- Use one page read for HTML and Markdown. Add links to the canonical HTML pages to each catalog sitemap. Apply the current Markdown rewrite, alternate link, and cache rules to the new pages.

## Contracts

Proposed public paths on each catalog host extend the [current URL paths](../../../../src/site/site.ts).

```http
GET /by-country
GET /by-country/{country}
GET /markdown/by-country
GET /markdown/by-country/{country}

GET /by-country/{country}
Accept: text/markdown
```

Use a lower-case ISO 3166-1 alpha-2 code for `{country}`, such as `pt` for Portugal. This keeps links stable if the English name changes. The same `Accept` header works on the index. A country without public Editions on the current catalog host returns 404. Invalid country codes, the apex, and unknown hosts also return 404 for these paths. The index can show an empty state while a catalog has no countries.

## Key decisions

### Country and Edition reads

Use read-only catalog queries with [the public Edition conditions](../../../../src/catalog/read/public-catalog.ts). These conditions select Editions with published Events, public dates and the current home scope. They also exclude online-only IT Editions. Use these conditions for the distinct country codes and the table rows. The country index and sitemap use the same country list. Use the saved Edition country code to select rows, including Editions with no city or coordinates.

Discovery applies a date window and excludes cancelled and postponed Editions. The country table covers the same Editions as the public detail pages. Show one row per Edition, ordered by start date with the most recent first. Use the Edition display name when present. Otherwise, show the Event name and Edition year. Show tentative and previous dates with the same meaning as on the detail page. Label cancelled Editions. Use the Edition path for navigation so a visitor can check the dates of the selected Edition.

Use the existing public row read with a country filter. Read the rows and their term names in a short transaction. Share the term lookup and catalog scope check with the Edition detail read. The table uses the fields and terms it needs without loading official links or preparing ticket data. Topics appear on both sites. Festivals adds genres. IT adds technologies. Both output formats use these column choices, the stored city, and the same Edition links.

### Region groups and navigation

Use a small local map from country code to world region, based on the [UN M49 regions](https://unstats.un.org/unsd/methodology/m49/overview/). The catalog stores country codes. The existing [country name formatter](../../../../src/components/catalog/format.ts) supplies English display names. Use the existing [assigned-code check](../../../../src/catalog/domain/country-codes.ts) for country routes. Include Antarctica as a separate group and keep other assigned codes that M49 lacks visible under Other regions. Omit empty region groups and order country links by English name in each group. Use plain country names without flags.

Add a **Browse by country** link to the shared catalog menu, which visitors can open from discovery and its search results. The index links to the country tables, and each table links back to the index. Use a semantic HTML table and keep horizontal overflow inside the table area on narrow screens.

### Metadata and Markdown

Use the configured origin for the current host and the [site metadata builder](../../../../src/site/server/metadata.ts). The index title and description name the catalog. Each country title and description also name the country. The alternate points to the direct Markdown URL. The sitemap contains only the canonical HTML URLs.

Extend the [Next.js rewrites and headers](../../../../next.config.ts) for the index and country paths. Match the same explicit `Accept: text/markdown` as Event and Edition details. Both Markdown entry points use the same handler. Resolve the host and country before rendering either format. Keep `Vary: Accept` and `Cache-Control: private, no-store` on negotiated URLs. Preserve Next.js variation headers on HTML.

Build the Markdown index from the region lists and the country document from the table rows. Include an absolute link to the canonical HTML page, and use absolute URLs for links to countries and Editions. Reuse Markdown escaping for catalog text and escape table delimiters in cells. Link each catalog's `/llms.txt` to its index and update the public website checks to cover both representations.
