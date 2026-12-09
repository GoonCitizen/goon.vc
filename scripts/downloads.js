'use strict';

/**
 * Copy the latest builds into assets/downloads/<product>/ and write each
 * product's index.json (served at /downloads/<product>/index.json):
 *
 *   gooncitizen  installers from ../star-citizen-live (GOONCITIZEN_ROOT)
 *   passport     the Passport browser extension, ZIP and CRX, from
 *                ../fabric-browser-extension/zip (PASSPORT_ROOT;
 *                `npm run package` there writes the ZIP)
 *
 *   npm run build:downloads
 *   npm run build:downloads -- passport
 *   GOONCITIZEN_ROOT=~/star-citizen-live npm run build:downloads -- gooncitizen
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ASSETS = path.resolve(__dirname, '../assets/downloads');

// Newest match per platform wins; `name` renames on copy so URLs carry no spaces.
const PRODUCTS = [{
  id: 'gooncitizen',
  name: 'GoonCitizen',
  root: path.resolve(process.env.GOONCITIZEN_ROOT || path.join(__dirname, '../../star-citizen-live')),
  targets: [
    { platform: 'windows', label: 'Windows', dir: 'dist', match: /^GoonCitizen Setup (.+)\.exe$/, name: (v) => `GoonCitizen-Setup-${v}.exe` },
    { platform: 'macos', label: 'macOS (Apple silicon)', dir: 'dist', match: /^GoonCitizen-(.+)-arm64\.dmg$/, name: (v) => `GoonCitizen-${v}-arm64.dmg` },
    { platform: 'linux', label: 'Linux (.deb)', dir: 'dist', match: /^gooncitizen_(.+)_amd64\.deb$/, name: (v) => `gooncitizen_${v}_amd64.deb` },
    { platform: 'android', label: 'Android (test build)', dir: 'android/app/build/outputs/apk/debug', match: /^app-debug\.apk$/, name: (v) => `GoonCitizen-${v}-debug.apk` }
  ]
}, {
  id: 'passport',
  name: 'Fabric Passport',
  root: path.resolve(process.env.PASSPORT_ROOT || path.join(__dirname, '../../fabric-browser-extension')),
  targets: [
    { platform: 'zip', label: 'Download ZIP', dir: 'zip', match: /^fabric-passport-v(.+)\.zip$/, name: (v) => `fabric-passport-v${v}.zip` },
    { platform: 'crx', label: 'Download CRX', dir: 'zip', match: /^fabric-passport-v(.+)\.crx$/, name: (v) => `fabric-passport-v${v}.crx` }
  ]
}];

function sha256 (file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (d) => hash.update(d)).on('end', () => resolve(hash.digest('hex'))).on('error', reject);
  });
}

function newest (root, target, fallbackVersion) {
  const dir = path.join(root, target.dir);
  if (!fs.existsSync(dir)) return null;
  const hits = fs.readdirSync(dir)
    .map((file) => ({ file, m: target.match.exec(file) }))
    .filter((hit) => hit.m)
    .map((hit) => ({ source: path.join(dir, hit.file), version: hit.m[1] || fallbackVersion, mtime: fs.statSync(path.join(dir, hit.file)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return hits[0] || null;
}

async function build (product) {
  const pkgFile = path.join(product.root, 'package.json');
  if (!fs.existsSync(pkgFile)) {
    console.warn(`[DOWNLOADS] ${product.id}: no checkout at ${product.root}; left as it is`);
    return;
  }
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const outDir = path.join(ASSETS, product.id);
  const publicBase = `/downloads/${product.id}`;
  fs.mkdirSync(outDir, { recursive: true });
  const files = [];
  for (const target of product.targets) {
    const hit = newest(product.root, target, pkg.version);
    if (!hit) {
      console.warn(`[DOWNLOADS] ${product.id}: no ${target.platform} build under ${path.join(product.root, target.dir)}`);
      continue;
    }
    const name = target.name(hit.version);
    const dest = path.join(outDir, name);
    fs.copyFileSync(hit.source, dest);
    fs.chmodSync(dest, 0o644);
    const stat = fs.statSync(dest);
    files.push({
      platform: target.platform,
      label: target.label,
      version: hit.version,
      href: `${publicBase}/${encodeURIComponent(name)}`,
      size: stat.size,
      sha256: await sha256(dest),
      builtAt: new Date(hit.mtime).toISOString()
    });
    console.log(`[DOWNLOADS] ${product.id} ${target.platform}: ${name} (${(stat.size / 1048576).toFixed(1)} MiB)`);
  }
  const keep = new Set(files.map((f) => decodeURIComponent(path.basename(f.href))).concat('index.json'));
  for (const stale of fs.readdirSync(outDir)) {
    if (!keep.has(stale)) fs.rmSync(path.join(outDir, stale), { force: true });
  }
  const manifest = { name: product.name, version: pkg.version, generatedAt: new Date().toISOString(), files };
  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`[DOWNLOADS] ${product.id}: wrote ${files.length} builds to ${path.relative(process.cwd(), outDir)}`);
}

async function main () {
  const only = process.argv.slice(2);
  const unknown = only.filter((id) => !PRODUCTS.some((p) => p.id === id));
  if (unknown.length) throw new Error(`unknown product ${unknown.join(', ')} (have ${PRODUCTS.map((p) => p.id).join(', ')})`);
  for (const product of PRODUCTS) {
    if (only.length && !only.includes(product.id)) continue;
    await build(product);
  }
}

main().catch((error) => {
  console.error('[DOWNLOADS]', error.message);
  process.exit(1);
});
