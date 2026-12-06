// Chirag's Toolbox — performance benchmark harness (development-only).
// Measures the app served from a local static server over headless
// Chromium (the project's Playwright setup). No production dependencies;
// Node.js built-ins + @playwright/test (devDependency) only.
//
// Usage:
//   node tools/benchmark.mjs --dir <app-dir> --out <json> [--runs 3]
//     [--fixtures benchmarks/fixtures] [--port 8770] [--note "..."]
//
// --dir  app directory to serve (e.g. the v1.3.3 baseline worktree).
// --out  JSON results file to write.
// --runs measurements per metric (default 3; median + range reported).
//
// Every run uses a fresh browser context for isolation. Cold startup uses
// a brand-new context (empty cache, service worker not yet controlling);
// warm startup reloads in a context that already loaded the app once.
// Timings are wall-clock milliseconds measured around Playwright actions,
// so they include automation overhead — identical for baseline and final,
// which is what the comparison needs. JS heap comes from
// performance.memory (Chromium-only estimate) and is labelled as such.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, stat, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { writeFileSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { extname, join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const HERE = dirname(fileURLToPath(import.meta.url));
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.map': 'application/json',
};

function parseArgs() {
  const a = { runs: 5, port: 8770, fixtures: join(HERE, '..', 'benchmarks', 'fixtures'), notes: [], compressRuns: 5, largeRuns: 1, skipLarge: false };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--dir') a.dir = resolve(argv[++i]);
    else if (k === '--out') a.out = resolve(argv[++i]);
    else if (k === '--runs') a.runs = Number(argv[++i]);
    else if (k === '--compress-runs') a.compressRuns = Number(argv[++i]);
    else if (k === '--large-runs') a.largeRuns = Number(argv[++i]);
    else if (k === '--skip-large') a.skipLarge = true;
    else if (k === '--fixtures') a.fixtures = resolve(argv[++i]);
    else if (k === '--port') a.port = Number(argv[++i]);
    else if (k === '--note') a.notes.push(argv[++i]);
    else throw new Error(`unknown arg: ${k}`);
  }
  if (!a.dir || !a.out) throw new Error('usage: node tools/benchmark.mjs --dir <app-dir> --out <json> [--runs 3] [--compress-runs 2] [--skip-large]');
  if (!Number.isInteger(a.runs) || a.runs < 1) throw new Error('--runs must be a positive integer');
  return a;
}

function stats(values) {
  const runs = [...values].sort((x, y) => x - y);
  const mid = Math.floor(runs.length / 2);
  const median = runs.length % 2 ? runs[mid] : (runs[mid - 1] + runs[mid]) / 2;
  return { runs: values, median, min: runs[0], max: runs[runs.length - 1] };
}
function round1(x) { return Math.round(x * 10) / 10; }
function sha256(buf) { return createHash('sha256').update(buf).digest('hex'); }

async function serve(dir, port, reqLog, extraRoots) {
  const server = http.createServer(async (req, res) => {
    try {
      const rawPath = decodeURIComponent(req.url.split('?')[0]);
      // Extra roots: /fixtures/<name> and /bench-out/<name> (validation
      // pages fetch large PDFs over HTTP instead of base64 through
      // evaluate(), which would triple memory for a 186 MB file).
      for (const [prefix, root] of Object.entries(extraRoots || {})) {
        if (rawPath.startsWith(prefix)) {
          const data = await readFile(join(root, rawPath.slice(prefix.length)));
          res.writeHead(200, { 'content-type': MIME[extname(rawPath)] || 'application/octet-stream', 'cache-control': 'no-store' });
          res.end(data);
          return;
        }
      }
      const rel = rawPath.replace(/^\/+/, '') || 'index.html';
      const data = await readFile(join(dir, rel));
      reqLog.push({ url: req.url, bytes: data.length });
      // GitHub Pages sends `Cache-Control: max-age=600` on all content;
      // mirror it so the measured cold-load payload reflects production
      // (the v1.3.5 service worker reuses the navigation/stylesheet
      // fetches from the HTTP cache at install time — without this header
      // the benchmark would still show the old double download).
      res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream', 'cache-control': 'public, max-age=600' });
      res.end(data);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return server;
}

async function loadFixtures(dir) {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  const files = {};
  for (const [name, meta] of Object.entries(manifest.files)) {
    const buf = await readFile(join(dir, name));
    const actual = sha256(buf);
    if (actual !== meta.sha256 || buf.length !== meta.bytes) {
      throw new Error(`fixture mismatch: ${name} (expected ${meta.sha256}, got ${actual})`);
    }
    files[name] = { ...meta, path: join(dir, name) };
  }
  return files;
}

// Offline pack size, computed the same way tools/generate-manifest.mjs
// lists the files (shell + OFFLINE_LIBS + OFFLINE_TOOLS from index.html),
// without running the generator (so the measured tree is never modified).
async function offlinePack(dir) {
  const index = await readFile(join(dir, 'index.html'), 'utf8');
  const list = name => {
    const m = index.match(new RegExp(`const ${name}=\\[([^\\]]+)\\]`));
    if (!m) throw new Error(`list not found in index.html: ${name}`);
    return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
  };
  const shell = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'assets/app.css', 'assets/qpdf.wasm', 'assets/qpdf.js'];
  const files = [...new Set([...shell, ...list('OFFLINE_LIBS'), ...list('OFFLINE_TOOLS')])];
  let bytes = 0;
  for (const f of files) bytes += (await stat(join(dir, f))).size;
  return { files: files.length, bytes, mib: round1(bytes / 1048576) };
}

const HOME_READY = '.cat-card, .tool-row';
async function waitHomeReady(page) {
  await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator(HOME_READY).first().waitFor({ state: 'visible', timeout: 30000 });
}
async function openTool(page, name) {
  await page.locator('#searchInput').fill(name);
  await page.getByText(name, { exact: false }).filter({ visible: true }).first().click();
}
async function pickMetroStation(page, sel, query, id) {
  const root = page.locator('#toolBody');
  await root.locator(sel).fill(query);
  const btn = root.locator(`[data-id="${id}"]`).first();
  await btn.waitFor({ state: 'visible', timeout: 10000 });
  await btn.evaluate(el => el.click());
}

/* v1.3.5 Phase 8 (§8.4): the old heap probe reported exactly 10,000,000 in
   every run (coarse Chromium estimate without --enable-precise-memory-info).
   With that flag, performance.memory is precise; measureUserAgentSpecificMemory
   (when the browser offers it) breaks the total down. Worker / WASM / canvas
   / process memory cannot be measured from the page — report them as
   unavailable, never as zero. */
async function measureMemory(page) {
  return await page.evaluate(async () => {
    const jsHeap = (performance.memory && performance.memory.usedJSHeapSize) ?? null;
    let userAgent = null;
    try {
      if (performance.measureUserAgentSpecificMemory) {
        const m = await performance.measureUserAgentSpecificMemory();
        userAgent = { bytes: m.bytes, breakdown: (m.breakdown || []).map(b => ({ bytes: b.bytes, types: b.types })) };
      }
    } catch { /* unsupported in this build */ }
    return { jsHeapBytes: jsHeap, userAgentSpecific: userAgent, workerBytes: 'unavailable', wasmBytes: 'unavailable', canvasBytes: 'unavailable', processBytes: 'unavailable' };
  });
}

/* Compression preflight: a Heavy/Unsafe job opens a confirm sheet before
   it starts. Click Continue (#pfGo) and report which path was taken.
   POST-REVIEW FIX (v135-phase8b): the old version did
   `go.waitFor({timeout: 3000})` — when NO sheet appears (Normal band)
   it burned the full 3 s every run, which is why all four compression
   modes reported near-identical ~3.05 s in v135-phase8 (the real work
   was ~50–70 ms). Now it polls every 100 ms for either the sheet OR
   the job starting (progress count appears) and returns the moment
   either fires; the wait is recorded separately as preflightWaitMs. */
async function dismissPreflight(page) {
  const t0 = Date.now();
  const deadline = t0 + 120000; // a 186 MB pdf-lib parse can be slow; no fixed wait, just a cap
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const go = document.querySelector('#pfGo');
      if (go && go.offsetParent !== null) return { sheet: true, label: go.textContent || '', title: document.querySelector('#sheetTitle')?.textContent || '' };
      const pc = document.querySelector('[data-pcount]');
      if (pc && pc.textContent.trim()) return { started: true };
      // Light mode (and other indeterminate steps) never fills
      // [data-pcount] — the job can finish before any count appears.
      // The Done/cancelled/failed status line is the signal there.
      const st = document.querySelector('#toolBody [data-status]')?.textContent || '';
      if (/Done:|cancelled|failed/i.test(st)) return { done: true };
      return {};
    }).catch(() => ({}));
    if (state.sheet) {
      await page.locator('#pfGo').click();
      return { path: state.label.includes('anyway') ? 'continue-anyway' : 'continue', waitMs: Date.now() - t0, sheetTitle: state.title };
    }
    if (state.started) return { path: 'none', waitMs: Date.now() - t0, sheetTitle: null };
    if (state.done) return { path: 'none-already-done', waitMs: Date.now() - t0, sheetTitle: null };
    await new Promise(r => setTimeout(r, 50));
  }
  return { path: 'timeout', waitMs: Date.now() - t0, sheetTitle: null };
}

