// One-off visual spot-check: render one flagged input/output page pair
// (large-186 balanced, page 21 — meanAbsDiff 12.76, flagged by the old
// 10/8% visual thresholds) and save PNG thumbnails for eyeballing.
// Usage: node tools/spot-visual.mjs [inPdf] [outPdf] [page] [outPrefix]
// Defaults check the large-186 balanced rep0 output, page 21.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(HERE, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.pdf': 'application/pdf', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const fp = join(ROOT, p === '/' ? 'index.html' : p);
    const buf = await readFile(fp);
    res.writeHead(200, { 'content-type': MIME[extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const inPdf = process.argv[2] || 'benchmarks/fixtures/large-186mb.pdf';
const outPdf = process.argv[3] || 'benchmarks/.bench-out/balanced-186MB-505p-rep0.pdf';
const pageNo = Number(process.argv[4] || 21);
const prefix = process.argv[5] || '/tmp/spot21';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(base + '/', { waitUntil: 'load' });
const shots = await page.evaluate(async ({ inPdf, outPdf, pageNo }) => {
  const pdfjs = await import('/assets/lib-6.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/assets/lib-7.mjs';
  const load = async url => pdfjs.getDocument({ data: new Uint8Array(await (await fetch(url)).arrayBuffer()) }).promise;
  const grab = async (doc, n) => {
    const pg = await doc.getPage(n);
    const vp = pg.getViewport({ scale: 0.5 });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvas: cv, viewport: vp, annotationMode: 0 }).promise;
    return cv.toDataURL('image/png');
  };
  const inDoc = await load(inPdf), outDoc = await load(outPdf);
  return { inShot: await grab(inDoc, pageNo), outShot: await grab(outDoc, pageNo),
           inPages: inDoc.numPages, outPages: outDoc.numPages };
}, { inPdf: '/' + inPdf, outPdf: '/' + outPdf, pageNo });
for (const [k, v] of [['in', shots.inShot], ['out', shots.outShot]]) {
  await writeFile(`${prefix}-${k}.png`, Buffer.from(v.split(',')[1], 'base64'));
}
console.log(JSON.stringify({ pageNo, inPages: shots.inPages, outPages: shots.outPages,
  inFile: `${prefix}-in.png`, outFile: `${prefix}-out.png` }));
await browser.close();
server.close();
