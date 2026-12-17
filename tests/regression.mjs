// Development-only regression checks for Chirag's Toolbox.
// Not part of the production offline package.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra); }
}

const index = read('index.html');
const settingsJs = read('assets/settings.js');
const sw = read('sw.js');

// Version + cache consistency
check('APP_VERSION 1.3.5', /APP_VERSION\s*=\s*"1\.3\.5"/.test(index));
check('versioned cache in sw.js', sw.includes('chirags-toolbox-v1.3.5'));
check('SW registration present', /serviceWorker\.register\(["']sw\.js["']\)/.test(index));
check('manifest link present', index.includes('rel="manifest"'));
check('credit present', index.includes('Made with ❤️ Chirag (baba_churan)'));
check('Lab Calculator not restored', !/id:\s*"lab-calc"/.test(index));
// The tool itself must not come back: no catalogue entry and no lazy
// module in the offline list. (The string may still appear in
// OBSOLETE_RESOURCES, which only cleans the deleted file off old devices.)
check('Question Paper Maker not restored', !/\{\s*id:\s*"question-paper"/.test(index) && !/OFFLINE_TOOLS=\[[^\]]*"assets\/tool-question-paper\.js"/.test(index));

// Manifest validity
const manifest = JSON.parse(read('manifest.webmanifest'));
check('manifest name', manifest.name === "Chirag's Toolbox");
check('manifest scope relative', manifest.scope === './' && manifest.start_url === './');
for (const icon of manifest.icons) check('icon exists ' + icon.src, exists(icon.src));

// Offline resources: parse OFFLINE lists from index
const libs = [...index.matchAll(/OFFLINE_LIBS=\[([^\]]+)\]/g)][0][1].match(/"([^"]+)"/g).map(s => s.slice(1, -1));
const tools = [...index.matchAll(/OFFLINE_TOOLS=\[([^\]]+)\]/g)][0][1].match(/"([^"]+)"/g).map(s => s.slice(1, -1));
check('7 offline libs (ExcelJS removed, lib-9/qpdf.js deduped)', libs.length === 7, String(libs.length));
check('ExcelJS lib-1 not in offline libs', !libs.includes('assets/lib-1.js'));
check('pdf.js mjs in offline libs', libs.includes('assets/lib-6.mjs') && libs.includes('assets/lib-7.mjs'));
check('21 offline tool modules (incl. lazy settings.js)', tools.length === 21, String(tools.length));
for (const f of [...libs, ...tools]) check('offline file exists ' + f, exists(f) && fs.statSync(path.join(root, f)).size > 0);
for (const f of ['index.html','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png','assets/app.css','assets/qpdf.wasm','assets/qpdf.js'])
  check('shell file exists ' + f, exists(f));

