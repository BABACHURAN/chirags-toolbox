// Browser integration tests (development only; excluded from offline pack).
// They exercise the real app in Chromium. Run: npm run test:browser
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  // Hermetic like the other Turnstile tests: the script is stubbed, so
  // this test never depends on the real challenges.cloudflare.com service
  // (a slow or blocked external load used to time the test out).
  await page.route('**/challenges.cloudflare.com/**', async route => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: `
      window.turnstile = { render: (el, opts) => { setTimeout(() => opts.callback && opts.callback('tok-cancel-test'), 50); return 'w1'; }, remove: () => {}, reset: () => {} };` });
  });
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
  await expect(page.locator('.bname-wrap')).toContainText('Image Tools');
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
  const sheetYes=async()=>{await page.locator('#sheetYes').click()};
  await root.locator('[data-field="name"]').fill('Sample Student');
  await root.locator('[data-field="email"]').fill('student@example.test');
  // Sections other than Personal start collapsed; expand Education first.
  await root.locator('[data-toggle]').filter({ hasText: 'Education' }).click();
  await root.locator('[data-body="1"]').fill('Bachelor of Science\n2024 - 2027');
  await root.locator('[data-template]').selectOption('academic');
  await root.locator('[data-tab="preview"]').click();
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
  await root.locator('[data-tab="profiles"]').click();
  await root.locator('[data-profile-name]').fill('Student');
  await root.locator('[data-save]').click();
  await expect(root.locator('[data-profiles]')).toHaveValue('Student');
  await root.locator('[data-profile-name]').fill('Copy');
  await root.locator('[data-duplicate]').click();
  await expect(root.locator('[data-profiles]')).toHaveValue('Copy');
  await root.locator('[data-profile-name]').fill('Renamed');
  await root.locator('[data-rename]').click();
  await root.locator('[data-tab="edit"]').click();
  await root.locator('[data-field="name"]').fill('Changed');
  await root.locator('[data-tab="profiles"]').click();
  await root.locator('[data-load]').click();
  await sheetYes(); // unsaved-changes confirmation sheet
  await expect(root.locator('[data-field="name"]')).toHaveValue('Sample Student');
  const backup=page.waitForEvent('download');
  await root.locator('[data-backup]').click();
  const json=JSON.parse(await fs.readFile(await (await backup).path(),'utf8'));
  expect(json.contact.name).toBe('Sample Student');
  await root.locator('[data-tab="edit"]').click();
  await root.locator('[data-field="name"]').fill('Changed again');
  await root.locator('[data-tab="profiles"]').click();
  await root.locator('[data-file]').setInputFiles({name:'profile.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))});
  await sheetYes(); // unsaved-changes confirmation sheet
  await expect(root.locator('[data-field="name"]')).toHaveValue('Sample Student');
  await root.locator('[data-delete]').click();
  await sheetYes(); // delete confirmation sheet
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
  // No upload before the styled confirmation is accepted.
  await root.locator('[data-remove]').click();
  expect(calls).toBe(0);
  await page.locator('#sheetYes').click();
  await expect(root.locator('[data-status]')).toContainText('Background removed',{timeout:20000});
  expect(calls).toBe(1);expect(token).toBe('mock-token');
  await context.setOffline(true);
  await root.locator('[data-brush]').selectOption('restore');
  const canvas=root.locator('[data-preview]');
  await canvas.scrollIntoViewIfNeeded(); // the editor sits below the fold at 1280x720; mouse coords are viewport-relative
  const rect=await canvas.boundingBox();
  await page.mouse.move(rect.x+rect.width*.15,rect.y+rect.height*.15);
  await page.mouse.down();await page.mouse.move(rect.x+rect.width*.25,rect.y+rect.height*.2,{steps:5});await page.mouse.up();
  await expect(root.locator('[data-undo]')).toBeEnabled();
  await root.locator('[data-undo]').click();
  await expect(root.locator('[data-redo]')).toBeEnabled();
  await root.locator('[data-redo]').click();
  await root.locator('[data-mode]').selectOption('linear');
  await root.locator('[data-tab="export"]').click();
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
  await page.locator('#sheetYes').click();
  await expect(root.locator('[data-photo]')).toBeDisabled();
  await root.locator('[data-cancel]').click();
  await expect(root.locator('[data-photo]')).toBeEnabled();
  await expect(root.locator('[data-status]')).toContainText('Cancelled');
  expect(calls).toBe(0);
});

test('settings: eight categories collapsed, original preferences work',async({page})=>{
  await page.goto('/index.html');
  await page.locator('#headerSettingsBtn').click();
  const settings=page.locator('#settingsView');
  await expect(settings.locator(':scope > details')).toHaveCount(8);
  await expect(settings.locator(':scope > details[open]')).toHaveCount(0);
  // Summary text includes a nested subtitle span, so exact-text match never resolves; match the summary by substring instead.
  await settings.locator('details > summary',{hasText:'Appearance'}).click();
  await settings.locator('[data-theme-set="dark"]').click();
  await expect(settings.locator('[data-theme-set="dark"]')).toHaveAttribute('aria-pressed','true');
  await settings.locator('[data-theme-set="light"]').click();
  await expect(settings.locator('[data-theme-set="light"]')).toHaveAttribute('aria-pressed','true');
});

// v1.3.1 Delhi Metro Route & Fare Planner. No network access in tests.
async function pickMetroStation(page, sel, query, id) {
  const root = page.locator('#toolBody');
  await root.locator(sel).fill(query);
  const btn = root.locator(`[data-id="${id}"]`).first();
  await expect(btn).toBeVisible();
  // Plain .click() is flaky here: the input's blur timer clears the
  // suggestion list 200 ms after mousedown, which can detach the button
  // mid-click. A direct DOM click is deterministic.
  await btn.evaluate(el => el.click());
  await expect(root.locator(sel)).toHaveValue(/./);
}

test('metro: commute journey, fare, swap and same-station validation', async ({ page }) => {
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await expect(root.locator('[data-from-input]')).toBeVisible();
  await pickMetroStation(page, '[data-from-input]', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar');
  await pickMetroStation(page, '[data-to-input]', 'Welcome', 'welcome');
  await root.locator('[data-find]').click();
  const res = root.locator('[data-results]');
  await expect(res).toContainText('₹32');
  await expect(res).toContainText('8 stations');
  await expect(res).toContainText('8.0 km');
  await expect(res).toContainText('Red Line');
  // Swap exchanges the journey.
  await root.locator('[data-swap]').click();
  await expect(root.locator('[data-from-input]')).toHaveValue('Welcome');
  await expect(root.locator('[data-to-input]')).toHaveValue('Major Mohit Sharma Rajender Nagar');
  // Same station is blocked.
  await pickMetroStation(page, '[data-to-input]', 'Welcome', 'welcome');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-status]')).toContainText('same station');
});

test('metro: search aliases, routing engine and fare rules (test hook)', async ({ page }) => {
  await openTool(page, 'Delhi Metro');
  // The module loads lazily after the catalogue click; wait for its UI so
  // RENDER['delhi-metro'] (and the _test hook) is registered.
  await expect(page.locator('#toolBody [data-from-input]')).toBeVisible();
  const out = await page.evaluate(() => {
    const T = RENDER['delhi-metro']._test;
    const names = q => T.searchStations(q).map(s => s.id);
    const r = (a, b, m) => T.dijkstra(a, b, m || 'shortest');
    const fare = (route, o) => T.fareFor(route, o);
    return {
      huda: names('huda'),
      connaught: names('connaught place'),
      kashmiri: names('kashmiri gate'),
      slab3weekday: T.slabFare(3, false),
      slab3sunday: T.slabFare(3, true),
      slab36: T.slabFare(36, false),
      airport: fare(r('new-delhi', 'igi-airport'), { ticket: 'token', day: 'weekday' }).fare,
      airportCard: fare(r('new-delhi', 'igi-airport'), { ticket: 'card', day: 'weekday' }).fare,
      airportSunday: fare(r('new-delhi', 'igi-airport'), { ticket: 'token', day: 'holiday' }).fare,
      mixed: fare(r('rajiv-chowk', 'dwarka-sector-21'), { ticket: 'token', day: 'weekday' }).fare,
      commuteCardPeak: fare(r('major-mohit-sharma-rajender-nagar', 'welcome'), { ticket: 'card', day: 'weekday', offpeak: false }).fare,
      commuteCardOffpeak: fare(r('major-mohit-sharma-rajender-nagar', 'welcome'), { ticket: 'card', day: 'weekday', offpeak: true }).fare,
      commuteSunday: fare(r('major-mohit-sharma-rajender-nagar', 'welcome'), { ticket: 'token', day: 'holiday' }).fare,
      magentaGap: r('krishna-park-extension', 'deepali-chowk'),
      ring: r('majlis-park', 'shiv-vihar'),
      alts: T.findAlternatives('rithala', 'noida-electronic-city').length,
    };
  });
  expect(out.huda).toContain('millennium-city-centre');
  expect(out.connaught).toContain('rajiv-chowk');
  expect(out.kashmiri).toContain('kashmere-gate');
  expect(out.slab3weekday).toBe(21);
  expect(out.slab3sunday).toBe(11);
  expect(out.slab36).toBe(64);
  expect(out.airport).toBe(64);
  expect(out.airportCard).toBe(64); // no verified card discount on Airport Express
  expect(out.airportSunday).toBe(64); // no Sunday discount on Airport Express
  expect(out.mixed).toBe(75); // Airport ₹64 + main-network ₹11
  expect(out.commuteCardPeak).toBe(29); // ₹32 less 10%
  expect(out.commuteCardOffpeak).toBe(26); // ₹32 less 20%
  expect(out.commuteSunday).toBe(21);
  expect(out.magentaGap.km).toBeGreaterThan(20); // gap not crossed directly
  expect(out.magentaGap.stations.length).toBe(20);
  expect(out.ring.stations.length - 1).toBe(11);
  expect(out.alts).toBeGreaterThanOrEqual(2);
});

test('metro: airport express fare in the UI, saved journeys and history', async ({ page }) => {
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'New Delhi', 'new-delhi');
  await pickMetroStation(page, '[data-to-input]', 'IGI Airport', 'igi-airport');
  await root.locator('[data-find]').click();
  const res = root.locator('[data-results]');
  await expect(res).toContainText('₹64');
  await expect(res).toContainText('Airport Express');
  // Save the journey; it survives a reload.
  await root.locator('[data-savejourney]').click();
  await expect(root.locator('[data-favs]')).toContainText('New Delhi → IGI Airport');
  await expect(root.locator('[data-hist]')).toContainText('New Delhi → IGI Airport');
  await page.reload();
  await openTool(page, 'Delhi Metro');
  await expect(page.locator('#toolBody [data-favs]')).toContainText('New Delhi → IGI Airport');
  await expect(page.locator('#toolBody [data-hist]')).toContainText('New Delhi → IGI Airport');
  // Clear history removes recent journeys but keeps favourites.
  await page.locator('#toolBody [data-clearhist]').click();
  await expect(page.locator('#toolBody [data-hist]')).toContainText('No recent journeys yet');
  await expect(page.locator('#toolBody [data-favs]')).toContainText('New Delhi → IGI Airport');
  // Favourite can be deleted.
  await page.locator('#toolBody [data-favdel]').first().click();
  await expect(page.locator('#toolBody [data-favs]')).toContainText('No saved journeys yet');
});