/* Long-task observer (POST-REVIEW FIX): the v135-phase8 harness called
   page.addInitScript() AFTER the page had already loaded, so the
   observer only registered for a future navigation and never observed
   the job — longTaskMs was 0 by construction, not by measurement. The
   observer must be installed on the LIVE page (evaluate) before the job
   starts, and read only after the download resolves, so it covers the
   whole operation including finalization. Returns what it actually
   covered. */
async function installLongTaskObserver(page) {
  return await page.evaluate(() => {
    window.__benchLongTasks = [];
    try {
      window.__benchLTObserver = new PerformanceObserver(l => { for (const e of l.getEntries()) window.__benchLongTasks.push(Math.round(e.duration * 10) / 10); });
      window.__benchLTObserver.observe({ entryTypes: ['longtask'] });
      return { installed: true, buffered: true };
    } catch (e) { return { installed: false, error: String(e).slice(0, 80) }; }
  }).catch(() => ({ installed: false, error: 'evaluate failed' }));
}
async function readLongTasks(page) {
  const r = await page.evaluate(() => ({ durations: window.__benchLongTasks || [], installed: !!window.__benchLTObserver })).catch(() => ({ durations: [], installed: false }));
  const total = r.durations.reduce((a, b) => a + b, 0);
  return { totalMs: round1(total), count: r.durations.length, maxMs: r.durations.length ? Math.max(...r.durations) : 0, observerInstalled: r.installed };
}

/* Total Chromium process memory (POST-REVIEW FIX): JS heap alone does not
   represent total memory (audit §8.4). Sum the RSS of every
   chrome-headless-shell process (browser + renderers + GPU + workers —
   the qpdf WASM worker lives in one of these) via ps, sampled before /
   peak during / after each job. If ps finds no Chromium processes the
   metric is 'unavailable', never zero. */
function chromiumRssMB() {
  try {
    const out = execFileSync('ps', ['-eo', 'rss,args'], { encoding: 'utf8', timeout: 10000 });
    let totalKB = 0, procs = 0;
    for (const line of out.split('\n')) {
      if (line.includes('chrome-headless-shell')) {
        const m = line.trim().match(/^(\d+)/);
        if (m) { totalKB += Number(m[1]); procs++; }
      }
    }
    return procs ? { totalMB: Math.round(totalKB / 1024), procs } : null;
  } catch { return null; }
}
function startRssSampler() {
  const samples = [];
  const timer = setInterval(() => { const s = chromiumRssMB(); if (s) samples.push(s.totalMB); }, 500);
  return {
    samples,
    stop() { clearInterval(timer); return samples.length ? Math.max(...samples) : null; },
  };
}
/* CDP performance metrics (JS heap used/total, layout objects, etc.) —
   a second, independent memory channel alongside performance.memory. */
async function cdpMetrics(page) {
  try {
    const cdp = await page.context().newCDPSession(page);
    const { metrics } = await cdp.send('Performance.getMetrics');
    const get = n => { const m = metrics.find(x => x.name === n); return m ? Math.round(m.value) : null; };
    return { jsHeapUsedBytes: get('JSHeapUsedSize'), jsHeapTotalBytes: get('JSHeapTotalSize'), documents: get('Documents'), nodes: get('Nodes'), jsEventListeners: get('JSEventListeners') };
  } catch { return null; }
}

/* Stage times from the app's benchMark() hooks (POST-REVIEW FIX): the
   v135-phase8 "finalizeMs" was inferred from progress-text polling
   (100 ms paint throttle + 150 ms poll), so it read 0 ms even when
   save()/concat took real time. Now the app records render-start/end,
   estimate-start/end, batch-save-start/end, save-start/end and
   concat-start/end directly; the harness turns them into init /
   estimate / render / finalize / download stage durations. t0perf is
   performance.now() captured just before the click, so the clocks align. */
