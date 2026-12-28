# Proposal

## Why

Catalog search finds Events by name. A visitor who starts with a country needs a page that lists the Editions in that country and gives their dates and subjects.

## What Changes

- Add a country index and country tables to the Festivals and IT catalog sites.
- Link to these pages from the catalog. Make the pages available to search engines and Markdown readers.

## Requirements

- Each catalog has a `/by-country` index. It groups countries with public Editions by world region.
- Each country page lists the public Editions held in that country for the current catalog. Each row gives the Edition name and link, dates, city when known, and saved classification terms. Festivals shows genres and topics. IT shows topics and technologies.
- Visitors can open the country index from catalog search. Search engines can follow the same links and find the HTML pages in the catalog sitemap. Each page has a distinct title, description, and canonical URL on its catalog host.
- Each index and country page has a direct Markdown URL and serves Markdown through the current `Accept: text/markdown` contract.

## Acceptance criteria

- The search page links to the country index on each catalog host. The index lists countries under region headings. Each country link opens its table, and the table links back to the index.
- Editions of the same Event in different countries appear in their own countries. A published past Edition can appear. Draft records and online-only IT Editions stay out of the tables. After the last public Edition in a country is withdrawn, the country page returns 404 and the index and sitemap remove its link.
- Each table links to the canonical Edition pages and shows the saved dates and names of applicable terms. The city cell can be empty. Tentative dates and dates of postponed or cancelled Editions have a clear label.
- The index and country pages have unique HTML titles and descriptions. The sitemap lists the same canonical URLs as the HTML pages for that host. The apex site has no country index or country pages.
- The Markdown alternate and `Accept: text/markdown` give the same document. Each Markdown document links to its canonical HTML page and includes the links and facts from the HTML page. Both Markdown requests follow the same visibility rules as HTML. Responses follow the existing content type and cache rules.

## Impact

This change affects public catalog navigation, publication reads, metadata, sitemaps, and Markdown on both catalog hosts.
