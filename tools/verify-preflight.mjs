// Dev-only verification (v1.3.5 post-review, Task 3): adaptive workload
// protection across every heavy tool in spec §2.2.
// For each tool: load a Normal input and a Heavy/Unsafe input, record
// whether the preflight sheet appears (band from its title), whether
// Safe Mode is offered and works, whether Cancel works, and whether the
// app stays usable afterwards. Tools with no preflightSheet call in code
// are recorded as gaps with their actual guard (beginHeavy / cancel).
// Usage: node tools/verify-preflight.mjs --dir <app-dir> --out <json>
// Exits 0 even when gaps are found (they are evidence, not a crash);
// the JSON records every case honestly.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const HERE = dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };

const args = { dir: null, out: null, port: 8771 };
for (let i = 0; i < process.argv.length; i++) {
  const k = process.argv[i];
  if (k === '--dir') args.dir = resolve(process.argv[++i]);
  else if (k === '--out') args.out = resolve(process.argv[++i]);
  else if (k === '--port') args.port = Number(process.argv[++i]);
}
if (!args.dir || !args.out) throw new Error('usage: node tools/verify-preflight.mjs --dir <app-dir> --out <json>');

const FIX = join(HERE, '..', 'benchmarks', 'fixtures');
const results = [];
function record(r) { results.push(r); console.log(JSON.stringify(r)); }