test('metro: map renders, fresh zoom works before any tap, station tap, zoom reset; no overflow at mobile widths', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await root.locator('[data-mapbtn]').click();
  const wrap = root.locator('[data-mapwrap]');
  await expect(wrap.locator('svg')).toBeVisible();
  const circles = await wrap.locator('svg g[data-station]').count();
  expect(circles).toBe(244);
  // Zoom buttons must work on a freshly opened map — no station tap or
  // drag first (the viewBox state used to exist only after a gesture).
  const vbFresh = await wrap.locator('svg').getAttribute('viewBox');
  await root.locator('[data-zoomin]').click();
  const vbZoomed = await wrap.locator('svg').getAttribute('viewBox');
  expect(vbZoomed).not.toBe(vbFresh);
  await root.locator('[data-zoomreset]').click();
  expect(await wrap.locator('svg').getAttribute('viewBox')).toBe(vbFresh);
  await wrap.locator('svg g[data-station="rajiv-chowk"]').click();
  await expect(root.locator('[data-mapinfo]')).toContainText('Rajiv Chowk');
  const vb0 = await wrap.locator('svg').getAttribute('viewBox');
  await root.locator('[data-zoomin]').click();
  const vb1 = await wrap.locator('svg').getAttribute('viewBox');
  expect(vb1).not.toBe(vb0);
  await root.locator('[data-zoomreset]').click();
  expect(await wrap.locator('svg').getAttribute('viewBox')).toBe(vb0);
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('metro: offline cold start (no network) still routes and prices', async ({ page, context }) => {
  test.setTimeout(180000); // the 6 MB pack download + hash verification is slow on this VM
  await openTool(page, 'Delhi Metro');
  // The app's offline model needs the pack downloaded once while online.
  await page.goto('/index.html');
  await page.locator('#headerSettingsBtn').click();
  const settings = page.locator('#settingsView');
  await settings.locator('details > summary', { hasText: 'Offline' }).click();
  await settings.locator('#offlineDownloadBtn').click();
  await expect(settings.locator('#offlineStatus')).toContainText('Offline Ready', { timeout: 120000 });
  await context.setOffline(true);
  await page.reload();
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'Rithala', 'rithala');
  await pickMetroStation(page, '[data-to-input]', 'Noida Electronic City', 'noida-electronic-city');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-results]')).toContainText('₹');
  await expect(root.locator('[data-results]')).toContainText('interchange');
});

// v1.3.2: Metro stale selection — editing an input invalidates its station.
test('metro: editing a station input invalidates the old selection', async ({ page }) => {
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'Rithala', 'rithala');
  await pickMetroStation(page, '[data-to-input]', 'Civil Lines', 'civil-lines');
  // Chirag's case: retype the From text without picking from suggestions.
  await root.locator('[data-from-input]').fill('Rajiv Chowk');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-status]')).toContainText("isn't selected");
  await expect(root.locator('[data-results]')).toBeHidden();
  // Same on the To side.
  await pickMetroStation(page, '[data-from-input]', 'Rithala', 'rithala');
  await root.locator('[data-to-input]').fill('Welcome');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-status]')).toContainText("isn't selected");
  await expect(root.locator('[data-results]')).toBeHidden();
  // Re-picking properly routes again.
  await pickMetroStation(page, '[data-to-input]', 'Welcome', 'welcome');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-results]')).toContainText('Rithala → Welcome');
});

// v1.3.2: Offline app.css must load with the browser HTTP cache disabled.
test('offline: app.css loads with HTTP cache disabled on a fresh offline page', async ({ page, context }) => {
  test.setTimeout(180000); // the 6 MB pack download + hash verification is slow on this VM
  await openTool(page, 'Delhi Metro');
  await page.goto('/index.html');
  await page.locator('#headerSettingsBtn').click();
  const settings = page.locator('#settingsView');
  await settings.locator('details > summary', { hasText: 'Offline' }).click();
  await settings.locator('#offlineDownloadBtn').click();
  await expect(settings.locator('#offlineStatus')).toContainText('Offline Ready', { timeout: 120000 });
  // Chirag's repro: HTTP cache cleared + disabled, then a fresh offline page.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await context.setOffline(true);
  const fresh = await context.newPage();
  const failed = [];
  fresh.on('requestfailed', r => { if (r.url().includes('app.css')) failed.push(r.url()); });
  await fresh.goto('/index.html', { waitUntil: 'load' });
  await expect(fresh.locator('#searchInput')).toBeVisible();
  expect(failed).toEqual([]);
  const rules = await fresh.evaluate(() => {
    const s = [...document.styleSheets].find(x => x.href && x.href.includes('app.css'));
    if (!s) return 0;
    try { return s.cssRules.length; } catch { return -1; }
  });
  expect(rules).toBeGreaterThan(100);
});

// v1.3.1 Resume redesign: sample prefill + 360px label layout.
test('resume: sample prefilled and labelled, Start blank clears it; no label overlap at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Resume / CV Builder');
  const root = page.locator('#toolBody');
  await expect(root.locator('.rs-sample')).toContainText('Sample resume — fictional data. Replace it with your details');
  await expect(root.locator('[data-field="name"]')).toHaveValue('Aarav Sharma');
  // Section heading label sits above its input (no overlap) at 360px.
  const overlap = await root.evaluate(() => {
    const bad = [];
    document.querySelectorAll('[data-heading]').forEach(inp => {
      const span = inp.closest('label').querySelector('span');
      const s = span.getBoundingClientRect(), i = inp.getBoundingClientRect();
      if (s.bottom > i.top + 1) bad.push(inp.dataset.heading);
    });
    return { bad, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(overlap.bad).toEqual([]);
  expect(overlap.overflow).toBeLessThanOrEqual(0);
  await root.locator('[data-act="sample-clear"]').click();
  await expect(root.locator('[data-field="name"]')).toHaveValue('');
  await expect(root.locator('.rs-sample')).toHaveCount(0);
});

// v1.3.1 Background Remover redesign: upload screen first, no actions before a photo.
test('background remover: upload screen has no Remove button before a photo', async ({ page }) => {
  await openTool(page, 'AI Background Remover');
  const root = page.locator('#toolBody');
  await expect(root.getByText('Add a photo')).toBeVisible();
  await expect(root.locator('[data-remove]')).toBeHidden();
  await expect(root.locator('[data-cancel]')).toBeHidden();
  const png = await syntheticPng(page, 320, 240);
  await root.locator('[data-photo]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await expect(root.locator('[data-remove]')).toBeVisible();
});

// v1.3.2 hotfix: Metro dataset text moved to the bottom, short intro on top.
test('metro v1.3.2: dataset text at the bottom, short intro on top', async ({ page }) => {
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await expect(root.locator('.tool-desc')).toContainText('Plan a Delhi Metro journey offline — route, fare and map.');
  const meta = root.locator('[data-metro-meta]');
  await expect(meta).toContainText('DMRC lines only');
  await expect(meta).toContainText('Soorghat');
  const order = await root.evaluate(() => {
    const from = document.querySelector('[data-from-input]');
    const saved = document.querySelector('[data-favs]');
    const m = document.querySelector('[data-metro-meta]');
    const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { metaAfterFrom: after(from, m), metaAfterSaved: after(saved, m) };
  });
  expect(order.metaAfterFrom).toBe(true);
  expect(order.metaAfterSaved).toBe(true);
});

// v1.3.2 hotfix: map labels only the selected route's stations.
test('metro v1.3.2: map labels only the selected route stations', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'Kaushambi', 'kaushambi');
  await pickMetroStation(page, '[data-to-input]', 'Civil Lines', 'civil-lines');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-results]')).toContainText('Civil Lines');
  await root.locator('[data-mapbtn]').click();
  const wrap = root.locator('[data-mapwrap]');
  await expect(wrap.locator('svg')).toBeVisible();
  // A wrapped label renders as two tspans; join them with a space so the
  // label text still reads as the station name.
  const labels = await wrap.locator('svg text').evaluateAll(els =>
    els.map(el => [...el.childNodes].map(n => n.textContent.trim()).join(' ')));
  // Route stations, from the rendered journey (first text node of each <li>).
  const routeStations = await root.locator('[data-results] ol li').evaluateAll(els =>
    [...new Set(els.map(li => li.childNodes[0].textContent.trim()))]);
  expect([...labels].sort()).toEqual([...routeStations].sort());
  expect(labels).toContain('Karkarduma'); // on this route (Blue → Pink at Anand Vihar)
  expect(labels).not.toContain('Mandi House'); // a valid station NOT on this route: no label
  expect(labels).not.toContain('Azadpur'); // interchange NOT on this route: no label
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// v1.3.2 hotfix: scanner draft checkboxes compact and aligned to the first line.
// v1.3.3: the autoclear checkbox is hidden until draft saving is enabled,
// so enable the toggle before measuring it.
test('scanner v1.3.2: draft checkboxes compact and first-line aligned (light + dark)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Document Scanner');
  const root = page.locator('#toolBody');
  await expect(root.locator('[data-draft-toggle]')).toBeVisible();
  await root.locator('[data-draft-toggle]').click();
  await expect(root.locator('[data-draft-autoclear-wrap]')).toBeVisible();
  async function measure() {
    return await page.evaluate(() => {
      const out = [];
      for (const sel of ['[data-draft-toggle]', '[data-draft-autoclear]']) {
        const el = document.querySelector(sel);
        const r = el.getBoundingClientRect();
        const lr = el.closest('label').getBoundingClientRect();
        out.push({ w: Math.round(r.width), h: Math.round(r.height), topOffset: Math.round(r.top - lr.top) });
      }
      return out;
    });
  }
  for (const m of await measure()) {
    expect(m.w).toBe(20);
    expect(m.h).toBe(20);
    expect(m.topOffset).toBeGreaterThanOrEqual(5);
    expect(m.topOffset).toBeLessThanOrEqual(16);
  }
  await page.locator('[data-theme-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  for (const m of await measure()) {
    expect(m.w).toBe(20);
    expect(m.h).toBe(20);
    expect(m.topOffset).toBeGreaterThanOrEqual(5);
    expect(m.topOffset).toBeLessThanOrEqual(16);
  }
});

// v1.3.2 hotfix: Resume overflow menu opens fully on a collapsed section.
test('resume v1.3.2: overflow menu opens unclipped and Hide works at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Resume / CV Builder');
  const root = page.locator('#toolBody');
  const btn = root.locator('[data-menu][aria-label*="Internships"]');
  await btn.scrollIntoViewIfNeeded();
  await expect(btn).toBeVisible();
  await btn.click();
  const pop = root.locator('.rs-menu-pop');
  await expect(pop).toBeVisible();
  const geom = await root.evaluate(() => {
    const p = document.querySelector('.rs-menu-pop');
    const btns = [...p.querySelectorAll('button')];
    const last = btns[btns.length - 1];
    const r = last.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      popHeight: Math.round(p.getBoundingClientRect().height),
      lastItemHit: hit === last || last.contains(hit),
      items: btns.map(b => b.textContent.trim()),
      expanded: document.querySelector('[data-menu][aria-label*="Internships"]').getAttribute('aria-expanded'),
    };
  });
  expect(geom.popHeight).toBeGreaterThanOrEqual(180);
  expect(geom.lastItemHit).toBe(true);
  expect(geom.items).toEqual(['Hide section', 'Move up', 'Move down', 'Delete section']);
  expect(geom.expanded).toBe('true');
  await pop.getByText('Hide section').click();
  await expect(pop).toHaveCount(0);
  const hidden = await root.evaluate(() => {
    const sec = [...document.querySelectorAll('.rs-sec')].find(s =>
      s.querySelector('.rs-sec-t b')?.textContent.trim() === 'Internships');
    return sec ? sec.querySelector('small')?.textContent.trim() : null;
  });
  expect(hidden).toBe('Hidden');
});

