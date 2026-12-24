---
name: review-diff
description: Run an independent pre-PR code review on the current branch diff before pushing or opening a Pull Request.
---

# Review Diff

Audit the current branch diff against `main` before pushing or opening a PR.

## Steps

1. Inspect the full scope of changes against `main`:
   - `git status -sb`
   - `git diff --stat main...HEAD` (and unstaged/staged diff if not yet committed)
2. Delegate a fresh read-only reviewer subagent (such as `research`) with the diff and ask it to check:
   - Correctness, regressions, and edge cases
   - Security and privacy invariants (`extension/manifest.json` permissions strictly `["storage"]`, no external URLs, no `eval`/`innerHTML`, no personal paths or secrets)
   - Size budget (`dist/unpacked/` strictly under `143,360` bytes)
   - Zero em dashes (`\u2014`) in any added or modified line
   - Scope discipline (no unrelated edits, no accidental `manifest.json` version bump)
3. Fix every legitimate finding and re-run affected tests (`node --test tests/*.test.mjs`, `node scripts/package.mjs`, and `python tests/e2e-chromium.py` if extension code changed).
4. Loop until the reviewer reports zero blocking issues.