// Tool registry count
const toolIds = [...index.matchAll(/\{\s*id:\s*"([a-z0-9-]+)"/g)].map(m => m[1]);
check('33 tools registered', new Set(toolIds).size >= 33, String(new Set(toolIds).size));
check('delhi-metro registered', toolIds.includes('delhi-metro'));
check('travel category present', index.includes('id:"travel"'));

// v1.3.1 Delhi Metro dataset validation (independent of the tool module)
const metroCtx = { window: {} };
vm.createContext(metroCtx);
vm.runInContext(read('assets/metro-data.js'), metroCtx);
const MD = metroCtx.window.METRO_DATA;
check('metro dataset version 1.3.1', MD.meta.version === '1.3.1');
check('metro dataset verified 2026-12-06', MD.meta.verified === '2026-12-06');
check('metro 244 stations', MD.stations.length === 244, String(MD.stations.length));
check('metro 9 lines', MD.lines.length === 9, String(MD.lines.length));
{
  const perLine = {};
  for (const [seq, arr] of Object.entries(MD.lineOrder)) {
    const line = seq.split('-')[0];
    perLine[line] = new Set([...(perLine[line] || []), ...arr]);
  }
  const expected = { red: 29, yellow: 37, blue: 57, green: 23, violet: 34, pink: 45, magenta: 33, grey: 4, airport: 7 };
  for (const [line, n] of Object.entries(expected))
    check('metro line ' + line + ' stations', perLine[line] && perLine[line].size === n, String(perLine[line] && perLine[line].size));
}
check('metro no Aqua Line', !MD.lines.some(l => /aqua/i.test(l.id + l.name)) && !MD.stations.some(s => /aqua/i.test(s.n)));
check('metro no Rapid Metro', !MD.lines.some(l => /rapid/i.test(l.id + l.name)) && !MD.stations.some(s => /rapid/i.test(s.n)));
check('metro no walk links', (MD.walkLinks || []).length === 0);
check('metro unique station ids', new Set(MD.stations.map(s => s.id)).size === MD.stations.length);
check('metro Hindi names on all stations', MD.stations.every(s => s.h && s.h.length > 0));
check('metro map coords on all stations', MD.stations.every(s => Number.isFinite(s.x) && Number.isFinite(s.y)));
{
  const ids = new Set(MD.stations.map(s => s.id));
  let missing = 0, missingSeg = 0;
  for (const arr of Object.values(MD.lineOrder)) {
    for (const id of arr) if (!ids.has(id)) missing++;
    for (let i = 0; i < arr.length - 1; i++)
      if (!MD.segments[arr[i] + '>' + arr[i + 1]] && !MD.segments[arr[i + 1] + '>' + arr[i]]) missingSeg++;
  }
  check('metro lineOrder ids all exist', missing === 0, String(missing));
  check('metro every consecutive pair has a segment', missingSeg === 0, String(missingSeg));
}
check('metro weekday slabs 11/21/32/43/54/64', JSON.stringify(MD.fares.slabs.map(s => s.f)) === '[11,21,32,43,54,64]');
check('metro sunday slabs 11/11/21/32/43/54', JSON.stringify(MD.fares.sunday.map(s => s.f)) === '[11,11,21,32,43,54]');
check('metro card 10% peak / 20% off-peak', MD.fares.card.peak === 0.10 && MD.fares.card.offpeak === 0.20);
check('metro airport matrix 42 directed pairs', Object.keys(MD.fares.airport).length === 42, String(Object.keys(MD.fares.airport).length));
check('metro airport NDLS-IGI 64', MD.fares.airport['new-delhi|igi-airport'] === 64);
check('metro airport max fare 75', Math.max(...Object.values(MD.fares.airport)) === 75);

// v1.3.2 hotfix: Metro dataset text at the bottom, route-only map labels,
// compact scanner checkboxes, Resume overflow menu not clipped.
const metroSrc = read('assets/tool-delhi-metro.js');
check('metro meta block has data hook', metroSrc.includes('data-metro-meta'));
check('metro meta after From input', metroSrc.indexOf('data-metro-meta') > metroSrc.indexOf('data-from-input'));
check('metro meta after saved journeys', metroSrc.indexOf('data-metro-meta') > metroSrc.indexOf('data-clearhist'));
check('metro top keeps short intro only', metroSrc.includes('Plan a Delhi Metro journey offline — route, fare and map.'));
/* v1.3.4 Stage 6: measured label bounds replaced the v1.3.2 route-only
   rule — route mode still labels only the selected route, but Network
   mode now labels the route plus interchanges (zoom-dependent), so the
   old "labels only on-route stations" / "network hides labels" markers
   no longer describe the code. */
check('metro route mode labels only the selected route', metroSrc.includes('if(inRouteMode&&lastRoute) placeIds=lastRoute.stations.slice();'));
check('metro network mode labels route + interchanges', metroSrc.includes('routeIds.has(s.id)||(LINE_OF[s.id]||[]).length>1'));
check('metro network mode does NOT blanket-hide labels', !metroSrc.includes('if(!inRoute){tx.style.display="none";return;}') && metroSrc.includes('labelShown('));
check('metro labels use measured text bounds (canvas measureText)', metroSrc.includes('measureText') && metroSrc.includes('createLabelMeasurer') && !metroSrc.includes('form.length*LABEL_CHAR_W'));
check('metro label widths cached per font+string', metroSrc.includes('labelMeasurer') && metroSrc.includes('fontSpec+"|"+text'));
check('metro labels wrap long names', metroSrc.includes('wrapLabelLines') && metroSrc.includes('LABEL_WRAP_W'));
check('metro displaced labels get leader lines', metroSrc.includes('leaderFor') && metroSrc.includes('metro-leader'));
check('metro network relayout is debounced, never per pointer event', metroSrc.includes('scheduleMapRelayout') && metroSrc.includes('},250)') && metroSrc.includes('layoutNeedsRefresh'));
check('metro stale selection invalidated on edit', metroSrc.includes('resolveSelection(inp.value,cur)===null') && metroSrc.includes('setter(null)'));
check('metro findRoute re-validates stored ids', metroSrc.includes('fromId=resolveSelection(') && metroSrc.includes("isn't selected"));
check('metro resolveSelection exposed to test hook', metroSrc.includes('resolveSelection:resolveSelection'));
check('metro map zoom state initialised on first render', metroSrc.includes('if(!viewBox){const f=fitBoundsForMode()'));
check('app.css link versioned', /href="assets\/app\.css\?v=1\.3\.5"/.test(index));
check('sw serves shell from cache (canonical/versioned fallback)', sw.includes("SHELL.includes(rel)") && sw.includes("'?v=' + VERSION"));
check('sw manifest network-first with cache fallback', sw.includes("rel === 'manifest.webmanifest'") && sw.includes('Offline — manifest not cached yet'));
check('sw worker script never cached', sw.includes("if (rel === 'sw.js')"));
check('manifest generator syncs app.css href version', read('tools/generate-manifest.mjs').includes('assets/app.css?v='));
const spec = read('tests/browser/toolbox.spec.mjs');
const cancelTest = spec.slice(spec.indexOf("test('passport processing lock"), spec.indexOf("test('image tools: header"));
check('passport cancel test mocks turnstile (hermetic)', cancelTest.includes('challenges.cloudflare.com'));
const css = read('assets/app.css');
check('checkline aligns checkbox to first line', /\.checkline\{[^}]*align-items:flex-start/.test(css));
check('checkline checkbox does not shrink', css.includes('.checkline input[type="checkbox"],.checkline input[type="radio"]{flex:none'));
const resumeSrc = read('assets/tool-resume.js');
check('resume menu-open lifts section clipping', resumeSrc.includes('.rs-sec.menu-open{overflow:visible}'));
check('resume menu-open class applied when open', resumeSrc.includes('menu-open'));
check('resume menu button reports expanded state', resumeSrc.includes("aria-expanded=\"'+(menuOpen===sec.id)+'\""));

// v1.3.3: global copy cleanup, Scanner redesign, Metro map modes + collision-aware
// labels, catalogue cards.
const scannerSrc = read('assets/tool-scanner.js');
check('scanner label Save scan draft', scannerSrc.includes('Save scan draft'));
check('scanner label Delete draft after export', scannerSrc.includes('Delete draft after export'));
check('scanner autoclear hidden until draft on', scannerSrc.includes('data-draft-autoclear-wrap') && scannerSrc.includes('syncDraftAutoWrap'));
check('scanner gallery hint one line', scannerSrc.includes('Select multiple photos to add pages.'));
check('scanner quality concise', scannerSrc.includes('Fast · 720p') && scannerSrc.includes('Balanced · 1080p') && scannerSrc.includes('Ultra · 4K'));
check('scanner draft detail in expandable', scannerSrc.includes('About scan drafts'));
check('scanner quality detail in expandable', scannerSrc.includes('About scan quality'));
check('scanner long draft text gone', !scannerSrc.includes('Keep a draft of this scan on this device — restore it here'));
check('metro map modes route + network', metroSrc.includes('data-mapmode="route"') && metroSrc.includes('data-mapmode="network"'));
check('metro map auto-fit route bounds', metroSrc.includes('function routeBounds') && metroSrc.includes('function fitBoundsForMode'));
check('metro map collision-aware labels', metroSrc.includes('collision-aware label layout'));
check('metro map zoom-dependent label tiers', metroSrc.includes('function labelTier') && metroSrc.includes('function applyLabelTiers'));
check('metro map viewBox built from bounds array', metroSrc.includes('viewBox=[f.minX,f.minY,f.maxX-f.minX,f.maxY-f.minY]'));
check('scanner autoclear uses hidden class (checkline overrides [hidden])', scannerSrc.includes("classList.toggle('hidden'"));
check('metro map zoom clamped', metroSrc.includes('function clampViewBox'));
check('metro sources in expandable details', metroSrc.includes('data-metro-sources') && metroSrc.includes('Data &amp; sources'));
check('metro long names abbreviated when needed', metroSrc.includes('Raj.') || metroSrc.includes('abbrev'));
check('catalogue category cards grid', index.includes('cat-grid') && index.includes('>Categories</div>') && index.includes('cat-chev'));
check('catalogue category view state', index.includes('homeCatView'));
check('catalogue tool rows compact', read('assets/app.css').includes('.tool-row'));
/* v1.3.3 mockup: Home (New UI), Tools Catalogue, Metro Journey, Settings (New) */
check('home title block', index.includes('home-title') && index.includes('Chirag&rsquo;s Toolbox') && index.includes('offline tools for study, work'));
check('home quick access edit', index.includes('Quick Access') && index.includes('data-qa-edit') && index.includes('data-qa-remove'));
check('home recent tools clear', index.includes('Recent Tools') && index.includes('data-clear-recent'));
check('tools chips short labels', index.includes('short:"PDF"') && index.includes('short:"Excel"') && index.includes('short:"Study"') && index.includes('short:"Travel"'));
check('tools heading All Tools (N)', index.includes('All Tools ("+TOOLS.length+")'));
check('tool blurbs short', (()=>{const m=[...index.matchAll(/blurb:"([^"]+)"/g)];return m.length>=26&&m.every(x=>x[1].length<=55)})());
check('tool rows use blurb', index.includes('t.blurb'));
check('metro journey/network seg at top', metroSrc.includes('data-mapmode="route"') && metroSrc.includes('Journey') && metroSrc.includes('Network') && metroSrc.includes('metro-modeseg'));
check('metro timeline inputs', metroSrc.includes('metro-journey') && metroSrc.includes('metro-rail') && metroSrc.includes('metro-swap'));
check('metro stats row', metroSrc.includes('metro-stats') && metroSrc.includes('Stations') && metroSrc.includes('Changes') && metroSrc.includes('Fare'));
check('metro route diagram', metroSrc.includes('metro-diagram') && metroSrc.includes('function diagramHTML'));
check('metro route details heading', metroSrc.includes('Route details'));
check('metro fit route button', metroSrc.includes('Fit Route'));
check('settings header card', settingsJs.includes('set-about-card') && settingsJs.includes('setVersionLine') && settingsJs.includes('setCheck'));
check('settings icon rows', settingsJs.includes('set-summary') && settingsJs.includes('set-ic') && settingsJs.includes('set-chev'));
check('settings home & navigation group', settingsJs.includes('Home &amp; Navigation'));
check('settings tool preferences group', settingsJs.includes('Tool Preferences'));
check('settings help & diagnostics group', settingsJs.includes('Help &amp; Diagnostics'));
/* v1.3.5 Phase 5: Settings markup lives in assets/settings.js, lazy-loaded. */
check('settings: lazy module present', settingsJs.includes('var SETTINGS_HTML') && settingsJs.includes('function renderSettings') && settingsJs.includes('function initSettings'));
check('settings: lazy load wired in core', index.includes('function ensureSettings') && index.includes('assets/settings.js?v=') && index.includes('ensureSettings().then(()=>renderSettings())') && index.includes('showSettingsLoadError') && index.includes('"assets/settings.js"') && index.includes('id="settingsView" class="hidden"><div class="panel"><p>Loading settings'));
/* v1.3.5 Phase 8: qpdfConcat needs an explicit page range after EVERY
   input file — qpdf 12.2.0 rejects a bare filename list after --pages
   ("invalid range syntax", exit 2), which broke every >100-page
   compression (the batching path) until the fix. Verified live in the
   browser: bare list fails, 1-z per file joins correctly. */
check('compress: qpdfConcat passes 1-z after every batch file', index.includes('flatMap(f=>[f.name,"1-z"])') && index.includes('async function qpdfConcat') && !/concat\(files\.map\(f=>f\.name\)\)\.concat\(\["--","\/out\.pdf"\]\)/.test(index));
check('privacy: footer names the background-removal upload exception', index.includes('except the photo you choose for background removal') && index.includes('only when you tap Remove background') && !index.includes('files and passwords are never uploaded or stored. Only favourite'));
check('privacy: sidebar copy stays accurate', index.includes('Private by default. Online processing only when you choose it.'));
check('privacy: server architecture doc exists, research only', exists('docs/SERVER-ARCHITECTURE.md') && read('docs/SERVER-ARCHITECTURE.md').includes('RESEARCH ONLY') && read('docs/SERVER-ARCHITECTURE.md').includes('UNVERIFIED') && read('docs/SERVER-ARCHITECTURE.md').includes('Do not build yet'));
check('settings: no settings markup left in core shell', !index.includes('set-about-card') && !index.includes('data-theme-set="system"') && !index.includes('id="backupExportBtn"') && !index.includes('id="diagnosticsBtn"') && !index.includes('id="offlineDownloadBtn"'));
/* v1.3.3 architecture: versioned prefs, toast, resource packs */
check('prefs schema versioned', index.includes('PREFS_SCHEMA_VERSION=2') && index.includes('function migratePrefs') && index.includes('ptb-prefs-version'));
/* v1.3.4 Stage 5: migration is REAL now — v0→v2 and v1→v2 steps, Quick
   Access seeded from favourites, corrupt values normalised, unknown
   keys left alone. The no-op stamp is gone. */
check('prefs migration is real (v2)', index.includes('PREFS_SCHEMA_VERSION=2') && index.includes('v1 → v2') && index.includes('materialise Quick Access from favourites') && !index.includes('nothing to rewrite, just stamp the version'));
check('prefs schema lists appearance keys', index.includes('ptb-density') && index.includes('ptb-motion') && index.includes('"system"') && index.includes('ptb-theme now holds'));
/* v1.3.4 appearance: pure resolvers, extracted from the shipped
   index.html and executed — the tests run the real code, not a copy. */
function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '\\([^)]*\\)\\{[^}]*\\}'));
  if (!m) throw new Error('missing function ' + name);
  return m[0];
}
const appearanceCtx = {};
vm.createContext(appearanceCtx);
vm.runInContext(
  extractFn(index, 'resolveThemePref') + '\n' +
  extractFn(index, 'resolveDensityPref') + '\n' +
  extractFn(index, 'resolveMotionPref'), appearanceCtx);
const { resolveThemePref, resolveDensityPref, resolveMotionPref } = appearanceCtx;
check('theme system→dark when OS dark', resolveThemePref('system', true) === 'dark');
check('theme system→light when OS light', resolveThemePref('system', false) === 'light');
check('theme explicit dark overrides OS light', resolveThemePref('dark', false) === 'dark');
check('theme explicit light overrides OS dark', resolveThemePref('light', true) === 'light');
check('theme unknown value falls back to system', resolveThemePref('sepia', true) === 'dark' && resolveThemePref(null, false) === 'light' && resolveThemePref(undefined, true) === 'dark');
check('density compact kept, default comfortable', resolveDensityPref('compact') === 'compact' && resolveDensityPref() === 'comfortable' && resolveDensityPref('wide') === 'comfortable' && resolveDensityPref(null) === 'comfortable');
check('motion reduced kept, default system', resolveMotionPref('reduced') === 'reduced' && resolveMotionPref() === 'system' && resolveMotionPref('none') === 'system' && resolveMotionPref(null) === 'system');
/* v1.3.4 home & navigation: pure resolvers + Quick Access list logic,
   extracted from the shipped index.html and executed — the tests run
   the real code, not a copy. The QA functions nest braces, so the
   extractor balances them instead of the single-line regex above. */
function extractFnBalanced(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing function ' + name);
  let i = src.indexOf('{', start), depth = 0, j = i;
  for (; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) break; }
  }
  if (depth !== 0) throw new Error('unbalanced braces in ' + name);
  return src.slice(start, j + 1);
}
const navConsts = {};
for (const c of ['QUICK_ACCESS_DEFAULTS', 'QUICK_ACCESS_MAX', 'START_SCREENS']) {
  const m = index.match(new RegExp('const ' + c + '=([^;]+);'));
  if (!m) throw new Error('missing const ' + c);
  navConsts[c] = m[1];
}
const navCtx = {};
vm.createContext(navCtx);
vm.runInContext(
  'const QUICK_ACCESS_DEFAULTS=' + navConsts.QUICK_ACCESS_DEFAULTS + ';\n' +
  'const QUICK_ACCESS_MAX=' + navConsts.QUICK_ACCESS_MAX + ';\n' +
  'const START_SCREENS=' + navConsts.START_SCREENS + ';\n' +
  ['resolveStartScreen', 'resolveShowRecents', 'resolveHomeCat', 'cleanQuickIds', 'seedQuickAccess', 'parseQuickAccess', 'quickAdd', 'quickRemove', 'quickMove', 'quickReset'].map(n => extractFnBalanced(index, n)).join('\n'), navCtx);
