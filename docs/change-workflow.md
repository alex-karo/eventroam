---
type: Guide
title: Change workflow
description: Plan, implement, and review project changes.
status: stable
tags: [development]
---

# Change workflow

Read the affected code, tests, current guides, and configuration before editing. Inspect the working tree and preserve unrelated changes. Follow the [module boundaries](project-structure.md#boundaries), validate external input at runtime, and review generated migrations.

## Choose a workflow

Make a small, clear change with low risk directly. Examples include a local refactor, a documentation fix, or a bug fix that restores agreed behavior.

Use the planning steps below for a new capability, a material contract change, or a decision that affects several components. Use them if the work puts stored data, security, or privacy at risk. If you find such a risk during a small change, stop and plan the affected work.

## Plan and implement a change

1. Use [grill-with-docs](../.agents/skills/grill-with-docs/SKILL.md) to agree on the problem, scope, and terms. For large projects with many open questions, start with [wayfinder](../.agents/skills/wayfinder/SKILL.md). Use [prototype](../.agents/skills/prototype/SKILL.md) to test a design choice when needed.
2. Use [to-spec](../.agents/skills/to-spec/SKILL.md) to write the agreed behavior and how to check it. Use the [domain terms and decisions](agents/domain.md).
3. Use [to-tickets](../.agents/skills/to-tickets/SKILL.md) to split the spec into tickets. Each ticket must give a result you can check. Record dependencies and acceptance criteria in the [local issue tracker](agents/issue-tracker.md).
4. Wait for the owner to approve implementation. Use [implement-spec](../.agents/skills/implement-spec/SKILL.md) for the approved tickets. Start dependent tickets when their prerequisites pass their checks on the integration branch.
5. Run [code-review](../.agents/skills/code-review/SKILL.md) on the combined changes. This step is required before you close tickets or mark a pull request ready.
6. Check the result against the spec and the ticket criteria. Report the checks and any open issues. Close only the tickets that passed their checks.

## Update documentation

Correct statements that the change makes incorrect. Update a guide when the change affects steps that readers follow. Add information only when it helps a reader perform a specific task or understand a lasting rule or decision. Put the information in the document that owns it. Link to that source when other documents need to refer to it. Leave documentation unchanged when none of these conditions apply.

- Use code, tests, and current guides to check implemented behavior.
- Keep open product choices in [draft proposals](proposals/) or the decision map for the work.
- Put temporary check results in the ticket, pull request, or handoff.

Run `pnpm run docs:check` after documentation edits.

## Review plans and code

Plan review is optional. Use [plan-review](../.agents/skills/plan-review/SKILL.md) when the user asks for an independent review of a plan.

Use [code-review](../.agents/skills/code-review/SKILL.md) for review and fixes or [complex-code-review](../.agents/skills/complex-code-review/SKILL.md) for review only. Use [project-cleanup](../.agents/skills/project-cleanup/SKILL.md) to remove unnecessary code and tests. Use [docs-refactor](../.agents/skills/docs-refactor/SKILL.md) to review or simplify documentation.

## Product reference

Eventmap is a read-only product reference. Do not modify it or copy its implementation wholesale. Follow this project's accepted requirements and dependency choices.
