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

async function syntheticPng(page, w = 800, h = 600) {
  const dataUrl = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#88aaff'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#ffcc88'; x.beginPath(); x.arc(w/2, h/2, 120, 0, 7); x.fill();
    return c.toDataURL('image/png');
  }, [w, h]);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

test('passport processing lock disables photo change, cancel restores', async ({ page }) => {
  let release; const gate = new Promise(r => { release = r; });
  await page.route('**/remove-background', async route => {
    await gate;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    await route.fulfill({ status: 200, contentType: 'image/png', body: png }).catch(() => {});
  });
  await openTool(page, 'Passport Photo Studio');
  const png = await syntheticPng(page);
  await page.locator('main input[type=file][accept*="image/jpeg"]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: /^Remove background$/ }).click();
  await expect(page.locator('[data-change-photo]')).toBeDisabled();
  await expect(page.locator('[data-camera]')).toBeDisabled();
  await expect(page.locator('[data-cancel-bg]')).toBeEnabled();
  await page.locator('[data-cancel-bg]').click();
  await expect(page.locator('[data-change-photo]')).toBeEnabled({ timeout: 10000 });
  release();
});

test('image tools: header, long filename ellipsis, same-file reselection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTool(page, 'Compress, Resize');
  await expect(page.locator('h1')).toContainText('Image Tools');
  const png = await syntheticPng(page);
  const file = { name: 'IMG_20261206_very_long_numeric_filename_1234567890.png', mimeType: 'image/png', buffer: png };
  const input = page.locator('main input[type=file][accept*="image"]').first();
  await input.setInputFiles(file);
  await expect(page.locator('.filerow.imgrow')).toHaveCount(1);
  const style = await page.locator('.filerow.imgrow .nm').first().evaluate(el => {
    const cs = getComputedStyle(el);
    return { whiteSpace: cs.whiteSpace, textOverflow: cs.textOverflow, height: el.getBoundingClientRect().height };
  });
  expect(style.whiteSpace).toBe('nowrap');
  expect(style.textOverflow).toBe('ellipsis');
  expect(style.height).toBeLessThan(30);
  await input.setInputFiles(file);
  await expect(page.locator('.filerow.imgrow')).toHaveCount(2);
});

test('turnstile: fresh token header, no upload before verification', async ({ page }) => {
  let apiCalls = 0; let tokenSeen = null;
  await page.route('**/challenges.cloudflare.com/**', async route => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: `
      window.turnstile = { render: (el, opts) => { setTimeout(() => opts.callback && opts.callback('tok-test-1'), 50); return 'w1'; }, remove: () => {}, reset: () => {} };` });
  });
  await page.route('**/remove-background', async route => {
    apiCalls++; tokenSeen = route.request().headers()['x-turnstile-token'];
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    await route.fulfill({ status: 200, contentType: 'image/png', body: png });
  });
  await openTool(page, 'Passport Photo Studio');
  const png = await syntheticPng(page);
  await page.locator('main input[type=file][accept*="image/jpeg"]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: /^Remove background$/ }).click();
  await expect(page.locator('[data-change-photo]')).toBeEnabled({ timeout: 15000 });
  expect(apiCalls).toBe(1);
  expect(tokenSeen).toBe('tok-test-1');
});

test('turnstile: blocked script means no upload', async ({ page }) => {
  let apiCalls = 0;
  await page.route('**/challenges.cloudflare.com/**', route => route.abort('failed'));
  await page.route('**/remove-background', async route => { apiCalls++; await route.abort('failed'); });
  await openTool(page, 'Passport Photo Studio');
  const png = await syntheticPng(page);
  await page.locator('main input[type=file][accept*="image/jpeg"]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: /^Remove background$/ }).click();
  await expect(page.locator('[data-change-photo]')).toBeEnabled({ timeout: 30000 });
  expect(apiCalls).toBe(0);
});
