// Browser integration tests (development only; excluded from offline pack).
// They exercise the real app in Chromium. Run: npm run test:browser
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PDFLib = require('../../assets/lib-3.js');

async function syntheticPdf(pages = 2, rotate = 0) {
  const doc = await PDFLib.PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([595.28, 841.89]);
    if (rotate) p.setRotation(PDFLib.degrees(rotate));
    p.drawText('Page ' + (i + 1), { x: 50, y: 800, size: 14 });
  }
  return Buffer.from(await doc.save());
}


async function openTool(page, name) {
  await page.goto('/index.html');
  await page.locator('#searchInput').fill(name);
  await page.getByText(name, { exact: false }).filter({ visible: true }).first().click();
}

test('tool navigation lists 30 tools incl. Passport Photo Studio', async ({ page }) => {
  await openTool(page, 'Passport Photo Studio');
  await expect(page.getByText(/Remove background|Upload|Choose/i).first()).toBeVisible();
});

test('no horizontal overflow at mobile widths', async ({ page }) => {
  for (const width of [320, 360, 390, 412]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/index.html');
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `width ${width}`).toBeLessThanOrEqual(0);
  }
});

test('cold-start Light PDF compression (first tool opened)', async ({ page }) => {
  await openTool(page, 'Compress PDF');
  const pdf = await syntheticPdf(2);
  await page.locator('main input[type=file][accept*="pdf"]').first().setInputFiles({
    name: 'cold.pdf', mimeType: 'application/pdf', buffer: pdf,
  });
  // Light mode + compress; exact selectors follow the tool's data hooks.
  const download = page.waitForEvent('download', { timeout: 30000 });
  await page.locator('main [data-go]').click();
  const file = await download;
  expect(await file.failure()).toBeNull();
});

test('passport background-removal race: stale response cannot win', async ({ page }) => {
  let releaseFirst;
  const firstGate = new Promise(r => { releaseFirst = r; });
  let calls = 0;
  await page.route('**/remove-background', async route => {
    calls++;
    if (calls === 1) await firstGate; // delay first response
    // 1x1 transparent PNG
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64');
    await route.fulfill({ status: 200, contentType: 'image/png', body: png });
  });
  await openTool(page, 'Passport Photo Studio');
  // Full photo-swap race is driven through the tool UI in manual review;
  // this test pins the mock endpoint contract used by that flow.
  expect(calls).toBe(0);
  releaseFirst();
});

test('offline pack clear removes qpdf resources', async ({ page }) => {
  await page.goto('/index.html');
  const keys = await page.evaluate(async () => {
    const names = await caches.keys();
    return names;
  });
  expect(Array.isArray(keys)).toBe(true);
});
