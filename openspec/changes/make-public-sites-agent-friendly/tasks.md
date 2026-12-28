# Tasks

## 1. Discovery links and crawler access

- [x] 1.1 Add Edition links to the shared catalog results. Check the initial HTML on both hosts in the site smoke test. Extend the existing desktop and mobile journeys to check link navigation and the separate selection action.
- [ ] 1.2 Check the live crawler rules on all three public hosts and look for verified search crawler requests in Cloudflare. Add the repeatable checks to the infrastructure guide. Record confirmed access, any blocks or challenges, and any missing evidence.

## 2. Markdown detail pages

- [x] 2.1 Serve Event and Edition Markdown at the direct URLs from the shared public detail lookup. In the site smoke test, check representative facts and links, date labels, a hidden record, and redirects for aliases and wrong hosts.
- [x] 2.2 Publish the Markdown alternate links and add the explicit `Accept: text/markdown` rewrite. Compare the direct and negotiated Markdown in the site smoke test. Check the HTML and Markdown response headers and that one negotiated alias request redirects to the direct Markdown URL.

## 3. Site guides

- [x] 3.1 Add the three host-specific `/llms.txt` guides. Check their media type, host-specific content, and entry links in the site smoke test. Document the guide URLs and Markdown requests in the public-host section of the infrastructure guide.

## 4. Integration checks

- [x] 4.1 Run `pnpm run build`, `pnpm run test:site`, and `pnpm run test:e2e` using the browser testing guide. Run `pnpm run docs:check` for the guide edits and `pnpm run openspec:validate -- make-public-sites-agent-friendly` for the change.
- [ ] 4.2 After deployment, fetch the live guides and follow representative result and alternate links on both catalogs. Request HTML and Markdown in both orders through Cloudflare. Verify that each request receives the correct format. Record the production check separately from local results.
