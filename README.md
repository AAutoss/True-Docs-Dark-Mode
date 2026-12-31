# True Docs Dark Mode

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install%20Now-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

> **Now live on the Chrome Web Store!** [Install True Docs Dark Mode in one click](https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie) for Chrome, Vivaldi, Edge, Brave, Opera, and Arc.

A fast, distortion-free dark mode extension (Manifest V3) for Google Docs (`https://docs.google.com/document/*`). Unlike CSS `invert()` extensions that ruin photos, charts, and emojis, **True Docs Dark Mode** adapts canvas text, highlights, borders, and UI chrome using WCAG luminance and hue-preserving color math.

> *True Docs Dark Mode is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC.*

## Screenshots

### Google Docs Editor (Dark Mode)

![Google Docs editor in dark mode](docs/screenshots/docs-editor-dark.png)

### Google Docs Home & Templates

![Google Docs home and templates in dark mode](docs/screenshots/docs-home-dark.png)

### Extension Popup Controls

![True Docs Dark Mode popup controls](docs/screenshots/popup-controls.png)

## Key Features

- **Zero Image, Diagram, or Emoji Inversion**: `drawImage`, `putImageData`, embedded SVGs, color emojis, user avatars, and Google Docs brand icons retain their true original colors.  
- **Intelligent Canvas Color Engine**: Remaps dark ink, colored headings, pastel/bright highlighters, watermarks, table borders, and spelling/grammar squiggles for comfortable reading and high contrast.  
- **4 Synchronized Surface Presets**:  
  - **Charcoal**: `#1e1f22` page / `#131417` workspace / `#8ab4f8` accent  
  - **Slate**: `#181e27` page / `#0f141b` workspace / `#7cb3ff` accent  
  - **Midnight**: `#131418` page / `#0a0b0d` workspace / `#8ab4f8` accent  
  - **OLED**: `#000000` page / `#000000` workspace / `#8ab4f8` accent  
- **Auto System Theme Sync**: Choose **On**, **Auto** (follows OS `prefers-color-scheme`), or **Off** right from the popup.  
- **Reading Comfort Controls**: Toggle **Keep page white** (dark UI with classic white paper) and opt-in **Dim bright images** anytime from the popup.  
- **10 Languages Built In**: Native `chrome.i18n` localization plus an in-popup Language picker (`Auto`, English, Español, Português (BR), Français, Deutsch, 日本語, 한국어, 简体中文, 繁體中文, ไทย).  
- **Complete 2026 Google Docs UI Coverage**: Supports Pages & Pageless views, GM3 toolbars and dialogs, Document Tabs (including Shadow DOM tab elements), sidebars, comments, rulers, smart chips, and menus.  
- **Zero Offscreen Buffers & Zero-Shift Switching**: Proxies `CanvasRenderingContext2D` directly and replays active tile operation logs on toggle or preset change with `0px` layout shift and full compatibility with Vivaldi, Chrome, Edge, Brave, Opera, Arc, and Grammarly.  
- **bfcache & Print/PDF Safe**: Zero `unload`/`beforeunload` listeners or persistent ports; automatically restores original light colors during print or Save as PDF (`beforeprint`/`afterprint` + `@media print`).  
- **Tiny Footprint**: `< 45 KB` packaged ZIP (`< 125 KB` unpacked) with zero external dependencies.

## Privacy & Security

- **100% Local & Offline**: Zero telemetry, zero analytics, zero external network requests.  
- **Least-Privilege Manifest**: Requests `permissions: ["storage"]` only, with no `host_permissions`, `tabs`, `activeTab`, `scripting`, or `web_accessible_resources`.  
- **Strict Scope**: Content scripts run exclusively on `https://docs.google.com/document/*` and never read, index, or transmit document content.

See [PRIVACY.md](PRIVACY.md) for the full privacy policy.

## Installation

### Chrome Web Store (Recommended)

Install directly from the **[Chrome Web Store](https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie)** (works on Chrome, Vivaldi, Edge, Brave, Opera, and Arc).

### Manual Install (Load Unpacked)

1. Clone or download this repository (or extract a release build).  
2. Open `chrome://extensions` in **Chrome**, **Vivaldi**, **Edge**, **Brave**, **Opera**, or **Chromium** (or `vivaldi://extensions` / `edge://extensions` / `brave://extensions`).  
3. Enable **Developer mode** in the top-right corner.  
4. Click **Load unpacked** and select the `extension/` folder (or `dist/unpacked/` after running `node scripts/package.mjs`).  
5. Open or refresh any Google Doc at `https://docs.google.com/document/`.

## Keyboard Shortcut

- **Toggle Dark Mode**: `Alt+Shift+D` (Windows, Linux, and macOS)  
- You can customize this shortcut anytime at `chrome://extensions/shortcuts`.

## Architecture

| Component | Path | Context | Role |
| :---- | :---- | :---- | :---- |
| Manifest | `extension/manifest.json` | MV3 Config | Least-privilege configuration (`storage` only) & strict CSP |
| State Bridge | `extension/content/bridge.js` | `ISOLATED` (`document_start`) | Syncs `chrome.storage.local` preferences to `<html data-gddm-enabled data-gddm-preset>` |
| Color Engine | `extension/content/color-engine.js` | `MAIN` (`document_start`) | CSS color parser, WCAG contrast math, HSL remapping & bounded cache |
| Canvas Engine | `extension/content/canvas-engine.js` | `MAIN` (`document_start`) | Non-invasive `CanvasRenderingContext2D` proxy & replay on toggle/print |
| UI Theme | `extension/styles/docs-dark.css` | Page Stylesheet | Scoped CSS variables, Docs chrome/Shadow DOM styling, `@media print` reset |
| Popup UI | `extension/popup/popup.{html,css,js}` | Extension Page | Toggle switch, On/Auto/Off mode bar, 4 preset cards, Reading Comfort toggles, Language picker, shortcut copy & footer links |
| Service Worker | `extension/background/service-worker.js` | Background SW | Event-driven defaults, shortcut handler, and `OFF` badge sync |

## Development, Testing & Packaging

Requires Node.js (v20+) and Python (3.10+) with zero external package installs:

```sh
# Run unit, canvas-mock, and security/hygiene audit tests
node --test tests/*.test.mjs

# Validate manifest & assets, copy to dist/unpacked/, and build Chrome Web Store ZIP
node scripts/package.mjs

# Run headless Chromium end-to-end tests
python tests/e2e-chromium.py

# Regenerate deterministic PNG icons in extension/icons/
python scripts/generate-icons.py
```

## Contributing & License

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and use the repository's GitHub Issues page to report bugs or feature requests.

Licensed under the [Apache License 2.0](LICENSE) (`Apache-2.0`).