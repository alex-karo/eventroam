---
name: implement-spec
description: "Implement the result of /to-spec and /to-tickets in code."
disable-model-invocation: true
---

You have been provided a spec. This spec should have tickets associated with it, describing how to implement the spec.

Read the [local issue tracker guide](../../../docs/agents/issue-tracker.md). Check the owner's approval before you start. Include only approved tickets. Leave tickets with unresolved dependencies open.

Implement the approved scope on one **integration branch**. Check each ticket against its acceptance criteria before you close it.

The tickets are not a list of steps. They are a **task graph** with blocking relationships between them. This means there is always a **frontier** of tickets which are ready to be grabbed.

Delegate all hands-on work, including debugging, to subagents, each started with a fresh context window.

Communication to and from subagents should be sparse. Communicate primarily through **context pointers**: to the spec, tickets, research notes, and previous commits. Don't duplicate information already available via pointers.

**Implementer subagents** should be run in the background where possible for maximum concurrency.

## Steps

1. Read the spec and tickets to understand the task graph.

2. (optional) Use an **exploration subagent** to conduct any exploration required by the tickets - relevant codebase files or external documentation. Ensure the exploration subagent can save files - it should save its markdown notes in a directory outside the repo, accessible by all future subagents. This lets **implementer subagents** focus on implementation rather than exploration.

3. Create the integration branch. If the issue tracker closes work through PRs, or the user asks for one, open a draft PR after the first merge in step 5 (a branch with no commits ahead of main can't open one), marked as closing the spec and tickets.

4. Use a fresh **implementer subagent** for each ticket, each in its own worktree on its own branch. Each implementer subagent:
   - confirms its worktree is based on the integration branch before starting, and resets onto it if not;
   - implements the ticket and checks its acceptance criteria using the [testing guide](../../../docs/testing.md);
   - merges the integration branch tip into its own branch before reporting done

5. Once an **implementer subagent** completes, merge its work to the integration branch with a **merger subagent**.

6. Start dependent tickets when their prerequisites pass their checks on the integration branch. Repeat steps 4–6 for the remaining approved tickets.

7. **Required review.** Run the local [code-review](../code-review/SKILL.md) skill on the combined changes before you close tickets or mark a PR ready. Follow its rules for fixes and decisions. Check the affected acceptance criteria again after fixes.

8. If a draft PR exists, rewrite its body (keeping the closing references), comment the code review's reports on it and mark it ready for review. Close verified tickets in the local tracker and report the integration branch and any open tickets.

9. Clean up all **implementer subagent** worktrees.