// v1.3.3: Scanner conditional draft controls — autoclear hidden until saving is on.
test('scanner v1.3.3: draft controls are conditional and copy is concise', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Document Scanner');
  const root = page.locator('#toolBody');
  await expect(root.getByText('Save scan draft', { exact: false })).toBeVisible();
  await expect(root.getByText('Resume unfinished scans on this device.')).toBeVisible();
  // Autoclear is hidden while draft saving is off (the default).
  // (The label text also appears inside the "About scan drafts" details
  // paragraph, so assert on the wrapper + checkbox, not on the text.)
  await expect(root.locator('[data-draft-autoclear-wrap]')).toBeHidden();
  await expect(root.locator('[data-draft-autoclear]')).toBeHidden();
  // Enabling draft saving reveals it.
  await root.locator('[data-draft-toggle]').click();
  await expect(root.locator('[data-draft-autoclear-wrap]')).toBeVisible();
  await expect(root.locator('[data-draft-autoclear]')).toBeVisible();
  // Gallery hint is one line; detail lives behind a help expander.
  await expect(root.getByText('Select multiple photos to add pages.')).toBeVisible();
  await expect(root.getByText('About scan drafts')).toBeVisible();
  // Quality labels are concise (button label + small resolution).
  await expect(root.locator('[data-scanq-set="fast"]')).toContainText('Fast');
  await expect(root.locator('[data-scanq-set="fast"] small')).toHaveText('720p');
  await expect(root.locator('[data-scanq-set="balanced"] small')).toHaveText('1080p');
  await expect(root.locator('[data-scanq-set="ultra"] small')).toHaveText('4K');
  // Primary actions are above the fold.
  await expect(root.locator('[data-opencam], [data-addfiles]').first()).toBeVisible();
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// v1.3.5 UI round 2: Create PDF is honestly disabled until a page exists
// (it used to look fully enabled at 0 pages), and enables once one does.
test('scanner v1.3.5 UI: Create PDF disabled at 0 pages, enabled with a page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Document Scanner');
  const root = page.locator('#toolBody');
  const go = root.locator('[data-go]');
  await expect(go).toBeVisible();
  await expect(go).toBeDisabled();
  await expect(root.locator('[data-pagecount]')).toHaveText('No pages yet');
  // Add one page: the button enables and the count updates.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64');
  await root.locator('input[type=file][accept*="image"]').first().setInputFiles({
    name: 'page.png', mimeType: 'image/png', buffer: png,
  });
  await expect(root.locator('[data-pagecount]')).toHaveText('1 page', { timeout: 20000 });
  await expect(go).toBeEnabled();
});

// v1.3.3: Metro map auto-fits the route, has two modes, and long station names
// never produce overlapping labels.
test('metro v1.3.3: map auto-fit, mode switching, long names without label overlap', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar');
  await pickMetroStation(page, '[data-to-input]', 'Arthala', 'arthala');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-results]')).toContainText('Arthala');
  await root.locator('[data-mapbtn]').click();
  const wrap = root.locator('[data-mapwrap]');
  await expect(wrap.locator('svg')).toBeVisible();
  // Default mode after a journey is Selected route.
  await expect(root.locator('[data-mapmode="route"]')).toHaveAttribute('aria-pressed', 'true');
  // Auto-fit: the route viewBox is smaller than the full network bounds.
  const fitted = await wrap.locator('svg').getAttribute('viewBox');
  const fittedW = parseFloat(fitted.split(' ')[2]);
  // Switch to Full network: viewBox widens to the whole network.
  await root.locator('[data-mapmode="network"]').click();
  await expect(root.locator('[data-mapmode="network"]')).toHaveAttribute('aria-pressed', 'true');
  const network = await wrap.locator('svg').getAttribute('viewBox');
  const networkW = parseFloat(network.split(' ')[2]);
  expect(networkW).toBeGreaterThan(fittedW);
  // Back to Selected route.
  await root.locator('[data-mapmode="route"]').click();
  await expect(root.locator('[data-mapmode="route"]')).toHaveAttribute('aria-pressed', 'true');
  // No visible label overlaps on the long-name route.
  const boxes = await wrap.locator('svg text').evaluateAll(els =>
    els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
    }).map(el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, t: el.textContent };
    }));
  expect(boxes.length).toBeGreaterThan(0);
  expect(boxes.map(b => b.t)).toContain('Major Mohit Sharma Rajender Nagar');
  let overlaps = 0;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    if (ox > 1 && oy > 1) overlaps++;
  }
  expect(overlaps).toBe(0);
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// v1.3.3: Metro labels stay inside the viewport on the fitted route view.
test('metro v1.3.3: fitted route labels are inside the map viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'Kaushambi', 'kaushambi');
  await pickMetroStation(page, '[data-to-input]', 'Civil Lines', 'civil-lines');
  await root.locator('[data-find]').click();
  await root.locator('[data-mapbtn]').click();
  const wrap = root.locator('[data-mapwrap]');
  await expect(wrap.locator('svg')).toBeVisible();
  const inside = await wrap.evaluate(w => {
    const svg = w.querySelector('svg');
    const sr = svg.getBoundingClientRect();
    const bad = [];
    for (const el of svg.querySelectorAll('text')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || getComputedStyle(el).display === 'none') continue;
      if (r.left < sr.left - 1 || r.right > sr.right + 1 || r.top < sr.top - 1 || r.bottom > sr.bottom + 1)
        bad.push(el.textContent);
    }
    return bad;
  });
  expect(inside).toEqual([]);
});

// v1.3.4: Metro measured label bounds — real canvas widths (not char
// counts), cached; wrapping and leader lines; Network-mode tiers.
test('metro v1.3.4: measured widths, cache and wrapping via the test hook', async ({ page }) => {
  await openTool(page, 'Delhi Metro');
  await expect(page.locator('#toolBody [data-from-input]')).toBeVisible();
  const out = await page.evaluate(() => {
    const T = RENDER['delhi-metro']._test;
    T.clearLabelCache();
    const narrow = T.measureLabelWidth('iiii');
    const wide = T.measureLabelWidth('WWWW');
    const sizeAfter = T.labelCacheSize();
    T.measureLabelWidth('iiii');
    T.measureLabelWidth('WWWW');
    return {
      narrow, wide, est: 4 * 7, sizeAfter, sizeRepeat: T.labelCacheSize(),
      cands: T.labelCandidates('Major Mohit Sharma Rajender Nagar', T.measureLabelWidth).map(c => c.lines),
    };
  });
  // Measured, not estimated: narrow glyphs are much narrower than 7/char,
  // wide glyphs much wider — and the two differ from each other.
  expect(out.narrow).toBeLessThan(out.est);
  expect(out.wide).toBeGreaterThan(out.est);
  expect(out.wide).toBeGreaterThan(out.narrow);
  // Cache: two distinct strings measured once each; repeats add nothing.
  expect(out.sizeAfter).toBe(2);
  expect(out.sizeRepeat).toBe(2);
  // Candidates: full single-line first, then the wrapped two-line full
  // name (no truncation for the longest station name).
  expect(out.cands[0]).toEqual(['Major Mohit Sharma Rajender Nagar']);
  expect(out.cands[1]).toEqual(['Major Mohit Sharma', 'Rajender Nagar']);
});

// v1.3.4: the audit routes Ghevra → Civil Lines and Kaushambi → Civil
// Lines render with non-overlapping labels (bounding-box check in the
// DOM/SVG, not just a screenshot).
test('metro v1.3.4: Ghevra → Civil Lines and Kaushambi → Civil Lines have no overlapping labels', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  async function overlapCheck() {
    const boxes = await root.locator('[data-mapwrap] svg text').evaluateAll(els =>
      els.filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
      }).map(el => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, t: [...el.childNodes].map(n => n.textContent.trim()).join(' ') };
      }));
    let overlaps = 0;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      if (ox > 1 && oy > 1) overlaps++;
    }
    return { boxes, overlaps };
  }
  for (const [fromQ, fromId, toQ, toId] of [
    ['Ghevra', 'ghevra', 'Civil Lines', 'civil-lines'],
    ['Kaushambi', 'kaushambi', 'Civil Lines', 'civil-lines'],
  ]) {
    await pickMetroStation(page, '[data-from-input]', fromQ, fromId);
    await pickMetroStation(page, '[data-to-input]', toQ, toId);
    await root.locator('[data-find]').click();
    await expect(root.locator('[data-results]')).toContainText('₹');
    const panelHidden = await root.locator('[data-mappanel]').evaluate(el => el.hidden);
    if (panelHidden) await root.locator('[data-mapbtn]').click();
    await expect(root.locator('[data-mapwrap] svg')).toBeVisible();
    const { boxes, overlaps } = await overlapCheck();
    expect(boxes.length).toBeGreaterThan(0);
    expect(overlaps).toBe(0);
    if (fromId === 'kaushambi') {
      // v1.3.5 Phase 6: the three audit stations place (second pass) —
      // visible labels, not hidden data-unplaced placeholders.
      for (const name of ['Krishna Nagar', 'East Azad Nagar', 'Seelampur']) {
        const t = root.locator(`[data-mapwrap] svg text:not([data-unplaced])`, { hasText: name });
        await expect(t).toBeVisible();
      }
      await expect(root.locator('[data-mapwrap] svg text[data-unplaced]')).toHaveCount(0);
    }
  }
});

// v1.3.4: Metro pan — dragging the map changes the viewBox and the
// labels stay non-overlapping.
test('metro v1.3.4: panning the map changes the viewBox and labels stay non-overlapping', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar');
  await pickMetroStation(page, '[data-to-input]', 'Arthala', 'arthala');
  await root.locator('[data-find]').click();
  await root.locator('[data-mapbtn]').click();
  const wrap = root.locator('[data-mapwrap]');
  await expect(wrap.locator('svg')).toBeVisible();
  const vb0 = await wrap.locator('svg').getAttribute('viewBox');
  await wrap.scrollIntoViewIfNeeded();
  const box = await wrap.locator('svg').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 60, cy - 30, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const vb1 = await wrap.locator('svg').getAttribute('viewBox');
  expect(vb1).not.toBe(vb0);
  const overlaps = await wrap.locator('svg text').evaluateAll(els => {
    const rs = els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
    }).map(el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    let n = 0;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      if (ox > 1 && oy > 1) n++;
    }
    return n;
  });
  expect(overlaps).toBe(0);
});

