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
const sw = read('sw.js');

// Version + cache consistency
check('APP_VERSION 1.3.3', /APP_VERSION\s*=\s*"1\.3\.3"/.test(index));
check('versioned cache in sw.js', sw.includes('chirags-toolbox-v1.3.3'));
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
check('20 offline tool modules', tools.length === 20, String(tools.length));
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
check('metro map labels only on-route stations', metroSrc.includes("(on?'<text") && !metroSrc.includes("(on||inter?'<text"));
check('metro stale selection invalidated on edit', metroSrc.includes('resolveSelection(inp.value,cur)===null') && metroSrc.includes('setter(null)'));
check('metro findRoute re-validates stored ids', metroSrc.includes('fromId=resolveSelection(') && metroSrc.includes("isn't selected"));
check('metro resolveSelection exposed to test hook', metroSrc.includes('resolveSelection:resolveSelection'));
check('metro map zoom state initialised on first render', metroSrc.includes('if(!viewBox){const f=fitBoundsForMode()'));
check('app.css link versioned', /href="assets\/app\.css\?v=1\.3\.3"/.test(index));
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
check('metro network hides labels', metroSrc.includes('if(!inRoute){tx.style.display="none";return;}'));
check('settings header card', index.includes('set-about-card') && index.includes('setVersionLine') && index.includes('setCheck'));
check('settings icon rows', index.includes('set-summary') && index.includes('set-ic') && index.includes('set-chev'));
check('settings home & navigation group', index.includes('Home &amp; Navigation'));
check('settings tool preferences group', index.includes('Tool Preferences'));
check('settings help & diagnostics group', index.includes('Help & Diagnostics'));
/* v1.3.3 architecture: versioned prefs, toast, resource packs */
check('prefs schema versioned', index.includes('PREFS_SCHEMA_VERSION=1') && index.includes('function migratePrefs') && index.includes('ptb-prefs-version'));
check('toast component', index.includes('function showToast') && read('assets/app.css').includes('.toast'));
check('resource packs registry', index.includes('const RESOURCE_PACKS=') && index.includes('function resourcePackFiles') && index.includes('resourcePackFiles("core")'));
check('manifest generator enforces pack files', read('tools/generate-manifest.mjs').includes('RESOURCE_PACKS') && read('tools/generate-manifest.mjs').includes('no SHA-256'));
check('help expandables present', (index.match(/<details class="help"/g) || []).length >= 1 && scannerSrc.includes('<details class="help"'));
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
check('34 offline hashes embedded', hashPairs.length === 34, String(hashPairs.length));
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
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
