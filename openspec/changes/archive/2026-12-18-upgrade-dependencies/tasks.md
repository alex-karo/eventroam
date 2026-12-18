# Tasks

## 1. Runtime and dependencies

- [x] 1.1 Align the Node.js and pnpm pins in local setup, CI, Docker, and the guides. Verify the pinned versions and image digest.
- [x] 1.2 Update compatible direct and transitive dependencies, including major releases. Verify a frozen install and review the audit and peer dependencies.
- [x] 1.3 Adapt application and tooling integrations to the new versions. Run the application and script tests, coverage, type, lint, dependency, format, documentation, and OpenSpec checks. Build the architecture docs and check the mutation runner if its dependencies change.

## 2. Integration

- [x] 2.1 Open data created by the previous Mastra runtime and verify saved records and backup checks.
- [x] 2.2 Build the public sites and run the HTTP and browser checks. Run the real-map check if provider access is available.
- [x] 2.3 Run the Docker Compose smoke check for both images, including backup and restore. Open the production Studio workflow and Observability pages with the built-in Browser.