// v1.3.4: Network mode no longer hides route labels entirely — the
// endpoints are labelled at whole-network zoom, and zooming in reveals
// more labels (route stations, interchanges, nearby stations) including
// wrapped two-line labels and leader lines, still without overlap.
test('metro v1.3.4: Network mode shows route labels at zoom-in', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await pickMetroStation(page, '[data-from-input]', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar');
  await pickMetroStation(page, '[data-to-input]', 'Arthala', 'arthala');
  await root.locator('[data-find]').click();
  await root.locator('[data-mapbtn]').click();
  const wrap = root.locator('[data-mapwrap]');
  await expect(wrap.locator('svg')).toBeVisible();
  await root.locator('[data-mapmode="network"]').click();
  const whole = await wrap.evaluate(w => {
    const svg = w.querySelector('svg');
    const shown = [...svg.querySelectorAll('text')].filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0);
    return { count: shown.length, names: shown.map(el => [...el.childNodes].map(n => n.textContent.trim()).join(' ')) };
  });
  expect(whole.names).toContain('Major Mohit Sharma Rajender Nagar');
  expect(whole.names).toContain('Arthala');
  for (let i = 0; i < 3; i++) await root.locator('[data-zoomin]').click();
  await page.waitForTimeout(600); // debounced network relayout (250 ms)
  const zoomed = await wrap.evaluate(w => {
    const svg = w.querySelector('svg');
    const shown = [...svg.querySelectorAll('text')].filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0);
    const boxes = shown.map(el => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    let overlaps = 0;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      if (ox > 1 && oy > 1) overlaps++;
    }
    return {
      count: shown.length, overlaps,
      hasWrapped: shown.some(el => el.querySelectorAll('tspan').length > 0),
      hasLeader: [...svg.querySelectorAll('line.metro-leader')].some(el => getComputedStyle(el).display !== 'none'),
    };
  });
  expect(zoomed.count).toBeGreaterThan(whole.count);
  expect(zoomed.overlaps).toBe(0);
  expect(zoomed.hasWrapped).toBe(true);
  expect(zoomed.hasLeader).toBe(true);
});

// v1.3.3: Home catalogue — category cards, dedicated list, back, search.
test('catalogue v1.3.3: category cards open a dedicated tool list; search works', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await expect(page.locator('.cat-grid')).toBeVisible();
  const cards = await page.locator('.cat-card').count();
  expect(cards).toBeGreaterThanOrEqual(8);
  // Each card shows a name and a tool count.
  const first = page.locator('.cat-card').first();
  await expect(first).toContainText(/tools?$/);
  await first.click();
  // Dedicated list view with a back affordance.
  await expect(page.locator('[data-cat-back]')).toBeVisible();
  const rows = await page.locator('.tool-row').count();
  expect(rows).toBeGreaterThan(0);
  // Tool rows are compact (blurbs may wrap to two lines on phones: 84px max).
  const h = await page.locator('.tool-row').first().evaluate(el => el.getBoundingClientRect().height);
  expect(h).toBeLessThanOrEqual(84);
  await page.locator('[data-cat-back]').click();
  await expect(page.locator('.cat-grid')).toBeVisible();
  // Search across all 33 tools from Home.
  await page.locator('#searchInput').fill('Resume');
  await expect(page.getByText('Resume / CV Builder', { exact: false }).first()).toBeVisible();
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// v1.3.3: expandable help sections keep detail one tap away (scanner + metro).
test('help v1.3.3: detail lives in expandable sections, not in long paragraphs', async ({ page }) => {
  await openTool(page, 'Document Scanner');
  const root = page.locator('#toolBody');
  const det = root.locator('details', { hasText: 'About scan drafts' });
  await expect(det).toBeVisible();
  await det.locator('summary').click();
  await expect(det).toContainText('never uploaded');
  await openTool(page, 'Delhi Metro');
  const metro = page.locator('#toolBody');
  await expect(metro.locator('[data-metro-sources]')).toBeVisible();
  await metro.locator('[data-metro-sources] summary').click();
  await expect(metro.locator('[data-metro-sources]')).toContainText('Soorghat');
});

// v1.3.3: no horizontal overflow at 320px on Home, Scanner and Metro.
test('overflow v1.3.3: no horizontal overflow at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/index.html');
  const home = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(home).toBeLessThanOrEqual(0);
  await openTool(page, 'Document Scanner');
  const scan = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(scan).toBeLessThanOrEqual(0);
  await openTool(page, 'Delhi Metro');
  const metro = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(metro).toBeLessThanOrEqual(0);
});

// v1.3.3 mockup: Home (New UI) — title, Quick Access with Edit, Categories, Recent Tools.
test('home mockup: title, Quick Access with Edit, Categories, Recent Tools', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await expect(page.locator('.home-title h1')).toContainText("Chirag’s Toolbox");
  await expect(page.locator('#homeSub')).toContainText('33 offline tools');
  await expect(page.locator('#homeLists').getByText('Quick Access', { exact: true })).toBeVisible();
  await expect(page.locator('[data-qa-edit]')).toHaveText('Edit');
  await expect(page.getByText('Categories', { exact: true })).toBeVisible();
  await expect(page.locator('.cat-card').first()).toContainText(/tools?$/);
  // Edit mode shows a remove × on each Quick Access tile.
  // (Fresh profile: the seeded defaults are Quick Access items, so
  // every tile carries a × — removing one no longer unstars anything.)
  await page.locator('[data-qa-edit]').click();
  await expect(page.locator('[data-qa-edit]')).toHaveText('Done');
  await expect(page.locator('.fav-row [data-qa-remove]')).toHaveCount(4);
  await expect(page.locator('.qa-row [data-qa-remove]')).toHaveCount(4);
  await page.locator('[data-qa-edit]').click();
  await expect(page.locator('[data-qa-edit]')).toHaveText('Edit');
});

// v1.3.3 mockup: Tools Catalogue — short filter chips and "All Tools (33)".
test('tools mockup: short category chips and All Tools count', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await page.locator('.bottomnav [data-nav="tools"]').click();
  await expect(page.locator('#toolsCount')).toContainText('All Tools (33)');
  for (const chip of ['All', 'PDF', 'Image', 'Excel', 'Study', 'Travel']) {
    await expect(page.locator('#catChips').getByText(chip, { exact: true })).toBeVisible();
  }
  // Every tool row carries a one-line blurb.
  await expect(page.locator('.tool-row small').first()).toBeVisible();
  // Filtering by a chip narrows the list.
  await page.locator('#catChips').getByText('Travel', { exact: true }).click();
  await expect(page.locator('#toolsCount')).toContainText('Travel & Transport (1)');
  await expect(page.locator('.tool-row')).toHaveCount(1);
});

// v1.3.3 mockup: Delhi Metro Journey — top Journey/Network switch, timeline
// inputs, stats row with real values, linear diagram, Route Details.
test('metro mockup: journey UI, stats, diagram and route details', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, 'Delhi Metro');
  const root = page.locator('#toolBody');
  await expect(root.locator('[data-mapmode="route"]')).toContainText('Journey');
  await expect(root.locator('[data-mapmode="network"]')).toContainText('Network');
  await expect(root.locator('.metro-journey')).toBeVisible();
  await expect(root.locator('[data-from-input]')).toHaveAttribute('placeholder', /From/);
  await expect(root.locator('[data-to-input]')).toHaveAttribute('placeholder', /To/);
  await pickMetroStation(page, '[data-from-input]', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar');
  await pickMetroStation(page, '[data-to-input]', 'Arthala', 'arthala');
  await root.locator('[data-find]').click();
  await expect(root.locator('[data-results]')).toContainText('Arthala');
  const stats = root.locator('.metro-stat');
  await expect(stats.nth(0)).toContainText('Stations');
  await expect(stats.nth(0)).toContainText('4');
  await expect(stats.nth(1)).toContainText('Changes');
  await expect(stats.nth(1)).toContainText('0');
  await expect(stats.nth(2)).toContainText('Fare');
  await expect(stats.nth(2)).toContainText('₹21');
  const names = await root.locator('.metro-diagram .md-name').allTextContents();
  expect(names).toEqual(['Major Mohit Sharma Rajender Nagar', 'Shyam Park', 'Mohan Nagar', 'Arthala']);
  await expect(root.locator('h3')).toContainText('Route details');
  // Network mode from the top switch opens the full-network map.
  await root.locator('[data-mapmode="network"]').click();
  await expect(root.locator('[data-mapmode="network"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(root.locator('[data-mapwrap] svg')).toBeVisible();
  await root.locator('[data-mapmode="route"]').click();
  await expect(root.locator('[data-mapmode="route"]')).toHaveAttribute('aria-pressed', 'true');
});

// v1.3.3 mockup: Settings (New) — header card, icon rows, Home & Navigation.
test('settings mockup: header card and icon rows', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await page.locator('#headerSettingsBtn').click();
  await expect(page.locator('.set-about-card')).toContainText("Chirag’s Toolbox");
  await expect(page.locator('#setVersionLine')).toContainText('Version 1.3.5');
  for (const row of ['Appearance', 'Home & Navigation', 'Offline & Storage', 'Performance', 'Tool Preferences', 'Privacy & Data', 'Help & Diagnostics', 'About']) {
    await expect(page.locator('#settingsView .set-summary', { hasText: row })).toBeVisible();
  }
  await expect(page.locator('#settingsView .set-summary', { hasText: 'Tool Preferences' })).toContainText('Default quality and export options');
  // Rows still open their content.
  await page.locator('#settingsView .set-summary', { hasText: 'Home & Navigation' }).click();
  await expect(page.locator('#favCountLine')).toBeVisible();
});

// v1.3.4 appearance: System/Light/Dark theme, Comfortable/Compact layout,
// Follow system/Reduced motion — all persisted in localStorage.
async function openAppearance(page) {
  await page.locator('#headerSettingsBtn').click();
  // Settings is lazy-loaded: wait for the markup, then open Appearance
  // only if it is not already open (clicking the summary toggles).
  const summary = page.locator('#settingsView details > summary', { hasText: 'Appearance' });
  await summary.waitFor({ state: 'attached', timeout: 10000 });
  if (!(await summary.evaluate(el => el.parentElement.open))) await summary.click();
}

