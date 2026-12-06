// Visual spot-check for v1.3.4 Stage 6 Metro measured labels (dev-only,
// not part of the offline pack). Captures Metro Journey + Network at
// 360px, light + dark, for Rajender Nagar → Arthala and Kaushambi →
// Civil Lines. Screenshots land in tests/browser/screenshots/v134/
// (local evidence only; the directory is gitignored).
// Run: node tests/browser/visual-v134-metro.mjs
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
await page.goto(BASE + '/index.html');
await page.locator('#searchInput').fill('Delhi Metro');
await page.getByText('Delhi Metro', { exact: false }).filter({ visible: true }).first().click();
await page.locator('#toolBody [data-from-input]').waitFor({ state: 'visible' });
const rootEl = page.locator('#toolBody');
async function pick(sel, query, id) {
  await rootEl.locator(sel).fill(query);
  const btn = rootEl.locator(`[data-id="${id}"]`).first();
  await btn.waitFor({ state: 'visible' });
  await btn.evaluate(el => el.click());
}
async function journey(fromQ, fromId, toQ, toId) {
  await pick('[data-from-input]', fromQ, fromId);
  await pick('[data-to-input]', toQ, toId);
  await rootEl.locator('[data-find]').click();
  await rootEl.locator('[data-results]').waitFor({ state: 'visible' });
  const hidden = await rootEl.locator('[data-mappanel]').evaluate(el => el.hidden);
  if (hidden) await rootEl.locator('[data-mapbtn]').click();
  await rootEl.locator('[data-mapwrap] svg').waitFor({ state: 'visible' });
  await sleep(150);
}
async function shot(name) {
  const wrap = rootEl.locator('[data-mapwrap]');
  await wrap.scrollIntoViewIfNeeded();
  await sleep(100);
  await wrap.screenshot({ path: path.join(outDir, name) });
  console.log(name);
}
async function setTheme(theme) {
  // Light is the default: no data-theme attribute means light.
  const cur = (await page.locator('html').getAttribute('data-theme')) || 'light';
  if (cur !== theme) { await page.locator('[data-theme-toggle]').click(); await sleep(200); }
}

for (const [slug, fromQ, fromId, toQ, toId] of [
  ['rajender-arthala', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar', 'Arthala', 'arthala'],
  ['kaushambi-civillines', 'Kaushambi', 'kaushambi', 'Civil Lines', 'civil-lines'],
]) {
  await journey(fromQ, fromId, toQ, toId);
  await rootEl.locator('[data-mapmode="route"]').click();
  await sleep(150);
  await setTheme('light');
  await shot(`metro-${slug}-journey-360-light.png`);
  await rootEl.locator('[data-mapmode="network"]').click();
  await sleep(400);
  await shot(`metro-${slug}-network-360-light.png`);
  await rootEl.locator('[data-mapmode="route"]').click();
  await sleep(150);
  await setTheme('dark');
  await shot(`metro-${slug}-journey-360-dark.png`);
  await rootEl.locator('[data-mapmode="network"]').click();
  await sleep(400);
  await shot(`metro-${slug}-network-360-dark.png`);
  await setTheme('light');
}

await browser.close();
server.kill();
console.log('done');
