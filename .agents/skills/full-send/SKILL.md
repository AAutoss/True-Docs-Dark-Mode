---
name: full-send
description: Opt-in fully autonomous workflow: runs full-stop and automatically squash-merges the PR and syncs local main once all review and CI gates are green.
---

# Full Send

Only use this skill when the user explicitly asks to "full-send" or "auto-merge" a task.

## Steps

1. Execute every step of the `full-stop` skill (Issue -> branch -> build & verify -> `review-diff` -> `file-pr` -> `babysit-pr`).
2. Confirm that:
   - Every local test and packaging check passed
   - Every GitHub Actions CI check on the PR head commit is green
   - There are zero unresolved blocking review comments
3. If any check is red or pending, **do not merge**; fix and re-verify first.
4. Squash-merge the PR and delete the remote branch:
   ```powershell
   gh pr merge <pr-number> -R AAutoss/True-Docs-Dark-Mode --squash --delete-branch
   ```
5. Sync local `main`, prune stale remote refs, and clean up the local feature branch:
   ```powershell
   git fetch --prune; git checkout main; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git pull origin main; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git branch -D <branch-name>
   ```
6. Report the merged PR URL, confirm the linked issue closed, and report the updated `main` commit SHA.