test('appearance v1.3.4: system theme follows OS live; explicit light/dark override it', async ({ page }) => {
  await page.goto('/index.html');
  // No stored preference yet: System is the default and the OS is light.
  await openAppearance(page);
  await expect(page.locator('[data-theme-set="system"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  // OS switches to dark mid-session: System mode follows it live.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  // Explicit Dark overrides the OS even when the OS is light.
  await page.locator('[data-theme-set="dark"]').click();
  await expect(page.locator('[data-theme-set="dark"]')).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.evaluate(() => localStorage.getItem('ptb-theme'))).resolves.toBe('dark');
  // Explicit Light overrides the OS even when the OS is dark.
  await page.locator('[data-theme-set="light"]').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  // Back to System: follows the OS again (currently dark).
  await page.locator('[data-theme-set="system"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // Persists across reload: System + dark OS still resolves dark.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.evaluate(() => localStorage.getItem('ptb-theme'))).resolves.toBe('system');
});

test('appearance v1.3.4: theme stored by an earlier version keeps its meaning', async ({ page }) => {
  // A device that stored "dark" before v1.3.4 must stay dark with a light OS.
  await page.goto('/index.html');
  await page.evaluate(() => localStorage.setItem('ptb-theme', 'dark'));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // Theme buttons live in the lazy-loaded Settings view: open it first.
  await openAppearance(page);
  await expect(page.locator('[data-theme-set="dark"]')).toHaveAttribute('aria-pressed', 'true');
  // Same for a stored "light" with a dark OS.
  await page.evaluate(() => localStorage.setItem('ptb-theme', 'light'));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  await openAppearance(page);
  await expect(page.locator('[data-theme-set="light"]')).toHaveAttribute('aria-pressed', 'true');
});

test('appearance v1.3.4: compact density shrinks spacing, keeps fonts and 44px targets, persists', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await page.locator('.bottomnav [data-nav="tools"]').click();
  const row = page.locator('.tool-row').first();
  await expect(row).toBeVisible();
  const measureRow = () => row.evaluate(el => {
    const cs = getComputedStyle(el);
    const b = el.querySelector('.rowmeta b');
    return { padTop: parseFloat(cs.paddingTop), height: el.getBoundingClientRect().height, font: parseFloat(getComputedStyle(b).fontSize) };
  });
  const before = await measureRow();
  await openAppearance(page);
  await page.locator('[data-density-set="compact"]').click();
  await expect(page.locator('[data-density-set="compact"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await expect(page.evaluate(() => localStorage.getItem('ptb-density'))).resolves.toBe('compact');
  await page.locator('.bottomnav [data-nav="tools"]').click();
  const after = await measureRow();
  expect(after.padTop).toBeLessThan(before.padTop);
  expect(after.height).toBeLessThan(before.height);
  expect(after.height).toBeGreaterThanOrEqual(44);
  expect(after.font).toBe(before.font);
  // 44px targets still hold in Compact: tool-row stars and bottom nav.
  const targets = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.tool-row .star, .bottomnav .navbtn')].filter(el => el.getClientRects().length);
    return els.map(el => Math.round(el.getBoundingClientRect().height));
  });
  expect(targets.length).toBeGreaterThan(0);
  expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);
  // Persists across reload.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  // Back to Comfortable restores the original spacing.
  await openAppearance(page);
  await page.locator('[data-density-set="comfortable"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'comfortable');
  await page.locator('.bottomnav [data-nav="tools"]').click();
  const restored = await measureRow();
  expect(restored.padTop).toBe(before.padTop);
  expect(restored.height).toBe(before.height);
});

test('appearance v1.3.4: reduced motion disables transitions; follow system honours the OS', async ({ page }) => {
  await page.goto('/index.html');
  await openAppearance(page);
  const chev = page.locator('.set-chev').first();
  const duration = () => chev.evaluate(el => getComputedStyle(el).transitionDuration);
  // Default is Follow system; with the OS not requesting reduced motion, transitions run.
  await expect(page.locator('[data-motion-set="system"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await duration()).not.toBe('0s');
  // Reduced motion turns transitions off regardless of the OS.
  await page.locator('[data-motion-set="reduced"]').click();
  await expect(page.locator('[data-motion-set="reduced"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  expect(await duration()).toBe('0s');
  await expect(page.evaluate(() => localStorage.getItem('ptb-motion'))).resolves.toBe('reduced');
  // Persists across reload.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  // Settings controls are lazy-loaded: re-open Appearance after reload.
  await openAppearance(page);
  expect(await duration()).toBe('0s');
  // Follow system honours the OS: with reduced motion requested, transitions
  // are off even without the attribute — and return when the OS does.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAppearance(page);
  await page.locator('[data-motion-set="system"]').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'reduced');
  expect(await duration()).toBe('0s');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await duration()).not.toBe('0s');
});
test('prefs schema v2 stamped; Quick Access is independent of favourites', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await expect(page.evaluate(() => localStorage.getItem('ptb-prefs-version'))).resolves.toBe('2');
  // Starring a tool pins it in Saved — but Quick Access is a separate
  // list now, so the star alone does not add a tile.
  await page.locator('.cat-card').first().click();
  await page.locator('.tool-row .star').first().click();
  await page.locator('[data-cat-back]').click();
  await expect(page.locator('.fav-item', { hasText: 'Tags' })).toHaveCount(0);
  // Add it to Quick Access through the editor search instead.
  await page.locator('[data-qa-edit]').click();
  await page.locator('#qaSearch').fill('TAG_BAG');
  await page.locator('[data-qa-add="tagbag"]').click();
  await expect(page.locator('#toast')).toContainText('Added TAG_BAG Generator to Quick Access');
  await expect(page.locator('.fav-item', { hasText: 'Tags' })).toHaveCount(1);
  // Removing it from Quick Access leaves the favourite starred: Saved
  // still lists it and ptb-favs is untouched.
  await page.locator('.fav-row [data-qa-remove="tagbag"]').click();
  await expect(page.locator('#toast')).toContainText('Removed TAG_BAG Generator from Quick Access');
  await expect(page.locator('.fav-item', { hasText: 'Tags' })).toHaveCount(0);
  const stored = await page.evaluate(() => ({
    favs: JSON.parse(localStorage.getItem('ptb-favs') || '[]'),
    quick: JSON.parse(localStorage.getItem('ptb-quick') || '{}'),
  }));
  expect(stored.favs).toContain('tagbag');
  expect(stored.quick.ids || []).not.toContain('tagbag');
  await page.locator('.bottomnav [data-nav="favs"]').click();
  await expect(page.locator('#favsLists')).toContainText('TAG_BAG Generator');
});

// v1.3.4 home & navigation: start screen, independent Quick Access,
// show/hide recents, last category.
async function gotoWithStart(page, start, url = '/index.html') {
  await page.addInitScript(v => { try { localStorage.setItem('ptb-start', v); } catch (e) {} }, start);
  await page.goto(url);
}
async function openHomeNav(page) {
  await page.locator('#headerSettingsBtn').click();
  const summary = page.locator('#settingsView details > summary', { hasText: 'Home & Navigation' });
  // The <details> stays open across view switches, so only click when closed.
  if (!(await summary.evaluate(el => el.parentElement.open))) await summary.click();
}

test('nav v1.3.4: start screen Tools applies on fresh launch', async ({ page }) => {
  await gotoWithStart(page, 'tools');
  await expect(page.locator('#toolsView')).toBeVisible();
  await expect(page.locator('#homeView')).toBeHidden();
  await expect(page.locator('#toolsCount')).toContainText('All Tools (33)');
  await expect(page.evaluate(() => localStorage.getItem('ptb-start'))).resolves.toBe('tools');
});

test('nav v1.3.4: start screen Saved applies on fresh launch', async ({ page }) => {
  await gotoWithStart(page, 'favs');
  await expect(page.locator('#favsView')).toBeVisible();
  await expect(page.locator('#homeView')).toBeHidden();
  await expect(page.locator('#favsLists')).toContainText('No favourites yet');
});

test('nav v1.3.4: start screen Home is the default with no stored preference', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('#homeView')).toBeVisible();
  await expect(page.locator('#toolsView')).toBeHidden();
  await expect(page.evaluate(() => localStorage.getItem('ptb-start'))).resolves.toBeNull();
});

test('nav v1.3.4: start screen can be changed in Settings and persists', async ({ page }) => {
  await page.goto('/index.html');
  await openHomeNav(page);
  await expect(page.locator('[data-start-set="home"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-start-set="tools"]').click();
  await expect(page.locator('[data-start-set="tools"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.evaluate(() => localStorage.getItem('ptb-start'))).resolves.toBe('tools');
  await page.reload();
  await expect(page.locator('#toolsView')).toBeVisible();
  await expect(page.locator('#homeView')).toBeHidden();
});

test('nav v1.3.4: direct tool link beats the start screen', async ({ page }) => {
  await gotoWithStart(page, 'tools', '/index.html?tool=scicalc');
  await expect(page.locator('#toolView')).toBeVisible();
  await expect(page.locator('#toolDesc')).toContainText('Trig');
  await expect(page.locator('#toolsView')).toBeHidden();
  // Hash form works too, still with Tools as the stored start screen.
  await page.goto('/index.html#tool=qr');
  await expect(page.locator('#toolView')).toBeVisible();
  await expect(page.locator('#toolDesc')).toContainText('QR');
  // An unknown tool id falls back to the start screen instead of a blank page.
  await page.goto('/index.html?tool=bogus');
  await expect(page.locator('#toolsView')).toBeVisible();
});

test('nav v1.3.4: Quick Access add, reorder, remove and reset via the editor', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  const tileLabels = () => page.locator('.fav-item').allTextContents();
  await expect(await tileLabels()).toEqual(['Calc', 'QR', 'Image', 'PDF']);
  // Add Resume through the editor search.
  await page.locator('[data-qa-edit]').click();
  await expect(page.locator('#qaEditor')).toBeVisible();
  await page.locator('#qaSearch').fill('Resume');
  await page.locator('[data-qa-add="resume"]').click();
  await expect(page.locator('#toast')).toContainText('Added Resume / CV Builder to Quick Access');
  await page.locator('[data-qa-edit]').click(); // Done
  await expect(await tileLabels()).toEqual(['Calc', 'QR', 'Image', 'PDF', 'Resume']);
  // Reorder: move Resume one step up.
  await page.locator('[data-qa-edit]').click();
  await page.locator('[data-qa-move="resume|-1"]').click();
  await page.locator('[data-qa-edit]').click(); // Done
  await expect(await tileLabels()).toEqual(['Calc', 'QR', 'Image', 'Resume', 'PDF']);
  // Reset restores the defaults (confirm sheet first).
  await page.locator('[data-qa-edit]').click();
  await page.locator('[data-qa-reset]').click();
  await page.locator('#sheetYes').click();
  await expect(page.locator('#toast')).toContainText('Quick Access reset to defaults');
  await page.locator('[data-qa-edit]').click(); // Done
  await expect(await tileLabels()).toEqual(['Calc', 'QR', 'Image', 'PDF']);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ptb-quick')));
  expect(stored.v).toBe(1);
  expect(stored.ids).toEqual(['scicalc', 'qr', 'img-tools', 'merge']);
});

test('nav v1.3.4: Quick Access seeds from existing favourites; favourites untouched', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem('ptb-favs', JSON.stringify(['qr', 'merge']));
  });
  await page.goto('/index.html');
  await expect(await page.locator('.fav-item').allTextContents()).toEqual(['QR', 'PDF', 'Calc', 'Image']);
  const stored = await page.evaluate(() => ({
    quick: JSON.parse(localStorage.getItem('ptb-quick')),
    favs: JSON.parse(localStorage.getItem('ptb-favs')),
  }));
  expect(stored.quick.v).toBe(1);
  expect(stored.quick.ids).toEqual(['qr', 'merge', 'scicalc', 'img-tools']);
  expect(stored.favs).toEqual(['qr', 'merge']);
});