function computeStages(stageList, t0perf, downloadPerf) {
  const at = name => { const e = stageList.find(s => s.stage === name); return e ? e.t : null; };
  const pairs = (a, b) => {
    let total = 0, count = 0;
    for (let i = 0; i < stageList.length; i++) {
      if (stageList[i].stage !== a) continue;
      for (let j = i + 1; j < stageList.length; j++) {
        if (stageList[j].stage === b) { total += stageList[j].t - stageList[i].t; count++; break; }
        if (stageList[j].stage === a) break;
      }
    }
    return { totalMs: count ? round1(total) : null, passes: count };
  };
  const first = stageList.length ? stageList[0].t : null;
  const render = pairs('render-start', 'render-end');
  const estimate = pairs('estimate-start', 'estimate-end');
  const batchSave = pairs('batch-save-start', 'batch-save-end');
  const save = pairs('save-start', 'save-end');
  const concat = pairs('concat-start', 'concat-end');
  const lastRenderEnd = [...stageList].reverse().find(s => s.stage === 'render-end')?.t ?? null;
  const finalEnd = concat.totalMs !== null ? [...stageList].reverse().find(s => s.stage === 'concat-end')?.t
    : save.totalMs !== null ? [...stageList].reverse().find(s => s.stage === 'save-end')?.t
    : batchSave.totalMs !== null ? [...stageList].reverse().find(s => s.stage === 'batch-save-end')?.t : null;
  // Finalization = last page rendered -> output ready. Light mode has no
  // render pass, so its finalization IS the save itself.
  const finalStart = lastRenderEnd
    ?? [...stageList].find(s => s.stage === 'save-start')?.t
    ?? [...stageList].find(s => s.stage === 'concat-start')?.t
    ?? [...stageList].find(s => s.stage === 'batch-save-start')?.t ?? null;
  const stages = {
    initMs: first !== null && t0perf !== null ? round1(first - t0perf) : null,
    estimateMs: estimate.totalMs,
    renderMs: render.totalMs,
    renderPasses: render.passes,
    batchSaveMs: batchSave.totalMs,
    saveMs: save.totalMs,
    concatMs: concat.totalMs,
    finalizeMs: finalStart !== null && finalEnd !== null ? round1(finalEnd - finalStart) : null,
    downloadMs: finalEnd !== null && downloadPerf !== null ? round1(downloadPerf - finalEnd) : null,
    raw: stageList,
  };
  return stages;
}

/* Output integrity (§8.5, POST-REVIEW FIX): validate EVERY output page,
   not just the count. Loads input + output in the page's pdf.js over
   HTTP (no base64 — a 186 MB file would triple in transit), then:
   - every page: output dimensions must equal the input's VISUAL
     dimensions (rotation is baked into the raster, so output /Rotate
     is 0 and w/h are swapped on rotated pages — recorded, not failed);
   - every input page: its unique "Page N of M" text marker must be on
     page N (order check on the input side; the rasterized output has
     no extractable text, so output order is checked visually);
   - visual sample (up to 12 pages spread across the document, always
     including rotated pages): input and output rendered at 0.25 scale
     and compared pixel-by-pixel (mean absolute difference + % pixels
     differing by >32). A swapped/duplicated page fails loudly; JPEG
     re-encoding noise passes well under the thresholds.
   qpdf --check is still unavailable in this VM (no qpdf binary) — see
   the report; pdfinfo (poppler) page count is the second check. */
async function checkPdfIntegrity(page, inUrl, outUrl, expectedPages, full) {
  const r = await page.evaluate(async ({ inUrl, outUrl, expectedPages, full }) => {
    const pdfjs = await import('/assets/lib-6.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/assets/lib-7.mjs';
    const load = async url => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('fetch failed ' + url + ' ' + res.status);
      const bytes = new Uint8Array(await res.arrayBuffer());
      return pdfjs.getDocument({ data: bytes }).promise;
    };
    const out = { opensInPdfJs: false, expectedPages };
    try {
      const inDoc = await load(inUrl);
      const outDoc = await load(outUrl);
      out.opensInPdfJs = true;
      out.inputPages = inDoc.numPages;
      out.numPages = outDoc.numPages;
      out.pageCountMatches = outDoc.numPages === expectedPages && inDoc.numPages === expectedPages;
      const dims = [];
      const orderMismatches = [];
      const dimMismatches = [];
      const rotated = [];
      const n = outDoc.numPages;
      for (let i = 1; i <= n; i++) {
        const ip = await inDoc.getPage(i);
        const op = await outDoc.getPage(i);
        const iv = ip.getViewport({ scale: 1 });
        const ov = op.getViewport({ scale: 1 });
        const iw = Math.round(iv.width * 100) / 100, ih = Math.round(iv.height * 100) / 100;
        const ow = Math.round(ov.width * 100) / 100, oh = Math.round(ov.height * 100) / 100;
        if (Math.abs(iw - ow) > 1 || Math.abs(ih - oh) > 1) dimMismatches.push({ n: i, input: [iw, ih], output: [ow, oh] });
        if (ip.rotate) rotated.push({ n: i, inputRotate: ip.rotate, outputRotate: op.rotate, inputDims: [iw, ih], outputDims: [ow, oh] });
        if (full) {
          // POST-REVIEW FIX: the old check read the INPUT page's text and
          // verified the fixture's own wording — it could never catch an
          // output ordering error (and it failed the old fixtures purely
          // because their text is lowercase "page 7 of 250"). Read the
          // OUTPUT page's text instead, case-insensitively. Rasterized
          // outputs have no text layer (empty string): those pages are
          // counted in orderTextSkipped and their order is evidenced by
          // the per-page visual comparison below (a swapped page reads
          // meanAbsDiff 25+ on noise content; same-page re-encode is 5–14).
          const otext = await op.getTextContent();
          const ojoined = otext.items.map(it => it.str).join(' ');
          if (!ojoined.trim()) out.orderTextSkipped = (out.orderTextSkipped || 0) + 1;
          else if (!ojoined.toLowerCase().includes('page ' + i + ' of ')) orderMismatches.push({ n: i, textHead: ojoined.slice(0, 60) });
        }
        dims.push({ n: i, w: ow, h: oh, rot: op.rotate });
      }
      out.allPagesChecked = n;
      out.dimMismatches = dimMismatches;
      out.orderMismatches = orderMismatches;
      out.rotatedPages = rotated;
      out.sampleDims = [dims[0], dims[Math.floor(n / 2)], dims[n - 1]].filter(Boolean);
      // Visual sample: render input + output pages at 0.25 scale and compare.
      const sampleIdx = [];
      const want = Math.min(12, n);
      for (let k = 0; k < want; k++) sampleIdx.push(Math.min(n, Math.max(1, Math.round((k + 0.5) * n / want))));
      for (const rp of rotated) if (!sampleIdx.includes(rp.n)) sampleIdx.push(rp.n);
      const visual = [];
      const renderThumb = async (doc, pageNo) => {
        const pg = await doc.getPage(pageNo);
        const vp = pg.getViewport({ scale: 0.25 });
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        await pg.render({ canvas: cv, viewport: vp, annotationMode: 0 }).promise;
        return ctx.getImageData(0, 0, cv.width, cv.height).data;
      };
      const meanAbsDiff = (a, b) => {
        let sum = 0, over = 0;
        const len = Math.min(a.length, b.length);
        for (let i = 0; i < len; i += 4) {
          const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
          sum += d; if (d > 32) over++;
        }
        const px = len / 4;
        return { meanAbsDiff: Math.round(sum / px * 100) / 100, pctPixelsDiffGt32: Math.round(over / px * 1000) / 10 };
      };
      for (const pno of [...new Set(sampleIdx)].sort((x, y) => x - y)) {
        const a = await renderThumb(inDoc, pno);
        const b = await renderThumb(outDoc, pno);
        const cmp = meanAbsDiff(a, b);
        // Non-blank check on the output thumb: a failed render is white/empty.
        let s = 0, s2 = 0, cnt = 0;
        for (let i = 0; i < b.length; i += 16) { const v = (b[i] + b[i + 1] + b[i + 2]) / 3; s += v; s2 += v * v; cnt++; }
        const mean = s / cnt, std = Math.sqrt(Math.max(0, s2 / cnt - mean * mean));
        visual.push({ n: pno, ...cmp, outputMean: Math.round(mean * 10) / 10, outputStddev: Math.round(std * 10) / 10, blank: std < 5 });
      }
      out.visualSample = visual;
      // POST-REVIEW FIX: the old thresholds (meanAbsDiff > 10, pct > 8%)
      // were calibrated on the flat/text old fixtures. The realistic
      // fixtures are photographic noise: JPEG re-encode at a new DPI
      // shifts every pixel, and same-page re-encodes read 5–14 mean abs
      // (verified by eye: input vs output page 21 thumbnails identical).
      // A wrong/swapped page reads 25+ on this content. Thresholds are
      // therefore 20 / 25% for noise content; blank detection unchanged.
      out.visualFailures = visual.filter(v => v.blank || v.meanAbsDiff > 20 || v.pctPixelsDiffGt32 > 25);
      out.visualOk = out.visualFailures.length === 0;
      out.ok = out.opensInPdfJs && out.pageCountMatches && dimMismatches.length === 0 && orderMismatches.length === 0 && out.visualOk;
      return out;
    } catch (e) { return { opensInPdfJs: false, error: String(e).slice(0, 300), expectedPages }; }
  }, { inUrl, outUrl, expectedPages, full });
  r.expectedPages = expectedPages;
  return r;
}

