# Proposal

## Why

The public sitemaps list Event and Edition pages. The catalog results use buttons to select an Edition on the map or in a preview. A reader without JavaScript can see the results, but cannot follow a link from each result to its Edition. Agents that fetch a detail page currently receive the full HTML page.

## What Changes

- Add Edition links to the Festivals and IT catalog results. Verify access for search crawlers through the production Cloudflare configuration.
- Publish a short `/llms.txt` guide on each public host. Add Markdown for published Event and Edition pages on both catalogs.
- This change covers detail pages and catalog navigation. Filter landing pages, Markdown search results, a public API, and public MCP tools are outside its scope.

## Requirements

- Readers can open the Edition for each displayed catalog result through an HTML link without JavaScript. Users can still select results on the map and open previews.
- Operators can verify that the production crawler policy permits search access to public detail pages and keeps the existing rules for training crawlers.
- Each public host serves a short English guide at `/llms.txt`. A catalog guide explains how to find pages and how to read Edition dates and status.
- A public Event or Edition URL returns Markdown for a request with `Accept: text/markdown`. Its HTML page declares a direct Markdown URL.
- Markdown uses published catalog facts and links to the canonical HTML page. It identifies tentative dates and distinguishes cancelled, postponed, and past Editions.
- Markdown follows the public detail rules for visibility, aliases, and the canonical host.

## Acceptance criteria

- The initial HTML for each catalog contains Edition links for its results, including results without map coordinates when they appear. Each link opens the correct detail page. The map and list preview journeys still work.
- A production check records the effective crawler policy and training opt-outs on the three public hosts. Cloudflare evidence confirms access to representative public pages for the search crawlers in the check.
- Each public `/llms.txt` returns the guide for that host. Its main links resolve and lead to the relevant catalog, sitemap, or project information.
- A client can fetch the same Markdown from the detail URL with `Accept: text/markdown` or from the declared alternate URL without a special header. Requests for the detail URL without a Markdown preference still return the expected HTML. The responses stay in the correct format when requested in either order through the deployed cache.
- Event Markdown shows its published Edition history. Edition Markdown shows dates, status, and known location and public links. A postponed Edition labels its previous dates. A tentative date does not appear as confirmed.
- Old and wrong-host URLs lead to the current public record in the requested format. An unpublished, withdrawn, or hidden record returns 404 in Markdown, including through an old URL.

## Impact

This change affects public catalog results, detail responses, and the production crawler checks. It adds public read URLs. It requires no database migration.