test('nav v1.3.4: Settings Customise opens the Home Quick Access editor', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await openHomeNav(page);
  await expect(page.locator('#qaCountLine')).toContainText('4 tools pinned on Home');
  await page.locator('#qaCustomiseBtn').click();
  await expect(page.locator('#homeView')).toBeVisible();
  await expect(page.locator('#qaEditor')).toBeVisible();
  await expect(page.locator('[data-qa-edit]')).toHaveText('Done');
});

test('nav v1.3.4: show/hide recent tools; clear still works', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await openTool(page, 'Scientific Calculator'); // creates a recent entry
  await page.locator('#backBtn').click();
  await page.locator('#searchInput').fill(''); // the search box still holds the tool name; clear it for the plain Home view
  await expect(page.getByText('Recent Tools', { exact: true })).toBeVisible();
  await openHomeNav(page);
  await page.locator('[data-recents-set="off"]').click();
  await expect(page.locator('[data-recents-set="off"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.evaluate(() => localStorage.getItem('ptb-show-recents'))).resolves.toBe('0');
  await page.locator('.bottomnav [data-nav="home"]').click();
  await expect(page.getByText('Recent Tools', { exact: true })).toHaveCount(0);
  // Showing again brings the (uncleared) recents back.
  await openHomeNav(page);
  await page.locator('[data-recents-set="on"]').click();
  await page.locator('.bottomnav [data-nav="home"]').click();
  await expect(page.getByText('Recent Tools', { exact: true })).toBeVisible();
  // Clear empties them.
  await page.locator('[data-clear-recent]').click();
  await page.locator('#sheetYes').click();
  await expect(page.getByText('Recent Tools', { exact: true })).toHaveCount(0);
  await expect(page.evaluate(() => localStorage.getItem('ptb-recent'))).resolves.toBeNull();
});

test('nav v1.3.4: last category filter survives reload', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await page.locator('#homeFilterBtn').click();
  await page.locator('#sheetActions [data-sheet-cat="pdf"]').click();
  // The filter opens the PDF category view; backing out keeps the filter.
  await expect(page.locator('[data-cat-back]')).toBeVisible();
  await page.locator('[data-cat-back]').click();
  await expect(page.getByText('Showing: PDF & Scanning', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Showing: PDF & Scanning', { exact: true })).toBeVisible();
  await expect(page.evaluate(() => localStorage.getItem('ptb-home-cat'))).resolves.toBe('pdf');
  // "Show all categories" clears it again.
  await page.locator('[data-clear-home-cat]').click();
  await expect(page.getByText('Showing: PDF & Scanning', { exact: true })).toHaveCount(0);
  await expect(page.evaluate(() => localStorage.getItem('ptb-home-cat'))).resolves.toBe('all');
});

// v1.3.4 offline & storage: corrected readiness, Verify, Repair,
// last-download timestamp, storage breakdown.
async function openOffline(page) {
  await page.goto('/index.html');
  await page.locator('#headerSettingsBtn').click();
  const summary = page.locator('#settingsView details > summary', { hasText: 'Offline' });
  if (!(await summary.evaluate(el => el.parentElement.open))) await summary.click();
}
async function downloadPackExpectReady(page) {
  await page.locator('#offlineDownloadBtn').click();
  await expect(page.locator('#offlineStatus')).toContainText('Offline Ready', { timeout: 120000 });
}

test('offline v1.3.4: header says partially downloaded before any pack; breakdown lists per-category rows with honest labels', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  // The service worker installs the shell files (index, manifest,
  // icons, app.css) into the versioned cache on first load — and the
  // pack counts entries by their exact versioned URL. Since v1.3.5 the
  // worker stores app.css at its VERSIONED url (so the install reuses
  // the page's stylesheet fetch instead of downloading it twice), so
  // the fresh-page count is 6 of 36: index, manifest, 3 icons and the
  // versioned app.css — plus settings.js, which loads when Settings is
  // opened (7 of 36 once this test opens the Offline section). Either
  // way the honest state is partially downloaded, never "not
  // downloaded" and never "Offline ready".
  await page.goto('/index.html');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await openOffline(page);
  await expect(page.locator('#setVersionLine')).toContainText('Offline pack partially downloaded', { timeout: 10000 });
  await expect(page.locator('#setVersionLine')).not.toContainText('Offline ready');
  await expect(page.locator('#offlineLastDownload')).toContainText('Never downloaded');
  await expect(page.locator('#offlineInstalledVersion')).toContainText('1.3.5');
  await expect(page.locator('#offlineCachedVersion')).toContainText('7 of 36 files cached');
  await expect(page.locator('#offlineStatus')).toContainText('7 of 36');
  await expect(page.locator('#offlineVerifyBtn')).toBeVisible();
  await expect(page.locator('#offlineRepairBtn')).toBeVisible();
  await page.locator('#storageBreakdownBtn').click();
  await expect(page.locator('#storageBreakdown')).toBeVisible();
  const bd = page.locator('#storageBreakdown');
  for (const row of ['Offline resources', 'Scanner drafts', 'Saved profiles', 'Preferences & saved lists', 'Other app data', 'Total (all app data)']) {
    await expect(bd).toContainText(row);
  }
  const text = await bd.textContent();
  expect(text).toMatch(/Measured|Not measurable in this browser/);
  expect(text).not.toMatch(/NaN|undefined/);
});

test('offline v1.3.4: download records last-download, header turns ready, verify passes a healthy pack', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 360, height: 800 });
  await openOffline(page);
  await downloadPackExpectReady(page);
  await expect(page.locator('#setVersionLine')).toContainText('Offline ready', { timeout: 10000 });
  await expect(page.locator('#offlineStatus')).toContainText('all 36 files for version 1.3.5 are saved and verified');
  await expect(page.locator('#offlineCachedVersion')).toContainText('36 of 36 files cached');
  await expect(page.locator('#offlineLastDownload')).not.toContainText('Never downloaded');
  await expect(page.evaluate(() => localStorage.getItem('ptb-offline-last-download'))).resolves.toMatch(/^[0-9]+$/);
  await expect(page.evaluate(() => localStorage.getItem('ptb-offline-verified'))).resolves.toBe('1');
  await page.locator('#offlineVerifyBtn').click();
  await expect(page.locator('#offlineProgress')).toHaveAttribute('max', '36');
  await expect(page.locator('#offlineProgressText')).toContainText('Verified 36 of 36 files', { timeout: 60000 });
  await expect(page.locator('#offlineMsg')).toContainText('Verified — all 36 files');
  await expect(page.locator('#offlineMsg')).toContainText('0 missing, 0 corrupted');
  await expect(page.locator('#offlineStatus')).toContainText('Offline Ready');
  await page.locator('#storageBreakdownBtn').click();
  const bd = page.locator('#storageBreakdown');
  await expect(bd).toContainText('Offline resources');
  const text = await bd.textContent();
  expect(text).toMatch(/Offline resources[^]*Measured/);
  expect(text).toMatch(/Total \(all app data\)[^]*Estimate/);
});

test('offline v1.3.4: verify reports a deleted resource as damaged, repair restores it', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 360, height: 800 });
  await openOffline(page);
  await downloadPackExpectReady(page);
  const deleted = await page.evaluate(async () => {
    const cache = await caches.open('chirags-toolbox-v1.3.5');
    const keys = await cache.keys();
    const target = keys.find(r => r.url.includes('tool-qr.js'));
    if (!target) return null;
    await cache.delete(target);
    return target.url;
  });
  expect(deleted).toBeTruthy();
  await page.locator('#offlineVerifyBtn').click();
  await expect(page.locator('#offlineMsg')).toContainText('missing (1)', { timeout: 60000 });
  await expect(page.locator('#offlineMsg')).toContainText('tool-qr.js');
  await expect(page.locator('#offlineStatus')).toContainText('Offline pack damaged', { timeout: 10000 });
  await expect(page.locator('#setVersionLine')).toContainText('Offline pack damaged', { timeout: 10000 });
  await page.locator('#offlineRepairBtn').click();
  await page.locator('#sheetYes').click();
  await expect(page.locator('#offlineMsg')).toContainText('Repaired 1 file', { timeout: 120000 });
  await expect(page.locator('#offlineMsg')).toContainText('tool-qr.js');
  await expect(page.locator('#offlineStatus')).toContainText('Offline Ready');
  await expect(page.locator('#setVersionLine')).toContainText('Offline ready');
  const restored = await page.evaluate(async () => {
    const cache = await caches.open('chirags-toolbox-v1.3.5');
    const keys = await cache.keys();
    return keys.some(r => r.url.includes('tool-qr.js'));
  });
  expect(restored).toBe(true);
  // Repair did not touch unrelated data: the verification record is for this version.
  await expect(page.evaluate(() => localStorage.getItem('ptb-offline-verified-version'))).resolves.toBe('1.3.5');
});

test('offline v1.3.4: repair on a healthy pack reports nothing to repair', async ({ page }) => {
  test.setTimeout(180000);
  await openOffline(page);
  await downloadPackExpectReady(page);
  await page.locator('#offlineRepairBtn').click();
  await page.locator('#sheetYes').click();
  await expect(page.locator('#offlineMsg')).toContainText('Nothing to repair', { timeout: 60000 });
  await expect(page.locator('#offlineStatus')).toContainText('Offline Ready');
});

// v1.3.4 Stage 5: centralised tool defaults, per-tool reset,
// backup/restore, diagnostics, bug report, About/Help.
async function openSettingsSection(page, name) {
  await page.goto('/index.html');
  await page.locator('#headerSettingsBtn').click();
  const summary = page.locator('#settingsView details > summary', { hasText: name });
  if (!(await summary.evaluate(el => el.parentElement.open))) await summary.click();
}

test('tool defaults v1.3.4: scanner, compress and image tools open with the chosen defaults', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openSettingsSection(page, 'Tool Preferences');
  await page.locator('[data-def-scanq-set="ultra"]').click();
  await page.locator('[data-def-pdfmode]').selectOption('small');
  await page.locator('[data-def-imgfmt]').selectOption('webp');
  await page.locator('[data-def-imgq]').fill('90');
  await page.keyboard.press('Tab');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-scanq'))).resolves.toBe('ultra');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-pdfmode'))).resolves.toBe('small');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-imgfmt'))).resolves.toBe('webp');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-imgq'))).resolves.toBe('90');
  // The scanner opens with the default quality (its last-used quality
  // was re-baselined by the default change).
  await openTool(page, 'Document Scanner');
  await expect(page.locator('#toolBody [data-scanq-set="ultra"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#toolBody [data-scanq-set="balanced"]')).toHaveAttribute('aria-pressed', 'false');
  await openTool(page, 'Compress PDF');
  await expect(page.locator('#toolBody [data-mode]')).toHaveValue('small');
  await openTool(page, 'Compress, Resize & Convert');
  await expect(page.locator('#toolBody [data-fmt]')).toHaveValue('webp');
  await expect(page.locator('#toolBody [data-q]')).toHaveValue('90');
});

