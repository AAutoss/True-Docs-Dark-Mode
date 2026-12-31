<div align="center">
  <img src="extension/icons/icon128.png" alt="True Docs Dark Mode icon" width="76" height="76" />
  <h1>True Docs Dark Mode</h1>
  <p><strong>Distortion-free dark mode for Google Docs.</strong><br/>Preserves photos, charts &amp; emojis with instant zero-shift switching, 4 themes, 10 languages, and zero data collection.</p>

  <p>
    <a href="https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie">
      <img src="https://img.shields.io/badge/Chrome%20Web%20Store-Install%20Now-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install from Chrome Web Store" />
    </a>
  </p>

  <p>
    <a href="https://github.com/AAutoss/True-Docs-Dark-Mode/releases/latest">
      <img src="https://img.shields.io/github/v/release/AAutoss/True-Docs-Dark-Mode?label=version&color=8ab4f8" alt="Latest release" />
    </a>
    <a href="https://github.com/AAutoss/True-Docs-Dark-Mode/actions/workflows/ci.yml">
      <img src="https://github.com/AAutoss/True-Docs-Dark-Mode/actions/workflows/ci.yml/badge.svg" alt="CI status" />
    </a>
    <a href="PRIVACY.md">
      <img src="https://img.shields.io/badge/permissions-storage%20only-34a853" alt="Storage-only permission" />
    </a>
    <img src="https://img.shields.io/badge/size-~44%20KB%20ZIP-5f6368" alt="Bundle size ~44 KB ZIP" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-Apache%202.0-blue" alt="Apache 2.0 License" />
    </a>
  </p>

  <p>
    Works on <strong>Chrome</strong> &middot; <strong>Vivaldi</strong> &middot; <strong>Edge</strong> &middot; <strong>Brave</strong> &middot; <strong>Opera</strong> &middot; <strong>Arc</strong>
  </p>
</div>

<br/>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie">
    <img src="docs/store/screenshot-editor-1280x800.png" alt="True Docs Dark Mode Light vs Dark comparison on Google Docs" width="100%" />
  </a>
</p>

> *True Docs Dark Mode is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC.*

---

## Showcase

