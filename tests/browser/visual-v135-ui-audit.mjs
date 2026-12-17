// UI audit screenshots for the v1.3.5 UI improvement round (dev-only,
// not part of the offline pack). Captures Home / Tools / Saved /
// Settings + representative tool screens at 6 viewport sizes,
// light + dark. Screenshots land in
// tests/browser/screenshots/v135-ui-before/ (gitignored, local evidence).
// Run: node tests/browser/visual-v135-ui-audit.mjs [outDirName]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outName = process.argv[2] || 'v135-ui-before';
const outDir = path.join(root, 'tests', 'browser', 'screenshots', outName);
fs.mkdirSync(outDir, { recursive: true });
const BASE = 'http://127.0.0.1:8771';
const server = spawn('python3', ['-m', 'http.server', '8771', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/index.html'); if (r.ok) return; } catch (e) { /* retry */ }
    await sleep(200);
  }
  throw new Error('dev server did not start');
}

const SIZES = [
  [320, 720], [360, 800], [390, 844], [412, 915], [768, 1024], [1366, 768],
];
const THEMES = ['light', 'dark'];
const NAV = [
  ['home', null],
  ['tools', 'tools'],
  ['saved', 'favs'],
  ['settings', 'settings'],
];
const TOOLS = ['compress', 'scanner', 'delhi-metro', 'resume', 'background-remover', 'img-tools', 'tagbag'];

await waitServer();
const browser = await chromium.launch();
let shots = 0;
const overflowLog = [];

for (const theme of THEMES) {
  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript(t => {
      try { localStorage.setItem('ptb-theme', t); } catch (e) { /* ignore */ }
    }, theme);
    const page = await ctx.newPage();
    const tag = `${w}x${h}-${theme}`;

    for (const [name, nav] of NAV) {
      await page.goto(BASE + '/index.html', { waitUntil: 'load' });
      await sleep(700);
      if (nav) {
        // bottom nav on mobile, sidebar on desktop — click the visible one
        const btns = page.locator(`[data-nav="${nav}"]`);
        const n = await btns.count();
        for (let i = 0; i < n; i++) {
          if (await btns.nth(i).isVisible()) { await btns.nth(i).click(); break; }
        }
        await sleep(600);
      }
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > 0) overflowLog.push(`${name}-${tag}: +${ov}px`);
      await page.screenshot({ path: path.join(outDir, `${name}-${tag}.png`) });
      shots++;
    }

    // Settings with every category expanded (360 + desktop only)
    if (w === 360 || w === 1366) {
      await page.goto(BASE + '/index.html', { waitUntil: 'load' });
      await sleep(700);
      const btns = page.locator('[data-nav="settings"]');
      const n = await btns.count();
      for (let i = 0; i < n; i++) {
        if (await btns.nth(i).isVisible()) { await btns.nth(i).click(); break; }
      }
      await sleep(600);
      await page.evaluate(() => {
        document.querySelectorAll('#settingsView details').forEach(d => { d.open = true; });
      });
      await sleep(400);
      await page.screenshot({ path: path.join(outDir, `settings-all-${tag}.png`), fullPage: true });
      shots++;
    }

    for (const tool of TOOLS) {
      // ?tool= (not #tool=): hash-only navigation does not reload the
      // page, and the deep link is only read at boot.
      await page.goto(BASE + '/index.html?tool=' + tool, { waitUntil: 'load' });
      await sleep(1200);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > 0) overflowLog.push(`${tool}-${tag}: +${ov}px`);
      await page.screenshot({ path: path.join(outDir, `tool-${tool}-${tag}.png`) });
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