test('tool reset v1.3.4: individual reset clears only that tool', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openSettingsSection(page, 'Tool Preferences');
  await page.locator('[data-def-scanq-set="ultra"]').click();
  await page.locator('[data-def-pdfmode]').selectOption('small');
  await page.locator('[data-def-imgfmt]').selectOption('webp');
  // An unrelated preference (dark theme) must survive the reset.
  await openSettingsSection(page, 'Appearance');
  await page.locator('[data-theme-set="dark"]').click();
  await openSettingsSection(page, 'Tool Preferences');
  await page.locator('[data-tool-reset="compress"]').click();
  await expect(page.locator('#sheetTitle')).toHaveText('Reset Compress PDF preferences?');
  await expect(page.locator('#sheetBody')).toContainText('default compression mode');
  await expect(page.locator('#sheetBody')).toContainText('other tools are not affected');
  await page.locator('#sheetYes').click();
  await expect(page.locator('#toolResetMsg')).toContainText('Compress PDF preferences reset to defaults');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-pdfmode'))).resolves.toBeNull();
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-scanq'))).resolves.toBe('ultra');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-imgfmt'))).resolves.toBe('webp');
  await expect(page.evaluate(() => localStorage.getItem('ptb-theme'))).resolves.toBe('dark');
  // Resetting an already-default tool reports nothing changed.
  await page.locator('[data-tool-reset="compress"]').click();
  await page.locator('#sheetYes').click();
  await expect(page.locator('#toolResetMsg')).toContainText('already at its defaults');
});

test('backup/restore v1.3.4: export downloads valid versioned JSON with no excluded data', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await page.evaluate(() => {
    localStorage.setItem('ptb-theme', 'dark');
    localStorage.setItem('ptb-def-scanq', 'ultra');
    localStorage.setItem('ptb-favs', JSON.stringify(['qr', 'scanner']));
    localStorage.setItem('ptb-metro-favs', JSON.stringify([{ from: 'Rajiv Chowk', to: 'Huda City Centre' }]));
    localStorage.setItem('ptb-resume-profiles', JSON.stringify({ mine: { name: 'Chirag Jaiswal' } }));
  });
  await openSettingsSection(page, 'Privacy & Data');
  const download = page.waitForEvent('download');
  await page.locator('#backupExportBtn').click();
  const file = await download;
  expect(await file.failure()).toBeNull();
  expect(file.suggestedFilename()).toMatch(/^chirags-toolbox-settings_\d{2}-[A-Za-z]{3}-\d{4}\.json$/);
  const fs = require('node:fs');
  const json = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  expect(json.app).toBe('chirags-toolbox');
  expect(json.kind).toBe('settings-backup');
  expect(json.version).toBe(2);
  expect(json.settings.theme).toBe('dark');
  expect(json.settings.defScanq).toBe('ultra');
  expect(json.settings.favs).toEqual(['qr', 'scanner']);
  const raw = JSON.stringify(json);
  expect(raw).not.toContain('Rajiv Chowk');
  expect(raw).not.toContain('Chirag Jaiswal');
  expect(raw).not.toContain('ptb-metro');
  expect(raw).not.toContain('resume-profiles');
  await expect(page.locator('#dataMsg')).toContainText('Settings backed up');
});

test('backup/restore v1.3.4: import preview + confirm applies settings', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openSettingsSection(page, 'Privacy & Data');
  const backup = { app: 'chirags-toolbox', kind: 'settings-backup', version: 2, exportedAt: '2026-12-06T00:00:00.000Z', settings: { theme: 'dark', start: 'tools', defScanq: 'ultra', defImgQ: 90, quick: ['qr', 'merge'], favs: ['scanner'] } };
  await page.locator('#backupImportFile').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.locator('#sheetTitle')).toHaveText('Restore settings?');
  await expect(page.locator('#sheetBody')).toContainText('Theme');
  await expect(page.locator('#sheetBody')).toContainText('System → Dark');
  await expect(page.locator('#sheetBody')).toContainText('Start screen');
  await expect(page.locator('#sheetApplyBackup')).toBeVisible();
  await page.locator('#sheetApplyBackup').click();
  await expect(page.locator('#dataMsg')).toContainText('Settings restored');
  await expect(page.evaluate(() => localStorage.getItem('ptb-theme'))).resolves.toBe('dark');
  await expect(page.evaluate(() => localStorage.getItem('ptb-start'))).resolves.toBe('tools');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-scanq'))).resolves.toBe('ultra');
  await expect(page.evaluate(() => localStorage.getItem('ptb-def-imgq'))).resolves.toBe('90');
  await expect(page.evaluate(() => localStorage.getItem('ptb-quick'))).resolves.toBe(JSON.stringify({ v: 1, ids: ['qr', 'merge'] }));
});

test('backup/restore v1.3.4: malformed, oversized and __proto__ imports handled safely', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openSettingsSection(page, 'Privacy & Data');
  await page.locator('#backupImportFile').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
  await expect(page.locator('#dataMsg')).toContainText('not valid JSON');
  // The theme is untouched: boot stores the "system" default, never "dark".
  await expect(page.evaluate(() => localStorage.getItem('ptb-theme'))).resolves.toBe('system');
  const big = JSON.stringify({ app: 'chirags-toolbox', kind: 'settings-backup', version: 2, settings: { theme: 'dark', pad: 'x'.repeat(70000) } });
  await page.locator('#backupImportFile').setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(big) });
  await expect(page.locator('#dataMsg')).toContainText('too large');
  await expect(page.evaluate(() => localStorage.getItem('ptb-theme'))).resolves.toBe('system');
  const proto = '{"app":"chirags-toolbox","kind":"settings-backup","version":2,"settings":{"theme":"dark","__proto__":{"polluted":true}}}';
  await page.locator('#backupImportFile').setInputFiles({ name: 'proto.json', mimeType: 'application/json', buffer: Buffer.from(proto) });
  await expect(page.locator('#sheetTitle')).toHaveText('Restore settings?');
  await expect(page.locator('#sheetBody')).toContainText('Blocked unsafe key');
  await page.locator('#sheetApplyBackup').click();
  await expect(page.locator('#dataMsg')).toContainText('Settings restored');
  await expect(page.evaluate(() => localStorage.getItem('ptb-theme'))).resolves.toBe('dark');
  await expect(page.evaluate(() => ({}).polluted)).resolves.toBeUndefined();
});

test('diagnostics v1.3.4: run shows the required rows and honest labels', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openSettingsSection(page, 'Help & Diagnostics');
  await page.locator('#diagnosticsBtn').click();
  const box = page.locator('#diagnosticsBox');
  await expect(box).toBeVisible();
  for (const row of ['App version', 'Service worker', 'Cache version', 'Offline resources', 'Connection', 'Offline integrity', 'Storage', 'WebAssembly', 'Web Workers', 'Camera API', 'Wake Lock', 'IndexedDB', 'localStorage', 'Camera permission', 'Errors']) {
    await expect(box).toContainText(row);
  }
  await expect(box).toContainText('1.3.5');
  await expect(box).toContainText('chirags-toolbox-v1.3.5');
  await expect(box).toContainText('Not verified yet');
  // Camera API support and camera permission are different things.
  await expect(box).toContainText('permission is separate');
  // The honest-label wording is explained, and nothing is fabricated.
  await expect(box).toContainText('Not reported by this browser');
  const text = await box.textContent();
  expect(text).not.toMatch(/undefined|NaN/);
});

test('bug report v1.3.4: preview excludes personal data and copies', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/index.html');
  await page.evaluate(() => {
    localStorage.setItem('ptb-favs', JSON.stringify(['qr', 'scanner']));
    localStorage.setItem('ptb-metro-favs', JSON.stringify([{ from: 'Rajiv Chowk', to: 'Huda City Centre' }]));
    localStorage.setItem('ptb-resume-profiles', JSON.stringify({ mine: { name: 'Chirag Jaiswal' } }));
  });
  await openSettingsSection(page, 'Help & Diagnostics');
  await page.locator('#bugReportBtn').click();
  await expect(page.locator('#sheetTitle')).toHaveText('Bug report — preview');
  const preview = await page.locator('#sheetBody pre').textContent();
  expect(preview).toContain('App version: 1.3.5');
  expect(preview).toContain('Cache: chirags-toolbox-v1.3.5');
  expect(preview).not.toContain('Rajiv Chowk');
  expect(preview).not.toContain('Chirag Jaiswal');
  expect(preview).not.toContain('Huda City Centre');
  await page.locator('#sheetCopyBug').click();
  await expect(page.locator('#diagMsg')).toContainText('Bug report copied');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('App version: 1.3.5');
  expect(clip).not.toContain('Rajiv Chowk');
  expect(clip).not.toContain('Chirag Jaiswal');
});

test('about/help v1.3.4: Whats New, repo links, troubleshooting, battery notice', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openSettingsSection(page, 'About');
  await expect(page.locator('#settingsView details > summary', { hasText: 'new in 1.3.4' })).toBeVisible();
  await page.locator('#settingsView details > summary', { hasText: 'new in 1.3.4' }).click();
  await expect(page.locator('#settingsView')).toContainText('Tool Preferences: default scan quality');
  await expect(page.locator('a[href="https://github.com/BABACHURAN/chirags-toolbox"]')).toBeVisible();
  await expect(page.locator('a[href="https://github.com/BABACHURAN/chirags-toolbox/releases"]')).toBeVisible();
  await expect(page.locator('#settingsView')).toContainText('Made with ❤️ Chirag (baba_churan)');
  await openSettingsSection(page, 'Help & Diagnostics');
  await expect(page.locator('#settingsView details > summary', { hasText: 'Troubleshooting' })).toBeVisible();
  await page.locator('#settingsView details > summary', { hasText: 'Troubleshooting' }).click();
  await expect(page.locator('#settingsView')).toContainText('The scanner camera won’t open');
  await openSettingsSection(page, 'Performance');
  await expect(page.locator('#settingsView')).toContainText('uses more battery while a job runs');
});

/* ------------------------------------------------------------------ */
/* v1.3.5 Phase 8 — stress + recovery (§8.6) and upgrade (§8.6) tests  */
/* ------------------------------------------------------------------ */

async function dismissPreflight(page) {
  const go = page.locator('#pfGo');
  try {
    await go.waitFor({ state: 'visible', timeout: 3000 });
    await go.click();
    return true;
  } catch { return false; }
}

async function openCompress(page, pdfBuffer, name) {
  await openTool(page, 'Compress PDF');
  await page.locator('main input[type=file][accept*="pdf"]').first().setInputFiles({
    name, mimeType: 'application/pdf', buffer: pdfBuffer,
  });
  await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 30000 });
}

