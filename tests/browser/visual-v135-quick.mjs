// Quick targeted shots for iterating on the v1.3.5 UI polish.
// Run: node tests/browser/visual-v135-quick.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'tests', 'browser', 'screenshots', 'v135-ui-quick');
fs.mkdirSync(outDir, { recursive: true });
const BASE = 'http://127.0.0.1:8772';
const server = spawn('python3', ['-m', 'http.server', '8772', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 50; i++) { try { const r = await fetch(BASE + '/index.html'); if (r.ok) break; } catch (e) {} await sleep(200); }
const browser = await chromium.launch();
const shots = [
  ['tagbag-320', 320, 720, 'light', '/index.html?tool=tagbag'],
  ['scanner-320', 320, 720, 'light', '/index.html?tool=scanner'],
  ['compress-360', 360, 800, 'light', '/index.html?tool=compress'],
  ['compress-360-dark', 360, 800, 'dark', '/index.html?tool=compress'],
  ['home-360-dark', 360, 800, 'dark', '/index.html'],
  ['saved-360-dark', 360, 800, 'dark', '/index.html'],
];
for (const [name, w, h, theme, url] of shots) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(t => { try { localStorage.setItem('ptb-theme', t); } catch (e) {} }, theme);
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: 'load' });
  await sleep(1000);
  if (name.startsWith('saved')) {
    const btns = page.locator('[data-nav="favs"]');
    for (let i = 0; i < await btns.count(); i++) if (await btns.nth(i).isVisible()) { await btns.nth(i).click(); break; }
    await sleep(500);
  }
  await page.screenshot({ path: path.join(outDir, name + '.png') });
  console.log(name);
  await ctx.close();
}
await browser.close(); server.kill();
