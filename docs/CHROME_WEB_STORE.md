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
- **Homepage URL:** `https://github.com/AAutoss/True-Docs-Dark-Mode`
- **Support URL:** `https://github.com/AAutoss/True-Docs-Dark-Mode/issues`

### Detailed Description (Copy-Paste Ready)

```text
True Docs Dark Mode brings a clean, distortion-free dark theme to Google Docs without inverting photos, charts, diagrams, or emojis.

Unlike CSS filter("invert") extensions that turn images into photo-negatives and wash out colors, True Docs Dark Mode intercepts Google Docs' canvas rendering directly and adapts text, highlighters, borders, watermarks, and UI surfaces using WCAG luminance and hue-preserving color math.

Key Features
- Zero Image, Diagram, or Emoji Inversion: Embedded photos, drawings, charts, color emojis, avatars, and brand icons keep their exact original colors.
- 4 Synchronized Surface Themes:
  * Charcoal: Balanced neutral (#1e1f22 page / #131417 workspace)
  * Slate: Cool blue-gray (#181e27 page / #0f141b workspace)
  * Midnight: Deep obsidian (#131418 page / #0a0b0d workspace)
  * OLED: Pure black (#000000 page / #000000 workspace)
- Appearance Mode (On / Auto / Off): Switch manually or choose Auto to follow your operating system's Light and Dark mode automatically.
- Full 2026 Google Docs UI Support: Covers Pages and Pageless views, toolbars, Document Tabs, rulers, comments, dialogs, menus, right companion sidebar, and Gemini UI controls.
- Instant Switching & Keyboard Shortcut: Toggle anytime with Alt+Shift+D (customizable at chrome://extensions/shortcuts) without reloading your document.
- Print & Save as PDF Safe: Automatically restores original light document colors when printing or exporting to PDF.
- Lightweight & 100% Private: Under 45 KB packaged, zero external dependencies, zero analytics, and zero network requests.

Privacy
True Docs Dark Mode runs 100% locally in your browser. It requests only the "storage" permission to remember your theme preference and runs exclusively on https://docs.google.com/document/*.

Disclaimer: True Docs Dark Mode is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC.
```

---

## 3. Graphic Assets (`docs/store/`)

All files below are 24-bit RGB PNGs (no alpha channel) with all non-critical metadata chunks stripped. Regenerate anytime with `python scripts/generate-store-assets.py`.

| Dashboard Slot | File | Dimensions |
| :-- | :-- | :-- |
| Store Icon | `extension/icons/icon128.png` | `128x128` |
| Screenshot 1 (Editor) | `docs/store/screenshot-editor-1280x800.png` | `1280x800` |
| Screenshot 2 (Controls & Themes) | `docs/store/screenshot-popup-1280x800.png` | `1280x800` |
| Screenshot 3 (Docs Home) | `docs/store/screenshot-home-1280x800.png` | `1280x800` |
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
