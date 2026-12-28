# Tasks

## 1. Public reads and HTML pages

- [x] 1.1 Add the shared country list and Edition table read. Check that the same Event can have Editions in two countries, that public history stays visible, and that drafts and online-only IT Editions stay out.
- [x] 1.2 Add the index and country tables on each catalog host. Check the region groups, Edition links, date labels, and catalog-specific columns in the site smoke test. Use the built-in Browser to check navigation from catalog search and the table layout on desktop and mobile.
- [x] 1.3 Add canonical metadata and sitemap entries. Check unique titles and descriptions, the sitemap entries for both catalogs, and 404 responses for the apex and for countries without public Editions on the requested host. Extend the withdrawal smoke check to cover removal of the last public Edition in one country.

## 2. Markdown and site guides

- [x] 2.1 Add country Markdown through the existing alternate and rewrite pattern. Extend the format and cache smoke checks to compare direct and negotiated responses for the index and one country on each host. Check the canonical link and page data. Check both Markdown request paths for an invalid country and a country that exists only on the other host.
- [x] 2.2 Link both catalog guides to their country index. Update the public website checks in the infrastructure guide. Run `pnpm run docs:check`.

## 3. Integration checks

- [x] 3.1 Run `pnpm run build`, `pnpm run test:site`, and `pnpm run test:e2e`. Check the completed change against its proposal and run `pnpm run openspec:validate`.
