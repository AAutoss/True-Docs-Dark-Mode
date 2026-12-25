# True Docs Dark Mode - Agent Rules

## Default Delivery Workflow (`full-stop`)
The maintainer prefers a hands-off, merge-gate-driven workflow. Do not ask the user to run `git` commands, create GitHub Issues, open Pull Requests, or check CI manually.

For every code, docs, or workflow change, follow the `full-stop` skill by default:
1. Create a GitHub Issue via `gh` (with appropriate label and `--assignee @me`) unless the user already referenced an open issue number.
2. Pull latest `main` and create a dedicated `<type>/<issue>-<slug>` branch (`fix/`, `feat/`, `perf/`, `docs/`, `chore/`).
3. Implement the change and verify locally:
   - `node --test tests/*.test.mjs`
   - `node scripts/package.mjs`
   - `python tests/e2e-chromium.py` (whenever extension JS, CSS, HTML, or manifest changes)
4. Run the `review-diff` skill (independent read-only diff review) before pushing.
5. Commit with Conventional Commits (`fix:`, `feat:`, `perf:`, `docs:`, `chore:`), push, and run `file-pr` to open a concise, problem-first PR with `Closes #<issue>`.
6. Run `babysit-pr` to watch GitHub Actions CI and any PR review comments, fixing real failures automatically until all checks are green.
7. **Stop right before merging** and present the green PR URL to the user for final approval. Once the user says to merge (or explicitly requests `full-send` upfront), squash-merge with `--delete-branch` and sync local `main`.

## Hard Project Invariants
- **Zero em dashes:** Never use the em dash character (`\u2014`) in code, comments, docs, commit messages, PR descriptions, or responses. Use `-`, `:`, commas, or parentheses instead.
- **Security & privacy:** Keep `extension/manifest.json` `permissions` strictly `["storage"]`. Zero external network calls, zero third-party runtime dependencies, zero `eval`/`innerHTML`, classic IIFE content scripts, and zero personal paths or secrets anywhere in the repo.
- **Size budget:** Keep total unpacked `extension/` size strictly below `140 KB` (`143,360` bytes).
- **Versioning:** Do not bump `extension/manifest.json` `"version"` during normal fix/feat PRs. Only bump version in a dedicated release prep PR.
- **Shell note (Windows PowerShell 5.1):** Do not use `&&` or `||` in PowerShell; chain commands with `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE };`. Run `node` and `python` directly instead of `npm`. For multiline `gh issue create`, `gh pr create`, or `gh pr edit` bodies on Windows, pipe a PowerShell here-string into `--body-file -` instead of inline `--body "..."` so `cmd.exe` wrappers do not truncate at the first newline.
