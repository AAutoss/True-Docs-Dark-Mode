import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const extDir = path.join(rootDir, 'extension');

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

/**
 * Strips // and /* *\/ comments outside string literals for accurate code scanning.
 */
function stripJsComments(code) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\') {
        out += next ?? '';
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function readPngDimensions(buf) {
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.length >= 24, 'PNG file too short');
  assert.ok(buf.subarray(0, 8).equals(PNG_SIG), 'Invalid PNG magic header');
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', 'Missing PNG IHDR chunk');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('security-audit: manifest.json & Assets', () => {
  const manifestPath = path.join(extDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  it('enforces least-privilege MV3 manifest permissions, strict matching, and CWS metadata limits', () => {
    const resolveMsg = (val, msgs) => {
      const m = typeof val === 'string' && val.match(/^__MSG_([A-Za-z0-9_]+)__$/);
      return m ? msgs?.[m[1]]?.message : val;
    };
    const defaultLocale = manifest.default_locale;
    assert.equal(defaultLocale, 'en', 'default_locale must be "en"');
    const enMsgs = JSON.parse(
      fs.readFileSync(path.join(extDir, '_locales', defaultLocale, 'messages.json'), 'utf8')
    );
    const resolvedName = resolveMsg(manifest.name, enMsgs);
    const resolvedShortName = resolveMsg(manifest.short_name, enMsgs);
    const resolvedDesc = resolveMsg(manifest.description, enMsgs);

    assert.equal(manifest.manifest_version, 3);
    assert.ok(typeof resolvedName === 'string' && resolvedName.length > 0 && resolvedName.length <= 45, 'CWS name must be <= 45 chars');
    assert.ok(typeof resolvedShortName === 'string' && resolvedShortName.length > 0 && resolvedShortName.length <= 12, 'CWS short_name must be <= 12 chars');
    assert.ok(typeof resolvedDesc === 'string' && resolvedDesc.length > 0 && resolvedDesc.length <= 132, 'CWS description must be <= 132 chars');
    assert.match(manifest.version || '', /^\d+\.\d+\.\d+$/, 'version must be valid X.Y.Z semver');
    assert.deepEqual(manifest.permissions, ['storage']);
    assert.equal(manifest.host_permissions, undefined);
    assert.equal(manifest.optional_permissions, undefined);
    assert.equal(manifest.optional_host_permissions, undefined);
    assert.equal(manifest.web_accessible_resources, undefined);

    const csp = manifest.content_security_policy?.extension_pages || '';
    assert.match(csp, /script-src\s+'self'/);
    assert.match(csp, /object-src\s+'none'/);
    assert.doesNotMatch(csp, /unsafe-eval|unsafe-inline/);

    assert.ok(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length >= 2);
    for (const cs of manifest.content_scripts) {
      assert.deepEqual(cs.matches, ['https://docs.google.com/document/*']);
    }
  });

  it('has all referenced files and valid PNG icons matching declared sizes', () => {
    const referenced = new Set();
    if (manifest.background?.service_worker) referenced.add(manifest.background.service_worker);
    if (manifest.action?.default_popup) referenced.add(manifest.action.default_popup);
    for (const [size, rel] of Object.entries(manifest.icons || {})) {
      referenced.add(rel);
      const dims = readPngDimensions(fs.readFileSync(path.join(extDir, rel)));
      assert.equal(dims.width, Number(size), `${rel} width mismatch`);
      assert.equal(dims.height, Number(size), `${rel} height mismatch`);
    }
    for (const [size, rel] of Object.entries(manifest.action?.default_icon || {})) {
      referenced.add(rel);
      const dims = readPngDimensions(fs.readFileSync(path.join(extDir, rel)));
      assert.equal(dims.width, Number(size), `action icon ${rel} width mismatch`);
      assert.equal(dims.height, Number(size), `action icon ${rel} height mismatch`);
    }
    for (const cs of manifest.content_scripts || []) {
      for (const rel of [...(cs.js || []), ...(cs.css || [])]) {
        referenced.add(rel);
      }
    }
    for (const rel of referenced) {
      assert.ok(fs.existsSync(path.join(extDir, rel)), `Missing manifest file: ${rel}`);
    }
  });

  it('ships complete, CWS-compliant _locales bundles for all supported languages', () => {
    const expectedLocales = ['de', 'en', 'es', 'fr', 'ja', 'ko', 'pt_BR', 'th', 'zh_CN', 'zh_TW'];
    const localesDir = path.join(extDir, '_locales');
    const actualLocales = fs
      .readdirSync(localesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    assert.deepEqual(actualLocales, expectedLocales, 'Unexpected _locales directory set');

    const enMsgs = JSON.parse(fs.readFileSync(path.join(localesDir, 'en', 'messages.json'), 'utf8'));
    const enKeys = Object.keys(enMsgs).sort();

    // Collect every i18n key referenced in manifest.json, popup.html, and popup.js
    const manifestRaw = fs.readFileSync(manifestPath, 'utf8');
    const popupHtml = fs.readFileSync(path.join(extDir, 'popup/popup.html'), 'utf8');
    const popupJs = fs.readFileSync(path.join(extDir, 'popup/popup.js'), 'utf8');
    const referencedKeys = new Set();
    for (const m of manifestRaw.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) referencedKeys.add(m[1]);
    for (const m of popupHtml.matchAll(/data-i18n(?:-(?:aria|title))?="([A-Za-z0-9_]+)"/g)) referencedKeys.add(m[1]);
    for (const m of popupJs.matchAll(/\bt\('([A-Za-z0-9_]+)'/g)) referencedKeys.add(m[1]);
    for (const key of referencedKeys) {
      assert.ok(enMsgs[key]?.message, `Default locale "en" missing referenced key: ${key}`);
    }

    for (const locale of expectedLocales) {
      const msgs = JSON.parse(fs.readFileSync(path.join(localesDir, locale, 'messages.json'), 'utf8'));
      assert.deepEqual(Object.keys(msgs).sort(), enKeys, `Locale ${locale} key mismatch vs en`);
      for (const [k, entry] of Object.entries(msgs)) {
        assert.ok(typeof entry?.message === 'string' && entry.message.trim().length > 0, `${locale}.${k} must be non-empty string`);
        assert.ok(!entry.message.includes('\u2014'), `${locale}.${k} must not contain em dash`);
      }
      assert.ok(msgs.extName.message.length <= 45, `${locale}.extName exceeds 45 chars`);
      assert.ok(msgs.extShortName.message.length <= 12, `${locale}.extShortName exceeds 12 chars`);
      assert.ok(msgs.extDesc.message.length <= 132, `${locale}.extDesc exceeds 132 chars`);
    }
  });
});

describe('security-audit: Static Code & Bundle Audit', () => {
  const allFiles = walkFiles(extDir);

  it('keeps total uncompressed extension size under 140 KB (143,360 bytes)', () => {
    const totalBytes = allFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
    assert.ok(
      totalBytes < 140 * 1024,
      `Extension size ${totalBytes} bytes exceeds 140 KB budget (143,360 bytes)`
    );
  });

  it('contains zero dangerous APIs, network calls, bfcache-breaking listeners, or external URLs', () => {
    const forbiddenCodePatterns = [
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      /\.innerHTML\b/,
      /\.outerHTML\b/,
      /\bdocument\.write\b/,
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bWebSocket\b/,
      /\bsendBeacon\b/,
      /\bchrome\.tabs\b/,
      /\bchrome\.scripting\b/,
      /\bchrome\.cookies\b/,
      /\bchrome\.webRequest\b/,
      /['"](?:before)?unload['"]/,
      /\bon(?:before)?unload\b/,
      /http:\/\//i,
    ];

    for (const file of allFiles) {
      const ext = path.extname(file).toLowerCase();
      const rel = path.relative(extDir, file).replace(/\\/g, '/');
      if (!['.js', '.mjs', '.html', '.css', '.json'].includes(ext)) continue;

      const raw = fs.readFileSync(file, 'utf8');
      const scanned = ext === '.js' || ext === '.mjs' ? stripJsComments(raw) : raw;

      for (const rx of forbiddenCodePatterns) {
        if (rel === 'popup/popup.js' && rx.source === '\\bfetch\\s*\\(') {
          const fetchMatches = Array.from(scanned.matchAll(/\bfetch\s*\(/g));
          for (const m of fetchMatches) {
            const slice = scanned.slice(m.index, m.index + 80);
            assert.match(
              slice,
              /^fetch\((?:chrome\.runtime|rt)\.getURL\('_locales\/'\+[a-zA-Z0-9_]+\+'\/messages\.json'\)\)/,
              `popup/popup.js fetch() may only load local _locales/<lang>/messages.json, got: ${slice}`
            );
          }
          continue;
        }
        assert.doesNotMatch(scanned, rx, `${rel} matched forbidden pattern ${rx}`);
      }

      // Check https:// external URLs (allow only strict static allowlist in manifest.json and popup.html)
      const allowedManifestUrls = new Set([
        'https://docs.google.com/document/*',
        'https://github.com/AAutoss/True-Docs-Dark-Mode',
      ]);
      const allowedPopupLinks = new Set([
        'https://github.com/AAutoss/True-Docs-Dark-Mode',
        'https://github.com/AAutoss/True-Docs-Dark-Mode/issues/new',
        'https://chromewebstore.google.com/detail/true-docs-dark-mode/oadphjpbcdkdembpmmcifaadncpimfie/reviews',
      ]);
      const httpsMatches = scanned.match(/https:\/\/[^\s"'`)]+/gi) || [];
      for (const url of httpsMatches) {
        const ok =
          (rel === 'manifest.json' && allowedManifestUrls.has(url)) ||
          (rel === 'popup/popup.html' && allowedPopupLinks.has(url));
        assert.ok(ok, `${rel} contains unexpected external URL: ${url}`);
      }

      if (ext === '.html') {
        assert.doesNotMatch(raw, /<script(?![^>]*\bsrc=)[^>]*>/i, `${rel} contains inline <script>`);
        assert.doesNotMatch(raw, /\son[a-z]+\s*=/i, `${rel} contains inline event handler attribute`);
      }

      if (rel.startsWith('content/') && ext === '.js') {
        assert.doesNotMatch(
          scanned,
          /^\s*(?:export|import)\s+/m,
          `${rel} must be a classic MV3 script without ES import/export syntax`
        );
      }
    }
  });

  it('includes required 2026 GM3 CSS selectors and system tokens in docs-dark.css', () => {
    const css = fs.readFileSync(path.join(extDir, 'styles/docs-dark.css'), 'utf8');
    const requiredTokens = [
      '--gm3-sys-color-surface',
      '.docs-icon-img-container.docs-icon-img',
      '#docs-toolbar-mode-switcher',
      'body.docs-body-pageless',
      '#kix-current-user-cursor-caret',
      '.docs-ruler-face-inner',
      '.docs-tiled-sidebar',
      '.appsKixClientUiWizHeaderFooterSurfaceHeaderFooterSurface',
      '.docos-replyview-suggest',
      '.goog-dimension-picker',
    ];
    for (const token of requiredTokens) {
      assert.ok(css.includes(token), `docs-dark.css missing required GM3 selector/token: ${token}`);
    }
  });

  it('keeps docs-dark.css free of layout-shifting box-model and scrollbar-width overrides', () => {
    const css = fs
      .readFileSync(path.join(extDir, 'styles/docs-dark.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(
      css,
      /(?:^|[{;\s])border(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?(?:-(?:width|style))?\s*:/im,
      'docs-dark.css must not override border shorthands, widths, or styles (use border-color or box-shadow to avoid toggle layout shift)'
    );
    assert.doesNotMatch(
      css,
      /(?:^|[{;\s])(?:(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?|box-sizing)\s*:/im,
      'docs-dark.css must not override padding, margin, or box-sizing on toggle'
    );
    assert.doesNotMatch(
      css,
      /::-webkit-scrollbar(?![-\w])[^{]*\{(?:[^}]*[;\s])?(?:(?:min|max)-)?(?:width|height)\s*:/im,
      'docs-dark.css must not override webkit scrollbar width/height on toggle'
    );
    assert.doesNotMatch(
      css,
      /(?:^|[{;\s])scrollbar-width\s*:/im,
      'docs-dark.css must not override scrollbar-width on toggle'
    );
  });
});

describe('security-audit: Repository Hygiene & Open-Source Release Files', () => {
  it('has required open-source documentation, Apache-2.0 LICENSE, and CI workflow', () => {
    const requiredRootFiles = [
      '.gitignore',
      'LICENSE',
      'CONTRIBUTING.md',
      'README.md',
      'PRIVACY.md',
      '.github/workflows/ci.yml',
    ];
    for (const rel of requiredRootFiles) {
      const full = path.join(rootDir, rel);
      assert.ok(fs.existsSync(full), `Missing release file: ${rel}`);
      const content = fs.readFileSync(full, 'utf8').trim();
      assert.ok(content.length > 0, `Empty release file: ${rel}`);
      if (rel === 'LICENSE') {
        assert.ok(content.includes('Apache License'), 'LICENSE must contain Apache License');
        assert.ok(
          content.includes('Version 2.0, January 2004'),
          'LICENSE must contain Version 2.0, January 2004'
        );
      }
    }
  });

  it('has metadata-stripped PNG screenshots in docs/screenshots/ and removed Pictures/', () => {
    assert.equal(fs.existsSync(path.join(rootDir, 'Pictures')), false, 'Temporary Pictures/ directory must be removed');
    const shotsDir = path.join(rootDir, 'docs', 'screenshots');
    assert.ok(fs.existsSync(shotsDir), 'Missing docs/screenshots/ directory');

    const expectedShots = ['docs-editor-dark.png', 'docs-home-dark.png', 'popup-controls.png'];
    for (const name of expectedShots) {
      assert.ok(fs.existsSync(path.join(shotsDir, name)), `Missing screenshot: docs/screenshots/${name}`);
    }

    const CRITICAL_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);
    const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const entry of fs.readdirSync(shotsDir)) {
      if (!entry.toLowerCase().endsWith('.png')) continue;
      const buf = fs.readFileSync(path.join(shotsDir, entry));
      assert.ok(buf.subarray(0, 8).equals(PNG_SIG), `${entry}: invalid PNG magic header`);
      let offset = 8;
      let sawIend = false;
      while (offset + 12 <= buf.length) {
        const len = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
        assert.ok(
          CRITICAL_CHUNKS.has(type),
          `docs/screenshots/${entry} contains non-critical/metadata PNG chunk "${type}"`
        );
        offset += 12 + len;
        if (type === 'IEND') {
          sawIend = true;
          break;
        }
      }
      assert.ok(sawIend && offset === buf.length, `docs/screenshots/${entry}: truncated or trailing bytes after IEND`);
    }
  });

  it('contains zero personal local paths, console.log/debug in extension, or secret patterns', () => {
    const personalPathPatterns = [
      new RegExp('C:\\\\' + 'Users\\\\', 'i'),
      new RegExp('[A-Za-z]:\\\\' + 'Projects\\\\', 'i'),
      new RegExp('/Users/' + '[a-z]', 'i'),
      new RegExp('\\.gem' + 'ini', 'i'),
      new RegExp('anti' + 'gravity', 'i'),
    ];
    const secretPatterns = [
      new RegExp('AKIA' + '[0-9A-Z]{16}'),
      new RegExp('ghp_' + '[A-Za-z0-9]{36}'),
      new RegExp('BEGIN ' + 'PRIVATE KEY'),
      new RegExp('sk-' + '[A-Za-z0-9]{20,}'),
    ];
    const textExts = new Set(['.js', '.mjs', '.py', '.html', '.css', '.json', '.md', '.txt', '']);

    function walkRepo(dir) {
      const results = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'dist' || entry.name === '.git' || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...walkRepo(full));
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (textExts.has(ext) || entry.name === 'LICENSE' || entry.name === '.gitignore') {
            results.push(full);
          }
        }
      }
      return results;
    }

    for (const file of walkRepo(rootDir)) {
      const rel = path.relative(rootDir, file).replace(/\\/g, '/');
      const content = fs.readFileSync(file, 'utf8');

      for (const rx of [...personalPathPatterns, ...secretPatterns]) {
        assert.doesNotMatch(content, rx, `${rel} matched forbidden hygiene/secret pattern ${rx}`);
      }

      if (rel.startsWith('extension/') && (rel.endsWith('.js') || rel.endsWith('.mjs'))) {
        const codeOnly = stripJsComments(content);
        assert.doesNotMatch(codeOnly, /\bconsole\.(?:log|debug)\s*\(/, `${rel} contains console.log/debug`);
      }
    }
  });
});
