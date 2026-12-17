// UI screenshots for the v1.3.5 UI round, SECOND increment (dev-only,
// not part of the offline pack). Captures only the screens increment 2
// touches: Home (Quick Access icons), Settings (version-card chevron),
// Scanner empty + with one page (star placement, Create PDF affordance),
// Compress (star header), Resume + Background Remover (type scale).
// Run: node tests/browser/visual-v135-ui2.mjs [outDirName]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outName = process.argv[2] || 'v135-ui2-before';
const outDir = path.join(root, 'tests', 'browser', 'screenshots', outName);
fs.mkdirSync(outDir, { recursive: true });
const BASE = 'http://127.0.0.1:8772';
const server = spawn('python3', ['-m', 'http.server', '8772', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/index.html'); if (r.ok) return; } catch (e) { /* retry */ }
    await sleep(200);
  }
  throw new Error('dev server did not start');
}

// 1x1 white PNG, enough for the scanner to accept a page.
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64');

const PLAN = [
  // [name, sizes]
  ['home', [[360, 800], [412, 915]]],
  ['settings', [[360, 800], [412, 915]]],
  ['settings-all', [[360, 800]]],
  ['tool-scanner', [[320, 720], [360, 800], [412, 915]]],
  ['tool-scanner-1page', [[360, 800], [412, 915]]],
  ['tool-compress', [[320, 720], [360, 800]]],
  ['tool-resume', [[360, 800], [412, 915]]],
  ['tool-background-remover', [[360, 800], [412, 915]]],
  ['tools', [[360, 800]]],
];
const THEMES = ['light', 'dark'];

await waitServer();
const browser = await chromium.launch();
let shots = 0;
const overflowLog = [];

async function navTo(page, nav) {
  const btns = page.locator(`[data-nav="${nav}"]`);
  const n = await btns.count();
  for (let i = 0; i < n; i++) {
    if (await btns.nth(i).isVisible()) { await btns.nth(i).click(); break; }
  }
  await sleep(600);
}

for (const theme of THEMES) {
  const sizeSet = new Map();
  for (const [, sizes] of PLAN) for (const s of sizes) sizeSet.set(s.join('x'), s);
  for (const [w, h] of sizeSet.values()) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript(t => {
      try { localStorage.setItem('ptb-theme', t); } catch (e) { /* ignore */ }
    }, theme);
    const page = await ctx.newPage();
    const tag = `${w}x${h}-${theme}`;

    for (const [name, sizes] of PLAN) {
      if (!sizes.some(([sw, sh]) => sw === w && sh === h)) continue;
      if (name === 'home') {
        await page.goto(BASE + '/index.html', { waitUntil: 'load' });
        await sleep(700);
      } else if (name === 'settings' || name === 'settings-all') {
        await page.goto(BASE + '/index.html', { waitUntil: 'load' });
        await sleep(700);
        await navTo(page, 'settings');
        if (name === 'settings-all') {
          await page.evaluate(() => {
            document.querySelectorAll('#settingsView details').forEach(d => { d.open = true; });
          });
          await sleep(400);
        }
      } else if (name === 'tools') {
        await page.goto(BASE + '/index.html', { waitUntil: 'load' });
        await sleep(700);
        await navTo(page, 'tools');
      } else if (name === 'tool-scanner-1page') {
        await page.goto(BASE + '/index.html?tool=scanner', { waitUntil: 'load' });
        await sleep(1200);
        const input = page.locator('#toolBody input[type=file][accept*="image"]').first();
        await input.setInputFiles({ name: 'page.png', mimeType: 'image/png', buffer: PNG_1PX });
        await page.waitForFunction(
          () => (document.querySelector('[data-pagecount]')?.textContent || '').includes('1 page'),
          null, { timeout: 20000 });
        await sleep(600);
      } else {
        const tool = name.replace('tool-', '');
        await page.goto(BASE + '/index.html?tool=' + tool, { waitUntil: 'load' });
        await sleep(1200);
      }
      const ov = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > 0) overflowLog.push(`${name}-${tag}: +${ov}px`);
      await page.screenshot({
        path: path.join(outDir, `${name}-${tag}.png`),
        fullPage: name === 'settings-all',
      });
      shots++;
    }
    await ctx.close();
    console.log('done', tag);
  }
}

await browser.close();
server.kill();
console.log(`screenshots: ${shots} -> ${outDir}`);
console.log('horizontal overflow:', overflowLog.length ? overflowLog.join(' | ') : 'none');
