// Chirag's Toolbox — manifest / hash generator (development-time only).
// Single authoritative source: OFFLINE_FILES / OFFLINE_LIBS / OFFLINE_TOOLS
// declared in index.html. Recomputes SHA-256 for every offline file and
// rewrites OFFLINE_HASHES in index.html and ASSET_HASHES in sw.js, so the
// app manifest and the service worker can never drift apart.
// Usage: node tools/generate-manifest.mjs   (run from github-pages/)
// Uses Node.js built-ins only. Idempotent: a second run changes nothing.
// It is NOT part of the offline pack and is never shipped to devices.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const indexPath = new URL('../index.html', import.meta.url);
const swPath = new URL('../sw.js', import.meta.url);
const index = readFileSync(indexPath, 'utf8');

function list(name) {
  const m = index.match(new RegExp(`const ${name}=\\[([^\\]]+)\\]`));
  if (!m) throw new Error(`list not found: ${name}`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
}
const shell = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'assets/app.css', 'assets/qpdf.wasm', 'assets/qpdf.js'];
const files = [...new Set([...shell, ...list('OFFLINE_LIBS'), ...list('OFFLINE_TOOLS')])];
// v1.3.3: resource packs must only reference files the pack ships —
// a pack file without a SHA-256 entry could never be verified on download.
// The core pack references OFFLINE_FILES (already hashed above); this
// check bites for future optional packs with literal file lists.
const packsBlock = index.match(/const RESOURCE_PACKS=\[([\s\S]*?)\];/);
if (!packsBlock) throw new Error('RESOURCE_PACKS not found in index.html');
for (const f of [...packsBlock[1].matchAll(/"(assets\/[^"]+)"/g)].map(x => x[1])) {
  if (!files.includes(f)) throw new Error(`resource pack file not in offline pack (no SHA-256): ${f}`);
}
const hashes = {};
for (const f of files) {
  if (f === 'index.html') continue; // index cannot hash itself
  hashes[f] = createHash('sha256').update(readFileSync(new URL('../' + f, import.meta.url))).digest('hex');
}
// Same compact style the app already used (no space after the colon),
// so the existing regression suite's hash regex keeps matching.
const hashJson = '{\n' + Object.entries(hashes).map(([k, v]) => `  "${k}":"${v}"`).join(',\n') + '\n}';
const newIndex0 = index.replace(/const OFFLINE_HASHES=\{[\s\S]*?\n\};/, `const OFFLINE_HASHES=${hashJson};`);
// Keep the stylesheet link versioned in step with APP_VERSION (see the
// service-worker shell rules): the page requests assets/app.css?v=<version>
// so it hits the exact pack entry, with the canonical URL as fallback.
// Hardcoding the version here would drift on the next release bump.
const appVersion = index.match(/const APP_VERSION\s*=\s*"([^"]+)"/)?.[1];
if (!appVersion) throw new Error('APP_VERSION not found in index.html');
const newIndex = newIndex0.replace(/href="assets\/app\.css(\?v=[^"]*)?"/, `href="assets/app.css?v=${appVersion}"`);
const indexChanged = newIndex !== index;
writeFileSync(indexPath, newIndex);
const sw = readFileSync(swPath, 'utf8');
const newSw = sw.replace(/const ASSET_HASHES = \{[\s\S]*?\n\};/, `const ASSET_HASHES = ${hashJson};`);
const swChanged = newSw !== sw;
writeFileSync(swPath, newSw);
console.log(`OK: ${Object.keys(hashes).length} hashes, ${files.length} offline files (incl. index.html), index ${indexChanged ? 'updated' : 'unchanged'}, sw ${swChanged ? 'updated' : 'unchanged'}`);
