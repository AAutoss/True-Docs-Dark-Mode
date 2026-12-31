#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT_DIR, 'extension');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const UNPACKED_DIR = path.join(DIST_DIR, 'unpacked');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IGNORED_NAMES = new Set(['thumbs.db', 'desktop.ini']);

function isAllowedExtensionEntry(srcPath) {
  const rel = path.relative(EXT_DIR, srcPath);
  if (!rel) {
    return true;
  }
  const parts = rel.split(path.sep);
  for (const part of parts) {
    if (part.startsWith('.')) {
      return false;
    }
    if (IGNORED_NAMES.has(part.toLowerCase())) {
      return false;
    }
  }
  if (path.basename(srcPath).toLowerCase().endsWith('.md')) {
    return false;
  }
  return true;
}

function collectManifestFiles(manifest) {
  const refs = new Set();

  if (manifest.default_locale) {
    refs.add(`_locales/${manifest.default_locale}/messages.json`);
  }
  if (manifest.background?.service_worker) {
    refs.add(manifest.background.service_worker);
  }
  if (manifest.action?.default_popup) {
    refs.add(manifest.action.default_popup);
  }
  if (manifest.action?.default_icon) {
    for (const iconPath of Object.values(manifest.action.default_icon)) {
      refs.add(iconPath);
    }
  }
  if (manifest.icons) {
    for (const iconPath of Object.values(manifest.icons)) {
      refs.add(iconPath);
    }
  }
  if (Array.isArray(manifest.content_scripts)) {
    for (const entry of manifest.content_scripts) {
      for (const jsPath of entry.js ?? []) {
        refs.add(jsPath);
      }
      for (const cssPath of entry.css ?? []) {
        refs.add(cssPath);
      }
    }
  }

  return Array.from(refs).sort();
}

function getAllFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getAllFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function main() {
  const manifestPath = path.join(EXT_DIR, 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), `Missing manifest: ${manifestPath}`);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.manifest_version, 3, 'manifest_version must be 3');
  assert.ok(typeof manifest.version === 'string' && manifest.version.length > 0, 'manifest.version is required');
  assert.deepEqual(manifest.permissions, ['storage'], 'permissions must strictly equal ["storage"]');

  const referencedFiles = collectManifestFiles(manifest);
  for (const relPath of referencedFiles) {
    const absPath = path.join(EXT_DIR, relPath);
    assert.ok(fs.existsSync(absPath), `Missing manifest-referenced file: ${relPath}`);
    const stat = fs.statSync(absPath);
    assert.ok(stat.size > 0, `Empty manifest-referenced file: ${relPath}`);

    if (relPath.endsWith('.png')) {
      const header = fs.readFileSync(absPath).subarray(0, 8);
      assert.ok(header.equals(PNG_MAGIC), `Invalid PNG signature: ${relPath}`);
    }
  }

  fs.rmSync(UNPACKED_DIR, { recursive: true, force: true });
  fs.mkdirSync(UNPACKED_DIR, { recursive: true });
  fs.cpSync(EXT_DIR, UNPACKED_DIR, {
    recursive: true,
    filter: (src) => isAllowedExtensionEntry(src),
  });

  const allUnpackedFiles = getAllFiles(UNPACKED_DIR);
  const totalBytes = allUnpackedFiles.reduce((sum, file) => sum + fs.statSync(file).size, 0);

  const zipName = `true-docs-dark-mode-v${manifest.version}.zip`;
  const zipPath = path.join(DIST_DIR, zipName);
  fs.rmSync(zipPath, { force: true });

  const pyZipScript = [
    'import pathlib, sys, zipfile',
    'src = pathlib.Path(sys.argv[1])',
    'dst = pathlib.Path(sys.argv[2])',
    'ignored = {"thumbs.db", "desktop.ini"}',
    'def is_clean(rel_posix):',
    '    parts = rel_posix.split("/")',
    '    if any(part.startswith(".") for part in parts):',
    '        return False',
    '    if any(part.lower() in ignored for part in parts):',
    '        return False',
    '    if rel_posix.lower().endswith(".md"):',
    '        return False',
    '    return True',
    'with zipfile.ZipFile(dst, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:',
    '    for p in sorted(src.rglob("*")):',
    '        if p.is_file():',
    '            rel = p.relative_to(src).as_posix()',
    '            if is_clean(rel):',
    '                zf.write(p, rel)',
    'with zipfile.ZipFile(dst, "r") as zf:',
    '    bad = zf.testzip()',
    '    assert bad is None, f"Corrupt zip entry: {bad}"',
    '    names = zf.namelist()',
    '    assert "manifest.json" in names, "manifest.json missing at ZIP root"',
    '    for name in names:',
    '        assert "\\\\" not in name, f"Backslash in zip entry: {name}"',
    '        assert not name.startswith("."), f"Dotfile at zip root: {name}"',
    '        assert not name.lower().endswith(".md"), f"Markdown file in zip: {name}"',
    '        assert ".git" not in name and ".DS_Store" not in name and "Thumbs.db" not in name, f"Forbidden junk in zip: {name}"',
    '        assert not any(part.startswith(".") for part in name.split("/")), f"Hidden segment in zip: {name}"',
    '    print(f"ZIP entries ({len(names)}): " + ", ".join(names))',
  ].join('\n');

  execFileSync('python', ['-c', pyZipScript, UNPACKED_DIR, zipPath], { stdio: 'inherit' });

  const zipBytes = fs.statSync(zipPath).size;
  console.log(`Validated ${referencedFiles.length} manifest references.`);
  console.log(`Unpacked: ${UNPACKED_DIR} (${allUnpackedFiles.length} files, ${totalBytes} bytes)`);
  console.log(`Packaged: ${zipPath} (${zipBytes} bytes)`);
}

main();
