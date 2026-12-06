// Visual spot-check for v1.3.4 Appearance (dev-only, not part of the offline pack).
// Captures Settings → Appearance at 360px, light + dark, plus a Compact
// density shot. Screenshots land in tests/browser/screenshots/v134/
// (local evidence only; the directory is gitignored).
// Run: node tests/browser/visual-v134.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'tests', 'browser', 'screenshots', 'v134');
fs.mkdirSync(outDir, { recursive: true });
const BASE = 'http://127.0.0.1:8768';
const server = spawn('python3', ['-m', 'http.server', '8768', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/index.html'); if (r.ok) return; } catch (e) { /* retry */ }
    await sleep(200);
  }
  throw new Error('dev server did not start');
}

const browser = await chromium.launch();
const page = await browser.newPage();
await waitServer();
await page.setViewportSize({ width: 360, height: 800 });

async function openAppearance() {
  await page.goto(BASE + '/index.html');
  await page.locator('#headerSettingsBtn').click();
  await page.locator('#settingsView details > summary', { hasText: 'Appearance' }).click();
  await sleep(200);
}
function overflow() {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

await openAppearance();
await page.screenshot({ path: path.join(outDir, 'appearance-360-light.png') });
console.log('appearance-360-light.png overflow:', await overflow());

await page.locator('[data-theme-set="dark"]').click();
await sleep(200);
await page.screenshot({ path: path.join(outDir, 'appearance-360-dark.png') });
console.log('appearance-360-dark.png overflow:', await overflow());

await page.locator('[data-density-set="compact"]').click();
await sleep(200);
await page.screenshot({ path: path.join(outDir, 'appearance-360-dark-compact.png') });
console.log('appearance-360-dark-compact.png overflow:', await overflow());

await browser.close();
server.kill();
console.log('done:', fs.readdirSync(outDir).join(', '));