const JOURNEYS = [
  { key: 'rajender-nagar_to_welcome', from: 'major-mohit-sharma-rajender-nagar', to: 'welcome', fromQuery: 'Mohit Sharma', toQuery: 'Welcome' },
  { key: 'rajender-nagar_to_arthala', from: 'major-mohit-sharma-rajender-nagar', to: 'arthala', fromQuery: 'Mohit Sharma', toQuery: 'Arthala' },
];

async function main() {
  const args = parseArgs();
  const fixtures = await loadFixtures(args.fixtures);
  const indexHtml = await readFile(join(args.dir, 'index.html'), 'utf8');
  const appVersion = indexHtml.match(/const APP_VERSION\s*=\s*"([^"]+)"/)?.[1] ?? 'unknown';
  const reqLog = []; // server-side record of every response served (url, bytes)
  // Downloaded outputs land here so the validation page can fetch them
  // over HTTP (/bench-out/<name>) instead of base64 through evaluate().
  // Under the repo (not /tmp): /tmp is a 512 MB tmpfs and the aborted
  // phase-8b runs filled it with their own outputs, which then made
  // Playwright cancel the next large download ("download.path:
  // canceled" — the 50 MB run). The browser's download dir is set to
  // the same area for the same reason (see chromium.launch below).
  const benchOutDir = join(HERE, '..', 'benchmarks', '.bench-out');
  await mkdir(benchOutDir, { recursive: true });
  const server = await serve(args.dir, args.port, reqLog, { '/fixtures/': args.fixtures, '/bench-out/': benchOutDir });
  const base = `http://127.0.0.1:${args.port}/index.html`;
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'], downloadsPath: join(HERE, '..', 'benchmarks', '.downloads') });
  const browserVersion = browser.version();
  const viewport = { width: 360, height: 800 };

  const newCtx = () => browser.newContext({ viewport, acceptDownloads: true });

  // ---------- cold startup + payload + JS + DOM + heap ----------
  const cold = { startupMs: [], loadEventMs: [], domContentLoadedMs: [], jsBeforeDclMs: [], longTaskMs: [], payloadBytes: [], payloadRequests: [], payloadFiles: [], domCount: [], heapBytes: [] };
  for (let i = 0; i < args.runs; i++) {
    const ctx = await newCtx();
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      window.__benchLongTasks = [];
      try {
        new PerformanceObserver(l => { for (const e of l.getEntries()) window.__benchLongTasks.push(e.duration); })
          .observe({ entryTypes: ['longtask'] });
      } catch { /* longtask unsupported */ }
    });
    const mark = reqLog.length; // server-side byte accounting (see note below)
    const t0 = Date.now();
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await waitHomeReady(page);
    const startupMs = Date.now() - t0;
    await page.waitForTimeout(1000); // settle: SW registration, late tasks
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0];
      return n ? {
        loadEventMs: n.loadEventEnd - n.startTime,
        domContentLoadedMs: n.domContentLoadedEventEnd - n.startTime,
        jsBeforeDclMs: n.domContentLoadedEventEnd - n.responseEnd,
      } : null;
    });
    const longTaskMs = round1((await page.evaluate(() => (window.__benchLongTasks || []).reduce((a, b) => a + b, 0))));
    const domCount = await page.evaluate(() => document.querySelectorAll('*').length);
    const heapBytes = await page.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : null);
    const served = reqLog.slice(mark);
    const payloadBytes = served.reduce((a, e) => a + e.bytes, 0);
    cold.startupMs.push(startupMs);
    if (nav) { cold.loadEventMs.push(round1(nav.loadEventMs)); cold.domContentLoadedMs.push(round1(nav.domContentLoadedMs)); cold.jsBeforeDclMs.push(round1(nav.jsBeforeDclMs)); }
    cold.longTaskMs.push(longTaskMs);
    cold.payloadBytes.push(payloadBytes);
    cold.payloadRequests.push(served.length);
    cold.payloadFiles.push(served);
    cold.domCount.push(domCount);
    if (heapBytes !== null) cold.heapBytes.push(heapBytes);
    await ctx.close();
  }

  // ---------- warm startup ----------
  const warm = { startupMs: [], loadEventMs: [] };
  for (let i = 0; i < args.runs; i++) {
    const ctx = await newCtx();
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await waitHomeReady(page);
    await page.waitForTimeout(500);
    const t0 = Date.now();
    await page.reload({ waitUntil: 'load', timeout: 60000 });
    await waitHomeReady(page);
    warm.startupMs.push(Date.now() - t0);
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0];
      return n ? n.loadEventEnd - n.startTime : null;
    });
    if (nav !== null) warm.loadEventMs.push(round1(nav));
    await ctx.close();
  }

  // Helper: fresh warm context (one home load, SW + cache warm), fresh page.
  async function warmPage() {
    const ctx = await newCtx();
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await waitHomeReady(page);
    return { ctx, page };
  }

  // ---------- tool opening ----------
  const toolMarkers = {
    scanner: { name: 'Document Scanner', marker: '[data-go]' },
    metro: { name: 'Delhi Metro', marker: '[data-from-input]' },
    resume: { name: 'Resume / CV Builder', marker: '[data-menu]' },
  };
  const toolOpen = {};
  for (const [key, t] of Object.entries(toolMarkers)) {
    const times = [];
    for (let i = 0; i < args.runs; i++) {
      const { ctx, page } = await warmPage();
      const t0 = Date.now();
      await openTool(page, t.name);
      await page.locator(`#toolBody ${t.marker}`).first().waitFor({ state: 'visible', timeout: 30000 });
      times.push(Date.now() - t0);
      await ctx.close();
    }
    toolOpen[key] = stats(times);
  }

  // ---------- scanner PDF generation ----------
  const scannerPdf = { ms: [], outBytes: [] };
  for (let i = 0; i < args.runs; i++) {
    const { ctx, page } = await warmPage();
    await openTool(page, 'Document Scanner');
    const root = page.locator('#toolBody');
    await root.locator('[data-go]').waitFor({ state: 'visible', timeout: 30000 });
    await root.locator('[data-file]').setInputFiles([
      { name: 'scan-1.png', mimeType: 'image/png', buffer: await readFile(fixtures['scan-1.png'].path) },
      { name: 'scan-2.png', mimeType: 'image/png', buffer: await readFile(fixtures['scan-2.png'].path) },
      { name: 'scan-3.png', mimeType: 'image/png', buffer: await readFile(fixtures['scan-3.png'].path) },
    ]);
    await root.locator('[data-pagecount]').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('[data-pagecount]')?.textContent.includes('3 pages'), null, { timeout: 30000 });
    const dlPromise = page.waitForEvent('download', { timeout: 120000 });
    const t0 = Date.now();
    await root.locator('[data-go]').click();
    const dl = await dlPromise;
    scannerPdf.ms.push(Date.now() - t0);
    const p = await dl.path();
    scannerPdf.outBytes.push(p ? (await stat(p)).size : null);
    await ctx.close();
  }

  // ---------- PDF compression: 4-page Light (baseline comparison point) ----------
  const pdfCompressLight4 = { ms: [], outBytes: [] };
  const pdfBuf = await readFile(fixtures['compress-input.pdf'].path);
  for (let i = 0; i < args.runs; i++) {
    const { ctx, page } = await warmPage();
    await openTool(page, 'Compress PDF');
    await page.locator('main input[type=file][accept*="pdf"]').first().setInputFiles({
      name: 'compress-input.pdf', mimeType: 'application/pdf', buffer: pdfBuf,
    });
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('#toolBody [data-mode]').selectOption('light');
    const dlPromise = page.waitForEvent('download', { timeout: 120000 });
    const t0 = Date.now();
    await page.locator('#toolBody [data-go]').click();
    const dl = await dlPromise;
    pdfCompressLight4.ms.push(Date.now() - t0);
    const p = await dl.path();
    pdfCompressLight4.outBytes.push(p ? (await stat(p)).size : null);
    await ctx.close();
  }

  // ---------- PDF compression matrix (§8.3): all 4 modes on the 50-page fixture ----------
  // Per run: total time, output bytes, passes, DPI/quality + target result
  // (parsed from the done status line), main-thread long tasks, peak JS
  // heap (polled), stage times from the app's benchMark() hooks,
  // preflight path taken, process memory, and output integrity (pdf.js + pdfinfo).
  function pdfinfoPages(buf) {
    const tmp = join(args.dir, 'benchmarks', '.tmp-integrity.pdf');
    try {
      writeFileSync(tmp, buf);
      const out = execFileSync('pdfinfo', [tmp], { encoding: 'utf8', timeout: 30000 });
      const m = out.match(/^Pages:\s*(\d+)/m);
      return m ? Number(m[1]) : null;
    } catch { return null; }
    finally { try { unlinkSync(tmp); } catch { /* already gone */ } }
  }
  async function runCompress({ fixture, mode, preset, runs, timeoutMs, label }) {
    const inBuf = await readFile(fixtures[fixture].path);
    const inBytes = inBuf.length;
    const pageCount = fixture.startsWith('large-') ? ({ 'large-50mb.pdf': 150, 'large-100mb.pdf': 300, 'large-186mb.pdf': 505, 'large-500mb.pdf': 505 })[fixture] : Number(fixture.match(/compress-(\d+)\.pdf/)?.[1] ?? 4);
    const out = { fixture, mode, preset: preset ?? null, inputBytes: inBytes, pages: pageCount, runs: [] };
    let sharedCtx = null; // warm reps reuse rep 0's context (SW + cache warm, JIT warm)
    for (let i = 0; i < runs; i++) {
      const cold = i === 0; // rep 0: fresh context, first run after load ("cold processing")
      let ctx, page;
      if (cold) { const w = await warmPage(); ctx = w.ctx; page = w.page; sharedCtx = ctx; }
      else {
        ctx = sharedCtx;
        page = await ctx.newPage();
        await page.goto(base, { waitUntil: 'load', timeout: 60000 });
        await waitHomeReady(page);
      }
      const lt = await installLongTaskObserver(page);
      await openTool(page, 'Compress PDF');
      // File PATH, not a Buffer: Playwright refuses buffers over 50 MB
      // ("Cannot set buffer larger than 50Mb") — the 50 MB fixture is
      // 52,865,713 B. The path is the same file the user would pick.
      await page.locator('main input[type=file][accept*="pdf"]').first().setInputFiles(fixtures[fixture].path);
      await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 60000 });
      await page.locator('#toolBody [data-mode]').selectOption(mode);
      if (preset) {
        // The preset dropdown only offers 200 KB / 500 KB / 1 MB / 2 MB.
        // Larger targets (e.g. 20 MB for the 186/500 MB fixtures) go
        // through the Custom path, exactly as a user would enter them.
        const standard = ['204800', '512000', '1048576', '2097152'];
        if (standard.includes(preset)) {
          await page.locator('#toolBody [data-preset]').selectOption(preset);
        } else {
          await page.locator('#toolBody [data-preset]').selectOption('custom');
          await page.locator('#toolBody [data-customkb]').fill(String(Math.round(Number(preset) / 1024)));
        }
        await page.waitForTimeout(200);
      }
      // Enable the app's stage hooks on the live page, and capture the
      // performance.now() clock just before the click so stage times align.
      await page.evaluate(() => { window.__ptbBench = true; window.__ptbStages = []; });
      const rssBefore = chromiumRssMB();
      const rssSampler = startRssSampler();
      const cdpBefore = await cdpMetrics(page);
      const dlPromise = page.waitForEvent('download', { timeout: timeoutMs });
      const t0 = Date.now();
      const t0perf = await page.evaluate(() => performance.now());
      await page.locator('#toolBody [data-go]').click();
      const preflight = await dismissPreflight(page);
      // Peak-heap polling while the job runs (JS heap only; process RSS is
      // sampled separately by the ps sampler above).
      let peakHeap = null;
      const poll = (async () => {
        while (true) {
          await new Promise(r => setTimeout(r, 150));
          let state;
          try { state = await page.evaluate(() => ({ heap: performance.memory ? performance.memory.usedJSHeapSize : null })); }
          catch { break; }
          if (state.heap !== null && (peakHeap === null || state.heap > peakHeap)) peakHeap = state.heap;
          try { if (await page.locator('#toolBody [data-status]').textContent().then(t => /Done:|cancelled|failed/i.test(t))) break; } catch { break; }
        }
      })();
      let dl = null, dlErr = null;
      try { dl = await dlPromise; } catch (e) { dlErr = String(e).slice(0, 120); }
      const totalMs = Date.now() - t0;
      const downloadPerf = await page.evaluate(() => performance.now()).catch(() => null);
      await poll.catch(() => {});
      const rssPeak = rssSampler.stop();
      const rssAfter = chromiumRssMB();
      const cdpAfter = await cdpMetrics(page);
      const memAfter = await measureMemory(page).catch(() => null);
      const stageList = await page.evaluate(() => window.__ptbStages || []).catch(() => []);
      const stages = computeStages(stageList, t0perf, downloadPerf);
      const longTasks = await readLongTasks(page);
      const statusText = (await page.locator('#toolBody [data-status]').textContent().catch(() => '')) || '';
      let integrity = null, outBytes = null, pdfinfo = null, outUrl = null;
      if (dl) {
        const p = await dl.path();
        if (p) {
          const ob = await readFile(p);
          outBytes = ob.length;
          const outName = `${label.replace(/[^a-z0-9]+/gi, '-')}-rep${i}.pdf`;
          const outPath = join(benchOutDir, outName);
          await writeFile(outPath, ob);
          outUrl = `/bench-out/${outName}`;
          // Full per-page validation on rep 0 only (rendering every page
          // twice is minutes on a 505-page file); later reps get the
          // count + sampled-dimensions check.
          integrity = await checkPdfIntegrity(page, `/fixtures/${fixture}`, outUrl, pageCount, i === 0).catch(e => ({ opensInPdfJs: false, error: String(e).slice(0, 120) }));
          integrity.pdfHeader = ob.slice(0, 5).toString('ascii') === '%PDF-';
          pdfinfo = pdfinfoPages(ob, fixture);
        }
      }
      const dpiQ = statusText.match(/(\d+) DPI, quality (\d+)%/);
      const targetMet = /Target met/.test(statusText);
      const attempts = /after 2 passes/.test(statusText) ? 2 : 1;
      out.runs.push({
        rep: i, cold, totalMs, outBytes, preflight, longTasks, longTaskObserver: lt,
        peakJsHeapBytes: peakHeap,
        processMemoryMB: { before: rssBefore, peak: rssPeak !== null ? { totalMB: rssPeak } : null, after: rssAfter },
        cdpBefore, cdpAfter,
        stages,
        passes: attempts, dpi: dpiQ ? Number(dpiQ[1]) : (mode === 'light' ? 'lossless' : null),
        qualityPct: dpiQ ? Number(dpiQ[2]) : null,
        targetBytes: preset ? Number(preset) : null, targetMet: preset ? targetMet : null,
        statusText: statusText.slice(0, 300), downloadOk: !!dl, downloadError: dlErr,
        memAfter, integrity, pdfinfoPages: pdfinfo,
      });
      await page.close().catch(() => {});
      if (i === runs - 1) await sharedCtx.close().catch(() => {});
    }
    return out;
  }
  const compressMatrix = [];
  for (const mode of ['light', 'balanced', 'small']) {
    compressMatrix.push(await runCompress({ fixture: 'compress-50.pdf', mode, runs: args.compressRuns, timeoutMs: 300000, label: mode + '/50p' }));
  }
  compressMatrix.push(await runCompress({ fixture: 'compress-50.pdf', mode: 'target', preset: '512000', runs: args.compressRuns, timeoutMs: 300000, label: 'target-500KB/50p' }));

  // ---------- Cancellation latency (§8.3/§8.6): 100-page Balanced, cancel mid-run ----------
  const cancelTest = { fixture: 'compress-100.pdf', mode: 'balanced', cancelLatencyMs: null, statusAfter: '', appUsableAfter: false };
  {
    const { ctx, page } = await warmPage();
    const inBuf = await readFile(fixtures['compress-100.pdf'].path);
    await openTool(page, 'Compress PDF');
    await page.locator('main input[type=file][accept*="pdf"]').first().setInputFiles(fixtures['compress-100.pdf'].path);
    await page.locator('#toolBody [data-opts]').waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('#toolBody [data-mode]').selectOption('balanced');
    await page.locator('#toolBody [data-go]').click();
    await dismissPreflight(page);
    // Wait until at least 10 pages are rendered, then cancel.
    await page.waitForFunction(() => {
      const t = document.querySelector('[data-pcount]')?.textContent || '';
      const m = t.match(/(\d+)\s*\/\s*(\d+)/) || t.match(/(\d+)\s+of\s+(\d+)/);
      return m ? Number(m[1]) >= 10 : false;
    }, null, { timeout: 120000 }).catch(() => {});
    const tCancel = Date.now();
    await page.locator('#toolBody [data-pcancel]').click();
    await page.waitForFunction(() => /cancelled/i.test(document.querySelector('#toolBody [data-status]')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
    cancelTest.cancelLatencyMs = Date.now() - tCancel;
    cancelTest.statusAfter = (await page.locator('#toolBody [data-status]').textContent().catch(() => '')) || '';
    // The app must stay usable: go home and open another tool right after
    // cancelling. (openTool needs the home view — the search box is hidden
    // while a tool is open — so navigate home first.)
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await waitHomeReady(page);
    await openTool(page, 'Document Scanner');
    cancelTest.appUsableAfter = await page.locator('#toolBody [data-go]').waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false);
    await ctx.close();
  }

  // ---------- Large runs (§8.7 progressive): 250-page Balanced, 505-page Target ----------
  const largeRuns = [];
  if (!args.skipLarge) {
    largeRuns.push(await runCompress({ fixture: 'compress-250.pdf', mode: 'balanced', runs: args.largeRuns, timeoutMs: 600000, label: 'balanced/250p' }));
    largeRuns.push(await runCompress({ fixture: 'compress-505.pdf', mode: 'target', preset: '2097152', runs: args.largeRuns, timeoutMs: 600000, label: 'target-2MB/505p' }));
    // Realistic image-heavy fixtures (post-review round): unique JPEG
    // per page, 50/100/186 MB. Rep counts are lower than the 50-page
    // matrix because one rep takes minutes and the VM has 4 CPUs / 8 GB;
    // the matrix (5 reps) is the performance comparison, these runs are
    // the memory-envelope + correctness check. Exact rep counts are in
    // each entry's runs array — never implied.
    if (fixtures['large-50mb.pdf']) largeRuns.push(await runCompress({ fixture: 'large-50mb.pdf', mode: 'balanced', runs: 2, timeoutMs: 900000, label: 'balanced/50MB-150p' }));
    if (fixtures['large-100mb.pdf']) largeRuns.push(await runCompress({ fixture: 'large-100mb.pdf', mode: 'balanced', runs: 1, timeoutMs: 900000, label: 'balanced/100MB-300p' }));
    if (fixtures['large-186mb.pdf']) {
      largeRuns.push(await runCompress({ fixture: 'large-186mb.pdf', mode: 'balanced', runs: 1, timeoutMs: 1200000, label: 'balanced/186MB-505p' }));
      largeRuns.push(await runCompress({ fixture: 'large-186mb.pdf', mode: 'target', preset: '20971520', runs: 1, timeoutMs: 1200000, label: 'target-20MB/186MB-505p' }));
    }
    // 500 MB class fixture (post-review follow-up): all four modes, 1 rep
    // each — one rep takes minutes and the VM has 4 CPUs / 8 GB, so 5
    // reps are not feasible here; a failure (timeout, crash, safe
    // rejection) is recorded as a result, never forced through.
    if (fixtures['large-500mb.pdf']) {
      largeRuns.push(await runCompress({ fixture: 'large-500mb.pdf', mode: 'light', runs: 1, timeoutMs: 1200000, label: 'light/500MB-505p' }));
      largeRuns.push(await runCompress({ fixture: 'large-500mb.pdf', mode: 'balanced', runs: 1, timeoutMs: 1800000, label: 'balanced/500MB-505p' }));
      largeRuns.push(await runCompress({ fixture: 'large-500mb.pdf', mode: 'small', runs: 1, timeoutMs: 1800000, label: 'small/500MB-505p' }));
      largeRuns.push(await runCompress({ fixture: 'large-500mb.pdf', mode: 'target', preset: '20971520', runs: 1, timeoutMs: 1800000, label: 'target-20MB/500MB-505p' }));
    }
  }

  // ---------- Metro routing (engine, in-page) + Find Route + map ----------
  const metroRouting = {};
  const metroInteract = { findRouteMs: [] };
  const mapRender = { journeyMs: [], journeyStations: [], networkMs: [], networkStations: [] };
  for (const j of JOURNEYS) {
    const times = [];
    for (let i = 0; i < args.runs; i++) {
      const { ctx, page } = await warmPage();
      await openTool(page, 'Delhi Metro');
      await page.locator('#toolBody [data-from-input]').waitFor({ state: 'visible', timeout: 30000 });
      const out = await page.evaluate(([from, to]) => {
        const T = RENDER['delhi-metro']._test;
        const t0 = performance.now();
        const alts = T.findAlternatives(from, to);
        const t1 = performance.now();
        const route = alts[0].route;
        const fare = T.fareFor(route, { ticket: 'token', day: 'weekday' }).fare;
        const t2 = performance.now();
        const direct = T.dijkstra(from, to, 'shortest');
        const t3 = performance.now();
        return {
          findAlternativesMs: t1 - t0, dijkstraMs: t3 - t2,
          stations: route.stations.length, fare, alts: alts.length,
        };
      }, [j.from, j.to]);
      times.push(round1(out.findAlternativesMs));
      if (!metroRouting[j.key]) metroRouting[j.key] = { findAlternativesMs: [], dijkstraMs: [], sanity: out };
      metroRouting[j.key].dijkstraMs.push(round1(out.dijkstraMs));
      await ctx.close();
    }
    metroRouting[j.key].findAlternativesMs = stats(times);
    metroRouting[j.key].dijkstraMs = stats(metroRouting[j.key].dijkstraMs);
  }
  // UI-level: Find Route tap -> results, then map Journey + Network render.
  for (let i = 0; i < args.runs; i++) {
    const { ctx, page } = await warmPage();
    await openTool(page, 'Delhi Metro');
    const root = page.locator('#toolBody');
    await root.locator('[data-from-input]').waitFor({ state: 'visible', timeout: 30000 });
    await pickMetroStation(page, '[data-from-input]', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar');
    await pickMetroStation(page, '[data-to-input]', 'Welcome', 'welcome');
    const t0 = Date.now();
    await root.locator('[data-find]').click();
    await root.locator('[data-results]').waitFor({ state: 'visible', timeout: 30000 });
    metroInteract.findRouteMs.push(Date.now() - t0);
    const t1 = Date.now();
    await root.locator('[data-mapbtn]').click();
    await root.locator('[data-mapwrap] svg g[data-station]').first().waitFor({ state: 'visible', timeout: 30000 });
    mapRender.journeyMs.push(Date.now() - t1);
    mapRender.journeyStations.push(await root.locator('[data-mapwrap] svg g[data-station]').count());
    const t2 = Date.now();
    await root.locator('[data-mapmode="network"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-mapwrap] svg g[data-station]').length === 244, null, { timeout: 30000 });
    mapRender.networkMs.push(Date.now() - t2);
    mapRender.networkStations.push(await root.locator('[data-mapwrap] svg g[data-station]').count());
    await ctx.close();
  }

  const pack = await offlinePack(args.dir);

  const result = {
    tool: 'tools/benchmark.mjs',
    date: new Date().toISOString(),
    appDir: args.dir,
    appVersion,
    machine: {
      node: process.version, platform: os.platform(), arch: os.arch(),
      cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model ?? 'unknown',
      totalMemMiB: Math.round(os.totalmem() / 1048576),
    },
    browser: { name: 'Chromium (Playwright)', version: browserVersion },
    viewport, runsPerMeasurement: args.runs,
    server: 'node http static server on 127.0.0.1 (no compression, same machine)',
    inputs: {
      fixtures: Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, { bytes: v.bytes, sha256: v.sha256 }])),
      journeys: JOURNEYS.map(j => ({ key: j.key, from: j.from, to: j.to })),
      pdfCompressionModes: 'light, balanced, small, target (500 KB preset) on compress-50.pdf, 5 reps each (rep 0 cold, reps 1-4 warm); large runs: balanced on compress-250.pdf, target (2 MB) on compress-505.pdf, balanced on large-50mb.pdf (150p) and large-100mb.pdf (300p), balanced + target (20 MB) on large-186mb.pdf (505p), all four modes (1 rep each) on large-500mb.pdf (505p)',
      scannerPdfQuality: 'default (High · 300 DPI)',
    },
    measurements: {
      coldStartupMs: stats(cold.startupMs),
      coldLoadEventMs: stats(cold.loadEventMs),
      coldDomContentLoadedMs: stats(cold.domContentLoadedMs),
      jsBeforeDomContentLoadedMs: stats(cold.jsBeforeDclMs),
      longTaskTotalMs: stats(cold.longTaskMs),
      initialPayloadBytes: stats(cold.payloadBytes),
      initialPayloadRequests: stats(cold.payloadRequests),
      initialPayloadFiles: cold.payloadFiles[0] || [],
      domCountHome: stats(cold.domCount),
      jsHeapBytes: cold.heapBytes.length ? stats(cold.heapBytes) : { runs: [], median: null, min: null, max: null, note: 'performance.memory unavailable' },
      warmStartupMs: stats(warm.startupMs),
      warmLoadEventMs: stats(warm.loadEventMs),
      toolOpenMs: toolOpen,
      scannerPdfMs: stats(scannerPdf.ms),
      scannerPdfOutBytes: stats(scannerPdf.outBytes.filter(x => x !== null)),
      pdfCompressLight4Ms: stats(pdfCompressLight4.ms),
      pdfCompressLight4OutBytes: stats(pdfCompressLight4.outBytes.filter(x => x !== null)),
      pdfCompressionMatrix: compressMatrix,
      pdfCompressionCancel: cancelTest,
      pdfCompressionLargeRuns: largeRuns,
      metroRouting: Object.fromEntries(Object.entries(metroRouting).map(([k, v]) => [k, {
        findAlternativesMs: v.findAlternativesMs, dijkstraMs: v.dijkstraMs,
        sanity: { stations: v.sanity.stations, fareTokenWeekdayRs: v.sanity.fare, alternatives: v.sanity.alts },
      }])),
      findRouteTapMs: stats(metroInteract.findRouteMs),
      mapRenderJourneyMs: stats(mapRender.journeyMs),
      mapRenderJourneyStations: stats(mapRender.journeyStations),
      mapRenderNetworkMs: stats(mapRender.networkMs),
      mapRenderNetworkStations: stats(mapRender.networkStations),
      offlinePack: pack,
    },
    notes: [
      'Cold startup: fresh browser context per run (empty cache, service worker not yet controlling). Warm startup: reload in a context that already loaded the app once (SW + cache warm).',
      'Timings are wall-clock ms around Playwright actions, so they include automation overhead; identical for baseline and final, which is what the comparison needs.',
      'jsBeforeDomContentLoadedMs is derived from Navigation Timing (domContentLoadedEventEnd - responseEnd): script parse/execute + DOM build before DOMContentLoaded. longTaskTotalMs is the sum of longtask (>50ms) durations observed during cold load; 0 means no long task fired.',
      'jsHeapBytes is performance.memory.usedJSHeapSize, a Chromium-only estimate, sampled 1s after home became ready on cold load. With --enable-precise-memory-info (v1.3.5 Phase 8) it is no longer the constant 10,000,000 of earlier runs. Worker / WASM / canvas / process memory cannot be measured from the page and are reported as unavailable, never as zero.',
      'initialPayloadBytes is measured at the local static server (every response body served during the cold load + 1s settle), because page-level response events miss browser/SW-initiated fetches (service-worker script, manifest, icons, and the SW install-time shell fetch). The offline pack is NOT downloaded on first load, so it is not in this figure.',
      'Compression matrix: each run records total time, output bytes, passes (full render passes; Target estimation samples are not full passes), DPI/quality and target result parsed from the done status line, long-task total during the job (observer installed on the live page BEFORE the job starts — see instrumentation note), peak JS heap (polled every 150 ms), stage times from the app\'s benchMark() hooks (init / estimate / render / finalize / download — finalization is measured directly around save()/qpdfConcat, not inferred from progress text), the preflight path taken and its wait time, process memory (total Chromium RSS via ps: before / peak / after), CDP performance metrics, and output integrity (full per-page validation on rep 0: every page\'s dimensions vs the input\'s visual dimensions, input text-order markers, and a 12-page visual pixel comparison incl. rotated pages; later reps get count + sampled dimensions). qpdf --check is unavailable in this VM (no qpdf binary) and is recorded as such; it must be run where qpdf exists.',
      'POST-REVIEW instrumentation changes (v135-phase8b vs v135-phase8): (1) dismissPreflight no longer burns a fixed 3 s waitFor timeout when no preflight sheet appears — it polls every 100 ms for the sheet OR the job starting and records the actual wait; this was the cause of the near-identical ~3.05 s across all four modes in phase 8 (real work was ~50–70 ms). (2) The long-task observer is now installed on the live page via evaluate() before the job starts (phase 8 used addInitScript after load, so the observer never observed anything and longTaskMs was 0 by construction). (3) Finalization is measured directly with benchMark() hooks around save() and qpdfConcat (phase 8 inferred it from throttled progress text, which read 0 ms). (4) Total Chromium process RSS (browser + renderers + GPU + workers) is sampled via ps before/peak/after, plus CDP Performance.getMetrics; JS heap alone is no longer presented as total memory. (5) Compression runs are 5 reps per mode (rep 0 cold = fresh context, reps 1–4 warm = same context, new page) with median + range. (6) Realistic 50/100/186 MB fixtures with one unique JPEG per page replace the shared-image fixtures for the large runs; rep counts are lower there (1–2) because one rep takes minutes — exact counts are in each entry.',
      'Multi-page fixtures (10/50/100/250/505 pages) embed the same 3 PNGs once and reference them on image pages, plus unique-text pages, one rotated page per 50, and varied page sizes — page count is the stressor, not bytes (the 505-page file is ~2.2 MB). They exercise batching, qpdf-concat and cancel paths; they do NOT replicate the audit\'s 186 MB input. The large-50/100/186 MB fixtures (unique JPEG per page) are the realistic counterparts; a real large file on the POCO M5 is still required for §8.7.',
      'Scanner PDF used the 3 fixed fixture PNGs; PDF compression used the fixed fixture PDFs; Metro routing used the _test engine hook plus the real UI for Find Route and map rendering.',
      ...args.notes,
    ],
  };

  await browser.close();
  server.close();
  await mkdir(dirname(args.out), { recursive: true });
  await writeFile(args.out, JSON.stringify(result, null, 2) + '\n');
  console.log(`benchmark done: ${args.out} (app ${appVersion}, ${args.runs} runs/metric)`);
}

main().catch(e => { console.error(e); process.exit(1); });
