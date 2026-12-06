# Chirag's Toolbox v1.2.6 — Architecture Report

Baseline: v1.2.5 (live). v1.2.6 is prepared locally and NOT deployed.

Credit: Made with ❤️ Chirag (baba_churan)

## 1. Before-and-after repository trees
Before (v1.2.5): `index.html` (all CSS + core + 19 embedded tools),
`assets/` with 11 lazy tool modules + `lib-2..9.js`, `lib-6/7.mjs`,
`qpdf.js`/`qpdf.wasm`. After (v1.2.6): `index.html` (shell + core),
`assets/app.css`, `assets/cloud-api.js`, 4 new tool-group modules
(`tool-spreadsheet.js`, `tool-pdf-tools.js`, `tool-scanner.js`,
`tool-image-tools.js`), `lib-9.js` removed (duplicate of `qpdf.js`),
new `tools/generate-manifest.mjs`, new `ARCHITECTURE.md` (repo doc),
`backend/cloudflare/README.md` kept outside the Pages tree.

## 2. index.html size and line count
- Before: 389,591 bytes / 5,063 lines (deployed v1.2.5)
- After: 154,554 bytes / 1,946 lines (deployed form, incl. manifest/SW
  injection) — −60% bytes, −3,117 lines. Initial transfer for a cold
  load: index 154,554 + app.css 34,229 = 188,783 bytes vs 389,591
  before (−51.5%).

## 3. Lazy-loaded tools and tool groups
- Before: 11 lazy modules, 19 tools embedded in index.html.
- After: 30/30 tools lazy-loaded in 15 tool modules + shared
  `cloud-api.js` (Passport dependency via TOOL_DEPS). Groups:
  spreadsheet (6), PDF utilities (7), scanner/photo-to-PDF (2, shared
  editor), image tools (4), plus the 11 pre-existing single-tool
  modules. Tool IDs, navigation, favourites, recents, search unchanged.

## 4. Shared code extracted
- `assets/app.css` (34,229 bytes): all styles.
- `assets/cloud-api.js` (9,867 bytes): endpoint config, public
  Turnstile site key, lazy script loading, widget lifecycle, token
  acquisition, validated no-retry upload, cancel/timeout, friendly
  errors. Passport module shrank 62,020 → 59,302 bytes.
- `tools/generate-manifest.mjs`: single-source hash generator.

## 5. Duplicate code removed
- `lib-9.js` ≡ `qpdf.js` (43,376 bytes, same SHA-256) removed from
  the offline pack. No other duplication removed; the 19 moved RENDER
  blocks are byte-identical to v1.2.5 (verified by the builder).

## 6. Dependency map
SheetJS 0.20.3 → lib-2.js (spreadsheet tools, Excel to PDF, TAG_BAG);
pdf-lib 1.17.1 → lib-3.js (PDF merge/split/numbers/watermark/sign/N-up,
passport sheets); jsPDF 4.2.1 → lib-4.js + AutoTable 5.0.9 → lib-5.js
(Excel to PDF, front page); pdf.js 6.5.438 → lib-6.mjs + worker
lib-7.mjs (PDF to Image, rasterization); qrcode-generator 2.0.4 →
lib-8.js (QR); QPDF 12.2.0 → qpdf.js + qpdf.wasm (Protect/Unlock).
No versions changed. `lib-N` names kept (see ARCHITECTURE.md).

## 7. Offline package comparison (parent-measured)
- Before: 26 files, 5,903,086 bytes.
- After: 31 files, 5,872,017 bytes (−31,069 bytes, +5 files: app.css,
  cloud-api.js, 4 group modules, minus lib-9.js; index.html much
  smaller). All 30 OFFLINE_HASHES verified byte-for-byte; sw.js
  ASSET_HASHES regenerated from the same source; SHELL list now
  includes assets/app.css so offline startup works without the pack.
  (Builder's draft figure 5,850,784 bytes did not match the
  parent-measured pack; the figure above is the measured one.)

## 8. Actual regression and browser test results
- Builder source assertions + static integrity: 225 top-level
  definitions accounted for, none lost; 19 moved RENDER blocks
  byte-identical.
- Builder headless-Chromium A/B (v1.2.5 vs v1.2.6): home renders
  identically; all 30 tools open with byte-identical #toolBody HTML
  length, zero failed loads, zero console/page errors in either
  (sole error in both: pre-existing sw.js 404 of the snapshot).
- Builder cloud-api.js Node behavioural tests: 23/23.
- Parent repo regression suite: 155/155 (was 135; +20 from the 30
  hash checks + new shell file). Initially 14 failed on stale
  expectations (version, lib/tool counts, hash count, sw hashes,
  torch/batch markers now in tool-scanner.js); fixed by regenerating
  sw.js and updating the suite — not by changing app code.
- Parent Playwright browser suite: 9/9 (incl. mocked-Turnstile
  header + blocked-script tests).
- tools/generate-manifest.mjs: proven idempotent (second run changes
  nothing); note it must emit the app's compact `"k":"v"` hash style
  or the regression hash regex misses entries.

## 9. Performance measurements
- Cold-load initial transfer: 389,591 → 188,783 bytes (−51.5%).
- Builder localhost load times: within noise — NO speed improvement
  claimed. Scanner performance not re-measured in this refactor
  (scanner code moved verbatim; no engine change).

## 10. Remaining architectural risks
- Core script is still inline in index.html (~1,946 lines incl. shell);
  further extraction was deferred to avoid startup races.
- Workers stay inline Blob workers (deliberate, see ARCHITECTURE.md).
- `lib-N` filenames remain opaque; mapping lives only in docs.
- The manifest generator is dev-only and must be run by hand after
  asset changes; forgetting it breaks hash verification (the
  regression suite catches this).

## 11. Deferred changes and their reasons
- Core-script extraction: startup-order risk, no benefit proven.
- Worker file extraction: compatibility/performance risk, no benefit.
- Library renaming to vendor/ meaningful names: churns versioned
  references; mapping documented instead.
- Standalone AI Background Remover: not built (out of scope);
  cloud-api.js is ready for it.
- Backend Worker source: not in repo — owner must supply it; see
  backend/cloudflare/README.md. Never invented.

## 12. Required real-device acceptance tests (POCO M5)
- Cold start offline (airplane mode) + online; refresh; offline pack
  download + re-download after update.
- Open all 30 tools; scanner capture + export; Photo to PDF.
- Passport Remove Background with real Turnstile + Worker (live
  verification still pending from v1.2.4/1.2.5).
- Favourites/recents/search, drafts restore, settings preserved.
- Long filenames, batch import after app switching, crop touch.
