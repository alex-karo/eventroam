---
type: Guide
title: Domain documentation
description: Use shared terms and record architecture decisions.
status: stable
tags: [development]
---

# Domain documentation

Read `GLOSSARY.md` at the repository root if it exists. Use the same terms in discussions, specs, tickets, code, and tests. Use [domain-modeling](../../.agents/skills/domain-modeling/SKILL.md) to record agreed terms. Create the glossary when you have the first definition.

Read the relevant [architecture decisions](../decisions/) before you propose a change. Point out conflicts with an existing decision. Use the code, tests, and current guides to check what the system does today.

Record an architecture decision when the choice is hard to reverse and a reader needs to understand the trade-off. Follow the existing numbering and frontmatter in `docs/decisions/`. Add the record to the [documentation index](../index.md).
