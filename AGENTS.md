# True Docs Dark Mode - Agent Rules

## Default Delivery Workflow (`full-stop`)
The maintainer prefers a hands-off, merge-gate-driven workflow. Do not ask the user to run `git` commands, create GitHub Issues, open Pull Requests, or check CI manually.

For every code, docs, or workflow change, follow the `full-stop` skill by default:
1. **Reproduce before coding:** For browser-specific or visual bugs (e.g., Vivaldi, Chrome, Grammarly, layout shifts), confirm the exact failure condition first (via a quick DevTools one-liner, screenshot, or failing unit test) instead of guessing workarounds.
2. **Issue:** Create a GitHub Issue via `gh` (with appropriate label and `--assignee '@me'`) unless the user already referenced an open issue number.
3. **Branch:** Pull latest `main` (`git fetch --prune`) and create a dedicated `<type>/<issue>-<slug>` branch (`fix/`, `feat/`, `perf/`, `docs/`, `chore/`).
4. **Implement & prove locally:**
   - Every bug fix must include a regression test whose mocks match real Chromium/HTML5 semantics (verify the test fails without the fix and passes with it).
   - `node --test tests/*.test.mjs`
   - `node scripts/package.mjs`
   - `python tests/e2e-chromium.py` (whenever extension JS, CSS, HTML, or manifest changes)
5. **Independent review:** Run the `review-diff` skill (fresh read-only diff review) before pushing and resolve all blocking findings.
6. **File PR & babysit CI:** Commit with Conventional Commits (`fix:`, `feat:`, `perf:`, `docs:`, `chore:`), push, run `file-pr` with `Closes #<issue>`, and run `babysit-pr` until every check is green.
7. **Merge gate & cleanup:** **Stop right before merging** and present the green PR URL to the user for final approval. Once the user says to merge (or explicitly requests `full-send` upfront), squash-merge with `--delete-branch`, sync local `main` with `git fetch --prune`, delete the local feature branch, and confirm the linked issue auto-closed.

## Release Procedure
- Do not bump `extension/manifest.json` `"version"` during normal fix/feat PRs. Only bump version in a dedicated release prep PR (`chore: prepare vX.Y.Z release`) alongside `CHANGELOG.md` and refreshed store assets if needed.
- After merging the release prep PR to `main`, create and push the `vX.Y.Z` git tag so `.github/workflows/release.yml` validates, tests, packages, and publishes the GitHub Release automatically (avoid racing a manual `gh release create` against the tag workflow).

## Hard Project Invariants
- **Zero em dashes:** Never use the em dash character (`\u2014`) in code, comments, docs, commit messages, PR descriptions, or responses. Use `-`, `:`, commas, or parentheses instead.
- **Security & privacy:** Keep `extension/manifest.json` `permissions` strictly `["storage"]`. Zero external network calls, zero third-party runtime dependencies, zero `eval`/`innerHTML`, zero bfcache-breaking `unload`/`beforeunload` listeners, classic IIFE content scripts, and zero personal paths or secrets anywhere in the repo.
- **Size budget:** Keep total unpacked `extension/` size strictly below `140 KB` (`143,360` bytes), including LF line endings enforced by `.gitattributes`.
- **Shell note (Windows PowerShell 5.1):** Do not use `&&` or `||` in PowerShell; chain commands with `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE };`. Run `node` and `python` directly instead of `npm`. Keep `git` and `gh` in separate commands, quote `'@me'` in `gh`, and pipe multiline `gh` bodies via PowerShell here-string into `--body-file -` instead of inline `--body "..."` so `cmd.exe` wrappers never truncate at the first newline.
