---
name: full-stop
description: Default end-to-end workflow: create Issue, branch, implement, test, review diff, open PR, babysit CI until green, and pause right before merge for user approval.
---

# Full Stop

Run the complete delivery lifecycle automatically and pause right before merging.

## Steps

1. **Reproduce First (for bugs):** Before coding a browser-specific or visual fix, confirm the exact root cause (via DevTools check, screenshot, or failing unit test) rather than guessing workarounds.
2. **Issue:** If no open GitHub Issue exists for the request, create one via `gh issue create -R AAutoss/True-Docs-Dark-Mode` with an appropriate label and `--assignee '@me'`.
3. **Branch:** Sync `main` (`git fetch --prune; git checkout main; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git pull origin main`) and create `<type>/<issue>-<slug>`.
4. **Build & Prove:** Implement the change (with spec-accurate regression tests for bug fixes) and verify locally:
   - `node --test tests/*.test.mjs`
   - `node scripts/package.mjs`
   - `python tests/e2e-chromium.py` (when extension code, styles, popup, or manifest changed)
5. **Review:** Run the `review-diff` skill and resolve any blocking findings until the reviewer signs off.
6. **File PR:** Commit with Conventional Commits and run the `file-pr` skill.
7. **Babysit CI:** Run the `babysit-pr` skill until every GitHub Actions check is green.
8. **Stop at Merge Gate:** Do **not** merge. Report the PR URL, summary of checks passed, and ask the user for final approval to squash-merge. When approved, squash-merge with `--delete-branch`, sync local `main` with `git fetch --prune`, delete the local feature branch, and verify the linked issue closed.
