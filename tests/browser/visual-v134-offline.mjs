// Visual spot-check for v1.3.4 Offline & Storage (dev-only, not part of the offline pack).
// Captures Settings → Offline & Storage at 360px, light + dark, before and
// after a pack download (verify/repair states included). Screenshots land
// in tests/browser/screenshots/v134/ (local evidence only; the directory
// is gitignored).
// Run: node tests/browser/visual-v134-offline.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'tests', 'browser', 'screenshots', 'v134');
fs.mkdirSync(outDir, { recursive: true });
const BASE = 'http://127.0.0.1:8770';
const server = spawn('python3', ['-m', 'http.server', '8770', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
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
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function shot(name) {
  await page.screenshot({ path: path.join(outDir, name) });
  console.log(name, 'overflow:', await overflow());
}
async function openOffline() {
  await page.goto(BASE + '/index.html');
  await page.locator('#headerSettingsBtn').click();
  const summary = page.locator('#settingsView details > summary', { hasText: 'Offline' });
  if (!(await summary.evaluate(el => el.parentElement.open))) await summary.click();
  await sleep(300);
}

// Fresh page: partially downloaded (SW shell files only), breakdown open.
await openOffline();
await page.locator('#storageBreakdownBtn').click();
await sleep(300);
await shot('offline-360-light.png');

await page.evaluate(() => { try { localStorage.setItem('ptb-theme', 'dark'); } catch (e) {} });
await openOffline();
await page.locator('#storageBreakdownBtn').click();
await sleep(300);
await shot('offline-360-dark.png');

// Back to light, download the pack, verify it, then capture the ready state.
await page.evaluate(() => { try { localStorage.setItem('ptb-theme', 'light'); } catch (e) {} });
await openOffline();
await page.locator('#offlineDownloadBtn').click();
await page.locator('#offlineStatus').waitFor({ state: 'visible' });
await page.waitForFunction(() => document.querySelector('#offlineStatus')?.textContent?.includes('Offline Ready'), null, { timeout: 120000 });
await page.locator('#offlineVerifyBtn').click();
await page.waitForFunction(() => document.querySelector('#offlineMsg')?.textContent?.includes('Verified'), null, { timeout: 60000 });
await page.locator('#storageBreakdownBtn').click();
await sleep(300);
await shot('offline-ready-360-light.png');

await browser.close();
server.kill();
console.log('done:', fs.readdirSync(outDir).filter(f => f.startsWith('offline')).join(', '));
