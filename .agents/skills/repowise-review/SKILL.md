---
name: repowise-review
description: Analyze RepoWise findings in a pull request and improve project architecture and code quality.
---

# RepoWise Review

1. Identify the pull request and read all RepoWise findings, including resolved comments. Read the PR diff, relevant project guides, and related code. Verify each claim against the code and note findings that are incorrect or already fixed.
2. Look for the design decisions and code structure that caused valid findings. Check whether the same cause affects other parts of the project. Group findings that share a cause.
3. Evaluate component boundaries, data ownership, responsibilities, contracts, dependencies, duplicate logic, and unnecessary complexity. Consider changes that prevent a class of problems and preserve existing requirements. Prefer the simplest design that addresses the cause.
4. Apply clear, low-cost improvements that preserve existing requirements. Run focused checks. Discuss costly or uncertain changes with the user before applying them. Consider impact on other components, contracts, regression risk, and validation effort.
5. Report applied changes and check results, then the remaining proposals in priority order. For each proposal, include the related RepoWise findings, source evidence, proposed design change, expected benefit, scope, trade-offs, and the decision needed. Explain when the current design is sufficient.

Focus on lasting architecture and clean code improvements. Include an isolated bug only when it reveals a useful design lesson.