async function serve(dir, port) {
  const server = http.createServer(async (req, res) => {
    try {
      const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const data = await readFile(join(dir, rel));
      res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream', 'cache-control': 'public, max-age=600' });
      res.end(data);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return server;
}
async function waitHomeReady(page) {
  await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('.cat-card, .tool-row').first().waitFor({ state: 'visible', timeout: 30000 });
}
async function openTool(page, name) {
  await page.locator('#searchInput').fill(name);
  await page.getByText(name, { exact: false }).filter({ visible: true }).first().click();
}
async function goHome(page, base) {
  await page.goto(base, { waitUntil: 'load', timeout: 60000 });
  await waitHomeReady(page);
}
// After clicking [data-go]: wait for the preflight sheet OR the job
// starting/done. Returns what actually happened (never assumes).
async function observeGo(page, timeoutMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await page.evaluate(() => {
      const go = document.querySelector('#pfGo');
      if (go && go.offsetParent !== null) {
        return { sheet: true, title: document.querySelector('#sheetTitle')?.textContent || '', safe: !!document.querySelector('#pfSafe'), cancel: !!document.querySelector('#pfCancel'), goLabel: go.textContent || '' };
      }
      const pc = document.querySelector('[data-pcount]');
      if (pc && pc.textContent.trim()) return { started: true };
      const st = document.querySelector('#toolBody [data-status]')?.textContent || '';
      if (/Done:|cancelled|failed/i.test(st)) return { done: true, status: st.slice(0, 160) };
      return {};
    }).catch(() => ({}));
    if (s.sheet || s.started || s.done) return { ...s, waitMs: Date.now() - t0 };
    await new Promise(r => setTimeout(r, 100));
  }
  return { timeout: true, waitMs: Date.now() - t0 };
}
async function sheetAction(page, action) {
  // action: 'cancel' | 'safe' | 'go'
  const sel = action === 'cancel' ? '#pfCancel' : action === 'safe' ? '#pfSafe' : '#pfGo';
  await page.locator(sel).click();
}
async function waitStatus(page, re, timeoutMs = 120000) {
  try {
    await page.waitForFunction((reSrc) => {
      const t = document.querySelector('#toolBody [data-status]')?.textContent || '';
      return new RegExp(reSrc, 'i').test(t);
    }, re.source, { timeout: timeoutMs });
    return (await page.locator('#toolBody [data-status]').textContent().catch(() => '')) || '';
  } catch { return (await page.locator('#toolBody [data-status]').textContent().catch(() => '')) || ''; }
}
async function appUsable(page, base) {
  try {
    await goHome(page, base);
    await openTool(page, 'Document Scanner');
    return await page.locator('#toolBody [data-go]').waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false);
  } catch { return false; }
}
async function noDownloadWithin(page, ms) {
  // True when no download fires within ms (used after Cancel).
  try { await page.waitForEvent('download', { timeout: ms }); return false; } catch { return true; }
}

async function main() {
  const server = await serve(args.dir, args.port);
  const base = `http://127.0.0.1:${args.port}/index.html`;
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const viewport = { width: 360, height: 800 };
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await waitHomeReady(page);
    return { ctx, page };
  };
  const pdfInput = (page) => page.locator('main input[type=file][accept*="pdf"]').first();

  // ---- 1. Compress: normal input, no sheet expected ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Compress PDF');
    await pdfInput(page).setInputFiles(join(FIX, 'compress-10.pdf'));
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('#toolBody [data-mode]').selectOption('balanced');
    const dlP = page.waitForEvent('download', { timeout: 120000 });
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page);
    const dl = await dlP.catch(() => null);
    const st = await waitStatus(page, /Done:/, 10000);
    record({ tool: 'PDF Compressor', case: 'normal-10p-balanced', sheetShown: !!obs.sheet, preflightPath: obs.sheet ? 'sheet' : 'none', downloadOk: !!dl, status: st.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF Compressor', case: 'normal-10p-balanced', error: String(e).slice(0, 200) }); }

  // ---- 2. Compress: heavy input, Cancel path ----
  // The 250-page 2 MB file shows NO preflight sheet (Normal band — bands
  // are driven by size, and 2 MB is small), so cancel is exercised here
  // via the progress Cancel button mid-job, not via a sheet.
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Compress PDF');
    await pdfInput(page).setInputFiles(join(FIX, 'compress-250.pdf'));
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 60000 });
    await page.locator('#toolBody [data-mode]').selectOption('balanced');
    const dlP = page.waitForEvent('download', { timeout: 300000 });
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page);
    let cancelWorks = null, status = '';
    if (obs.sheet) {
      await sheetAction(page, 'cancel');
      status = await waitStatus(page, /cancelled/, 30000);
      cancelWorks = /cancelled before it started/i.test(status) && (await noDownloadWithin(page, 3000));
    } else {
      // No sheet: the job is running (250p balanced takes ~8 s). Cancel
      // it from the progress bar and confirm nothing downloads.
      await page.locator('#toolBody [data-pcancel]').waitFor({ state: 'visible', timeout: 30000 });
      await page.locator('#toolBody [data-pcancel]').click();
      status = await waitStatus(page, /cancelled/, 30000);
      cancelWorks = /cancelled/i.test(status) && !(await dlP.catch(() => null));
    }
    record({ tool: 'PDF Compressor', case: 'heavy-250p-cancel', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, safeOffered: obs.safe ?? null, cancelWorks, status: status.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF Compressor', case: 'heavy-250p-cancel', error: String(e).slice(0, 200) }); }

  // ---- 3. Compress: heavy input, Safe Mode path (must complete) ----
  // The 250-page file shows no sheet, so Safe Mode cannot be offered
  // there. Use the 100 MB file, which does trigger the sheet with a Safe
  // button ("Large file — this may take a while").
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Compress PDF');
    await pdfInput(page).setInputFiles(join(FIX, 'large-100mb.pdf'));
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 60000 });
    await page.locator('#toolBody [data-mode]').selectOption('balanced');
    const dlP = page.waitForEvent('download', { timeout: 300000 });
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page);
    if (obs.sheet) await sheetAction(page, 'safe');
    const dl = await dlP.catch(() => null);
    const st = await waitStatus(page, /Done:/, 10000);
    record({ tool: 'PDF Compressor', case: 'heavy-100MB-safe-mode', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, downloadOk: !!dl, safeModeMentioned: /Safe Mode/i.test(st), status: st.slice(0, 200), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF Compressor', case: 'heavy-100MB-safe-mode', error: String(e).slice(0, 200) }); }

  // ---- 4. PDF to Image: 100 pages at 300 DPI ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'PDF to Image');
    await pdfInput(page).setInputFiles(join(FIX, 'compress-100.pdf'));
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 60000 });
    await page.locator('#toolBody [data-dpi]').selectOption('300');
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page);
    let status = '';
    if (obs.sheet) await sheetAction(page, 'go');
    status = await waitStatus(page, /Converted|failed|cancelled/, 180000);
    record({ tool: 'PDF to Image', case: '100p-300dpi', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, status: status.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF to Image', case: '100p-300dpi', error: String(e).slice(0, 200) }); }

  // ---- 5. Merge: two large PDFs, Cancel path ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Merge PDF');
    await page.locator('#toolBody input[type=file]').first().setInputFiles([join(FIX, 'large-50mb.pdf'), join(FIX, 'large-100mb.pdf')]);
    await page.waitForTimeout(2000);
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page, 90000);
    let cancelWorks = null, status = '';
    if (obs.sheet) {
      await sheetAction(page, 'cancel');
      status = await waitStatus(page, /cancelled/, 30000);
      cancelWorks = /cancelled/i.test(status) && (await noDownloadWithin(page, 3000));
    }
    record({ tool: 'PDF Merge', case: '50+100MB-cancel', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, safeOffered: obs.safe ?? null, cancelWorks, status: status.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF Merge', case: '50+100MB-cancel', error: String(e).slice(0, 200) }); }

  // ---- 6. Split: 186 MB file, Cancel path ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Split / Extract Pages');
    await pdfInput(page).setInputFiles(join(FIX, 'large-186mb.pdf'));
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 120000 });
    await page.locator('#toolBody [data-range]').fill('1-3');
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page, 90000);
    let cancelWorks = null, status = '';
    if (obs.sheet) {
      await sheetAction(page, 'cancel');
      status = await waitStatus(page, /cancelled/, 30000);
      cancelWorks = /cancelled/i.test(status) && (await noDownloadWithin(page, 3000));
    }
    record({ tool: 'PDF Split', case: '186MB-extract-cancel', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, safeOffered: obs.safe ?? null, cancelWorks, status: status.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF Split', case: '186MB-extract-cancel', error: String(e).slice(0, 200) }); }

  // ---- 7. Watermark: 50 MB file ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'PDF Watermark');
    await pdfInput(page).setInputFiles(join(FIX, 'large-50mb.pdf'));
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 120000 });
    const dlP = page.waitForEvent('download', { timeout: 300000 });
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page, 90000);
    if (obs.sheet) await sheetAction(page, 'go');
    const dl = await dlP.catch(() => null);
    const st = await waitStatus(page, /Done:|Watermarked|failed|cancelled/, 10000);
    record({ tool: 'PDF Watermark', case: '50MB-text', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, downloadOk: !!dl, status: st.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF Watermark', case: '50MB-text', error: String(e).slice(0, 200) }); }

  // ---- 8. Page Numbers: 50 MB file ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Add Page Numbers');
    await pdfInput(page).setInputFiles(join(FIX, 'large-50mb.pdf'));
    await page.waitForTimeout(1000);
    const dlP = page.waitForEvent('download', { timeout: 300000 });
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page, 90000);
    if (obs.sheet) await sheetAction(page, 'go');
    const dl = await dlP.catch(() => null);
    const st = await waitStatus(page, /Numbered|failed|cancelled/, 10000);
    record({ tool: 'Page Numbers', case: '50MB', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, downloadOk: !!dl, status: st.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'Page Numbers', case: '50MB', error: String(e).slice(0, 200) }); }

  // ---- 9. Scanner: 52-photo import (heavy floor: count >= 30), Cancel ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Document Scanner');
    const root = page.locator('#toolBody');
    await root.locator('[data-go]').waitFor({ state: 'visible', timeout: 30000 });
    const pngs = [await readFile(join(FIX, 'scan-1.png')), await readFile(join(FIX, 'scan-2.png')), await readFile(join(FIX, 'scan-3.png'))];
    const files52 = Array.from({ length: 52 }, (_, i) => ({ name: `photo-${String(i + 1).padStart(2, '0')}.png`, mimeType: 'image/png', buffer: pngs[i % 3] }));
    await root.locator('[data-file]').setInputFiles(files52);
    const obs = await observeGo(page, 60000);
    let cancelWorks = null, status = '';
    if (obs.sheet) {
      await sheetAction(page, 'cancel');
      status = await waitStatus(page, /cancelled/, 30000);
      cancelWorks = /cancelled/i.test(status);
    }
    const count = (await root.locator('[data-pagecount]').textContent().catch(() => '')) || '';
    record({ tool: 'Document Scanner', case: 'import-52-cancel', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, safeOffered: obs.safe ?? null, cancelWorks, status: status.slice(0, 160), pageCountAfterCancel: count, appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'Document Scanner', case: 'import-52-cancel', error: String(e).slice(0, 200) }); }

  // ---- 10. Image Tools: 52-image import, Cancel ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Compress, Resize & Convert');
    const root = page.locator('#toolBody');
    await root.locator('[data-minput]').waitFor({ state: 'attached', timeout: 30000 });
    const pngs = [await readFile(join(FIX, 'scan-1.png')), await readFile(join(FIX, 'scan-2.png')), await readFile(join(FIX, 'scan-3.png'))];
    const files52 = Array.from({ length: 52 }, (_, i) => ({ name: `img-${String(i + 1).padStart(2, '0')}.png`, mimeType: 'image/png', buffer: pngs[i % 3] }));
    await root.locator('[data-minput]').setInputFiles(files52);
    const obs = await observeGo(page, 60000);
    let cancelWorks = null, status = '';
    if (obs.sheet) {
      await sheetAction(page, 'cancel');
      status = await waitStatus(page, /cancelled/, 30000);
      cancelWorks = /cancelled/i.test(status);
    }
    record({ tool: 'Image Tools', case: 'import-52-cancel', sheetShown: !!obs.sheet, sheetTitle: obs.title || null, safeOffered: obs.safe ?? null, cancelWorks, status: status.slice(0, 160), appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'Image Tools', case: 'import-52-cancel', error: String(e).slice(0, 200) }); }

  // ---- 11. Double-submit guard: second [data-go] click mid-job ----
  try {
    const { ctx, page } = await newPage();
    await openTool(page, 'Compress PDF');
    await pdfInput(page).setInputFiles(join(FIX, 'compress-250.pdf'));
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 60000 });
    await page.locator('#toolBody [data-mode]').selectOption('balanced');
    const dlP = page.waitForEvent('download', { timeout: 300000 });
    await page.locator('#toolBody [data-go]').click();
    const obs = await observeGo(page);
    if (obs.sheet) await sheetAction(page, 'go');
    await page.waitForTimeout(500);
    await page.locator('#toolBody [data-go]').click(); // second submit while running
    await page.waitForTimeout(500);
    const st = (await page.locator('#toolBody [data-status]').textContent().catch(() => '')) || '';
    const dl = await dlP.catch(() => null);
    record({ tool: 'PDF Compressor', case: 'double-submit-guard', secondClickStatus: st.slice(0, 160), guardWorked: /already running/i.test(st), downloadOk: !!dl, appUsableAfter: await appUsable(page, base) });
    await ctx.close();
  } catch (e) { record({ tool: 'PDF Compressor', case: 'double-submit-guard', error: String(e).slice(0, 200) }); }

  // ---- 12. Static gaps: tools with no preflightSheet call (code fact) ----
  // File-level grep is wrong for tool-pdf-tools.js (one file holds many
  // tools): Protect/Unlock live there alongside Merge/Split/Compress,
  // which DO call preflightSheet. Check the RENDER["protect"] /
  // RENDER["unlock"] handler bodies specifically.
  const { execFileSync } = await import('node:child_process');
  const noPreflight = [];
  const handlerHasPreflight = (src, id) => {
    const start = src.indexOf(`RENDER["${id}"]`);
    if (start < 0) return null;
    const next = src.indexOf('RENDER["', start + 10);
    const body = next > 0 ? src.slice(start, next) : src.slice(start);
    return body.includes('preflightSheet(');
  };
  for (const [tool, file, handler] of [['PDF Organizer', 'assets/tool-pdf-organizer.js', null], ['PDF N-up', 'assets/tool-pdf-nup.js', null], ['PDF Signature', 'assets/tool-pdf-sign.js', null], ['Protect PDF', 'assets/tool-pdf-tools.js', 'protect'], ['Unlock PDF', 'assets/tool-pdf-tools.js', 'unlock'], ['Passport Photo Studio', 'assets/tool-passport.js', null]]) {
    const src = await readFile(join(args.dir, file), 'utf8');
    const hasPreflight = handler ? handlerHasPreflight(src, handler) : src.includes('preflightSheet(');
    const hasBeginHeavy = src.includes('beginHeavy(');
    const hasCancel = src.includes('data-pcancel') || src.includes('cancelled()');
    noPreflight.push({ tool, file, preflightSheetCall: hasPreflight, beginHeavyCall: hasBeginHeavy, cancelMechanism: hasCancel });
  }
  record({ section: 'static-no-preflight-tools', note: 'Code fact (grep): these tools have no preflightSheet call. Organizer/N-up/Sign have beginHeavy + cancellable progress; Protect/Unlock have beginHeavy + indeterminate progress (qpdf ops, no per-page loop, so no preflight band applies); Passport has its own busy/cancel handling for background removal, no beginHeavy.', tools: noPreflight });

  await browser.close();
  server.close();
  await mkdir(dirname(args.out), { recursive: true });
  await writeFile(args.out, JSON.stringify({ tool: 'tools/verify-preflight.mjs', date: new Date().toISOString(), appDir: args.dir, results }, null, 2) + '\n');
  console.log(`preflight verification done: ${args.out} (${results.length} records)`);
}
main().catch(e => { console.error(e); process.exit(1); });
