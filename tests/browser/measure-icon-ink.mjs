// Measure ink coverage + centroid of every ICONS glyph (dev-only).
// Renders each icon at 96px on canvas and counts painted pixels, so
// Quick Access optical sizing is based on measurement, not eyeballing.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE = 'http://127.0.0.1:8773';
const server = spawn('python3', ['-m', 'http.server', '8773', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 50; i++) {
  try { const r = await fetch(BASE + '/index.html'); if (r.ok) break; } catch (e) { /* retry */ }
  await sleep(200);
}
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(BASE + '/index.html', { waitUntil: 'load' });
await sleep(500);
const rows = await page.evaluate(async () => {
  const S = 96;
  const out = [];
  for (const [name, body] of Object.entries(ICONS)) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + S + '" height="' + S +
      '" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res; img.onerror = rej;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0, S, S);
    const d = cx.getImageData(0, 0, S, S).data;
    let ink = 0, sx = 0, sy = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = d[(y * S + x) * 4 + 3];
      if (a > 40) { const w = a / 255; ink += w; sx += x * w; sy += y * w; }
    }
    out.push({ name, ink: Math.round(ink), cx: +(sx / ink / S).toFixed(3), cy: +(sy / ink / S).toFixed(3) });
  }
  return out;
});
await browser.close();
server.kill();
const inks = rows.map(r => r.ink).sort((a, b) => a - b);
const median = inks[Math.floor(inks.length / 2)];
console.log('icons:', rows.length, 'median ink:', median, 'min:', inks[0], 'max:', inks[inks.length - 1]);
for (const r of rows.sort((a, b) => b.ink - a.ink)) {
  const scale = Math.sqrt(median / r.ink);
  console.log(r.name.padEnd(12), 'ink', String(r.ink).padStart(5),
    'ratio', (r.ink / median).toFixed(2), 'scale-to-median', scale.toFixed(3),
    'centroid', r.cx, r.cy);
}
