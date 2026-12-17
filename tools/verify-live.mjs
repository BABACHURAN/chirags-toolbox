// Dev-only: post-deployment verification for Chirag's Toolbox.
// Fetches the LIVE GitHub Pages site and checks that the deployed copy is
// one coherent version: HTTP 200 + APP_VERSION marker in index.html,
// matching VERSION/CACHE in sw.js, manifest present, and every offline-pack
// file reachable (200). Run after every Pages deployment and after any
// rollback, before telling Chirag the release is live.
//
// Usage: node tools/verify-live.mjs [--url https://babachuran.github.io/chirags-toolbox/] [--expect 1.3.5]
// Exits non-zero on any failure. No production dependencies (Node 22 fetch).
const BASE = (process.argv.find((a, i, arr) => a === '--url') ? process.argv[process.argv.indexOf('--url') + 1] : null)
  || 'https://babachuran.github.io/chirags-toolbox/';
const EXPECT = (process.argv.find((a, i, arr) => a === '--expect') ? process.argv[process.argv.indexOf('--expect') + 1] : null);
const base = BASE.endsWith('/') ? BASE : BASE + '/';

let fail = 0;
async function get(path) {
  const url = base + path;
  try {
    const res = await fetch(url, { redirect: 'follow' });
    const text = res.status === 200 ? await res.text() : '';
    return { url, status: res.status, text, bytes: Buffer.byteLength(text) };
  } catch (e) {
    return { url, status: 0, text: '', bytes: 0, error: e.message };
  }
}
function ok(cond, msg) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg);
  if (!cond) fail++;
}

const index = await get('index.html');
ok(index.status === 200, `index.html HTTP ${index.status}`);
const ver = index.text.match(/APP_VERSION\s*=\s*"([^"]+)"/)?.[1] || null;
ok(!!ver, `APP_VERSION marker readable (${ver || 'missing'})`);
if (EXPECT) ok(ver === EXPECT, `deployed version is ${EXPECT} (got ${ver})`);
const sw = await get('sw.js');
ok(sw.status === 200, `sw.js HTTP ${sw.status}`);
const swVer = sw.text.match(/const VERSION\s*=\s*'([^']+)'/)?.[1] || null;
ok(swVer === ver, `sw.js VERSION (${swVer}) matches APP_VERSION (${ver})`);
const manifest = await get('manifest.webmanifest');
ok(manifest.status === 200, `manifest.webmanifest HTTP ${manifest.status}`);
try {
  const m = JSON.parse(manifest.text);
  ok(m.name === "Chirag's Toolbox", 'manifest name');
} catch { ok(false, 'manifest parses as JSON'); }
// Offline-pack file list, parsed from the DEPLOYED index.html (same
// regexes tools/generate-manifest.mjs uses), so a drifted pack is caught.
const libs = [...(index.text.match(/OFFLINE_LIBS=\[([^\]]+)\]/)?.[1] || '').matchAll(/"([^"]+)"/g)].map(x => x[1]);
const tools = [...(index.text.match(/OFFLINE_TOOLS=\[([^\]]+)\]/)?.[1] || '').matchAll(/"([^"]+)"/g)].map(x => x[1]);
const shell = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'assets/app.css', 'assets/qpdf.wasm', 'assets/qpdf.js'];
const all = [...new Set([...shell, ...libs, ...tools])];
console.log(`checking ${all.length} offline-pack files…`);
for (const f of all) {
  const r = await get(f);
  ok(r.status === 200, `${f} HTTP ${r.status}`);
}
console.log(fail ? `verify-live: FAIL (${fail} check(s) failed) — do not announce the release as live.` : 'verify-live: OK — deployed copy is one coherent version.');
process.exit(fail ? 1 : 0);
