---
name: file-pr
description: Push the current feature branch and open a concise, problem-first Pull Request via gh CLI linked to its GitHub Issue.
---

# File PR

Open a clean, problem-first Pull Request once local verification and `review-diff` are green.

## Steps

1. Confirm the working tree is clean on a non-`main` branch (`<type>/<issue>-<slug>`) and commits follow Conventional Commits (`fix:`, `feat:`, `perf:`, `docs:`, `chore:`).
2. Scan the diff for accidental secrets, personal paths, or em dashes (`\u2014`).
3. Push the branch in its own `git` command:
   ```powershell
   git push -u origin <branch-name>
   ```
4. Open the PR via `gh pr create` in a separate command. Lead with the **problem being solved**, keep the change summary concise, list how it was verified, and include `Closes #<issue>`:
   ```powershell
   gh pr create -R AAutoss/True-Docs-Dark-Mode --base main --head <branch-name> --title "<conventional title>" --body "## Problem`n...`n`n## Summary`n- ...`n`n## Verification`n- ...`n`nCloses #<issue>"
   ```
5. Report the created PR URL.