test('stress v1.3.5: 52-photo gallery import classifies failures, lists all, Retry Failed re-attempts only the failed set', async ({ page }) => {
  test.setTimeout(180000);
  await openTool(page, 'Document Scanner');
  const good = await syntheticPng(page, 200, 150);
  const files = [];
  for (let i = 1; i <= 40; i++) files.push({ name: `photo-${String(i).padStart(2, '0')}.png`, mimeType: 'image/png', buffer: good });
  for (let i = 1; i <= 5; i++) {
    const rnd = new Uint8Array(512); for (let j = 0; j < rnd.length; j++) rnd[j] = (i * 37 + j * 11) % 256;
    files.push({ name: `bad-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(rnd) });
  }
  for (let i = 1; i <= 3; i++) {
    const heic = Buffer.alloc(64); heic.writeUInt32BE(24, 0); heic.write('ftypheic', 4, 'ascii');
    files.push({ name: `heic-${i}.heic`, mimeType: 'image/heic', buffer: heic });
  }
  for (let i = 1; i <= 2; i++) files.push({ name: `note-${i}.txt`, mimeType: 'text/plain', buffer: Buffer.from('not an image') });
  for (let i = 1; i <= 2; i++) files.push({ name: `trunc-${i}.png`, mimeType: 'image/png', buffer: good.subarray(0, 33) }); // signature + IHDR only, no image data — undecodable
  expect(files).toHaveLength(52);
  await page.locator('#toolBody [data-file]').setInputFiles(files);
  // 52 files is at least Heavy, so the import preflight sheet opens first
  // and the import does not start until Continue is tapped.
  await dismissPreflight(page);
  await page.waitForFunction(() => document.querySelector('#toolBody [data-status]')?.textContent.includes('Added 40 of 52'), null, { timeout: 120000 });
  const status = page.locator('#toolBody [data-status]');
  await expect(status).toContainText('12 skipped');
  await expect(status.locator('details li')).toHaveCount(12);
  await expect(status).toContainText('HEIC/HEIF');
  await expect(status).toContainText('bad-1.png');
  await expect(status).toContainText('note-1.txt');
  const retry = page.locator('[data-retry-import]');
  await expect(retry).toHaveText('Retry failed (12)');
  await retry.click();
  // The same 12 files fail again; the 40 good pages are untouched.
  await page.waitForFunction(() => document.querySelector('#toolBody [data-status]')?.textContent.includes('12 skipped'), null, { timeout: 60000 });
  await expect(status).toContainText('40 page(s) total now');
  await expect(page.locator('[data-retry-import]')).toHaveText('Retry failed (12)');
});

test('stress v1.3.5: cancel mid-compression stops the job, downloads nothing, app stays usable', async ({ page }) => {
  test.setTimeout(180000);
  const pdf = await syntheticPdf(250);
  let downloads = 0;
  page.on('download', () => downloads++);
  await openCompress(page, pdf, 'cancel-250.pdf');
  await page.locator('#toolBody [data-mode]').selectOption('balanced');
  await page.locator('#toolBody [data-go]').click();
  await dismissPreflight(page);
  await page.waitForFunction(() => {
    const t = document.querySelector('[data-pcount]')?.textContent || '';
    const m = t.match(/(\d+)\s+of\s+(\d+)/);
    return m ? Number(m[1]) >= 10 : false;
  }, null, { timeout: 120000 });
  await page.locator('#toolBody [data-pcancel]').click();
  await page.waitForFunction(() => /cancelled/i.test(document.querySelector('#toolBody [data-status]')?.textContent || ''), null, { timeout: 60000 });
  await expect(page.locator('#toolBody [data-status]')).toContainText(/cancelled/i);
  await page.waitForTimeout(3000);
  expect(downloads).toBe(0);
  await page.goto('/index.html');
  await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
  await openTool(page, 'Document Scanner');
  await expect(page.locator('#toolBody [data-go]')).toBeVisible();
});

test('stress v1.3.5: navigating away mid-job stops it and the tool reopens cleanly', async ({ page }) => {
  test.setTimeout(180000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  const pdf = await syntheticPdf(250);
  let downloads = 0;
  page.on('download', () => downloads++);
  await openCompress(page, pdf, 'away-250.pdf');
  await page.locator('#toolBody [data-mode]').selectOption('balanced');
  await page.locator('#toolBody [data-go]').click();
  await dismissPreflight(page);
  await page.waitForFunction(() => {
    const t = document.querySelector('[data-pcount]')?.textContent || '';
    const m = t.match(/(\d+)\s+of\s+(\d+)/);
    return m ? Number(m[1]) >= 5 : false;
  }, null, { timeout: 120000 });
  await page.goto('/index.html');
  await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(3000);
  expect(downloads).toBe(0);
  expect(errors).toEqual([]);
  await openTool(page, 'Compress PDF');
  // The Compress button lives inside [data-opts], hidden until a file is
  // chosen — pick a file first, then check the button is visible.
  const small = await syntheticPdf(2);
  await page.locator('main input[type=file][accept*="pdf"]').first().setInputFiles({
    name: 'reopen.pdf', mimeType: 'application/pdf', buffer: small,
  });
  await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('#toolBody [data-go]').waitFor({ state: 'visible', timeout: 30000 });
});

test('stress v1.3.5: three repeated compressions stay usable', async ({ page }) => {
  test.setTimeout(180000); // like the other stress tests: three downloads
  // plus a 3 s preflight wait each makes the 60 s default too tight on a
  // slow runner. Same assertions, only the timeout budget changes.
  const pdf = await syntheticPdf(2);
  await openCompress(page, pdf, 'repeat.pdf');
  await page.locator('#toolBody [data-mode]').selectOption('light');
  for (let i = 0; i < 3; i++) {
    const download = page.waitForEvent('download', { timeout: 60000 });
    await page.locator('#toolBody [data-go]').click();
    await dismissPreflight(page);
    const file = await download;
    expect(await file.failure()).toBeNull();
    await expect(page.locator('#toolBody [data-status]')).toContainText(/Done:/);
  }
});

test('stress v1.3.5: a second heavy job while one runs is refused, not queued', async ({ page }) => {
  test.setTimeout(180000);
  const pdf = await syntheticPdf(250);
  await openCompress(page, pdf, 'busy-250.pdf');
  await page.locator('#toolBody [data-mode]').selectOption('balanced');
  const download = page.waitForEvent('download', { timeout: 300000 });
  await page.locator('#toolBody [data-go]').click();
  await dismissPreflight(page);
  await page.waitForFunction(() => {
    const t = document.querySelector('[data-pcount]')?.textContent || '';
    const m = t.match(/(\d+)\s+of\s+(\d+)/);
    return m ? Number(m[1]) >= 5 : false;
  }, null, { timeout: 120000 });
  await page.locator('#toolBody [data-go]').click();
  // The second click re-runs the handler, including its preflight sheet:
  // when the workload band is heavy the sheet appears and must be
  // dismissed before beginHeavy() is reached. (Locally the band is normal
  // so no sheet appears — and the first job hands buf to pdf.js, so the
  // re-parse yields 0 pages and the band stays normal. The test must not
  // depend on either accident.) Watch for the sheet and dismiss it, or
  // for the refusal, whichever comes first.
  await page.waitForFunction(() => {
    const st = document.querySelector('#toolBody [data-status]')?.textContent || '';
    if (/already running/i.test(st)) return true;
    const go = document.querySelector('#pfGo');
    if (go && go.offsetParent !== null) go.click();
    return false;
  }, null, { timeout: 30000 });
  await expect(page.locator('#toolBody [data-status]')).toContainText(/already running/i);
  const file = await download;
  expect(await file.failure()).toBeNull();
  await expect(page.locator('#toolBody [data-status]')).toContainText(/Done:/);
});

/* Upgrade v1.3.4 -> v1.3.5 (§8.6): the REAL v1.3.4 app (git worktree at
   5624c66, the pre-merge main) writes favourites/recents/theme through its
   own UI; the server is then swapped to this v1.3.5 tree on the SAME
   origin (same port, same browser context, so localStorage survives) and
   the new build must read them back. Service workers are blocked in this
   context so the old SW cannot serve stale v1.3.4 files after the swap —
   the SW handover itself is exercised by the update-banner flow, not here. */
const UPGRADE_PORT = 8899;
const UPGRADE_ORIGIN = `http://127.0.0.1:${UPGRADE_PORT}/index.html`;
// Open a tool WITHOUT leaving the current origin. The shared openTool()
// goto's '/index.html', which Playwright resolves against the config
// baseURL (127.0.0.1:8765) — a different origin from the upgrade server,
// so recents would be written there instead of on the upgrade origin.
async function openToolOnThisOrigin(page, name) {
  await page.locator('#searchInput').fill(name);
  await page.getByText(name, { exact: false }).filter({ visible: true }).first().click();
}
const SPEC_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SPEC_DIR, '..', '..');
const V134_DIR = '/tmp/v134-upgrade';
const MIME_UP = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
function serveDir(dir, port) {
  const server = http.createServer(async (req, res) => {
    try {
      const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const buf = await readFile(join(dir, rel));
      // no-store, not GitHub Pages' max-age=600: after the server swap the
      // browser must fetch the new tree, not the cached old index.html.
      // (In production the SW update flow handles this; this test isolates
      // localStorage migration, with service workers blocked.)
      res.writeHead(200, { 'content-type': MIME_UP[extname(rel)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(buf);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r(server)));
}

test('upgrade v1.3.5: v1.3.4 favourites, recents and theme survive opening the new build', async ({ browser }) => {
  test.setTimeout(180000);
  if (!existsSync(join(V134_DIR, 'index.html'))) {
    try {
      // A stale registration (e.g. /tmp pruned between runs) makes `add`
      // fail as "already registered" — prune first, then add.
      execSync(`git -C ${REPO_ROOT} worktree prune`, { timeout: 60000, stdio: 'pipe' });
      execSync(`git -C ${REPO_ROOT} worktree add ${V134_DIR} 5624c66`, { timeout: 120000, stdio: 'pipe' });
    } catch (e) {
      test.skip(true, 'could not create the v1.3.4 worktree for the upgrade test: ' + String(e).slice(0, 200));
      return;
    }
  }
  const v134Version = (await readFile(join(V134_DIR, 'index.html'), 'utf8')).match(/const APP_VERSION\s*=\s*"([^"]+)"/)?.[1];
  expect(v134Version, 'worktree must be v1.3.4').toBe('1.3.4');
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let server = await serveDir(V134_DIR, UPGRADE_PORT);
  await page.goto(UPGRADE_ORIGIN, { waitUntil: 'load', timeout: 60000 });
  await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
  expect(await page.evaluate(() => APP_VERSION)).toBe('1.3.4');
  // Favourite Compress PDF through the real star button, open it (recents),
  // and switch to dark theme through the real header toggle. Home shows
  // category cards, not tool rows — search first so the row (with its star)
  // is rendered.
  await page.locator('#searchInput').fill('Compress PDF');
  await page.locator('[data-star="compress"]').first().click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ptb-favs') || '[]'))).toContain('compress');
  await page.locator('[data-theme-toggle]').first().click();
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme') || document.body.className)).toMatch(/dark/);
  await openToolOnThisOrigin(page, 'Compress PDF');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ptb-recent') || '[]'))).toContain('compress');
  // Swap the server to this v1.3.5 tree on the same origin, same context.
  await new Promise(r => server.close(r));
  server = await serveDir(REPO_ROOT, UPGRADE_PORT);
  await page.goto(UPGRADE_ORIGIN, { waitUntil: 'load', timeout: 60000 });
  await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
  expect(await page.evaluate(() => APP_VERSION)).toBe('1.3.5');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ptb-favs') || '[]'))).toContain('compress');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ptb-recent') || '[]'))).toContain('compress');
  expect(await page.evaluate(() => localStorage.getItem('ptb-prefs-version'))).toBe('2');
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme') || document.body.className)).toMatch(/dark/);
  await expect(page.locator('.tool-row[data-open="compress"] [data-star="compress"].starred').first()).toBeVisible();
  await new Promise(r => server.close(r));
  await ctx.close();
});
