// Visual audit for v1.3.3 (dev-only, not part of the offline pack).
// Captures every tool at 360px light + dark, plus key screens at
// 320/390/412/768/1366, and measures horizontal overflow per tool.
// Screenshots land in tests/browser/screenshots/v133/ (local evidence only).
// Run: node tests/browser/visual-v133.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'tests', 'browser', 'screenshots', 'v133');
fs.mkdirSync(outDir, { recursive: true });
const BASE = 'http://127.0.0.1:8767';
const server = spawn('python3', ['-m', 'http.server', '8767', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/index.html'); if (r.ok) return; } catch (e) { /* retry */ }
    await sleep(200);
  }
  throw new Error('dev server did not start');
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const toolsBlock = html.slice(html.indexOf('const TOOLS=['), html.indexOf('];', html.indexOf('const TOOLS=[')));
const NAMES = [...toolsBlock.matchAll(/name:"([^"]+)"/g)].map(m => m[1]);
console.log('tools found:', NAMES.length, NAMES.join(' | '));

const browser = await chromium.launch();
const page = await browser.newPage();
await waitServer();

async function setTheme(theme) {
  await page.goto(BASE + '/index.html');
  await page.locator('#headerSettingsBtn').click();
  await page.locator('#settingsView details > summary', { hasText: 'Appearance' }).click();
  await page.locator(`[data-theme-set="${theme}"]`).click();
  await page.goto(BASE + '/index.html');
}
async function openTool(name) {
  await page.goto(BASE + '/index.html');
  await page.locator('#searchInput').fill(name);
  await page.getByText(name, { exact: false }).filter({ visible: true }).first().click();
  await sleep(400);
}
async function overflow() {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

const report = [];
// 1. Every tool at 360 light + dark.
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  for (const name of NAMES) {
    await page.setViewportSize({ width: 360, height: 800 });
    try {
      await openTool(name);
      const ov = await overflow();
      await page.locator('#toolBody').screenshot({ path: path.join(outDir, `tool-360-${theme}-${slug(name)}.png`) });
      report.push({ tool: name, theme, width: 360, overflow: ov });
      if (ov > 0) console.log('OVERFLOW', theme, name, ov);
    } catch (e) { console.log('SHOT-FAIL', theme, name, e.message.split('\n')[0]); }
  }
}
// 2. Home at all widths, both themes.
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  for (const [w, h] of [[320, 720], [360, 800], [390, 844], [412, 915], [768, 1024], [1366, 768]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(BASE + '/index.html');
    await sleep(300);
    await page.screenshot({ path: path.join(outDir, `home-${w}-${theme}.png`) });
    report.push({ tool: 'HOME', theme, width: w, overflow: await overflow() });
  }
}
// 3. Key screens at extra widths (light only, plus dark 360 already done).
const KEY = ['Document Scanner', 'Delhi Metro', 'Resume / CV Builder', 'AI Background Remover', 'Passport Photo Studio'];
for (const name of KEY) {
  for (const [w, h] of [[320, 720], [390, 844], [412, 915], [768, 1024], [1366, 768]]) {
    await page.setViewportSize({ width: w, height: h });
    await openTool(name);
    await page.locator('#toolBody').screenshot({ path: path.join(outDir, `tool-${w}-light-${slug(name)}.png`) });
    const ov = await overflow();
    report.push({ tool: name, theme: 'light', width: w, overflow: ov });
    if (ov > 0) console.log('OVERFLOW light', name, w, ov);
  }
}
// 4. Metro long-name route + map modes at 360 light + dark.
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool('Delhi Metro');
  const root = page.locator('#toolBody');
  async function pick(sel, query, id) {
    await root.locator(sel).fill(query);
    const btn = root.locator(`[data-id="${id}"]`).first();
    await btn.waitFor({ state: 'visible', timeout: 5000 });
    await btn.evaluate(el => el.click());
  }
  await pick('[data-from-input]', 'Mohit Sharma', 'major-mohit-sharma-rajender-nagar');
  await pick('[data-to-input]', 'Arthala', 'arthala');
  await root.locator('[data-find]').click();
  await page.waitForTimeout(500);
  await root.locator('#toolBody').screenshot({ path: path.join(outDir, `metro-longroute-360-${theme}.png`) }).catch(() => {});
  await page.locator('#toolBody').screenshot({ path: path.join(outDir, `metro-longroute-360-${theme}.png`) });
  await root.locator('[data-mapbtn]').click();
  await page.waitForTimeout(400);
  await root.locator('[data-mapwrap]').screenshot({ path: path.join(outDir, `metro-map-route-360-${theme}.png`) });
  await root.locator('[data-mapmode="network"]').click();
  await page.waitForTimeout(400);
  await root.locator('[data-mapwrap]').screenshot({ path: path.join(outDir, `metro-map-network-360-${theme}.png`) });
  report.push({ tool: 'Metro long route', theme, width: 360, overflow: await overflow() });
}
// 5. Settings at 360 light + dark.
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(BASE + '/index.html');
  await page.locator('#headerSettingsBtn').click();
  await sleep(300);
  await page.locator('#settingsView').screenshot({ path: path.join(outDir, `settings-360-${theme}.png`) });
}
// 6. Tools catalogue tab at 360 light + dark and 320 light; Quick Access
// edit mode on Home at 360 light.
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(BASE + '/index.html');
  await page.locator('.bottomnav [data-nav="tools"]').click();
  await sleep(300);
  await page.locator('#toolsView').screenshot({ path: path.join(outDir, `tools-360-${theme}.png`) });
  await page.locator('#catChips').getByText('PDF', { exact: true }).click();
  await sleep(200);
  await page.locator('#toolsView').screenshot({ path: path.join(outDir, `tools-360-${theme}-pdf.png`) });
}
await setTheme('light');
await page.setViewportSize({ width: 320, height: 720 });
await page.goto(BASE + '/index.html');
await page.locator('.bottomnav [data-nav="tools"]').click();
await sleep(300);
await page.locator('#toolsView').screenshot({ path: path.join(outDir, 'tools-320-light.png') });
await page.setViewportSize({ width: 360, height: 800 });
await page.goto(BASE + '/index.html');
await page.locator('[data-qa-edit]').click();
await sleep(200);
await page.screenshot({ path: path.join(outDir, 'home-qa-edit-360-light.png') });
fs.writeFileSync(path.join(outDir, 'overflow-report.json'), JSON.stringify(report, null, 2));
const bad = report.filter(r => r.overflow > 0);
console.log(`\nDONE: ${report.length} captures, overflow issues: ${bad.length}`);
for (const b of bad) console.log(' ', b.theme, b.width, b.tool, b.overflow);
await browser.close();
server.kill();
