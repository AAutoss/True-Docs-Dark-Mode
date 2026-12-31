# Changelog

All notable changes to **True Docs Dark Mode** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0] - 2026-12-31

### Added
- **Multi-Language Support (10 Locales) & Popup Language Picker**: Added native MV3 `chrome.i18n` localization (`_locales/*/messages.json`) for English (`en`), Spanish (`es`), Portuguese (`pt_BR`), French (`fr`), German (`de`), Japanese (`ja`), Korean (`ko`), Simplified Chinese (`zh_CN`), Traditional Chinese (`zh_TW`), and Thai (`th`), plus a frameless in-popup **Language** switcher (`Auto (Browser)` or any supported language, 100% local).
- **Reading Comfort Controls**: Added **Keep page white** (`data-gddm-light-page`) to keep white paper while keeping Google Docs UI dark, and opt-in **Dim bright images** (`data-gddm-dim-images`) for late-night reading.
- **Popup Links, Shortcut Copy & Crisp Icons**: Added click-to-copy `chrome://extensions/shortcuts` on the shortcut badge, footer links (`GitHub`, `Report a bug`, `Rate`), `"homepage_url"` in `manifest.json`, and 4x-supersampled high-contrast toolbar icons.

### Fixed
- **Cross-Chromium & Grammarly Canvas Replay**: Bypassed third-party `Proxy`-wrapped `HTMLCanvasElement.prototype.getContext('2d')` instances (such as Grammarly on Vivaldi, Brave, Edge, and Chrome) during synchronous canvas replay, added closed `ImageBitmap` guards, and added an `execCommand('copy')` clipboard fallback in `popup.js`.
- **Zero-Shift Dark/Light & Keep Page White Toggling**: Removed all box-model and scrollbar-width overrides from `docs-dark.css` and rendered the dark page's 1px outline via an inset `::after` ring (`z-index: 2`), eliminating the 1px page/image/text shift and toolbar nudges when switching modes.

### Performance & Footprint
- **15% Smaller Unpacked Bundle**: Compacted `canvas-engine.js`, `color-engine.js`, and `docs-dark.css` plus palette-optimized PNG icons, keeping the full 10-language extension at `~121 KB` unpacked (`~44 KB` packaged ZIP).
- **Refreshed Chrome Web Store Visual Kit**: Updated `docs/store/` promo tiles and 2x-supersampled `1280x800` screenshots with real pixel-aligned Light/Dark Google Docs UI and the updated popup controls.

## [1.2.0] - 2026-12-26

### Added
- **Auto System Theme Sync**: Added a 3-way **Appearance Mode** (`On` / `Auto` / `Off`) control in the popup and live `prefers-color-scheme` tracking in `bridge.js` (with an `AUTO` toolbar badge in `service-worker.js`) so Google Docs follows your OS light and dark theme automatically.
- **OLED Black Preset**: Added a 4th surface theme preset (**OLED**, `#000000` workspace and page surfaces with `#eef0f4` primary text) alongside Charcoal, Slate, and Midnight.
- **Chrome Web Store Publishing Kit**: Added `docs/CHROME_WEB_STORE.md`, `scripts/generate-store-assets.py`, and metadata-stripped 24-bit RGB store assets (`1280x800` screenshots, `440x280` small promo, `1400x560` marquee promo), and synced `README.md` and `PRIVACY.md`.

## [1.1.1] - 2026-12-25

### Fixed
- **Light Mode Surface Uniformity**: Unified dark backgrounds across the top header, rulers, left sidebar, right companion rail, and document editor in both Pageless and Pages modes, removed idle fills/borders from the Editing switcher, font size input, Last edit / Show all comments titlebar buttons, companion separator, and bottom-right collapse button, and aligned GM3 `surface-container-lowest` with the page surface.
- **Right Sidebar Add-ons Icon**: Made "Get Add-ons" `+` matching case-insensitive so it stays visible in dark mode.
- **Transform & Gemini UI Icons**: Stopped double-inverting 2026 GM3 vector icons (`.materialdesignWizIconSvgsSvgIcon` and `.docs-icon-masked-image`) so the toolbar Transform icon, bottom Gemini sparkle, and Gemini Submit arrow stay crisp and legible, and themed the Gemini `Tab` badge (`.appsElementsBadgeContainer`).

## [1.1.0] - 2026-11-28

