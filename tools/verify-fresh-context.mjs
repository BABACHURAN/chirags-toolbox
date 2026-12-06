// Dev-only verification (v1.3.5 post-review, Task 4): service-worker
// upgrade v1.3.4 -> v1.3.5, offline cold startup, Settings lazy loading
// and offline Verify/Repair — all in FRESH browser contexts (new
// profile, no prior SW/cache).
// The old and new app trees are served from ONE origin on one port with
// a switchable root dir, the way a real Pages deploy replaces the files.
// Usage: node tools/verify-fresh-context.mjs --old-dir <v1.3.4 dir>
//   --dir <v1.3.5 dir> --out <json> [--port 8772]
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const HERE = dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };

const args = { oldDir: null, dir: null, out: null, port: 8772 };
for (let i = 0; i < process.argv.length; i++) {
  const k = process.argv[i];
  if (k === '--old-dir') args.oldDir = resolve(process.argv[++i]);
  else if (k === '--dir') args.dir = resolve(process.argv[++i]);
  else if (k === '--out') args.out = resolve(process.argv[++i]);
  else if (k === '--port') args.port = Number(process.argv[++i]);
}
if (!args.oldDir || !args.dir || !args.out) throw new Error('usage: node tools/verify-fresh-context.mjs --old-dir <v1.3.4> --dir <v1.3.5> --out <json>');

const results = [];
function record(r) { results.push(r); console.log(JSON.stringify(r)); }

