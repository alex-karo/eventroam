# Design

## TL;DR

Pin the supported Node.js and pnpm releases. Update the application packages in compatible sets and resolve security fixes in the lockfile. Use the existing tests, a test database from the previous runtime, and both container builds to check the update.

## Key decisions

- Update Next.js and its ESLint config together. Keep the React, Tailwind, Playwright, and Vitest package sets aligned.
- Update the Mastra packages together. Keep Hono on the major version that Mastra uses. Keep a DuckDB release that includes the checkpoint recovery fix. Update the version-specific override if necessary.
- Update OpenSpec, jsdom, and PostHog to their compatible new major releases. Keep TypeScript and ESLint on versions supported by the lint plugins unless the current plugins support the new major releases.
- Keep TypeScript 6, ESLint 9, and Hono 4. The TypeScript ESLint parser does not support TypeScript 7. The React, import, and JSX accessibility ESLint plugins do not support ESLint 10. Mastra uses Hono 4.
- Prefer fixes from the package publishers. Use a scoped override for a vulnerable transitive package only if its parent is compatible and the available fixes require it.
- Keep exact direct versions, the release-age check, a frozen lockfile, and the approved build-script list. Update exceptions only for a demonstrated need.
- Use scoped overrides for `skills` (OpenSpec) and `qs` (typed-rest-client) to resolve vulnerable transitive versions.
- Use scoped overrides for css-what 8.1.0, minimatch 11.0.15, and esbuild 0.28.2. These versions are outside the version ranges of their consumers. Check the actual consumer behavior before use. Remove the overrides when the consumers support fixed versions.
- Use the PostHog Capture V1 event options and retain the browser SDK's opt-out time for cross-tab consent. Omit provider error message details from both stderr and stored logs.
- Disable Next.js upgrade reminders to keep dependency changes in the project maintenance workflow.
- Wait for a selected map point and its saved camera to become stable before testing camera preservation. The new browser and map versions can reach the old assertion before the selection pan finishes.
- Include the ingestion process guide in the Stryker test sandbox. The scope test reads an example from this guide.

## Risks and validation

- Check Studio startup, workflow history and retention, MCP, model retries, and private log handling with the new Mastra versions.
- Create storage fixtures with the previous dependencies. Open them with the updated runtime and check existing records and backup verification.
- Check browser analytics consent, server metrics, the source reader, and the public catalog journeys through the existing tests.
- Run the existing OpenSpec integration tests and validate the local schema before using the updated archive command.
- Run the frozen install, application checks, site smoke, browser tests, Docker Compose smoke, and a new dependency audit. Record exceptions that need an upstream fix.

## Verification results

- The final audit reports zero vulnerabilities, down from 21 vulnerabilities (2 critical, 4 high, and 15 moderate) in the previous lockfile. The production audit reports zero vulnerabilities, down from 13 vulnerabilities (1 critical, 4 high, and 8 moderate).
- The application has 1,349 passing tests. The browser suite has 85 passing tests, and the real-map suite has 30 passing tests. Docker Compose smoke checks and the previous runtime storage checks pass.
- The Stryker dry run fails with the missing guide on base revision `d44ec543` and with the updated dependencies before the sandbox configuration fix. After the fix, the dry run for `src/catalog/domain/price.ts` passes all 1,028 tests in its initial Vitest run.
- With the final security overrides, all 1,349 application tests and the Stryker dry run pass. Type checks, migration generation, both application builds, ZIP file selection, and the loader's synchronous and asynchronous transforms pass.