### Fixed
- **Canvas Toggle & Replay Fidelity (`canvas-engine.js`)**: Preserved initial transformation matrices (`initialMatrix`) across `clearRect`, supported clipped `clearRect` regions without losing clip paths or transforms, handled direct `Path2D` and `CanvasGradient` fill/stroke operations, tracked `ctx.reset()`, guarded unmatched `restore()` calls against popping the replay guard frame, and switched to synchronous active-tile replay so text and shapes never shift or glitch when toggling modes.
- **Header Occlusion & Double Title Text (`docs-dark.css`)**: Eliminated the opaque 64x64 `#docs-branding-container` overlay wall and double-rendered `.docs-title-input` text (using `color: transparent` when unfocused, opaque header chrome, and transparent inner titlebar containers).
- **Windows ClearType Text Fuzziness (`docs-dark.css`)**: Applied non-identity `filter: opacity(0.99)` and `opacity: 0.99` on `#docs-title-widget` and `#docs-menubar` (without compositing `#docs-chrome`) to trigger crisp grayscale antialiasing on dark UI surfaces.
- **Toolbar & Share Controls (`docs-dark.css`)**: Restored the visible "Editing" mode switcher dropdown triangle (`#docs-toolbar-mode-switcher .goog-toolbar-menu-button-dropdown`), fixed the dark Share dropdown arrow (`#scb-quick-actions-menu-button .goog-flat-menu-button-dropdown`), and brightened the 2026 monochrome Meet outline icon (`.docs-icon-meet-2026-24x24`).
- **Document Tabs Sidebar (`docs-dark.css`)**: Unified sidebar surface backgrounds (`--gddm-bg-workspace` in Pages mode, `--gddm-bg-page` in Pageless mode), removed the oversized `.chapter-item:hover` and `.navigation-item:hover` box highlight, preserved bright GM3 `.chapter-item-icon .docs-icon-img` coloring, and restored the `16px` `::-webkit-scrollbar` gutter width (`0px` horizontal shift).
- **Cross-Browser & Spammable Shortcuts (`bridge.js`, `service-worker.js`, `popup.js`)**: Added capture-phase DOM `keydown` handling in `bridge.js` (including same-origin `iframe.docs-texteventtarget-iframe` and layout-independent `event.code` matching) so `Alt+Shift+D` and custom shortcuts work reliably in Vivaldi, Opera, Chrome, Edge, Brave, and Arc. Added source-aware `120ms` cross-channel deduplication (`command` vs `keydown`) and serialized `toggleQueue` in `service-worker.js` so rapid repeated toggles never drop or race. (Note: in Vivaldi, if canvas text remains cached until scrolled or clicked, interacting with or scrolling the document repaints immediately.)

### Added
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) running unit, security, and packaging checks on pushes and pull requests to `main`.
- Cross-browser shortcut and deduplication test suite (`tests/shortcut-bridge.test.mjs`).
- Release changelog (`CHANGELOG.md`) and cleaned metadata-stripped screenshots in `docs/screenshots/`.

### Performance & Footprint
- **Color & Canvas Engines**: Compacted the 148-color W3C table in `color-engine.js` with lazy initialization, `#` hex fast-path, precomputed 256-entry `SRGB_LUT`, and bounded `MAX_CACHE = 512`; added `WeakMap` tile caching, zero-allocation CTM caching, and single-pass `strokeRect` in `canvas-engine.js`.
- **Stylesheet & Extension Shell**: Used CSS Nesting in `@media print` and dynamic GM3 variable aliasing in `docs-dark.css`; added `lastBadge` IPC short-circuit in `service-worker.js`; replaced strong event references with `WeakSet`, cached the text iframe for O(1) attachment, guarded `visibilitychange` shortcut refreshes (`200ms`), and lazily parsed `SPECIAL_KEYS` in `bridge.js`; compacted `popup.{html,css,js}` and added optimal per-row PNG scanline filtering (`None`/`Sub`/`Up`/`Average`/`Paeth`) in `scripts/generate-icons.py`.
- **Bundle Size**: Reduced unpacked extension footprint from `150,822 B` down to `~111.8 KB` and packaged Chrome Web Store ZIP down to `~39.7 KB`.

## [1.0.0] - 2026-11-27

### Added
- Initial release of **True Docs Dark Mode** (`Charcoal`, `Slate`, and `Midnight` surface presets).
- Non-invasive `CanvasRenderingContext2D` proxy with WCAG 2.1 luminance and HSL-preserving color adaptation (zero photo, chart, or emoji inversion).
- Scoped 2026 GM3 + Kix + Document Tabs dark theme with print/PDF safety (`@media print` + `beforeprint`/`afterprint`).
- Least-privilege MV3 manifest (`permissions: ["storage"]` only), strict CSP, and 100% local zero-collection privacy architecture.