let rootDir = args.oldDir;
async function serve(port) {
  const server = http.createServer(async (req, res) => {
    try {
      const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const data = await readFile(join(rootDir, rel));
      res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream', 'cache-control': cacheControlFor(rel) });
      res.end(data);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return server;
}
// sw.js must bypass the HTTP cache in the TEST server: the browser's SW
// update check respects max-age, and the generic 600 s header would make
// the v1.3.5 worker invisible for 10 minutes after the swap. Production
// GitHub Pages also serves sw.js with max-age=600, so real users can
// wait up to ~10 min for the new worker — standard SW behaviour, not a
// bug; the test just needs the update to be observable now.
function cacheControlFor(rel) { return rel === 'sw.js' ? 'no-cache' : 'public, max-age=600'; }
async function swState(page) {
  return await page.evaluate(async () => {
    const keys = await caches.keys().catch(() => []);
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
    return {
      cacheNames: keys,
      swControlling: !!navigator.serviceWorker.controller,
      swScriptUrl: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null,
      swState: reg ? (reg.active ? reg.active.state : 'no-active') : 'no-registration',
    };
  }).catch(() => ({ error: 'evaluate failed' }));
}
async function servedVersion(page) {
  // The version the RUNNING page reports: Settings -> About shows it;
  // fall back to the SW cache name, which carries the version.
  const s = await swState(page);
  const cache = (s.cacheNames || []).find(n => n.includes('chirags-toolbox-v'));
  return { cacheVersion: cache || null, swState: s };
}
async function openSettings(page) {
  // Two [data-nav="settings"] buttons exist: the sidebar one (line ~45,
  // 0x0 at mobile width) and the bottom-nav one (line ~125, visible).
  // .first() picks the hidden sidebar button and times out — click the
  // VISIBLE one instead.
  await page.locator('[data-nav="settings"]').filter({ visible: true }).first().click();
  await page.locator('#settingsView .set-summary, #settingsView .panel').first().waitFor({ state: 'visible', timeout: 30000 });
}
// Settings categories are <details>, collapsed by default: the buttons
// inside a section (e.g. Offline & Storage) are not visible until its
// <summary> is opened. Expand the named section first. (Do NOT use a
// `has:` locator filter to find the <details> — it never resolves here;
// read .open off the summary's own parent instead.)
async function openSettingsSection(page, title) {
  const summary = page.locator('#settingsView summary.set-summary', { hasText: title }).first();
  await summary.waitFor({ state: 'visible', timeout: 30000 });
  const isOpen = await summary.evaluate(el => el.closest('details')?.open ?? true);
  if (!isOpen) await summary.click();
  await page.waitForFunction((t) => {
    const s = [...document.querySelectorAll('#settingsView summary.set-summary')].find(e => e.textContent.includes(t));
    return !!(s && s.closest('details')?.open);
  }, title, { timeout: 10000 });
}

async function main() {
  const server = await serve(args.port);
  const base = `http://127.0.0.1:${args.port}/index.html`;
  const browser = await chromium.launch();
  const viewport = { width: 360, height: 800 };

  // ---- 1. SW upgrade: load v1.3.4 in a fresh context, then swap the ----
  // ----    server root to v1.3.5 and reload. ----
  try {
    rootDir = args.oldDir;
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(2000); // let the v1.3.4 SW install + take control
    const before = await servedVersion(page);
    // Trigger the app's own update check path by reloading after the swap.
    rootDir = args.dir;
    await page.reload({ waitUntil: 'load', timeout: 60000 });
    await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
    // The new SW installs on reload; activation may need a second reload
    // (waiting clients) — poll the FULL cache list for the v1.3.5 cache.
    // (servedVersion() returns only the first matching cache name, which
    // can still be v1.3.4 while the v1.3.5 cache already exists.)
    let afterState = await swState(page);
    let reloads = 1;
    for (let i = 0; i < 6 && !(afterState.cacheNames || []).some(n => n.includes('v1.3.5')); i++) {
      await page.waitForTimeout(2000);
      await page.reload({ waitUntil: 'load', timeout: 60000 });
      await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
      reloads++;
      afterState = await swState(page);
    }
    const upgradeOk = (afterState.cacheNames || []).some(n => n.includes('v1.3.5'));
    // The running page's About screen shows its version ("Version 1.3.5"
    // — no 'v' prefix, so the regex must not require one).
    await openSettings(page);
    const aboutText = (await page.locator('#settingsView').textContent().catch(() => '')) || '';
    const aboutVersion = aboutText.match(/1\.3\.[45]/)?.[0] || null;
    // Post-upgrade offline-pack state (no pack was downloaded in this
    // step, so expect the shell-only "partially downloaded" state).
    await openSettingsSection(page, 'Offline & Storage');
    await page.waitForTimeout(1500);
    const packStatusAfterUpgrade = (await page.locator('#offlineStatus').textContent().catch(() => '')) || '';
    record({
      step: 'sw-upgrade-1.3.4-to-1.3.5', beforeCache: before.cacheVersion, beforeSwState: before.swState?.swState,
      afterCaches: afterState.cacheNames, afterSwState: afterState.swState, reloadsNeeded: reloads,
      aboutVersion, upgradeOk: upgradeOk && aboutVersion === '1.3.5',
      packStatusAfterUpgrade: packStatusAfterUpgrade.slice(0, 160),
    });
    await ctx.close();
  } catch (e) { record({ step: 'sw-upgrade-1.3.4-to-1.3.5', error: String(e).slice(0, 300) }); }

  // ---- 2. Offline cold startup on the NEW version (fresh context). ----
  // The SW install precaches ONLY the 6 shell files (index.html,
  // manifest, icons, app.css). Lazy tool modules (Metro included) are
  // cached only by the on-demand offline-pack download, so the pack
  // must be downloaded while online FIRST — opening Metro offline
  // without it fails on metro-data.js (verified by diagnostic:
  // "This tool could not be loaded", net::ERR_FAILED for
  // metro-data.js?v=1.3.5). That is expected, not a bug: the pack is
  // the offline copy.
  try {
    rootDir = args.dir;
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(2000); // let the v1.3.5 SW install
    const onlineState = await servedVersion(page);
    await openSettings(page);
    await openSettingsSection(page, 'Offline & Storage');
    const dlBtn = page.locator('#offlineDownloadBtn');
    let packDownloaded = null;
    if (await dlBtn.isVisible().catch(() => false)) {
      await dlBtn.click();
      try {
        await page.waitForFunction(() => /Offline Ready|ready|downloaded/i.test(document.querySelector('#offlineStatus')?.textContent || ''), null, { timeout: 120000 });
        packDownloaded = true;
      } catch { packDownloaded = false; }
    }
    const packStatus = (await page.locator('#offlineStatus').textContent().catch(() => '')) || '';
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
    await ctx.setOffline(true);
    const page2 = await ctx.newPage();
    const t0 = Date.now();
    await page2.goto(base, { waitUntil: 'load', timeout: 60000 });
    await page2.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
    await page2.locator('.cat-card, .tool-row').first().waitFor({ state: 'visible', timeout: 30000 });
    const offlineMs = Date.now() - t0;
    const offlineState = await servedVersion(page2);
    // A tool must open offline too (its module comes from the SW cache).
    await page2.locator('#searchInput').fill('Delhi Metro');
    await page2.getByText('Delhi Metro', { exact: false }).filter({ visible: true }).first().click();
    const metroReady = await page2.locator('#toolBody [data-from-input]').waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false);
    record({
      step: 'offline-cold-startup', onlineCache: onlineState.cacheVersion, packDownloaded,
      packStatus: packStatus.slice(0, 160), offlineMs,
      offlineCache: offlineState.cacheVersion, offlineControlling: offlineState.swState?.swControlling,
      homeReadyOffline: true, metroToolOpensOffline: metroReady,
    });
    await ctx.close();
  } catch (e) { record({ step: 'offline-cold-startup', error: String(e).slice(0, 300) }); }

  // ---- 3. Settings lazy loading (fresh context, online). ----
  try {
    rootDir = args.dir;
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    const initialRequests = [];
    page.on('request', r => initialRequests.push(r.url()));
    // Boot prefs set BEFORE load: dark theme + compact density must
    // resolve before first paint (the boot script in <head>).
    await page.addInitScript(() => {
      try { localStorage.setItem('ptb-theme', 'dark'); localStorage.setItem('ptb-density', 'compact'); } catch (e) {}
    });
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(1000);
    const settingsInInitialLoad = initialRequests.some(u => u.includes('assets/settings.js'));
    const bootAttrs = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      density: document.documentElement.getAttribute('data-density'),
    }));
    const settingsRequests = [];
    page.on('request', r => settingsRequests.push(r.url()));
    await openSettings(page);
    // Wait for the category summaries themselves, not just the first
    // panel: the settings module renders the About card first.
    await page.locator('#settingsView summary.set-summary', { hasText: 'Offline & Storage' }).waitFor({ state: 'attached', timeout: 30000 });
    await page.locator('#settingsView summary.set-summary', { hasText: 'Appearance' }).waitFor({ state: 'attached', timeout: 30000 });
    const settingsLoaded = settingsRequests.some(u => u.includes('assets/settings.js'));
    const settingsText = (await page.locator('#settingsView').textContent().catch(() => '')) || '';
    record({
      step: 'settings-lazy-load',
      settingsJsInInitialLoad: settingsInInitialLoad,
      settingsJsLoadedOnFirstOpen: settingsLoaded,
      bootPrefsBeforePaint: bootAttrs, // dark + compact must already be applied at first paint
      bootPrefsCorrect: bootAttrs.theme === 'dark' && bootAttrs.density === 'compact',
      settingsRenders: /Offline & Storage/.test(settingsText) && /Appearance/.test(settingsText),
    });
    await ctx.close();
  } catch (e) { record({ step: 'settings-lazy-load', error: String(e).slice(0, 300) }); }

  // ---- 4. Offline Verify + Repair (fresh context, online). ----
  try {
    rootDir = args.dir;
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load', timeout: 60000 });
    await page.locator('#searchInput').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(1500);
    await openSettings(page);
    await openSettingsSection(page, 'Offline & Storage');
    // The offline pack must be downloaded first (fresh profile has none).
    const dlBtn = page.locator('#offlineDownloadBtn');
    let packDownloaded = null;
    if (await dlBtn.isVisible().catch(() => false)) {
      await dlBtn.click();
      try {
        await page.waitForFunction(() => /Offline Ready|ready|downloaded/i.test(document.querySelector('#offlineStatus')?.textContent || ''), null, { timeout: 120000 });
        packDownloaded = true;
      } catch { packDownloaded = false; }
    }
    const statusBefore = (await page.locator('#offlineStatus').textContent().catch(() => '')) || '';
    // Verify.
    await page.locator('#offlineVerifyBtn').click();
    let verifyResult = '';
    try {
      await page.waitForFunction(() => /verif|OK|match|corrupt|missing/i.test(document.querySelector('#offlineStatus')?.textContent || ''), null, { timeout: 120000 });
      verifyResult = (await page.locator('#offlineStatus').textContent().catch(() => '')) || '';
    } catch { verifyResult = (await page.locator('#offlineStatus').textContent().catch(() => '')) || ''; }
    // Repair: corrupt the cache first (delete one entry), then repair.
    const cacheName = (await swState(page)).cacheNames.find(n => n.includes('chirags-toolbox-v'));
    let deletedEntry = null, repairResult = '', entryRestored = null;
    if (cacheName) {
      deletedEntry = await page.evaluate(async (cacheName) => {
        const c = await caches.open(cacheName);
        const keys = await c.keys();
        const target = keys.find(k => k.url.includes('tool-scanner.js')) || keys[keys.length - 1];
        if (!target) return null;
        await c.delete(target);
        return target.url;
      }, cacheName).catch(() => null);
      if (deletedEntry) {
        const stillThere = await page.evaluate(async ([cacheName, url]) => {
          const c = await caches.open(cacheName);
          return !!(await c.match(url));
        }, [cacheName, deletedEntry]).catch(() => null);
        await page.locator('#offlineRepairBtn').click();
        // Repair asks for confirmation in a sheet.
        const confirmBtn = page.locator('#sheetWrap button', { hasText: 'Repair offline pack' }).last();
        try { await confirmBtn.waitFor({ state: 'visible', timeout: 10000 }); await confirmBtn.click(); } catch { /* no confirm shown */ }
        // Wait for the repair itself, not for a status string: the
        // pre-repair damage report already contains the word "Repair",
        // so a /Repair/i wait returns instantly on stale text. Poll the
        // cache until the deleted entry reappears (exact versioned URL,
        // or the canonical URL if Repair stores it unversioned).
        let restoredUrl = null;
        const repairDoneAt = Date.now();
        for (let i = 0; i < 30; i++) {
          const found = await page.evaluate(async ([cacheName, url]) => {
            const c = await caches.open(cacheName);
            if (await c.match(url)) return 'versioned';
            if (await c.match(url.split('?')[0])) return 'canonical';
            return null;
          }, [cacheName, deletedEntry]).catch(() => null);
          if (found) { restoredUrl = found; break; }
          await page.waitForTimeout(2000);
        }
        repairResult = (await page.locator('#offlineStatus').textContent().catch(() => '')) || '';
        entryRestored = restoredUrl;
        record({ step: 'offline-repair-detail', deletedEntry: deletedEntry.split('/').pop(), entryGoneBeforeRepair: stillThere === false, entryRestoredAfterRepair: restoredUrl, repairWaitMs: Date.now() - repairDoneAt });
      }
    }
    record({
      step: 'offline-verify-repair', packDownloaded, statusBeforeVerify: statusBefore.slice(0, 160),
      verifyResult: verifyResult.slice(0, 200), repairResult: repairResult.slice(0, 200),
    });
    await ctx.close();
  } catch (e) { record({ step: 'offline-verify-repair', error: String(e).slice(0, 300) }); }

  await browser.close();
  server.close();
  await mkdir(dirname(args.out), { recursive: true });
  await writeFile(args.out, JSON.stringify({ tool: 'tools/verify-fresh-context.mjs', date: new Date().toISOString(), oldDir: args.oldDir, appDir: args.dir, results }, null, 2) + '\n');
  console.log(`fresh-context verification done: ${args.out} (${results.length} records)`);
}
main().catch(e => { console.error(e); process.exit(1); });
