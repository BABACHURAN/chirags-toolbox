// Visual spot-check for v1.3.4 Stage 5 Settings (dev-only, not part of
// the offline pack). Captures Settings → Tool Preferences, Privacy &
// Data (backup/restore), Help & Diagnostics (diagnostics output) and
// About at 360px, light + dark. Screenshots land in
// tests/browser/screenshots/v134/ (local evidence only; the directory
// is gitignored).
// Run: node tests/browser/visual-v134-settings.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'tests', 'browser', 'screenshots', 'v134');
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

const browser = await chromium.launch();
const page = await browser.newPage();
await waitServer();
await page.setViewportSize({ width: 360, height: 800 });
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function shot(name) {
  await page.screenshot({ path: path.join(outDir, name) });
  console.log(name, 'overflow:', await overflow());
}
async function openSection(name) {
  await page.goto(BASE + '/index.html');
  await page.locator('#headerSettingsBtn').click();
  const summary = page.locator('#settingsView details > summary', { hasText: name });
  if (!(await summary.evaluate(el => el.parentElement.open))) await summary.click();
  await sleep(300);
}

// Tool Preferences with non-default values set, so the controls show state.
await openSection('Tool Preferences');
await page.locator('[data-def-scanq-set="ultra"]').click();
await page.locator('[data-def-pdfmode]').selectOption('small');
await page.locator('[data-def-imgfmt]').selectOption('webp');
await page.locator('[data-def-imgq]').fill('90');
await page.keyboard.press('Tab');
await sleep(200);
await page.locator('[data-def-scanq-set="ultra"]').scrollIntoViewIfNeeded();
await sleep(200);
await shot('settings-toolprefs-360-light.png');

// Privacy & Data: backup/restore rows.
await openSection('Privacy & Data');
await page.locator('#backupExportBtn').scrollIntoViewIfNeeded();
await sleep(200);
await shot('settings-backup-360-light.png');

// Help & Diagnostics: run diagnostics, then capture the output.
await openSection('Help & Diagnostics');
await page.locator('#diagnosticsBtn').click();
await page.locator('#diagnosticsBox .setrow').first().waitFor({ timeout: 15000 });
await sleep(800);
await shot('settings-diagnostics-360-light.png');

// About open, with What's New expanded.
await openSection('About');
await page.locator('#settingsView details > summary', { hasText: 'new in 1.3.4' }).click();
await sleep(200);
await shot('settings-about-360-light.png');

// Dark theme: same four screens.
await page.evaluate(() => { try { localStorage.setItem('ptb-theme', 'dark'); } catch (e) {} });
await openSection('Tool Preferences');
await page.locator('[data-def-scanq-set="ultra"]').scrollIntoViewIfNeeded();
await sleep(200);
await shot('settings-toolprefs-360-dark.png');
await openSection('Help & Diagnostics');
await page.locator('#diagnosticsBtn').click();
await page.locator('#diagnosticsBox .setrow').first().waitFor({ timeout: 15000 });
await sleep(800);
await shot('settings-diagnostics-360-dark.png');
await openSection('About');
await page.locator('#settingsView details > summary', { hasText: 'new in 1.3.4' }).click();
await sleep(200);
await shot('settings-about-360-dark.png');

await browser.close();
server.kill();
console.log('done:', fs.readdirSync(outDir).filter(f => f.startsWith('settings-')).join(', '));
