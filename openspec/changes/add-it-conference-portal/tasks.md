# Tasks

## 1. Host and public reads

- [x] 1.1 Add the IT origin to the website and local test configuration. Check host selection for IT, Festivals, the apex, and an unknown host.
- [x] 1.2 Use the home scope, Edition fields, and vocabulary from the [catalog design](../add-it-conference-catalog/design.md) in the public read models. Check that festival and IT responses contain only their catalog's display fields and terms.
- [x] 1.3 Extend `publicEditionConditions` and use it in the public and discovery queries. Test against a mixed catalog with a hidden Edition, a series with only hidden Editions, and a public Edition with a null attendance mode. Check initial results, API list and preview, history, details, aliases and sitemap. A preview ID on the wrong host returns 404. Keep the existing discovery rules for cancelled and postponed Editions.

## 2. Discovery and detail pages

- [x] 2.1 Connect the IT home page and browser refresh to the shared catalog reads. Put the topic tree and flat technology list in separate panels. Test a parent, a child, a sibling, alias search and multiple choices. Check that a parent and a technology on different Editions of one series give no match. Hide unused choices and check that a saved choice with zero matches can still be cleared. [Filter rules](design.md#discovery-and-detail-pages)
- [x] 2.2 Pass the site to shared discovery and detail components. Check topics and technologies in the IT preview. Use a hybrid conference with a paid individual full-programme pass and a free stream to check its price, attendance label, and range in both views. Check the talk languages and organizer link on the detail page. Check that attendance is displayed without adding a discovery filter. Keep genre recommendations on Festivals.
- [x] 2.3 Reuse the list, country hint for the first fit, saved camera, and Follow map area on IT. Test the March venue dates and April online dates in the [acceptance criteria](proposal.md#acceptance-criteria) once against the shared filtered results. Check an Edition without coordinates in the full list. Run the existing map and festival filter tests.
- [x] 2.4 Show the known individual full-programme price and currency in the preview. Keep detailed ticket terms on the Edition page. Use an Edition whose only offer starts at €949 plus VAT for a two-day pass when buying at least three tickets. Check that the preview omits the price row. Follow its usual Edition link. On the detail page, check the unknown individual price and the offer with “from €949”, the two days, VAT and the group minimum.

## 3. Public addresses

- [x] 3.1 Resolve current and old detail paths against visible records and their home origin. Check permanent redirects from the apex and the other catalog. Check 404 for an online-only edition at its current and old addresses.
- [x] 3.2 Use the home origin in metadata and Event JSON-LD. With an IT Event that lacks descriptions, check the page text, metadata, structured data, and general Eventroam social image. Check each catalog's robots and sitemap, the indexable IT root, and the indexing rules for filter URLs.

## 4. Browser scenarios and launch

- [x] 4.1 Add the two [browser scenarios](design.md#website-tests) with seeded catalog fixtures. Run discovery to detail on desktop and mobile. Run the old URL redirect on desktop. Use the normal token-free setup for both scenarios.
- [ ] 4.2 Deploy the catalog schema, vocabulary, compatible writer and ingestion. Publish an upcoming IT Edition with venue coordinates before enabling public routing. Set the IT origin in Compose and Komodo, point DNS and Caddy to the web service, and allow the IT origin on the production Mapbox token. Update the development and infrastructure guides with the separate local token setting. Verify the origin in the service and map token configuration.
- [ ] 4.3 Open the published IT Edition from its live map marker over HTTPS. Check that the tiles load at its venue and the Edition opens on the IT host.
- [ ] 4.4 Include the IT host in the existing privacy page and analytics choice links. After the launch checks, link the live IT catalog from the project page and README. Check the destination and the IT-local privacy controls.

Compose, the local origin, and the development map token instructions are ready for 4.2. The production settings, first published Edition, and live HTTPS marker check (4.2–4.3) are pending. The privacy links and per-origin analytics choices in 4.4 passed local browser checks. The project page and README links follow the live check.
