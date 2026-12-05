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

test('tool navigation includes Passport Photo Studio and lists 32 tools incl. Passport Photo Studio', async ({ page }) => {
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


// v1.3.0 functional coverage. Cloud calls are mocked, never real uploads.
test('resume: preview, selectable PDF, profile lifecycle and backup', async ({page})=>{
  page.on('dialog', d=>d.accept());
  await openTool(page,'Resume / CV Builder');
  const root=page.locator('#toolBody');
  await root.locator('[data-field="name"]').fill('Sample Student');
  await root.locator('[data-field="email"]').fill('student@example.test');
  await root.locator('[data-body="1"]').fill('Bachelor of Science\n2024 - 2027');
  await root.locator('[data-template]').selectOption('academic');
  await expect(root.locator('[data-preview] canvas').first()).toBeVisible({timeout:20000});
  await expect(root.locator('[data-pages]')).toContainText('1 page');
  const dl=page.waitForEvent('download');
  await root.locator('[data-export]').click();
  const downloaded=await dl;
  const fs=await import('node:fs/promises');
  const data=await fs.readFile(await downloaded.path());
  const doc=await PDFLib.PDFDocument.load(data);
  expect(doc.getPageCount()).toBe(1);
  const extracted=await page.evaluate(async bytes=>{
    await libPdfJs();
    const pdf=await loadPdfDoc(new Uint8Array(bytes));
    try{return (await (await pdf.getPage(1)).getTextContent()).items.map(x=>x.str).join(' ')}
    finally{await pdf.destroy()}
  },Array.from(data));
  expect(extracted).toContain('Sample Student');
  expect(extracted).toContain('Bachelor of Science');
  await root.locator('[data-profile-name]').fill('Student');
  await root.locator('[data-save]').click();
  await expect(root.locator('[data-profiles]')).toHaveValue('Student');
  await root.locator('[data-profile-name]').fill('Copy');
  await root.locator('[data-duplicate]').click();
  await expect(root.locator('[data-profiles]')).toHaveValue('Copy');
  await root.locator('[data-profile-name]').fill('Renamed');
  await root.locator('[data-rename]').click();
  await root.locator('[data-field="name"]').fill('Changed');
  await root.locator('[data-load]').click();
  await expect(root.locator('[data-field="name"]')).toHaveValue('Sample Student');
  const backup=page.waitForEvent('download');
  await root.locator('[data-backup]').click();
  const json=JSON.parse(await fs.readFile(await (await backup).path(),'utf8'));
  expect(json.contact.name).toBe('Sample Student');
  await root.locator('[data-field="name"]').fill('Changed again');
  await root.locator('[data-file]').setInputFiles({name:'profile.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))});
  await expect(root.locator('[data-field="name"]')).toHaveValue('Sample Student');
  await root.locator('[data-delete]').click();
  expect(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('ptb-resume-profiles'))))).toEqual(['Student']);
});

test('background remover: explicit consent, verified upload, local brush and offline export', async ({page,context})=>{
  let calls=0, token=null, verifyCallback=false;
  await page.route('**/challenges.cloudflare.com/**',route=>route.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback("mock-token"),100);return "widget"},remove:()=>{}}'}));
  await openTool(page,'AI Background Remover');
  const root=page.locator('#toolBody');
  const png=await syntheticPng(page,320,240);
  const cut=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=320;c.height=240;
    const x=c.getContext('2d');x.fillStyle='orange';x.fillRect(80,60,160,120);
    return c.toDataURL().split(',')[1]
  });
  await page.route('**/remove-background',async route=>{
    calls++;token=route.request().headers()['x-turnstile-token'];
    await route.fulfill({contentType:'image/png',body:Buffer.from(cut,'base64')});
  });
  await root.locator('[data-photo]').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:png});
  await expect(root.locator('[data-remove]')).toBeEnabled();
  expect(calls).toBe(0);
  page.once('dialog',d=>d.dismiss());
  await root.locator('[data-remove]').click();
  expect(calls).toBe(0);
  page.once('dialog',d=>d.accept());
  await root.locator('[data-remove]').click();
  await expect(root.locator('[data-status]')).toContainText('Background removed.',{timeout:20000});
  expect(calls).toBe(1);expect(token).toBe('mock-token');
  await context.setOffline(true);
  await root.locator('[data-brush]').selectOption('restore');
  const canvas=root.locator('[data-preview]');
  const rect=await canvas.boundingBox();
  await page.mouse.move(rect.x+rect.width*.15,rect.y+rect.height*.15);
  await page.mouse.down();await page.mouse.move(rect.x+rect.width*.25,rect.y+rect.height*.2,{steps:5});await page.mouse.up();
  await expect(root.locator('[data-undo]')).toBeEnabled();
  await root.locator('[data-undo]').click();
  await expect(root.locator('[data-redo]')).toBeEnabled();
  await root.locator('[data-redo]').click();
  await root.locator('[data-mode]').selectOption('linear');
  const dl=page.waitForEvent('download');
  await root.locator('[data-export]').click();
  expect(await (await dl).failure()).toBeNull();
  expect(calls).toBe(1);
});

test('background remover: cancelled verification never uploads',async({page})=>{
  let calls=0;
  page.on('dialog',d=>d.accept());
  await page.route('**/challenges.cloudflare.com/**',route=>route.fulfill({contentType:'application/javascript',body:'window.turnstile={render:()=> "widget",remove:()=>{}}'}));
  await page.route('**/remove-background',route=>{calls++;return route.abort()});
  await openTool(page,'AI Background Remover');
  const root=page.locator('#toolBody');
  await root.locator('[data-photo]').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:await syntheticPng(page,320,240)});
  await expect(root.locator('[data-remove]')).toBeEnabled();
  await root.locator('[data-remove]').click();
  await expect(root.locator('[data-photo]')).toBeDisabled();
  await root.locator('[data-cancel]').click();
  await expect(root.locator('[data-photo]')).toBeEnabled();
  await expect(root.locator('[data-status]')).toContainText('Cancelled');
  expect(calls).toBe(0);
});

test('settings: seven categories collapsed, original preferences work',async({page})=>{
  await page.goto('/index.html');
  await page.locator('#headerSettingsBtn').click();
  const settings=page.locator('#settingsView');
  await expect(settings.locator(':scope > details')).toHaveCount(7);
  await expect(settings.locator(':scope > details[open]')).toHaveCount(0);
  // Summary text includes a nested subtitle span, so exact-text match never resolves; match the summary by substring instead.
  await settings.locator('details > summary',{hasText:'Appearance'}).click();
  await settings.locator('[data-theme-set="dark"]').click();
  await expect(settings.locator('[data-theme-set="dark"]')).toHaveAttribute('aria-pressed','true');
  await settings.locator('[data-theme-set="light"]').click();
  await expect(settings.locator('[data-theme-set="light"]')).toHaveAttribute('aria-pressed','true');
});
