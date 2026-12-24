---
name: babysit-pr
description: Monitor an open Pull Request through GitHub Actions CI checks and review comments, fixing real failures until every check is green.
---

# Babysit PR

Watch an open Pull Request until all required CI checks pass and review comments are resolved.

## Steps

1. Check current PR status and checks:
   ```powershell
   gh pr checks <pr-number> -R AAutoss/True-Docs-Dark-Mode
   ```
2. If checks are still running, wait for the workflow run to finish using `gh run watch` (or check `gh run list --branch <branch-name>`).
3. If any check fails:
   - Inspect only the failing logs:
     ```powershell
     gh run view <run-id> -R AAutoss/True-Docs-Dark-Mode --log-failed
     ```
   - Reproduce and fix the root cause locally, re-run tests, commit the fix, and push to the same branch.
   - Return to step 1 and repeat until every check is green.
4. Check for both inline diff comments and top-level PR reviews/comments:
   ```powershell
   gh api repos/AAutoss/True-Docs-Dark-Mode/pulls/<pr-number>/comments --jq '.[] | {path, line, user: .user.login, body}'
   gh pr view <pr-number> -R AAutoss/True-Docs-Dark-Mode --json reviews,comments
   ```
   - Fix legitimate findings and push; for clear false positives, explain briefly in a reply.
5. Exit once all checks are `pass` and there are no unresolved blocking findings.
