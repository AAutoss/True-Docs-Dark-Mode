# Privacy Policy: True Docs Dark Mode

**Last Updated:** 2026-12-26

**True Docs Dark Mode** operates 100% locally and offline inside your browser. Protecting user privacy is a core architectural requirement of this extension.

## 1. Zero Data Collection

We do **not** collect, transmit, store, sell, or share any personal data, usage analytics, telemetry, crash reports, browsing history, or Google Docs document content.

- **No analytics or tracking**: No third-party SDKs, cookies, fingerprinting, or behavioral tracking.
- **No external network requests**: All scripts, stylesheets, icons, and popup assets are bundled inside the extension package. The extension makes zero outbound HTTP, WebSocket, or beacon requests.
- **No document content access**: Visual transformations operate solely on rendering colors and CSS presentation layers. The extension never reads, parses, stores, or exfiltrates document text, comments, collaborator details, or account information.

## 2. Local Storage Usage

The extension uses Chrome's local extension storage (`chrome.storage.local`) solely on your device to remember your preferences:

| Key | Type | Default | Purpose |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | Remembers whether dark mode is currently active |
| `mode` | `"on" \| "auto" \| "off"` | `"on"` | Remembers manual On/Off or Auto OS theme sync |
| `preset` | `"charcoal" \| "slate" \| "midnight" \| "oled"` | `"charcoal"` | Remembers your selected surface theme preset |

These preferences never leave your browser.

## 3. Permissions & Site Scope

The extension follows a strict least-privilege security model:

- **Permissions**: `storage` only. It does **not** request `tabs`, `activeTab`, `scripting`, `cookies`, `webRequest`, or broad `host_permissions`.
- **Site Scope**: Content scripts activate exclusively on `https://docs.google.com/document/*`.

## 4. Chrome Web Store Limited Use & Third-Party Sharing

Because the extension collects no user data whatsoever, no user data is used, transferred, or sold to third parties. All behavior complies fully with the Chrome Web Store User Data Policy, including Limited Use requirements.

## 5. Contact

If you have questions or concerns regarding this privacy policy or the extension's security model, please open an issue on the project's GitHub Issues page.
