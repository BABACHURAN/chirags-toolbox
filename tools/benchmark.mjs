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
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  const a = { runs: 3, port: 8770, fixtures: join(HERE, '..', 'benchmarks', 'fixtures'), notes: [] };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--dir') a.dir = resolve(argv[++i]);
    else if (k === '--out') a.out = resolve(argv[++i]);
    else if (k === '--runs') a.runs = Number(argv[++i]);
    else if (k === '--fixtures') a.fixtures = resolve(argv[++i]);
    else if (k === '--port') a.port = Number(argv[++i]);
    else if (k === '--note') a.notes.push(argv[++i]);
    else throw new Error(`unknown arg: ${k}`);
  }
  if (!a.dir || !a.out) throw new Error('usage: node tools/benchmark.mjs --dir <app-dir> --out <json> [--runs 3]');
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

async function serve(dir, port, reqLog) {
  const server = http.createServer(async (req, res) => {
    try {
      const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const data = await readFile(join(dir, rel));
      reqLog.push({ url: req.url, bytes: data.length });
      res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream' });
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
  const server = await serve(args.dir, args.port, reqLog);
  const base = `http://127.0.0.1:${args.port}/index.html`;
  const browser = await chromium.launch();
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

  // ---------- PDF compression (Light mode) ----------
  const pdfCompress = { ms: [], outBytes: [] };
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
    pdfCompress.ms.push(Date.now() - t0);
    const p = await dl.path();
    pdfCompress.outBytes.push(p ? (await stat(p)).size : null);
    await ctx.close();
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
      pdfCompressionMode: 'light',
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
      pdfCompressMs: stats(pdfCompress.ms),
      pdfCompressOutBytes: stats(pdfCompress.outBytes.filter(x => x !== null)),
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
      'jsHeapBytes is performance.memory.usedJSHeapSize, a Chromium-only estimate, sampled 1s after home became ready on cold load. In this headless Chromium build it reports at coarse granularity (exactly 10000000 in every run here).',
      'initialPayloadBytes is measured at the local static server (every response body served during the cold load + 1s settle), because page-level response events miss browser/SW-initiated fetches (service-worker script, manifest, icons, and the SW install-time shell fetch). The offline pack is NOT downloaded on first load, so it is not in this figure.',
      'Scanner PDF used the 3 fixed fixture PNGs; PDF compression used the fixed fixture PDF in Light mode; Metro routing used the _test engine hook plus the real UI for Find Route and map rendering.',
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
