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
   - **Correctness, regressions, and edge cases**:
     - **Test-mock fidelity:** For bug fixes, verify regression tests would actually fail without the production fix and that test mocks match real Chromium/HTML5 semantics (`chrome.storage.onChanged` omits unchanged keys; `canvas.width`/`height` reassignment resets 2D context state; MV3 service worker wakes cold with `cachedMode === null`).
     - **Canvas 2D & third-party proxies:** Check `save`/`restore`, `reset`, `canvas.width`/`height` resize, `setLineDash` edge cases, and third-party `Proxy`-wrapped `getContext('2d')` (e.g. Grammarly on Vivaldi/Chrome).
     - **Zero layout shift & Pageless parity:** No box-model or scrollbar-width overrides in `docs-dark.css`; preserve live Google Docs Pageless `:has(.kix-pageless-mode, ...)` handling and dark page inset `::after` outline parity.
   - **Security and privacy invariants:** `extension/manifest.json` permissions strictly `["storage"]`, no external URLs, no `eval`/`innerHTML`, no `unload`/`beforeunload` listeners, no personal paths or secrets.
   - **Size budget:** `dist/unpacked/` strictly under `143,360` bytes (140 KB).
   - **Zero em dashes (`\u2014`)** in any added or modified line.
   - **Scope discipline:** No unrelated edits, no accidental `manifest.json` version bump.
3. Fix every legitimate finding and re-run affected tests (`node --test tests/*.test.mjs`, `node scripts/package.mjs`, and `python tests/e2e-chromium.py` if extension code changed).
4. Loop with the reviewer until it reports zero blocking issues.