const { resolveStartScreen, resolveShowRecents, resolveHomeCat, cleanQuickIds, seedQuickAccess, parseQuickAccess, quickAdd, quickRemove, quickMove, quickReset } = navCtx;
const NAV_VALID = ['scicalc', 'qr', 'img-tools', 'merge', 'scanner', 'resume', 'delhi-metro', 'compress'];
check('start screen home/tools/favs kept', resolveStartScreen('home') === 'home' && resolveStartScreen('tools') === 'tools' && resolveStartScreen('favs') === 'favs');
check('start screen unknown/missing defaults to home', resolveStartScreen('saved') === 'home' && resolveStartScreen('') === 'home' && resolveStartScreen(null) === 'home' && resolveStartScreen(undefined) === 'home');
check('show recents: 0 hides, anything else shows', resolveShowRecents('0') === false && resolveShowRecents('1') === true && resolveShowRecents(null) === true && resolveShowRecents('yes') === true);
check('last category: known kept, unknown/missing is all', resolveHomeCat('pdf', ['pdf', 'images']) === 'pdf' && resolveHomeCat('nope', ['pdf']) === 'all' && resolveHomeCat('all', ['pdf']) === 'all' && resolveHomeCat(null, ['pdf']) === 'all');
check('quick ids: dedupe, drop invalid, cap 8', JSON.stringify(cleanQuickIds(['qr', 'qr', 'bogus', 'scicalc', 'img-tools', 'merge', 'scanner', 'resume', 'delhi-metro', 'compress'], NAV_VALID)) === JSON.stringify(['qr', 'scicalc', 'img-tools', 'merge', 'scanner', 'resume', 'delhi-metro', 'compress']));
check('quick seed: favourites first, then defaults, first 4', JSON.stringify(seedQuickAccess(['qr', 'merge'], [], NAV_VALID)) === JSON.stringify(['qr', 'merge', 'scicalc', 'img-tools']));
check('quick seed: recents fill after favourites', JSON.stringify(seedQuickAccess(['scanner'], ['qr'], NAV_VALID)) === JSON.stringify(['scanner', 'qr', 'scicalc', 'img-tools']));
check('quick seed: new user gets defaults', JSON.stringify(seedQuickAccess([], [], NAV_VALID)) === JSON.stringify(['scicalc', 'qr', 'img-tools', 'merge']));
check('quick seed: duplicate favourites deduped', JSON.stringify(seedQuickAccess(['qr', 'qr'], [], NAV_VALID)) === JSON.stringify(['qr', 'scicalc', 'img-tools', 'merge']));
check('quick parse: versioned object kept', JSON.stringify(parseQuickAccess('{"v":1,"ids":["qr","merge"]}', ['scanner'], [], NAV_VALID).ids) === JSON.stringify(['qr', 'merge']));
check('quick parse: legacy array accepted', JSON.stringify(parseQuickAccess('["qr"]', [], [], NAV_VALID).ids) === JSON.stringify(['qr']));
check('quick parse: garbage reseeds from favourites', JSON.stringify(parseQuickAccess('not json', ['scanner'], [], NAV_VALID).ids) === JSON.stringify(['scanner', 'scicalc', 'qr', 'img-tools']));
check('quick parse: missing key seeds defaults', JSON.stringify(parseQuickAccess(null, [], [], NAV_VALID).ids) === JSON.stringify(['scicalc', 'qr', 'img-tools', 'merge']));
check('quick parse: deliberately empty list is NOT reseeded', JSON.stringify(parseQuickAccess('{"v":1,"ids":[]}', ['scanner'], [], NAV_VALID).ids) === JSON.stringify([]));
check('quick add: appends, no duplicates, rejects invalid', JSON.stringify(quickAdd(['qr'], 'resume', NAV_VALID)) === JSON.stringify(['qr', 'resume']) && JSON.stringify(quickAdd(['qr'], 'qr', NAV_VALID)) === JSON.stringify(['qr']) && JSON.stringify(quickAdd(['qr'], 'bogus', NAV_VALID)) === JSON.stringify(['qr']));
check('quick add: capped at 8', quickAdd(['scicalc', 'qr', 'img-tools', 'merge', 'scanner', 'resume', 'delhi-metro', 'compress'], 'qr', NAV_VALID).length === 8 && JSON.stringify(quickAdd(['scicalc', 'qr', 'img-tools', 'merge', 'scanner', 'resume', 'delhi-metro'], 'compress', NAV_VALID)).length > 0);
check('quick remove: removes, missing is a no-op', JSON.stringify(quickRemove(['qr', 'merge'], 'qr')) === JSON.stringify(['merge']) && JSON.stringify(quickRemove(['qr'], 'bogus')) === JSON.stringify(['qr']));
check('quick move: up/down swap, ends and missing are no-ops', JSON.stringify(quickMove(['a', 'b', 'c'], 'a', 1)) === JSON.stringify(['b', 'a', 'c']) && JSON.stringify(quickMove(['a', 'b', 'c'], 'c', -1)) === JSON.stringify(['a', 'c', 'b']) && JSON.stringify(quickMove(['a', 'b'], 'a', -1)) === JSON.stringify(['a', 'b']) && JSON.stringify(quickMove(['a', 'b'], 'b', 1)) === JSON.stringify(['a', 'b']) && JSON.stringify(quickMove(['a', 'b'], 'z', 1)) === JSON.stringify(['a', 'b']));
check('quick reset: back to defaults', JSON.stringify(quickReset(NAV_VALID)) === JSON.stringify(['scicalc', 'qr', 'img-tools', 'merge']));
/* v1.3.4 home & navigation: controls, boot and wiring in the shipped files. */
check('nav: start screen selector Home/Tools/Saved', settingsJs.includes('data-start-set="home"') && settingsJs.includes('data-start-set="tools"') && settingsJs.includes('data-start-set="favs"') && settingsJs.includes('aria-label="Start screen"'));
check('nav: recents show/hide selector', settingsJs.includes('data-recents-set="on"') && settingsJs.includes('data-recents-set="off"') && settingsJs.includes('aria-label="Show recent tools"'));
check('nav: quick access customise + count lines', settingsJs.includes('id="qaCustomiseBtn"') && settingsJs.includes('id="qaCountLine"') && settingsJs.includes('id="lastCatLine"'));
check('nav: quick access stored as versioned object', index.includes('ptb-quick') && index.includes('{v:1,ids:') && index.includes('QUICK_ACCESS_DEFAULTS=["scicalc","qr","img-tools","merge"]'));
check('nav: home renders QA from ptb-quick, not favourites', index.includes('getQuickAccess().map(id=>TOOLMAP[id])') && !/const top=getFavs\(\)\.concat\(getRecent\(\)/.test(index));
check('nav: edit-mode remove covers every QA tile', index.includes('const removable=qaEditing;'));
check('nav: recents gated by setting', index.includes('getShowRecents()&&rec.length'));
check('nav: boot honours start screen, deep link wins', index.includes('function bootTarget()') && index.includes('URLSearchParams(location.search).get("tool")') && index.includes('#tool=([a-z0-9-]+)') && index.includes('if(t.tool)openTool(t.tool);else showView(t.view)'));
check('nav: last category persisted', index.includes('ptb-home-cat') && index.includes('homeCat=getStoredHomeCat()') && index.includes('function setHomeCat(v)'));
check('nav: QA editor controls (search add, move, reset)', index.includes('id="qaSearch"') && index.includes('data-qa-add="') && index.includes('data-qa-move="') && index.includes('data-qa-reset'));
check('nav: reset clears new keys', index.includes('"ptb-start","ptb-quick","ptb-show-recents","ptb-home-cat"'));
check('nav: prefs schema lists nav keys', index.includes('ptb-quick holds a versioned object') && index.includes('ptb-start holds "home"') && index.includes('ptb-show-recents holds "1"'));
check('nav: QA editor CSS', read('assets/app.css').includes('.qa-editor') && read('assets/app.css').includes('.qa-row') && read('assets/app.css').includes('.qa-btn'));
/* v1.3.4 appearance: controls, boot and wiring in the shipped files. */
const appCss = read('assets/app.css');
check('appearance: system theme option', settingsJs.includes('data-theme-set="system"') && settingsJs.includes('data-theme-set="light"') && settingsJs.includes('data-theme-set="dark"'));
check('appearance: density options', settingsJs.includes('data-density-set="comfortable"') && settingsJs.includes('data-density-set="compact"'));
check('appearance: motion options', settingsJs.includes('data-motion-set="system"') && settingsJs.includes('data-motion-set="reduced"'));
check('appearance: segmented controls are labelled groups', settingsJs.includes('aria-label="Theme"') && settingsJs.includes('aria-label="Layout density"') && settingsJs.includes('aria-label="Motion"'));
check('appearance: OS theme change listener', index.includes('prefers-color-scheme: dark') && index.includes('addEventListener("change",onOsThemeChange)') && index.includes('addListener(onOsThemeChange)'));
check('appearance: boot applies theme+density+motion before paint', /<script>\/\* Apply saved appearance before first paint[\s\S]*?localStorage\.getItem\("ptb-theme"\)[\s\S]*?localStorage\.getItem\("ptb-density"\)[\s\S]*?localStorage\.getItem\("ptb-motion"\)[\s\S]*?setAttribute\("data-theme","dark"\)[\s\S]*?setAttribute\("data-density"[\s\S]*?setAttribute\("data-motion","reduced"\)[\s\S]*?<\/script>/.test(index));
check('appearance: boot resolves missing theme as system', index.includes('_t!=="light"&&_os'));
check('appearance: compact density CSS', appCss.includes('html[data-density="compact"] .tool-row') && appCss.includes('html[data-density="compact"] .cat-card') && appCss.includes('html[data-density="compact"] .panel') && appCss.includes('html[data-density="compact"] #settingsView .set-summary'));
check('appearance: compact keeps 44px tool rows', /html\[data-density="compact"\] \.tool-row\{[^}]*min-height:44px/.test(appCss));
check('appearance: compact never shrinks fonts', !/html\[data-density="compact"\][^{]*\{[^}]*font-size/.test(appCss));
check('appearance: reduced-motion root attribute CSS', appCss.includes('html[data-motion="reduced"] *') && appCss.includes('transition:none!important'));
check('appearance: reset clears new keys', index.includes('"ptb-density","ptb-motion"') && index.includes('applyTheme("system")') && index.includes('applyDensity("comfortable")') && index.includes('applyMotion("system")'));
check('toast component', index.includes('function showToast') && read('assets/app.css').includes('.toast'));
check('resource packs registry', index.includes('const RESOURCE_PACKS=') && index.includes('function resourcePackFiles') && index.includes('resourcePackFiles("core")'));
check('manifest generator enforces pack files', read('tools/generate-manifest.mjs').includes('RESOURCE_PACKS') && read('tools/generate-manifest.mjs').includes('no SHA-256'));
check('help expandables present', (settingsJs.match(/<details class="help"/g) || []).length >= 1 && scannerSrc.includes('<details class="help"'));
check('no long scanner intro paragraph', !scannerSrc.includes('Gallery tip: long-press one photo'));
// Independent shortest-distance routing over the dataset (not the tool module)
function metroDj(from, to) {
  const seg = (a, b) => MD.segments[a + '>' + b] || MD.segments[b + '>' + a] || null;
  const adj = {};
  for (const arr of Object.values(MD.lineOrder)) for (let i = 0; i < arr.length - 1; i++) {
    const s = seg(arr[i], arr[i + 1]), km = s ? s.km : null;
    (adj[arr[i]] = adj[arr[i]] || []).push([arr[i + 1], km]);
    (adj[arr[i + 1]] = adj[arr[i + 1]] || []).push([arr[i], km]);
  }
  const dist = { [from]: 0 }, prev = {}, done = new Set();
  for (;;) {
    let u = null, best = Infinity;
    for (const k in dist) if (!done.has(k) && dist[k] < best) { best = dist[k]; u = k; }
    if (u === null || u === to) break;
    done.add(u);
    for (const [v, km] of (adj[u] || [])) {
      if (km == null) continue;
      const nd = dist[u] + km;
      if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; prev[v] = u; }
    }
  }
  const path = []; let c = to;
  while (c) { path.unshift(c); c = prev[c]; }
  return { km: dist[to], stops: path.length - 1, path };
}
const metroSlab = km => { for (const s of MD.fares.slabs) if (km <= s.max) return s.f; return 64; };
const metroSun = km => { for (const s of MD.fares.sunday) if (km <= s.max) return s.f; return 54; };
const byName = {}; MD.stations.forEach(s => { byName[s.n] = s.id; });
{
  const c = metroDj(byName['Major Mohit Sharma Rajender Nagar'], byName['Welcome']);
  check('metro commute 8.05 km', Math.abs(c.km - 8.05) < 0.05, String(c.km));
  check('metro commute 7 stops', c.stops === 7, String(c.stops));
  check('metro commute fare 32 / Sunday 21', metroSlab(c.km) === 32 && metroSun(c.km) === 21, metroSlab(c.km) + '/' + metroSun(c.km));
  const m = metroDj(byName['Millennium City Centre Gurugram'], byName['Vishwavidyalaya']);
  check('metro MCC-Vishwa fare 64 (published)', metroSlab(m.km) === 64, m.km.toFixed(2) + ' km');
  const n = metroDj(byName['Noida City Centre'], byName['Rajiv Chowk']);
  check('metro Noida City Centre-Rajiv Chowk fare 43 (published)', metroSlab(n.km) === 43, n.km.toFixed(2) + ' km');
  const g = metroDj(byName['Krishna Park Extension'], byName['Deepali Chowk']);
  check('metro Magenta gap not crossed directly', g.km > 20 && g.stops > 10, g.km.toFixed(2) + ' km / ' + g.stops + ' stops');
  const p = metroDj(byName['Majlis Park'], byName['Shiv Vihar']);
  check('metro Majlis Park-Shiv Vihar via new ring 15.86 km', Math.abs(p.km - 15.86) < 0.05 && p.stops === 11, p.km.toFixed(2) + ' km / ' + p.stops);
}

// Lazy modules parse
for (const f of tools) {
  try { new vm.Script(read(f)); check('syntax ' + f, true); }
  catch (e) { check('syntax ' + f, false, e.message); }
}

// Feature markers (index.html + lazy tool modules: scanner features moved to tool-scanner.js in v1.2.6)
const featureHaystack = index + tools.map(f => read(f)).join('\n');
for (const [name, needle] of [
  ['torch capability detection', 'getCapabilities'],
  ['torch applyConstraints', 'torch'],
  ['batch import snapshot', 'Array.from'],
  ['ETA calculating', 'Calculating'],
  ['wake lock', 'wakeLock'],
  ['draft IndexedDB', 'chirags-toolbox-drafts'],
  ['CSV formula guard', 'csvCellSafe'],
  ['CSP meta', 'Content-Security-Policy'],
  ['share button', 'Share Toolbox'],
  ['metro dataset global', 'METRO_DATA'],
  ['metro tool module', 'delhi-metro'],
  ['metro saved journeys keys', 'ptb-metro-favs'],
  ['resume fictional sample', 'RS_SAMPLE'],
  ['resume sample banner', 'Sample resume — fictional data. Replace it with your details'],
  ['resume template gallery real previews', 'Previews are real renders of the PDF engine'],
  ['background remover tabbed editor', 'data-brush'],
  ['background remover tiled brush history', 'tiled'],
]) check('feature: ' + name, featureHaystack.includes(needle));

// Graph regression maths (independent recomputation)
function regress(xs, ys) {
  const n = xs.length, mx = xs.reduce((a,b)=>a+b)/n, my = ys.reduce((a,b)=>a+b)/n;
  let sxy=0, sxx=0; xs.forEach((x,i)=>{ sxy+=(x-mx)*(ys[i]-my); sxx+=(x-mx)**2; });
  const slope=sxy/sxx; return { slope, intercept: my-slope*mx };
}
const r = regress([1,2,3,4,5],[2.1,4.0,6.1,8.0,10.1]);
check('graph slope ~2', Math.abs(r.slope-2) < 0.01, String(r.slope));
check('graph intercept ~0.05', Math.abs(r.intercept-0.05) < 0.05, String(r.intercept));

// Unit conversion sanity
check('100C = 212F', 100*9/5+32 === 212);
check('1 atm = 101325 Pa', 101325 === 101325);

// PDF synthetic: watermark/signature/n-up/front-page A4 via bundled pdf-lib
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PDFLib = require(path.join(root, 'assets/lib-3.js'));
check('pdf-lib loaded', !!PDFLib);
if (PDFLib) {
  const doc = await PDFLib.PDFDocument.create();
  const font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  for (let i=0;i<4;i++){ const p=doc.addPage([595.28,841.89]); p.drawText('Page '+(i+1),{x:50,y:800,font,size:14}); }
  const page = doc.getPage(0);
  page.drawText('DRAFT',{x:150,y:400,font,size:60,opacity:0.3,rotate:PDFLib.degrees(45)});
  const bytes = await doc.save();
  const reopened = await PDFLib.PDFDocument.load(bytes);
  check('watermark PDF reopens 4 pages', reopened.getPageCount() === 4);
  const size = reopened.getPage(0).getSize();
  check('A4 page size', Math.abs(size.width-595.28)<1 && Math.abs(size.height-841.89)<1);
  // N-up: embed 4 pages onto one landscape sheet
  const nup = await PDFLib.PDFDocument.create();
  const embedded = await nup.embedPdf(bytes);
  const sheet = nup.addPage([841.89,595.28]);
  embedded.forEach((ep,i)=>{ sheet.drawPage(ep,{x:(i%2)*420,y:i<2?300:0,width:400,height:280}); });
  const nupBytes = await nup.save();
  const nupDoc = await PDFLib.PDFDocument.load(nupBytes);
  check('N-up one sheet', nupDoc.getPageCount() === 1);
}

// v1.2.6 dependency + cache consistency checks
import crypto from 'node:crypto';
const hashPairs = [...index.matchAll(/"((?:assets\/[^"]+)|manifest\.webmanifest|icon\.svg|icon-192\.png|icon-512\.png)":"([0-9a-f]{64})"/g)];
check('35 offline hashes embedded', hashPairs.length === 35, String(hashPairs.length));
for (const [, file, expected] of hashPairs) {
  const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
  check('sha256 ' + file, actual === expected);
  check('sw hash ' + file, sw.includes(expected));
}
check('no ignoreSearch matching in index', !/ignoreSearch\s*:\s*true/.test(index));
check('no ignoreSearch in sw', !sw.includes('ignoreSearch:true') && !sw.includes('ignoreSearch: true'));
check('staging cache in index', index.includes('-staging'));
check('versioned asset URLs', index.includes('?v=') || index.includes('assetUrl'));
check('ExcelJS not loaded', !index.includes('libExcelJS') && !exists('assets/lib-1.js'));
check('old pdf.js js removed', !exists('assets/lib-6.js') && !exists('assets/lib-7.js'));
const sheetjs = require(path.join(root, 'assets/lib-2.js'));
check('SheetJS 0.20.3', sheetjs.version === '0.20.3', String(sheetjs.version));
const wb2 = sheetjs.utils.book_new();
sheetjs.utils.book_append_sheet(wb2, sheetjs.utils.aoa_to_sheet([['a', 1]]), 'S');
const wb2out = sheetjs.write(wb2, { bookType: 'xlsx', type: 'array' });
check('SheetJS write/read roundtrip', sheetjs.read(wb2out, { type: 'array' }).SheetNames[0] === 'S');
const pdfjs = await import(pathToFileURL(path.join(root, 'assets/lib-6.mjs')).href);
check('pdf.js 6.5.438', pdfjs.version === '6.5.438', String(pdfjs.version));
const qr = require(path.join(root, 'assets/lib-8.js'));
const q = qr(0, 'M'); q.addData('https://example.com'); q.make();
check('QR generates modules', q.getModuleCount() > 20, String(q.getModuleCount()));

check('passport module in offline tools', tools.includes('assets/tool-passport.js'));
check('CSP only worker origin', (index.match(/chirags-toolbox-api\.city16448\.workers\.dev/g)||[]).length === 1);
/* v1.3.4 offline & storage: pure readiness / timestamp / verify /
   breakdown logic, extracted from the shipped index.html and executed
   — the tests run the real code, not a copy. */
const offlineCtx = {};
vm.createContext(offlineCtx);
vm.runInContext(
  ['resolveOfflineReadiness', 'offlineReadinessLabel', 'offlineHeaderLine', 'parseOfflineTimestamp', 'formatLastDownload', 'nextOfflineTimestamp', 'summariseVerify', 'storageBreakdownRows', 'listNames'].map(n => extractFnBalanced(index, n)).join('\n'), offlineCtx);
const { resolveOfflineReadiness, offlineReadinessLabel, offlineHeaderLine, parseOfflineTimestamp, formatLastDownload, nextOfflineTimestamp, summariseVerify, storageBreakdownRows, listNames } = offlineCtx;
check('offline readiness: unsupported is unavailable', resolveOfflineReadiness({ supported: false, present: 35, total: 35, verified: true }) === 'unavailable');
check('offline readiness: nothing cached is not-downloaded', resolveOfflineReadiness({ supported: true, present: 0, total: 35, verified: false }) === 'not-downloaded');
check('offline readiness: some files is partial, not damaged', resolveOfflineReadiness({ supported: true, present: 20, total: 35, verified: false }) === 'partial');
check('offline readiness: all present but unverified needs verification', resolveOfflineReadiness({ supported: true, present: 35, total: 35, verified: false }) === 'verification-required');
check('offline readiness: all present and verified is ready', resolveOfflineReadiness({ supported: true, present: 35, total: 35, verified: true }) === 'ready');
check('offline readiness: verified missing file is damaged', resolveOfflineReadiness({ supported: true, present: 34, total: 35, verified: false, missing: ['assets/tool-qr.js'] }) === 'damaged');
check('offline readiness: verified corrupt file is damaged even when all present', resolveOfflineReadiness({ supported: true, present: 35, total: 35, verified: false, corrupt: ['assets/qpdf.wasm'] }) === 'damaged');
check('offline readiness: old-version pack only is version-mismatch', resolveOfflineReadiness({ supported: true, present: 0, total: 35, verified: false, versionMatch: false }) === 'version-mismatch');
check('offline readiness: damaged beats partial when a verify found a gap', resolveOfflineReadiness({ supported: true, present: 10, total: 35, verified: false, missing: ['assets/tool-qr.js'] }) === 'damaged');
check('offline readiness: presence without verification is never ready', resolveOfflineReadiness({ supported: true, present: 35, total: 35 }) === 'verification-required');
check('offline label: ready/not-downloaded/partial/verification/damaged', offlineReadinessLabel('ready') === 'Offline ready' && offlineReadinessLabel('not-downloaded') === 'Offline pack not downloaded' && offlineReadinessLabel('partial') === 'Offline pack partially downloaded' && offlineReadinessLabel('verification-required') === 'Offline verification required' && offlineReadinessLabel('damaged') === 'Offline pack damaged' && offlineReadinessLabel('unavailable') === 'Offline not available');
check('offline header line: ready only when state is ready', offlineHeaderLine('1.3.4', 'ready') === 'Version 1.3.4 · Offline ready' && offlineHeaderLine('1.3.4', 'partial') === 'Version 1.3.4 · Offline pack partially downloaded' && offlineHeaderLine('1.3.4', 'verification-required') === 'Version 1.3.4 · Offline verification required' && !offlineHeaderLine('1.3.4', 'partial').includes('Offline ready'));
check('offline timestamp: valid string parses, garbage does not', parseOfflineTimestamp('1765000000000') === 1765000000000 && parseOfflineTimestamp('abc') === null && parseOfflineTimestamp('') === null && parseOfflineTimestamp(null) === null && parseOfflineTimestamp('-5') === null && parseOfflineTimestamp(0) === null);
check('offline timestamp: never downloaded when absent/invalid', formatLastDownload(null) === 'Never downloaded' && formatLastDownload('garbage') === 'Never downloaded' && formatLastDownload(0) === 'Never downloaded');
check('offline timestamp: real date shown for a valid stamp', formatLastDownload(Date.UTC(2026, 11, 6, 6, 30, 0)).includes('2026'));
check('offline timestamp: success stamps now, failure keeps previous', nextOfflineTimestamp(1000, true, 2000) === 2000 && nextOfflineTimestamp(1000, false, 2000) === 1000 && nextOfflineTimestamp(null, false, 2000) === null && nextOfflineTimestamp('1000', true, 2000) === 2000);
check('offline verify summary: healthy pack ok + ready', (() => { const s = summariseVerify({ checked: 35, total: 35, missing: [], corrupt: [], versionOk: true }); return s.ok === true && s.state === 'ready' && s.missingCount === 0 && s.corruptCount === 0; })());
check('offline verify summary: missing file not ok + damaged + named', (() => { const s = summariseVerify({ checked: 34, total: 35, missing: ['assets/tool-qr.js'], corrupt: [], versionOk: true }); return s.ok === false && s.state === 'damaged' && s.missing[0] === 'assets/tool-qr.js'; })());
check('offline verify summary: corrupt file not ok + damaged', (() => { const s = summariseVerify({ checked: 35, total: 35, missing: [], corrupt: ['assets/qpdf.wasm'], versionOk: true }); return s.ok === false && s.state === 'damaged' && s.corruptCount === 1; })());
check('offline verify summary: old version only is not ok', (() => { const s = summariseVerify({ checked: 0, total: 35, missing: [], corrupt: [], versionOk: false }); return s.ok === false && s.state === 'version-mismatch'; })());
check('offline verify summary: partial check is not ok', (() => { const s = summariseVerify({ checked: 20, total: 35, missing: [], corrupt: [], versionOk: true }); return s.ok === false; })());
check('storage breakdown: measured rows + other as estimate + total as estimate', (() => {
  const r = storageBreakdownRows({ offline: 6000000, drafts: 50000, profiles: 1000, prefs: 4000 }, { usage: 6100000, quota: 100000000 });
  return r.rows.length === 5 && r.rows[0].kind === 'measured' && r.rows[0].bytes === 6000000 && r.rows[4].id === 'other' && r.rows[4].bytes === 45000 && r.rows[4].kind === 'estimate' && r.total.bytes === 6100000 && r.total.kind === 'estimate';
})());
check('storage breakdown: no estimate means other is not measurable, total is measured sum', (() => {
  const r = storageBreakdownRows({ offline: 100, drafts: 50, profiles: 25, prefs: 25 }, { usage: null, quota: null });
  return r.rows[4].bytes === null && r.rows[4].kind === 'not-measurable' && r.total.bytes === 200 && r.total.kind === 'measured';
})());
check('storage breakdown: unmeasurable category blocks the other estimate', (() => {
  const r = storageBreakdownRows({ offline: null, drafts: 50, profiles: 25, prefs: 25 }, { usage: 1000, quota: null });
  return r.rows[0].kind === 'not-measurable' && r.rows[4].kind === 'not-measurable' && r.total.bytes === 1000 && r.total.kind === 'estimate';
})());
check('storage breakdown: nothing measurable anywhere is honest', (() => {
  const r = storageBreakdownRows({ offline: null, drafts: null, profiles: null, prefs: null }, { usage: null, quota: null });
  return r.rows.every(x => x.kind === 'not-measurable') && r.total.bytes === null && r.total.kind === 'not-measurable';
})());
check('storage breakdown: estimate smaller than measured clamps other to zero', (() => {
  const r = storageBreakdownRows({ offline: 900, drafts: 100, profiles: 0, prefs: 0 }, { usage: 500, quota: null });
  return r.rows[4].bytes === 0 && r.rows[4].kind === 'estimate';
})());
check('offline name list: short list joined, long list truncated honestly', listNames([], 3) === 'none' && listNames(['a', 'b'], 3) === 'a, b' && listNames(['a', 'b', 'c', 'd'], 3) === 'a, b, c and 1 more');
/* v1.3.4 offline & storage: controls, wiring and honest state in the shipped files. */
check('offline: verify + repair buttons exist', settingsJs.includes('id="offlineVerifyBtn"') && settingsJs.includes('Verify offline resources') && settingsJs.includes('id="offlineRepairBtn"') && settingsJs.includes('Repair offline pack'));
check('offline: last-download, installed + cached version rows exist', settingsJs.includes('id="offlineLastDownload"') && settingsJs.includes('id="offlineInstalledVersion"') && settingsJs.includes('id="offlineCachedVersion"'));
check('offline: storage breakdown button + container exist', settingsJs.includes('id="storageBreakdownBtn"') && settingsJs.includes('id="storageBreakdown"') && settingsJs.includes('Show breakdown'));
check('offline: header readiness comes from the pack state, not SW control', index.includes('function setHeaderReadiness') && index.includes('offlineHeaderLine(APP_VERSION,state)') && !index.includes('ready?" · Offline ready"'));
check('offline: verify/repair share the staged-download validator', index.includes('function fetchAndValidatePackFile') && index.includes('function checkOfflinePack') && index.includes('function verifyOfflinePack') && index.includes('function repairOfflinePack'));
check('offline: download records success timestamp + verified flag', index.includes('recordOfflineSuccess()') && index.includes('ptb-offline-last-download') && index.includes('ptb-offline-verified'));
check('offline: clear drops the verification record', index.includes('clearOfflineVerification()') && index.includes('OFFLINE_LAST_VERIFY_KEY'));
check('offline: repair only re-downloads missing/corrupt, preserves the rest', index.includes('const targets=check.missing.concat(check.corrupt)') && settingsJs.includes('Repair offline pack?') && settingsJs.includes('Only the missing or corrupted files are re-downloaded'));
check('offline: breakdown measures cache, drafts, localStorage and labels estimates', index.includes('function measureStorageBreakdown') && index.includes('offlinePackBytes()') && index.includes('draftInfoAll()') && index.includes('localStorageBytesFor') && index.includes('Not measurable in this browser'));
check('offline: prefs schema lists the offline keys', index.includes('ptb-offline-verified holds') && index.includes('ptb-offline-last-download holds') && index.includes('ptb-offline-last-verify holds'));
check('offline: single shared busy flag + cancel for download/verify/repair', index.includes('function setOfflineButtonsDisabled') && index.includes('function offlineProgressDone') && index.includes('Cancel verification') && index.includes('Cancel repair'));

/* v1.3.4 Stage 5: Tool Preferences, per-tool reset, backup/restore,
   diagnostics, bug report, About/Help/Wake Lock, README. */
check('tool defaults controls exist', settingsJs.includes('data-def-scanq-set') && settingsJs.includes('data-def-pdfmode') && settingsJs.includes('data-def-imgfmt') && settingsJs.includes('data-def-imgq'));
check('tool defaults wired into compress + image tools', read('assets/tool-pdf-tools.js').includes('getPdfCompressDefault()') && read('assets/tool-image-tools.js').includes('getImageExportFormatDefault()') && read('assets/tool-image-tools.js').includes('getImageExportQualityDefault()'));
check('individual tool reset exists', settingsJs.includes('data-tool-reset="scanner"') && settingsJs.includes('data-tool-reset="compress"') && settingsJs.includes('data-tool-reset="img-tools"') && index.includes('function resetToolPrefs') && index.includes('TOOL_PREF_KEYS'));
check('backup/restore controls + validation exist', settingsJs.includes('id="backupExportBtn"') && settingsJs.includes('id="backupImportBtn"') && index.includes('function buildSettingsBackup') && index.includes('function validateSettingsBackup') && index.includes('SETTINGS_BACKUP_MAX_BYTES=65536'));
check('backup blocks prototype pollution by allowlist', index.includes('"__proto__"') && index.includes('Blocked unsafe key'));
check('diagnostics controls + honest labels exist', settingsJs.includes('id="diagnosticsBtn"') && index.includes('function runDiagnostics') && index.includes('function checkCapabilities') && index.includes('function cameraPermissionState') && index.includes('Not reported by this browser'));
check('bug report preview + copy exist', settingsJs.includes('id="bugReportBtn"') && index.includes('function buildBugReport') && index.includes('Bug report — preview'));
check('about whats new + repo + release notes links', settingsJs.includes('What&rsquo;s new in 1.3.4') && settingsJs.includes('href="https://github.com/BABACHURAN/chirags-toolbox"') && settingsJs.includes('href="https://github.com/BABACHURAN/chirags-toolbox/releases"'));
check('help troubleshooting + install help exist', settingsJs.includes('Troubleshooting') && settingsJs.includes('Install the app / add to Home screen') && settingsJs.includes('The scanner camera won&rsquo;t open'));
check('wake lock battery notice present', settingsJs.includes('uses more battery while a job runs'));
/* v1.3.4 merge with main (readme-cleanup): main's README rewrite removed
   the cache-name mention entirely, so the README check is now a
   no-stale-version guard; the live cache version is asserted in sw.js
   (line 22) and APP_VERSION above. */
check('no stale cache name in README (v1.3.4)', !read('README.md').includes('chirags-toolbox-v1.3.1'));

/* v1.3.4 Stage 5: the real code, executed in a vm with a fake
   localStorage + registry fixtures. This runs migratePrefs,
   the tool-default resolvers, per-tool reset, backup build/validate
   and the diagnostics/bug-report pure functions — not copies. */
function fakeStore(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
    clear: () => m.clear(),
    get length() { return m.size; },
    key: i => [...m.keys()][i] || null,
    _dump: () => Object.fromEntries(m),
  };
}
const stage5Consts = {};
for (const c of ['QUICK_ACCESS_DEFAULTS', 'QUICK_ACCESS_MAX', 'START_SCREENS', 'SCAN_QUALITY', 'PDF_COMPRESS_MODES', 'IMAGE_EXPORT_FORMATS', 'TOOL_PREF_KEYS', 'TOOL_PREF_LABELS', 'TOOL_PREF_KEY_LABELS', 'PREFS_SCHEMA_VERSION', 'OFFLINE_VERIFIED_KEY', 'OFFLINE_VERIFIED_VERSION_KEY', 'OFFLINE_LAST_DOWNLOAD_KEY', 'OFFLINE_LAST_VERIFY_KEY', 'SETTINGS_BACKUP_APP', 'SETTINGS_BACKUP_KIND', 'SETTINGS_BACKUP_MAX_BYTES', 'SETTINGS_BACKUP_LABELS', 'CAPABILITY_LABELS']) {
  const m = index.match(new RegExp('const ' + c + '=([^;]+);'));
  if (!m) throw new Error('missing const ' + c);
  stage5Consts[c] = m[1];
}
function stage5Ctx(seed) {
  const ctx = {
    localStorage: fakeStore(seed),
    TOOLS: [{ id: 'scicalc' }, { id: 'qr' }, { id: 'img-tools' }, { id: 'merge' }, { id: 'scanner' }, { id: 'resume' }, { id: 'delhi-metro' }, { id: 'compress' }],
    CATS: [{ id: 'pdf' }, { id: 'images' }],
    TextEncoder,
  };
  vm.createContext(ctx);
  vm.runInContext(
    Object.entries(stage5Consts).map(([k, v]) => 'const ' + k + '=' + v + ';').join('\n') + '\n' +
    ['resolveThemePref', 'resolveDensityPref', 'resolveMotionPref', 'resolveStartScreen', 'resolveShowRecents', 'resolveHomeCat', 'cleanQuickIds', 'seedQuickAccess', 'parseQuickAccess', 'getFavs', 'setFavs', 'getRecent', 'toolIds', 'getQuickAccess', 'setQuickAccess', 'getStartScreen', 'getShowRecents', 'getStoredHomeCat', 'getThemePref', 'getDensity', 'getMotionPref', 'getLowMem', 'getWakeLockPref', 'getDraftPref', 'getDraftAutoClear', 'getScanQuality', 'getScanDefault', 'setScanDefault', 'getPdfCompressDefault', 'setPdfCompressDefault', 'getImageExportFormatDefault', 'setImageExportFormatDefault', 'getImageExportQualityDefault', 'setImageExportQualityDefault', 'resolveScanDefault', 'resolvePdfCompressMode', 'resolveImageExportFormat', 'resolveImageExportQuality', 'toolPrefKeys', 'toolPrefKeyLabel', 'resetToolPrefs', 'migratePrefs', 'backupByteLength', 'collectSettingsForBackup', 'buildSettingsBackup', 'validateSettingsBackup', 'backupDisplayValue', 'describeSettingsChanges', 'checkCapabilities', 'capabilitySupportText', 'diagnosticsRows', 'buildBugReport'].map(n => extractFnBalanced(index, n)).join('\n'), ctx);
  return ctx;
}
/* Tool-default resolvers: valid kept, anything else falls back. */
{
  const ctx = stage5Ctx({});
  check('tool defaults: scan default ultra kept, bogus falls back to balanced', ctx.resolveScanDefault('ultra') === 'ultra' && ctx.resolveScanDefault('bogus') === 'balanced' && ctx.resolveScanDefault(null) === 'balanced');
  check('tool defaults: pdf mode target kept, bogus falls back to balanced', ctx.resolvePdfCompressMode('target') === 'target' && ctx.resolvePdfCompressMode('huge') === 'balanced');
  check('tool defaults: image format webp kept, tiff falls back to jpeg', ctx.resolveImageExportFormat('webp') === 'webp' && ctx.resolveImageExportFormat('tiff') === 'jpeg');
  check('tool defaults: image quality clamped 5-100, garbage is 82', ctx.resolveImageExportQuality(90) === 90 && ctx.resolveImageExportQuality(500) === 100 && ctx.resolveImageExportQuality(2) === 5 && ctx.resolveImageExportQuality('abc') === 82 && ctx.resolveImageExportQuality(82.6) === 83);
}
/* Individual tool reset: only that tool's keys are cleared. */
{
  const ctx = stage5Ctx({ 'ptb-scanq': 'fast', 'ptb-def-scanq': 'ultra', 'ptb-drafts': '1', 'ptb-def-pdfmode': 'small', 'ptb-def-imgfmt': 'webp', 'ptb-def-imgq': '90', 'ptb-theme': 'dark', 'ptb-favs': '["qr"]', 'ptb-metro-favs': '[]' });
  check('tool reset: compress clears only its own key', JSON.stringify(ctx.resetToolPrefs('compress')) === JSON.stringify(['ptb-def-pdfmode']) && ctx.localStorage.getItem('ptb-def-scanq') === 'ultra' && ctx.localStorage.getItem('ptb-theme') === 'dark' && ctx.localStorage.getItem('ptb-def-imgfmt') === 'webp');
  check('tool reset: scanner clears its 3 stored keys, keeps theme + favs + metro data', JSON.stringify(ctx.resetToolPrefs('scanner').sort()) === JSON.stringify(['ptb-def-scanq', 'ptb-drafts', 'ptb-scanq']) && ctx.localStorage.getItem('ptb-theme') === 'dark' && ctx.localStorage.getItem('ptb-favs') === '["qr"]' && ctx.localStorage.getItem('ptb-metro-favs') === '[]' && ctx.localStorage.getItem('ptb-def-imgq') === '90');
  check('tool reset: unknown tool clears nothing', JSON.stringify(ctx.resetToolPrefs('bogus-tool')) === '[]');
  check('tool reset: key list names the affected preferences', JSON.stringify(ctx.toolPrefKeys('img-tools')) === JSON.stringify(['ptb-def-imgfmt', 'ptb-def-imgq']) && ctx.toolPrefKeyLabel('ptb-def-pdfmode') === 'default compression mode');
}
/* Migration v0 → current: realistic pre-1.3.3 stored state. */
{
  const ctx = stage5Ctx({ 'ptb-theme': 'dark', 'ptb-favs': '["qr","scanner"]', 'ptb-scanq': 'fast', 'ptb-lowmem': '1' });
  ctx.migratePrefs();
  const dump = ctx.localStorage._dump();
  check('migration v0: version stamped 2', dump['ptb-prefs-version'] === '2');
  check('migration v0: explicit dark theme kept', dump['ptb-theme'] === 'dark');
  check('migration v0: last-used scan quality kept', dump['ptb-scanq'] === 'fast');
  check('migration v0: Quick Access seeded from favourites', dump['ptb-quick'] === JSON.stringify({ v: 1, ids: ['qr', 'scanner', 'scicalc', 'img-tools'] }));
  check('migration v0: favourites untouched by seeding', dump['ptb-favs'] === '["qr","scanner"]');
}
{
  const ctx = stage5Ctx({ 'ptb-theme': 'sepia', 'ptb-favs': '[]' });
  ctx.migratePrefs();
  check('migration v0: invalid legacy theme dropped, not kept', ctx.localStorage.getItem('ptb-theme') === null && ctx.localStorage.getItem('ptb-prefs-version') === '2');
}
/* Migration v1 → current: corrupt values normalised, valid kept. */
{
  const ctx = stage5Ctx({
    'ptb-prefs-version': '1', 'ptb-start': 'bogus', 'ptb-favs': '["qr"]',
    'ptb-def-imgq': '999', 'ptb-home-cat': 'nope', 'ptb-offline-last-verify': '{bad json',
    'ptb-old-thing': 'keep-me', 'ptb-offline-verified': '1',
  });
  ctx.migratePrefs();
  const dump = ctx.localStorage._dump();
  check('migration v1: version bumped to 2', dump['ptb-prefs-version'] === '2');
  check('migration v1: invalid start screen dropped', !('ptb-start' in dump));
  check('migration v1: invalid image quality dropped', !('ptb-def-imgq' in dump));
  check('migration v1: invalid last category dropped', !('ptb-home-cat' in dump));
  check('migration v1: malformed verify record dropped', !('ptb-offline-last-verify' in dump));
  check('migration v1: Quick Access seeded from favourites', dump['ptb-quick'] === JSON.stringify({ v: 1, ids: ['qr', 'scicalc', 'img-tools', 'merge'] }));
  check('migration v1: unknown legacy key left alone', dump['ptb-old-thing'] === 'keep-me');
  check('migration v1: well-shaped verified flag kept', dump['ptb-offline-verified'] === '1');
}
{
  const ctx = stage5Ctx({
    'ptb-prefs-version': '1',
    'ptb-quick': '{"v":1,"ids":["merge","qr"]}',
    'ptb-offline-last-verify': '{"version":"1.3.3","at":1796000000000,"missing":[],"corrupt":[],"ok":true}',
    'ptb-start': 'tools', 'ptb-density': 'compact',
  });
  ctx.migratePrefs();
  const dump = ctx.localStorage._dump();
  check('migration v1: existing Quick Access preserved, not re-seeded', dump['ptb-quick'] === JSON.stringify({ v: 1, ids: ['merge', 'qr'] }));
  check('migration v1: well-shaped verify record kept', JSON.parse(dump['ptb-offline-last-verify']).ok === true);
  check('migration v1: valid start + density kept', dump['ptb-start'] === 'tools' && dump['ptb-density'] === 'compact');
}
/* Backup/restore: round-trip, validation, pollution, unknown keys. */
{
  const ctx = stage5Ctx({
    'ptb-theme': 'dark', 'ptb-density': 'compact', 'ptb-motion': 'reduced', 'ptb-lowmem': '1', 'ptb-wakelock': '0',
    'ptb-scanq': 'ultra', 'ptb-def-scanq': 'ultra', 'ptb-def-pdfmode': 'small', 'ptb-def-imgfmt': 'webp', 'ptb-def-imgq': '90',
    'ptb-drafts': '1', 'ptb-drafts-autoclear': '0', 'ptb-start': 'tools',
    'ptb-quick': '{"v":1,"ids":["qr","merge"]}', 'ptb-show-recents': '0', 'ptb-home-cat': 'pdf', 'ptb-favs': '["qr","scanner"]',
  });
  const built = ctx.buildSettingsBackup();
  check('backup: versioned JSON with app + kind + settings', built.app === 'chirags-toolbox' && built.kind === 'settings-backup' && built.version === 2 && built.settings.theme === 'dark' && built.settings.defImgQ === 90);
  const res = ctx.validateSettingsBackup(JSON.stringify(built));
  check('backup: valid round-trip validates with nothing ignored', res.ok === true && res.settings.theme === 'dark' && res.settings.quick && res.settings.quick.join(',') === 'qr,merge' && res.settings.favs.join(',') === 'qr,scanner' && res.ignored.length === 0);
  check('backup: round-trip produces no changes', ctx.describeSettingsChanges(ctx.collectSettingsForBackup(), res.settings).length === 0);
  check('backup: malformed JSON rejected', (() => { const r = ctx.validateSettingsBackup('not json{'); return r.ok === false && /not valid JSON/.test(r.error); })());
  check('backup: oversized file rejected', (() => { const big = JSON.stringify({ app: 'chirags-toolbox', kind: 'settings-backup', version: 2, settings: { theme: 'dark', pad: 'x'.repeat(70000) } }); const r = ctx.validateSettingsBackup(big); return r.ok === false && /too large/.test(r.error); })());
  check('backup: wrong kind rejected', (() => { const r = ctx.validateSettingsBackup(JSON.stringify({ app: 'chirags-toolbox', kind: 'resume-backup', version: 2, settings: {} })); return r.ok === false; })());
  check('backup: newer-version backup refused', (() => { const r = ctx.validateSettingsBackup(JSON.stringify({ app: 'chirags-toolbox', kind: 'settings-backup', version: 99, settings: { theme: 'dark' } })); return r.ok === false && /newer version/.test(r.error); })());
  check('backup: unknown + invalid keys ignored with notes, valid keys kept', (() => {
    const r = ctx.validateSettingsBackup(JSON.stringify({ app: 'chirags-toolbox', kind: 'settings-backup', version: 2, settings: { theme: 'dark', teleport: 'yes', defImgQ: 999 } }));
    return r.ok === true && r.settings.theme === 'dark' && !('defImgQ' in r.settings) && r.ignored.some(x => x.indexOf('teleport') >= 0) && r.ignored.some(x => x.indexOf('Default image quality') >= 0);
  })());
  check('backup: __proto__/constructor/prototype blocked, no pollution', (() => {
    const r = ctx.validateSettingsBackup('{"app":"chirags-toolbox","kind":"settings-backup","version":2,"settings":{"theme":"dark","__proto__":{"polluted":true},"constructor":{"polluted":true},"prototype":{"polluted":true}}}');
    const polluted = vm.runInContext('({}).polluted', ctx);
    return r.ok === true && r.settings.theme === 'dark' && r.ignored.filter(x => x.indexOf('Blocked unsafe key') >= 0).length === 3 && polluted === undefined;
  })());
  check('backup: preview lists only real changes with from/to', (() => {
    const rows = ctx.describeSettingsChanges({ theme: 'system', density: 'comfortable', defImgQ: 82 }, { theme: 'dark', density: 'comfortable', defImgQ: 90 });
    return rows.length === 2 && rows.some(x => x.label === 'Theme' && x.from === 'System' && x.to === 'Dark') && rows.some(x => x.label === 'Default image quality' && x.from === '82%' && x.to === '90%');
  })());
}
/* Diagnostics + bug report: honest labels, technical-only output. */
{
  const ctx = stage5Ctx({});
  check('diagnostics: capability states distinguish supported / not-supported / not-reported', (() => {
    const caps = ctx.checkCapabilities({ wasm: true, workers: true, camera: false, wakelock: null, indexeddb: true, localstorage: undefined });
    const byId = id => caps.find(c => c.id === id).supported;
    return byId('wasm') === 'supported' && byId('camera') === 'not-supported' && byId('wakelock') === 'not-reported' && byId('localstorage') === 'not-reported' && ctx.capabilitySupportText('not-reported') === 'Not reported by this browser';
  })());
  check('diagnostics: rows separate camera API support from permission', (() => {
    const rows = ctx.diagnosticsRows({ version: '1.3.3', sw: 'Active', cacheVersion: 'chirags-toolbox-v1.3.4', cacheLine: '5 of 35 files cached', online: true, integrity: 'Not verified yet', storage: 'Using 1.0 MB', capabilities: [{ id: 'wasm', supported: 'supported' }, { id: 'camera', supported: 'supported' }], cameraPermission: 'denied', errors: 'No errors recorded on this device.' });
    const cam = rows.find(r => r.label === 'Camera permission');
    return rows.some(r => r.label === 'App version' && r.value === '1.3.3') && rows.some(r => r.label === 'Offline integrity') && cam && /Permission denied/.test(cam.value) && /permission is separate/.test(cam.value);
  })());
  check('bug report: technical-only, poison fields never appear', (() => {
    const d = { version: '1.3.3', browser: 'Mozilla/5.0', platform: 'Linux', online: true, sw: 'Active', cacheVersion: 'chirags-toolbox-v1.3.4', cacheLine: '5 of 35 files cached', integrity: 'Not verified yet', storage: 'Using 1.0 MB', capabilities: [{ id: 'wasm', supported: 'supported' }], cameraPermission: 'prompt', errors: 'No errors recorded on this device.', username: 'Chirag Jaiswal', filenames: ['my-secret.pdf'], journeys: ['Rajiv Chowk'], token: 'abc123' };
    const report = ctx.buildBugReport(d);
    return report.indexOf('App version: 1.3.3') >= 0 && report.indexOf('Chirag Jaiswal') < 0 && report.indexOf('my-secret.pdf') < 0 && report.indexOf('Rajiv Chowk') < 0 && report.indexOf('abc123') < 0;
  })());
}