<table>
  <tr>
    <td width="50%">
      <img src="docs/store/screenshot-formatting-1280x800.png" alt="True-color formatting, highlights, tables, and emojis" width="100%" />
      <p align="center"><sub><strong>True-color formatting</strong>: headings, highlights, tables &amp; emojis</sub></p>
    </td>
    <td width="50%">
      <img src="docs/store/screenshot-popup-1280x800.png" alt="4 dark surface themes and extension popup controls" width="100%" />
      <p align="center"><sub><strong>4 surface themes &amp; popup</strong>: Auto OS sync, Reading Comfort &amp; Language picker</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/store/screenshot-home-1280x800.png" alt="Pure OLED Black theme on Google Docs" width="100%" />
      <p align="center"><sub><strong>Pure OLED Black (#000000)</strong>: Pages, Pageless, Tabs, Rulers &amp; Gemini</sub></p>
    </td>
    <td width="50%">
      <img src="docs/store/promo-marquee-1400x560.png" alt="True Docs Dark Mode overview banner" width="100%" />
      <p align="center"><sub><strong>100% local &amp; offline</strong>: zero tracking, zero external requests</sub></p>
    </td>
  </tr>
</table>

---

## Why True Docs Dark Mode?

Generic dark mode extensions slap a CSS `invert()` filter over Google Docs, turning photos into negatives, distorting charts, and breaking print/PDF output. **True Docs Dark Mode** proxies `CanvasRenderingContext2D` directly and applies WCAG contrast-aware HSL color math only to text, highlights, borders, and UI chrome.

| Capability | True Docs Dark Mode | Typical CSS `invert()` Extensions |
| :--- | :---: | :---: |
| Photos, charts, diagrams &amp; emojis stay true color | **Yes (bit-exact)** | Inverted / washed out |
| Instant toggle with `0px` layout shift | **Yes (`Alt+Shift+D`)** | Flicker / layout jump |
| Print &amp; Save as PDF restore white paper | **Automatic** | Prints dark / broken colors |
| Keep page white + Dim bright images | **Built in** | Rarely supported |
| Permissions requested | **`storage` only** | Broad `<all_urls>` / `tabs` |
| Grammarly &amp; cross-Chromium compatible | **Yes (Proxy-safe)** | Frequently breaks canvas |
| Packaged size | **`~44 KB` ZIP** | `500 KB - 5 MB+` |

---

## Themes, Reading Comfort & Languages

### 4 Synchronized Surface Themes

| Theme | Page | Workspace | Accent | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **Charcoal** *(default)* | `#1e1f22` | `#131417` | `#8ab4f8` | Balanced everyday neutral |
| **Slate** | `#181e27` | `#0f141b` | `#7cb3ff` | Cool blue-gray contrast |
| **Midnight** | `#131418` | `#0a0b0d` | `#8ab4f8` | Deep obsidian low-glare |
| **OLED** | `#000000` | `#000000` | `#8ab4f8` | Pure black OLED displays |

- **Appearance Mode**: **On**, **Auto** (follows OS `prefers-color-scheme` live), or **Off**.
- **Reading Comfort**: **Keep page white** (dark UI chrome with classic white paper) and opt-in **Dim bright images** for late-night reading.
- **10 Languages Built In** (auto-matches browser or switch anytime in the popup):
  `English` &middot; `Español` &middot; `Português (BR)` &middot; `Français` &middot; `Deutsch` &middot; `日本語` &middot; `한국어` &middot; `简体中文` &middot; `繁體中文` &middot; `ไทย`
- **Keyboard Shortcut**: `Alt+Shift+D` (Windows, Linux, and macOS). Click the shortcut badge in the popup to copy `chrome://extensions/shortcuts` and customize it anytime.

---

## Privacy & Security

- **100% Local &amp; Offline**: Zero telemetry, zero analytics, zero external network requests.
- **Least-Privilege Manifest V3**: Requests `permissions: ["storage"]` only (no `host_permissions`, `tabs`, `activeTab`, `scripting`, or `web_accessible_resources`).
- **Strict URL Scope**: Runs exclusively on `https://docs.google.com/document/*` and never reads, indexes, or transmits document content.

Read the full policy in [PRIVACY.md](PRIVACY.md).

---

## Installation

### Chrome Web Store (Recommended)

Install in one click from the **[Chrome Web Store](https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie)** on Chrome, Vivaldi, Edge, Brave, Opera, or Arc.

<details>
<summary><strong>Manual Install (Load Unpacked / GitHub Release)</strong></summary>

1. Download the latest `true-docs-dark-mode-v*.zip` from [GitHub Releases](https://github.com/AAutoss/True-Docs-Dark-Mode/releases) and extract it (or clone this repo and use `extension/`).
2. Open `chrome://extensions` (or `vivaldi://extensions` / `edge://extensions` / `brave://extensions`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the extracted folder (or `extension/`).
5. Open or refresh any Google Doc at `https://docs.google.com/document/`.

</details>

---

## Architecture & Development

<details>
<summary><strong>Extension Architecture (click to expand)</strong></summary>

| Component | Path | Context | Role |
| :--- | :--- | :--- | :--- |
| Manifest | `extension/manifest.json` | MV3 Config | Least-privilege configuration (`storage` only), `default_locale`, strict CSP |
| State Bridge | `extension/content/bridge.js` | `ISOLATED` (`document_start`) | Syncs `chrome.storage.local` preferences to `<html data-gddm-*>` & handles cross-browser shortcuts |
| Color Engine | `extension/content/color-engine.js` | `MAIN` (`document_start`) | CSS color parser, WCAG contrast math, HSL remapping & bounded cache |
| Canvas Engine | `extension/content/canvas-engine.js` | `MAIN` (`document_start`) | Proxy-safe `CanvasRenderingContext2D` interceptor, Shadow DOM theming & synchronous replay |
| UI Theme | `extension/styles/docs-dark.css` | Page Stylesheet | Scoped CSS variables, GM3/Kix chrome styling, inset dark page outline & `@media print` reset |
| Popup UI | `extension/popup/popup.{html,css,js}` | Extension Page | Toggle switch, On/Auto/Off bar, 4 presets, Reading Comfort, Language picker & quick links |
| Locales | `extension/_locales/*/messages.json` | MV3 i18n | 10 localized language bundles |
| Service Worker | `extension/background/service-worker.js` | Background SW | Event-driven defaults, shortcut deduplication & badge sync |

</details>

<details>
<summary><strong>Local Testing & Packaging (Node 20+ & Python 3.10+)</strong></summary>

```sh
# Run unit, canvas-mock, i18n, and security/hygiene audit tests (99 tests)
node --test tests/*.test.mjs

# Validate manifest & assets, copy to dist/unpacked/, and build Chrome Web Store ZIP
node scripts/package.mjs

# Run headless Chromium end-to-end tests
python tests/e2e-chromium.py

# Regenerate optimized PNG icons in extension/icons/
python scripts/generate-icons.py
```

</details>

---

## Contributing & License

Contributions, bug reports, and new language translations are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md), or open an issue on the [Issues page](https://github.com/AAutoss/True-Docs-Dark-Mode/issues).

Licensed under the [Apache License 2.0](LICENSE) (`Apache-2.0`).
