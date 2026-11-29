# Contributing

Thank you for helping improve **True Docs Dark Mode**! This project prioritizes visual fidelity, strict privacy, and minimal runtime overhead.

## Engineering Principles

- **Zero External Dependencies**: All extension, build, and test code uses vanilla JavaScript, CSS, HTML, Node.js built-ins, and Python stdlib only. Do not introduce `npm` runtime dependencies or external CDNs.
- **Classic MV3 Content Scripts**: Content scripts under `extension/content/` must remain classic scripts wrapped in IIFEs with **no** top-level `import` or `export` syntax.
- **Strict CSP & Least Privilege**:
  - `manifest.json` must request `permissions: ["storage"]` only, with no `host_permissions`, `tabs`, `activeTab`, `scripting`, or `web_accessible_resources`.
  - Keep `extension_pages` CSP as `script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none';`.
  - Never use `eval`, `new Function`, `innerHTML`, `outerHTML`, `document.write`, `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `unload`, or `beforeunload`.
- **Size Budget**: Keep the unpacked `extension/` directory under **140 KB**.

## Development Workflow (GitHub Flow)

1. **Open an Issue**: File a bug report or feature request using the repository issue forms before starting major work.
2. **Create a Focused Branch**: Branch off `main` using a descriptive prefix:
   - `fix/<issue>-<slug>`
   - `feat/<issue>-<slug>`
   - `perf/<issue>-<slug>`
   - `docs/<issue>-<slug>`
   - `chore/<issue>-<slug>`
3. **Use Conventional Commits**: Write clear commit messages prefixed with `fix:`, `feat:`, `perf:`, `docs:`, or `chore:`.
4. **Open a Pull Request**: Fill out `.github/PULL_REQUEST_TEMPLATE.md`, link the issue with `Closes #<issue>`, wait for CI (`.github/workflows/ci.yml`) to pass, and merge via **Squash and merge**.

## Release Process

1. Open a dedicated release PR from `main` updating `extension/manifest.json` (`version`) and `CHANGELOG.md` (`## [X.Y.Z] - YYYY-MM-DD`).
2. Merge the release PR into `main` once CI passes.
3. Create and push an annotated tag matching `extension/manifest.json` (`git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`) to trigger `.github/workflows/release.yml`, which validates the tag, runs all tests, packages the ZIP, and publishes the GitHub Release.

## Local Verification

Run the test suite, packager, and Chromium E2E harness from the repository root:

```sh
# 1. Unit, canvas-engine mock, shortcut-bridge, and security/hygiene audit tests
node --test tests/*.test.mjs

# 2. Validate manifest, build dist/unpacked/, and create Chrome Web Store ZIP
node scripts/package.mjs

# 3. Run headless Chromium end-to-end verification (requires Chromium/Chrome + Playwright)
python tests/e2e-chromium.py
```

If you change icon geometry in `scripts/generate-icons.py`, regenerate icons deterministically with:

```sh
python scripts/generate-icons.py
```

## Reporting Issues

When opening an issue about a Google Docs visual glitch or contrast bug, please include:

- Browser name and version (Chrome, Vivaldi, Edge, Brave, Opera, etc.)
- Selected preset (`Charcoal`, `Slate`, or `Midnight`) and mode (`Pages` or `Pageless`)
- A screenshot or minimal reproduction steps (avoid sharing private document content)

## Pull Request Checklist

- [ ] No new external dependencies, network calls, or extra manifest permissions
- [ ] No personal identifiers, local machine paths, or secrets in any file
- [ ] `node --test tests/*.test.mjs` passes cleanly
- [ ] `node scripts/package.mjs` succeeds and produces a clean ZIP
- [ ] Visual changes verified in `tests/visual-harness.html` and/or `python tests/e2e-chromium.py`

## License

Contributions are licensed under the [Apache License 2.0](LICENSE) (`Apache-2.0`).