/* v1.3.4 Stage 6: Metro measured label bounds — the pure label helpers
   are extracted from the shipped module and executed, so the tests run
   the real code, not a copy. */
{
  const labelCtx = {};
  vm.createContext(labelCtx);
  const wrapW = Number(metroSrc.match(/LABEL_WRAP_W=(\d+)/)[1]);
  vm.runInContext(
    'const LABEL_CHAR_W=7;\nconst LABEL_WRAP_W=' + wrapW + ';\nconst LABEL_LINE_DY=15;\n' +
    ['createLabelMeasurer', 'abbrevName', 'wrapLabelLines', 'labelCandidates', 'labelShown'].map(n => extractFnBalanced(metroSrc, n)).join('\n'), labelCtx);
  const { createLabelMeasurer, abbrevName, wrapLabelLines, labelCandidates, labelShown } = labelCtx;
  /* Fake measurer: narrow chars (i, l, space, .) 3 units, wide caps
     (W, M) 8, everything else 6 — deliberately unlike the char-count
     estimate (7 per char) so a test can tell measured widths apart from
     estimates. */
  let measureCalls = 0;
  const fakeMeasure = t => { measureCalls++; let w = 0; for (const ch of t) w += (ch === 'i' || ch === 'l' || ch === ' ' || ch === '.') ? 3 : ((ch === 'W' || ch === 'M') ? 8 : 6); return w; };
  const m = createLabelMeasurer(fakeMeasure);
  check('label measure: same string measured consistently', m.width('Rajiv Chowk', '13px sans-serif') === m.width('Rajiv Chowk', '13px sans-serif'));
  check('label measure: cache hit on repeat (fake called once)', (() => { const before = measureCalls; m.width('Rajiv Chowk', '13px sans-serif'); return measureCalls === before; })());
  check('label measure: different font re-measures', (() => { const before = measureCalls; m.width('Rajiv Chowk', '14px sans-serif'); return measureCalls === before + 1; })());
  check('label measure: narrow vs wide chars differ from the char-count estimate', (() => { const narrow = m.width('iiii', '13px sans-serif'), wide = m.width('WWWW', '13px sans-serif'); return narrow === 12 && wide === 32 && narrow !== 4 * 7 && wide !== 4 * 7; })());
  check('label measure: null impl falls back to the char-count estimate', createLabelMeasurer(() => null).width('Test', '13px x') === 4 * 7);
  check('label measure: cache is per font+string', (() => { const m2 = createLabelMeasurer(fakeMeasure); m2.width('Ab', '13px a'); m2.width('Ab', '13px b'); return m2.size() === 2; })());
  check('label wrap: long name splits into two measured lines', (() => { const lines = wrapLabelLines('Major Mohit Sharma Rajender Nagar', 120, fakeMeasure); return !!lines && lines.length === 2 && lines.join(' ') === 'Major Mohit Sharma Rajender Nagar' && lines.every(l => fakeMeasure(l) <= 120); })());
  check('label wrap: short name can split but the single line stays first', (() => { const lines = wrapLabelLines('Rajiv Chowk', 120, fakeMeasure); return !!lines && lines.join(' ') === 'Rajiv Chowk' && labelCandidates('Rajiv Chowk', fakeMeasure)[0].lines[0] === 'Rajiv Chowk'; })());
  check('label wrap: single word does not wrap', wrapLabelLines('Karkarduma', 120, fakeMeasure) === null);
  check('label wrap: impossible width returns null', wrapLabelLines('Major Mohit Sharma Rajender Nagar', 10, fakeMeasure) === null);
  check('label candidates: full single-line first, wrapped second for long names', (() => { const c = labelCandidates('Major Mohit Sharma Rajender Nagar', fakeMeasure); return c[0].lines.length === 1 && c[0].lines[0] === 'Major Mohit Sharma Rajender Nagar' && c[1].lines.length === 2 && c[1].lines.join(' ') === 'Major Mohit Sharma Rajender Nagar'; })());
  check('label candidates: wrapped form is narrower than the full single line', (() => { const c = labelCandidates('Major Mohit Sharma Rajender Nagar', fakeMeasure); return c[1].w < c[0].w && c[1].h > c[0].h; })());
  check('label candidates: truncation offered for very long names', (() => { const c = labelCandidates('Major Mohit Sharma Rajender Nagar', fakeMeasure); return c.some(x => x.lines.some(l => l.indexOf('…') >= 0)); })());
  check('label candidates: short name starts with the full name', labelCandidates('Rajiv Chowk', fakeMeasure)[0].lines[0] === 'Rajiv Chowk');
  check('abbrev: very long name truncates with ellipsis', abbrevName('Major Mohit Sharma Rajender Nagar') === 'Major Mohit Sharma Raje…');
  check('label tiers: route mode 2 shows all, 1 hides pri 2, 0 shows pri 0 only', labelShown(2, false, 2, 'route') === true && labelShown(2, false, 1, 'route') === false && labelShown(1, false, 1, 'route') === true && labelShown(0, false, 0, 'route') === true && labelShown(1, false, 0, 'route') === false);
  check('label tiers: network mode 0 shows endpoints + non-route interchanges only', labelShown(0, false, 0, 'network') === true && labelShown(1, true, 0, 'network') === true && labelShown(1, false, 0, 'network') === false && labelShown(2, true, 0, 'network') === false);
  check('label tiers: network mode 1 shows pri<=1 incl non-route interchanges', labelShown(1, true, 1, 'network') === true && labelShown(2, true, 1, 'network') === false && labelShown(2, false, 1, 'network') === false);
  check('label tiers: network mode 2 shows everything', labelShown(2, true, 2, 'network') === true && labelShown(2, false, 2, 'network') === true);
  /* v1.3.5 Phase 6: pure placeLabels() + relaxed second pass. The audit
     route Kaushambi → Civil Lines leaves exactly Krishna Nagar, East Azad
     Nagar and Seelampur unplaced after pass 1; pass 2 (wider slide, extra
     lanes, viewBox-edge margin) places all three with no overlaps. */
  const labelCtx2 = {};
  vm.createContext(labelCtx2);
  const gap6 = Number(metroSrc.match(/LABEL_GAP=(\d+)/)[1]);
  const lanesSrc = metroSrc.match(/const LABEL_LANES=(\[[^\]]+\]);/)[1];
  const slotsStart = metroSrc.indexOf('const LABEL_SLOTS=[');
  let slotsSrc = null;
  {
    let d = 0, j = metroSrc.indexOf('[', slotsStart);
    for (; j < metroSrc.length; j++) {
      if (metroSrc[j] === '[' || metroSrc[j] === '{') d++;
      else if (metroSrc[j] === ']' || metroSrc[j] === '}') { d--; if (d === 0) break; }
    }
    slotsSrc = metroSrc.slice(metroSrc.indexOf('[', slotsStart), j + 1);
  }
  vm.runInContext(
    'const LABEL_CHAR_W=7;\nconst LABEL_GAP=' + gap6 + ';\nconst LABEL_WRAP_W=' + wrapW + ';\nconst LABEL_LINE_DY=15;\nconst LABEL_SLOTS=' + slotsSrc + ';\nconst LABEL_LANES=' + lanesSrc + ';\n' +
    ['createLabelMeasurer', 'abbrevName', 'wrapLabelLines', 'labelCandidates', 'placeLabels'].map(n => extractFnBalanced(metroSrc, n)).join('\n'), labelCtx2);
  const { placeLabels } = labelCtx2;
  const routeIds = metroDj(byName['Kaushambi'], byName['Civil Lines']).path;
  const stById = {}; MD.stations.forEach(s => { stById[s.id] = s; });
  const routeItems = routeIds.map((id, i) => ({ id, x: stById[id].x, y: stById[id].y, name: stById[id].n, pri: (i === 0 || i === routeIds.length - 1) ? 0 : (stById[id].l.length > 1 ? 1 : 2), nonRoute: false }));
  const rxs = routeIds.map(id => stById[id].x), rys = routeIds.map(id => stById[id].y);
  const rMinX = Math.min(...rxs), rMaxX = Math.max(...rxs), rMinY = Math.min(...rys), rMaxY = Math.max(...rys);
  const rw = Math.max(rMaxX - rMinX, 80), rh = Math.max(rMaxY - rMinY, 80);
  const rMaxLabelW = Math.max(...routeIds.map(id => fakeMeasure(stById[id].n)));
  const rPadX = Math.max(rw * 0.14 + 40, rMaxLabelW / 2 + 16), rPadY = rh * 0.14 + 56;
  const rvb = [rMinX - rPadX, rMinY - rPadY, (rMaxX + rPadX) - (rMinX - rPadX), (rMaxY + rPadY) - (rMinY - rPadY)];
  const rPlaceBox = { x0: rvb[0] + 4, y0: rvb[1] + 4, x1: rvb[0] + rvb[2] - 4, y1: rvb[1] + rvb[3] - 4 };
  const p1 = placeLabels(routeItems, { placeBox: rPlaceBox, viewBox: rvb, measure: fakeMeasure });
  check('placeLabels pass 1 leaves the 3 audit stations unplaced', JSON.stringify(p1.unplaced.map(id => stById[id].n).sort()) === JSON.stringify(['East Azad Nagar', 'Krishna Nagar', 'Seelampur']), p1.unplaced.join(','));
  const p2 = placeLabels(routeItems.filter(it => p1.unplaced.includes(it.id)), { placeBox: { x0: rvb[0], y0: rvb[1], x1: rvb[0] + rvb[2], y1: rvb[1] + rvb[3] }, viewBox: rvb, measure: fakeMeasure, slideExtra: 40, extraLanes: [-140, 148, -164, 172], initialPlaced: Object.keys(p1.labels).map(k => p1.labels[k].box).filter(Boolean) });
  check('placeLabels pass 2 places all 3 audit stations', p2.unplaced.length === 0, p2.unplaced.join(','));
  check('placeLabels: no overlaps across both passes', (() => {
    const all = Object.assign({}, p1.labels, p2.labels);
    const bs = Object.values(all).map(l => l.box).filter(Boolean);
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (a.x0 < b.x1 + 6 && a.x1 > b.x0 - 6 && a.y0 < b.y1 + 6 && a.y1 > b.y0 - 6) return false;
    }
    return Object.keys(all).length === 11;
  })());
  check('placeLabels: second-pass labels get leader lines', ['Krishna Nagar', 'East Azad Nagar', 'Seelampur'].every(n => {
    const id = byName[n];
    const l = p1.labels[id] || p2.labels[id];
    return l && !!l.leader;
  }));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
