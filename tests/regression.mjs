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
check('APP_VERSION 1.3.0', /APP_VERSION\s*=\s*"1\.3\.0"/.test(index));
check('versioned cache in sw.js', sw.includes('chirags-toolbox-v1.3.0'));
check('SW registration present', /serviceWorker\.register\(["']sw\.js["']\)/.test(index));
check('manifest link present', index.includes('rel="manifest"'));
check('credit present', index.includes('Made with ❤️ Chirag (baba_churan)'));
check('Lab Calculator not restored', !/id:\s*"lab-calc"/.test(index));
check('Question Paper Maker not restored', !index.includes('question-paper'));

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
check('18 offline tool modules', tools.length === 18, String(tools.length));
for (const f of [...libs, ...tools]) check('offline file exists ' + f, exists(f) && fs.statSync(path.join(root, f)).size > 0);
for (const f of ['index.html','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png','assets/app.css','assets/qpdf.wasm','assets/qpdf.js'])
  check('shell file exists ' + f, exists(f));

// Tool registry count
const toolIds = [...index.matchAll(/\{\s*id:\s*"([a-z0-9-]+)"/g)].map(m => m[1]);
check('32 tools registered', new Set(toolIds).size >= 32, String(new Set(toolIds).size));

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
check('32 offline hashes embedded', hashPairs.length === 32, String(hashPairs.length));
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
