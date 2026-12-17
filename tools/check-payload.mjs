// Dev-only: enforce the initial-payload budget (audit #1 Issue 4).
// The cold-load payload is the set of files a first visit must download
// before the app is usable: index.html + app.css + sw.js + manifest +
// icons. Each file is counted ONCE — the v1.3.4 service worker fetched
// index.html and app.css a second time at install (cache:'no-store'),
// which made every byte in index.html cost two payload bytes (baseline
// 633,184 B for a 332,835 B file set). The worker now reuses the
// navigation/stylesheet fetches (see sw.js), so the gate also fails if the
// install fetch ever goes back to 'no-store'.
//
// Usage: node tools/check-payload.mjs --dir <app-dir> --budget <bytes>
// Exits non-zero when the estimate exceeds the budget. Static estimate
// only — the browser benchmark (tools/benchmark.mjs) measures the real
// served payload; both must agree within a few KB.
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const argv = process.argv.slice(2);
let dir = null, budget = 550000;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--dir') dir = resolve(argv[++i]);
  else if (argv[i] === '--budget') budget = Number(argv[++i]);
  else throw new Error(`unknown arg: ${argv[i]}`);
}
if (!dir) throw new Error('usage: node tools/check-payload.mjs --dir <app-dir> [--budget <bytes>]');

const FILES = ['index.html', 'assets/app.css', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
let total = 0;
const parts = [];
for (const f of FILES) {
  const bytes = (await stat(join(dir, f))).size;
  parts.push({ file: f, bytes });
  total += bytes;
}
// Regression guard for the v1.3.4 double-fetch: the SW install must not
// force a fresh network fetch of the shell it just navigated to.
const sw = await readFile(join(dir, 'sw.js'), 'utf8');
const installBlock = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
if (/fetch\([^)]*cache:\s*'no-store'/.test(installBlock)) {
  console.error('check-payload: FAIL — sw.js install fetch still uses cache:\'no-store\' (double-fetch of index.html/app.css, audit #1 Issue 4).');
  process.exit(1);
}
console.log('check-payload: ' + parts.map(p => `${p.file} ${p.bytes}`).join(', '));
console.log(`check-payload: initial payload estimate ${total} B (budget ${budget} B)`);
if (total > budget) {
  console.error(`check-payload: FAIL — ${total} B exceeds the ${budget} B budget. Shrink the cold-load set (lazy-load more, split index.html) or raise the budget deliberately with a note in the report.`);
  process.exit(1);
}
console.log('check-payload: OK');
