// Dev-only: generate the fixed benchmark fixture files (deterministic).
// Run once: node tools/make-benchmark-fixtures.mjs
// Writes benchmarks/fixtures/{scan-1.png,scan-2.png,scan-3.png,compress-input.pdf}
// plus manifest.json (sha256 + bytes). The harness verifies hashes before
// every run, so baseline and final always use identical inputs.
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PDFLib = require('../assets/lib-3.js');
const OUT = new URL('../benchmarks/fixtures/', import.meta.url);
mkdirSync(OUT, { recursive: true });

// --- Minimal deterministic PNG encoder (truecolour, no interlace) ---
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h, seed) {
  // Deterministic pattern: diagonal gradient + fixed circles + text-free shapes.
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    for (let x = 0; x < w; x++) {
      const o = y * (1 + w * 3) + 1 + x * 3;
      const dx = x - w / 2, dy = y - h / 2;
      const inCircle = dx * dx + dy * dy < (Math.min(w, h) / 3) ** 2;
      raw[o] = inCircle ? 200 : (x * 255) / w | 0;          // R
      raw[o + 1] = inCircle ? 120 : (y * 255) / h | 0;      // G
      raw[o + 2] = inCircle ? 60 : ((x + y + seed) % 256);  // B
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const pngs = [
  ['scan-1.png', makePng(800, 600, 11)],
  ['scan-2.png', makePng(1200, 900, 47)],
  ['scan-3.png', makePng(640, 480, 83)],
];
for (const [name, buf] of pngs) writeFileSync(new URL(name, OUT), buf);

// --- Fixed 4-page PDF for the Compress benchmark (same PNGs as pages) ---
const doc = await PDFLib.PDFDocument.create();
doc.setTitle('Benchmark fixture');
doc.setAuthor('Chirag\'s Toolbox benchmark');
doc.setCreator('benchmark-fixtures');
doc.setProducer('benchmark-fixtures');
doc.setCreationDate(new Date('2026-01-01T00:00:00Z'));
doc.setModificationDate(new Date('2026-01-01T00:00:00Z'));
for (const [, buf] of pngs) {
  const img = await doc.embedPng(buf);
  const page = doc.addPage([img.width, img.height]);
  page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
}
// 4th page: text only, so the PDF mixes image + text content.
const p4 = doc.addPage([595.28, 841.89]);
p4.drawText('Benchmark fixture page 4 — text content for compression.', { x: 50, y: 800, size: 14 });
const pdfBytes = Buffer.from(await doc.save());
writeFileSync(new URL('compress-input.pdf', OUT), pdfBytes);

// --- Multi-page compression fixtures (v1.3.5 Phase 8) ---
// Deterministic: the same 3 PNGs embedded ONCE and referenced on many
// pages, plus unique-text pages, one rotated page per 50, and varied page
// sizes (A4, Letter, small). Page count is the stressor, not bytes — the
// 505-page file stays a few MB because images are shared objects. That
// exercises the batching / qpdf-concat / cancel paths; it does NOT
// replicate the audit's 186 MB input (that case needs a real large file
// on the POCO M5 — see §8.7, still pending).
const multiSizes = [
  [595.28, 841.89], // A4
  [612, 792],       // Letter
  [400, 300],       // small
];
async function makeMultiPdf(pages, name) {
  const d = await PDFLib.PDFDocument.create();
  d.setTitle('Benchmark fixture ' + pages + ' pages');
  d.setAuthor("Chirag's Toolbox benchmark");
  d.setCreator('benchmark-fixtures');
  d.setProducer('benchmark-fixtures');
  d.setCreationDate(new Date('2026-01-01T00:00:00Z'));
  d.setModificationDate(new Date('2026-01-01T00:00:00Z'));
  const imgs = [];
  for (const [, buf] of pngs) imgs.push(await d.embedPng(buf));
  for (let i = 1; i <= pages; i++) {
    const kind = i % 10;
    if (kind < 7) {
      // Image page: shared image, varied size.
      const img = imgs[i % imgs.length];
      const [pw, ph] = multiSizes[i % multiSizes.length];
      const pg = d.addPage([pw, ph]);
      const scale = Math.min(pw / img.width, ph / img.height);
      const w = img.width * scale, h = img.height * scale;
      pg.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
      pg.drawText('Page ' + i + ' of ' + pages + ' — image', { x: 20, y: 20, size: 10 });
    } else {
      // Text page: unique content so pages are distinguishable in order.
      const [pw, ph] = multiSizes[i % multiSizes.length];
      const pg = d.addPage([pw, ph]);
      pg.drawText('Benchmark fixture page ' + i + ' of ' + pages + ' — unique text content for compression and order checks.', { x: 50, y: ph - 60, size: 12 });
      pg.drawText('The quick brown fox jumps over the lazy dog. Page ' + i + '.', { x: 50, y: ph - 90, size: 11 });
    }
    if (i % 50 === 0) d.getPage(i - 1).setRotation(PDFLib.degrees(90)); // rotated page
  }
  const bytes = Buffer.from(await d.save());
  writeFileSync(new URL(name, OUT), bytes);
  return bytes;
}
const multi = {};
for (const [pages, name] of [[10, 'compress-10.pdf'], [50, 'compress-50.pdf'], [100, 'compress-100.pdf'], [250, 'compress-250.pdf'], [505, 'compress-505.pdf']]) {
  multi[name] = await makeMultiPdf(pages, name);
}

const manifest = { files: {} };
for (const name of ['scan-1.png', 'scan-2.png', 'scan-3.png', 'compress-input.pdf']) {
  const buf = pngs.find(([n]) => n === name)?.[1] ?? pdfBytes;
  manifest.files[name] = { bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') };
}
for (const [name, buf] of Object.entries(multi)) {
  manifest.files[name] = { bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') };
}
writeFileSync(new URL('manifest.json', OUT), JSON.stringify(manifest, null, 2) + '\n');
console.log('fixtures written:', JSON.stringify(manifest.files, null, 2));
