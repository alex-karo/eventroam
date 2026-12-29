# Eventroam

Eventroam is a worldwide event catalog in English. See the [README](README.md) for the product and deployment status.

## Development workflow

Use Matt Pocock's skills for planned changes. Start with `grill-with-docs`. For large projects with many open questions, use `wayfinder` first. Use `prototype` when a small experiment can answer a design question.

Use `to-spec`, then `to-tickets`. Wait for the owner's approval before you start `implement-spec`. Keep the work within the approved scope. As part of `implement-spec`, run `code-review` on the combined changes before you close tickets.

For small, clear changes with low risk, make the change directly and run focused checks. See the [change workflow](docs/change-workflow.md).

## Agent skills

- Keep specs, tickets, and decision maps in local Markdown under `.scratch/`. Follow the [issue tracker conventions](docs/agents/issue-tracker.md).
- Use the [glossary](GLOSSARY.md) for shared terms and [docs/decisions/](docs/decisions/) for architecture decisions. Follow the [domain documentation guide](docs/agents/domain.md).

## Implementation and checks

- Check existing consumers and production data before you change a contract.
- When you remove functionality, update or remove existing tests as needed. Do not add new tests.
- Use the simplest solution that meets the requirements. Name the case that needs each new abstraction, validation rule, or setting.
- Check the changed behavior through its normal entry point. Include a relevant failure or boundary case when it helps detect a regression.
- Test the contract of the code under test. Avoid assertions about implementation details that can change without breaking that contract.
- Before you call a failure a regression, run the same check on the change and its base revision. Use the same inputs and settings. Report the revisions you checked.

Run `pnpm run test:e2e` before handoff when a change affects either public catalog site. Follow the [browser testing guide](docs/testing.md#browser-checks).

Update [current guides](docs/index.md) when a change affects their steps or rules. Run `pnpm run docs:check` after documentation edits. See the [development guide](docs/development.md) for setup and commands.

## Database validation

Keep business validation and extensible vocabularies in application code. Do not add SQL `CHECK` constraints or business validation triggers. SQLite enforces keys, uniqueness, `NOT NULL`, and immutability for audit history and public URL aliases.

Reuse operation validators. Validate related state in the write transaction. Use applicable shared validation in fixture loaders and normal test helpers. Prefer existing operation guarantees over duplicate storage row schemas. Follow [database rules](docs/project-structure.md#database-operations) for schema changes.
