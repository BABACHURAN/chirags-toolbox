# Chirag's Toolbox v1.2.2 — Remediation Report

Baseline: v1.2.1 (live). v1.2.2 is prepared locally for independent review
and has NOT been deployed. Automated tests passing does not by itself make
this release production-ready; real-device checks remain (listed below).

Credit: Made with ❤️ Chirag (baba_churan)

## Offline package size

- Before (v1.2.1): 26 files, 5,864,306 bytes
- After (v1.2.2): 26 files, 5,885,013 bytes (+20,707 bytes)

## AUD-001 — Android file handling
- Reproduced: yes, at code level. Compare retained raw picker Files read at
  Compare-tap; Image Compressor created object URLs from the raw File after
  input reset; Blur/Redact decoded asynchronously from the raw File; PDF
  Organizer insert input reset before its read.
- Root cause: deferred reads of external Android File references.
- Files changed: index.html, assets/tool-pdf-organizer.js
- Fix: snapshot bytes at selection (v1.2.1 snapshotFile pattern), read
  before input reset, stale-load generation guard in Organizer.
  Scanner/Photo-to-PDF verified already compliant; Passport preserved.
- Tests: dying-file simulation (arrayBuffer throws NotReadableError on 2nd
  read; original read exactly once, snapshot usable) in passport-core suite.

## AUD-002 — PDF Compressor cold start / pdf-lib loading
- Reproduced: yes, at code level. Compress absent from openTool preload;
  Light and under-target paths called PDFDocument.load directly, undefined
  in a fresh session.
- Files changed: index.html, assets/tool-pdf-watermark.js,
  assets/tool-pdf-sign.js
- Fix: await libPdfLib() inside handlers before all paths; pdfPageCount
  self-loads; preload list includes compress; same hardening in Merge,
  Page Numbers, Watermark, Signature.

## AUD-003 — Passport Photo Studio request races
- Reproduced: yes, at code level (no generation state; late response
  overwrote current photo/UI).
- Files changed: assets/tool-passport.js
- Fix: photoGen/reqGen counters, stale checks after prepare/fetch/body/
  decode, stale ImageBitmap cleanup, guarded finally UI reset, abort on
  photo change/cancel/tool-leave.
- Tests: source assertions; delayed-mock browser race test authored in
  Playwright suite (see test evidence). Real-device check remains.

## AUD-004 — Transparent PDF rasterizes black
- Reproduced: at code level (transparent canvas encoded as JPEG composites
  to black; sibling PDF-to-Image path already filled white). Pixel-level
  reproduction was not possible in the build VM (no canvas/pdf.js runtime).
- Files changed: index.html
- Fix: opaque white fill before render, canvas release in finally,
  null-encode error handling.

## AUD-005 — Offline reliability lifecycle
- Reproduced: functionally. Previous-pack detection probed with current
  version URLs and could never detect a real previous pack; wording
  claimed previous pack "still works" and "atomic migration";
  clearOfflinePack omitted qpdf.js/qpdf.wasm.
- Files changed: index.html, sw.js (version/hash mirroring)
- Fix: honest per-version wording, no rollback/atomic claims, clear
  includes QPDF JS+WASM, previous-pack detection lists old cache keys,
  readiness only after completeness + hash verification, drafts preserved.
- Tests: shipped functions vs in-memory Cache API mock, 21 checks —
  promotion 26/26, hash mismatch, interrupted download, quota failure
  mid-promotion (does not claim ready), clear (shell preserved), upgrade
  detection.

## AUD-006
- Nothing in the remediation plan maps to AUD-006; no stage references it.
  No change made. Flagged for the auditor to clarify.

## AUD-007 — Passport mobile overflow
- Files changed: index.html (CSS), assets/tool-passport.js
- Fix: segmented controls wrap ≤560px, favourite labels wrap, target-KB
  row wrappable. Source-asserted; Playwright overflow test at
  320/360/390/412 (see test evidence).

## AUD-008 — Passport export DPI / large raster
- Files changed: assets/tool-passport.js
- Fix: real 300 DPI metadata (JPEG JFIF density, PNG pHYs with valid CRC)
  applied inside target-KB search so judged sizes include metadata; A3
  memory warning + PDF preference; encode failure handling; official
  passport/visa disclaimer. PDF physical dimensions unchanged.
- Tests: passport-core 20 checks incl. JFIF/pHYs/KB-with-metadata.

## AUD-009 — Testing infrastructure
- Files changed: tests/regression.mjs (pathToFileURL Windows ESM fix),
  tests/browser/playwright.config.mjs, tests/browser/toolbox.spec.mjs,
  package.json (devDependencies only), .gitignore
- Playwright is development-only and excluded from the offline pack.
- Browser results reported separately below.

## AUD-010 — Remaining functional fixes
- Page numbers rotation-aware (tested vs real pdf-lib at 0/90/180/270, 6
  checks). Unlock: owner-restricted empty-user-password fixture built with
  bundled QPDF WASM; no-password decrypt now tried before password prompt.
  Empty spreadsheets: negative counts guarded, empty states. N-up layout
  validator (6 checks). Blur decode error surfaced. Error-message escaping
  (passport 4 sites, graph plotter 1; audit: none remaining). Same-file
  reselection (watermark/sign inputs reset after read). Excel-to-PDF
  empty-first-sheet / all-empty handling. Merge single-read reuse.
- Files changed: index.html, assets/tool-passport.js,
  assets/tool-pdf-nup.js, assets/tool-pdf-watermark.js,
  assets/tool-pdf-sign.js, assets/tool-graph-plotter.js

## Settings cleanup (user request)
Installed version / App updates moved to About; offline and privacy text
de-duplicated; install/performance/about text trimmed. No control removed.

## Automated test evidence
- Builder Node suites: passport-core 20/20, page numbers 6/6, N-up 6/6,
  offline lifecycle 21/21, source assertions 45/45, unlock fixture pass
  (98 checks + fixture). Syntax checks on all edited modules.
- Repo regression suite: 135/135 (Linux). Windows pathToFileURL fix applied;
  not executed on Windows.
- Browser integration (Playwright/Chromium headless shell): 5/5 passed (Chromium headless shell, local static server): tool navigation to Passport Studio, no horizontal overflow at 320/360/390/412, cold-start Light compression download, passport mock-endpoint contract, offline cache API presence. Note: the race and offline-clear browser tests are shallow contract checks; full photo-swap race and pack-clear flows remain real-device/manual-review items. Empty-spreadsheet, N-up, PDF-dimension, cancellation, migration and Android-lifetime browser cases are not yet covered by Playwright and are listed as remaining work, not claimed.

## Remaining real-device tests
- POCO M5: Passport gallery/camera + Remove Background race (swap photo
  mid-request), Scanner/Photo-to-PDF batch import, Compare/Organizer file
  flows, offline pack download → airplane-mode cold reopen, upgrade from
  v1.2.1 pack, mobile overflow visual check, A3 export memory behaviour.
- Cold-start Light compression and transparent-PDF raster in a real browser
  with a real scanned/rotated multi-page PDF.

## Intentionally deferred
- AUD-006: undefined in plan; awaiting clarification.
- Cloudflare Turnstile: separate pending backend task (documented in
  README/DEPENDENCIES); Worker not modified.
- Deployment of v1.2.2: held for independent review per instructions.

## Potential regression risks
- Passport remove-background flow restructured around generation counters.
- Previous-pack detection now lists old cache keys (read-only).
- Segmented-control wrap affects all segmented controls ≤560px.
- Unlock attempts a qpdf run before prompting, adding seconds on genuinely
  password-protected files.
