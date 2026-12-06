// Visual evidence for v1.3.1 (dev-only, not part of the offline pack).
// Captures Background Remover + Resume Builder at 6 viewports x light/dark.
// Screenshots land in tests/browser/screenshots/v131/ (local evidence only;
// the GitHub push route is text-only, so they are NOT pushed to the repo).
// Run: node tests/browser/visual-v131.mjs  (serves the repo on 127.0.0.1:8766)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'tests', 'browser', 'screenshots', 'v131');
fs.mkdirSync(outDir, { recursive: true });
const BASE = 'http://127.0.0.1:8766';

const server = spawn('python3', ['-m', 'http.server', '8766', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/index.html'); if (r.ok) return; } catch (e) { /* retry */ }
    await sleep(200);
  }
  throw new Error('dev server did not start');
}

const VIEWPORTS = [
  [320, 720], [360, 800], [390, 844], [412, 915], [768, 1024], [1366, 768],
];
async function openTool(page, name) {
  await page.goto(BASE + '/index.html');
  await page.locator('#searchInput').fill(name);
  await page.getByText(name, { exact: false }).filter({ visible: true }).first().click();
}

async function setTheme(page, theme) {
  await page.goto(BASE + '/index.html');
  await page.locator('#headerSettingsBtn').click();
  await page.locator('#settingsView details > summary', { hasText: 'Appearance' }).click();
  await page.locator(`[data-theme-set="${theme}"]`).click();
  await page.goto(BASE + '/index.html');
}

async function putPhoto(page) {
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    const x = c.getContext('2d');
    x.fillStyle = '#88aaff'; x.fillRect(0, 0, 320, 240);
    x.fillStyle = '#ffcc88'; x.beginPath(); x.arc(160, 120, 60, 0, 7); x.fill();
    x.fillStyle = '#335577'; x.fillRect(20, 180, 280, 40);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'photo.png', { type: 'image/png' });
    const dt = new DataTransfer(); dt.items.add(file);
    const input = document.querySelector('#toolBody [data-photo]');
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#toolBody [data-remove]').waitFor({ state: 'visible', timeout: 10000 });
}

async function mockCloud(page, { delayMs = 0 } = {}) {
  await page.route('**/challenges.cloudflare.com/**', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback("mock-token"),100);return "widget"},remove:()=>{}}',
  }));
  // Cut must match the photo's aspect ratio (320x240) or the module
  // rejects it as unsafe — same orange-rect cut as the browser suite.
  const cut = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    const x = c.getContext('2d'); x.fillStyle = 'orange'; x.fillRect(80, 60, 160, 120);
    return c.toDataURL().split(',')[1];
  });
  await page.route('**/remove-background', async route => {
    if (delayMs) await sleep(delayMs);
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(cut, 'base64') });
  });
}

const browser = await chromium.launch();
try {
  await waitServer();
  for (const [w, h] of VIEWPORTS) {
    for (const theme of ['light', 'dark']) {
      const tag = `${w}x${h}-${theme}`;
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      page.on('dialog', d => d.accept());
      await setTheme(page, theme);
      // --- Background Remover ---
      await mockCloud(page);
      await openTool(page, 'AI Background Remover');
      const br = page.locator('#toolBody');
      await br.getByText('Add a photo').waitFor({ timeout: 10000 });
      await page.screenshot({ path: path.join(outDir, `${tag}-bg-upload.png`) });
      await putPhoto(page);
      await page.screenshot({ path: path.join(outDir, `${tag}-bg-selected.png`) });
      // Processing state (mocked Turnstile + delayed API) — only at 360px to save time.
      if (w === 360) {
        await mockCloud(page, { delayMs: 4000 });
        await br.locator('[data-remove]').click();
        await page.locator('#sheetYes').click();
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(outDir, `${tag}-bg-processing.png`) });
        await br.locator('[data-cancel]').click().catch(() => {});
        await page.waitForTimeout(500);
      }
      // Editor: run a fast mocked removal, then shoot each tab.
      await mockCloud(page);
      await br.locator('[data-remove]').click();
      await page.locator('#sheetYes').click();
      await br.locator('[data-status]').waitFor({ timeout: 20000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(outDir, `${tag}-bg-editor.png`) });
      for (const tab of ['Background', 'Refine', 'Shadow', 'Export']) {
        const btn = br.getByRole('button', { name: tab, exact: true }).first();
        if (await btn.count()) {
          await btn.click();
          await page.waitForTimeout(400);
          await page.screenshot({ path: path.join(outDir, `${tag}-bg-tab-${tab.toLowerCase()}.png`) });
        }
      }
      // --- Resume Builder ---
      await openTool(page, 'Resume / CV Builder');
      const rs = page.locator('#toolBody');
      await rs.locator('[data-field="name"]').waitFor({ timeout: 10000 });
      await page.screenshot({ path: path.join(outDir, `${tag}-resume-edit.png`) });
      await rs.locator('[data-tab="templates"]').click();
      await page.waitForTimeout(2500);
      await page.screenshot({ path: path.join(outDir, `${tag}-resume-templates.png`) });
      await rs.locator('[data-tab="preview"]').click();
      await rs.locator('[data-preview] canvas').first().waitFor({ timeout: 20000 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(outDir, `${tag}-resume-preview.png`) });
      await rs.locator('[data-tab="profiles"]').click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(outDir, `${tag}-resume-profiles.png`) });
      await page.close();
      console.log('done', tag);
    }
  }
  console.log('screenshots in', outDir);
} finally {
  await browser.close();
  server.kill();
}
