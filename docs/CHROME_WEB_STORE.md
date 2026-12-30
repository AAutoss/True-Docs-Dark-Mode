# Chrome Web Store Publishing Guide

Everything required to publish or update **True Docs Dark Mode** on the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## 1. Package to Upload

Run `node scripts/package.mjs` (or download the ZIP from the latest [GitHub Release](https://github.com/AAutoss/True-Docs-Dark-Mode/releases)):

- **ZIP file:** `dist/true-docs-dark-mode-v<version>.zip` (~42 KB, zero external dependencies, Manifest V3)

---

## 2. Store Listing Copy

- **Name:** `True Docs Dark Mode` (19 / 45 chars)
- **Summary:** `Distortion-free dark mode for Google Docs. Preserves images, diagrams & emojis with instant switching and zero data collection.` (127 / 132 chars)
- **Category:** `Productivity` (or `Accessibility`)
- **Language:** `English`
- **Store URL:** `https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie`
- **Homepage URL:** `https://github.com/AAutoss/True-Docs-Dark-Mode`
- **Support URL:** `https://github.com/AAutoss/True-Docs-Dark-Mode/issues`

### Detailed Description (Copy-Paste Ready)

```text
Finally, a real dark mode for Google Docs that does not ruin your photos, charts, or emojis.

Most dark mode extensions slap a blunt CSS invert() filter over Google Docs, turning embedded images into photo-negatives and washing out highlighters and headings. True Docs Dark Mode works differently: it intercepts Google Docs' canvas rendering directly and adapts text, highlighters, tables, borders, watermarks, and UI chrome using WCAG luminance and hue-preserving color math.

WHAT MAKES IT DIFFERENT
- Zero Image, Chart, or Emoji Inversion: Embedded photos, drawings, diagrams, color emojis, avatars, and brand icons keep their exact original colors.
- 4 Synchronized Surface Themes:
  * Charcoal: Balanced neutral (#1e1f22 page / #131417 workspace)
  * Slate: Cool blue-gray (#181e27 page / #0f141b workspace)
  * Midnight: Deep obsidian (#131418 page / #0a0b0d workspace)
  * OLED: True pure black (#000000 page / #000000 workspace)
- Smart Appearance Mode (On / Auto / Off): Toggle manually or pick Auto to follow your OS Light and Dark theme automatically.
- Complete 2027 Google Docs UI Support: Pages & Pageless views, toolbars, Document Tabs, rulers, comments, dialogs, menus, right companion sidebar, and Gemini UI controls.
- Instant Switching & Custom Shortcut: Press Alt+Shift+D anytime (customizable at chrome://extensions/shortcuts) to switch instantly with zero page reload.
- Print & Save as PDF Safe: Automatically restores original light colors during printing or PDF export so your exported docs always look right.

100% LOCAL & OPEN SOURCE
- Zero tracking, zero telemetry, zero external network requests.
- Requests only the "storage" permission to remember your theme locally.
- Runs exclusively on https://docs.google.com/document/*.
- Fully open source (Apache 2.0). Inspect the code, star the project, or report bugs on GitHub:
  https://github.com/AAutoss/True-Docs-Dark-Mode

Disclaimer: True Docs Dark Mode is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC.
```

---

## 3. Graphic Assets (`docs/store/`)

All files below are 24-bit RGB PNGs (no alpha channel) with all non-critical metadata chunks stripped. Regenerate anytime with `python scripts/generate-store-assets.py`.

| Dashboard Slot | File | Dimensions |
| :-- | :-- | :-- |
| Store Icon | `extension/icons/icon128.png` | `128x128` |
| Screenshot 1 (Before/After Split) | `docs/store/screenshot-editor-1280x800.png` | `1280x800` |
| Screenshot 2 (Tables, Highlights & Emojis) | `docs/store/screenshot-formatting-1280x800.png` | `1280x800` |
| Screenshot 3 (4 Themes + Popup Controls) | `docs/store/screenshot-popup-1280x800.png` | `1280x800` |
| Screenshot 4 (2027 UI & 100% Local OLED) | `docs/store/screenshot-home-1280x800.png` | `1280x800` |
| Small Promo Tile (Required) | `docs/store/promo-small-440x280.png` | `440x280` |
| Marquee Promo Tile (Optional) | `docs/store/promo-marquee-1400x560.png` | `1400x560` |

---

## 4. Privacy Practices & Permission Justifications

Copy-paste these exact answers into the **Privacy** tab of the Chrome Web Store Developer Dashboard:

- **Privacy Policy URL:**
  `https://github.com/AAutoss/True-Docs-Dark-Mode/blob/main/PRIVACY.md`

- **Single Purpose Description:**
  > Applies a distortion-free dark mode theme to Google Docs (`https://docs.google.com/document/*`) while preserving original colors on embedded images, charts, and emojis.

- **`storage` Permission Justification:**
  > Used strictly with `chrome.storage.local` to persist the user's selected appearance mode (`on`, `auto`, `off`), enabled state, and surface theme preset (`charcoal`, `slate`, `midnight`, `oled`) locally on the device.

- **Host Permission Justification (if prompted for content script match `https://docs.google.com/document/*`):**
  > Content scripts and styles are scoped exclusively to `https://docs.google.com/document/*` so the extension can apply dark mode CSS and adapt Google Docs' 2D canvas text/page colors locally without reading, storing, or transmitting document content.

- **Are you using remote code?**
  > **No, I am not using remote code.** All JavaScript and CSS are bundled statically inside the extension package with a strict Manifest V3 CSP (`script-src 'self'`).

- **Data Usage Disclosures:**
  > Leave **all** data collection checkboxes **unchecked** (zero personal data, browsing history, document content, telemetry, or analytics are collected, sold, or transmitted). Check all three limited-use certification boxes.

---

## 5. Pre-Submission Checklist

1. Bump `"version"` in `extension/manifest.json` and update `CHANGELOG.md` (if releasing a new version).
2. Run `node --test tests/*.test.mjs`, `node scripts/package.mjs`, and `python tests/e2e-chromium.py`.
3. Upload `dist/true-docs-dark-mode-v<version>.zip` under **Package**.
4. Paste listing copy and upload assets from `docs/store/` under **Store listing**.
5. Paste Privacy answers and Privacy Policy URL under **Privacy**.
6. Click **Submit for review**.
