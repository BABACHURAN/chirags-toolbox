# Chirag's Toolbox — Architecture

Credit: Made with ❤️ Chirag (baba_churan)

Vanilla HTML/CSS/JavaScript, no framework, no production dependencies,
no bundler. Hosted as static files on GitHub Pages
(`https://babachuran.github.io/chirags-toolbox/`).

## Layout (v1.2.6)

```
index.html                  App shell: metadata, CSP, catalogue, core script
assets/app.css              All styles (extracted from index.html in v1.2.6)
assets/cloud-api.js         Shared Cloudflare/Turnstile module (lazy dep)
assets/tool-*.js            One lazy module per tool group (see below)
assets/lib-*.js / lib-*.mjs Bundled vendor libraries (exact bytes, see DEPENDENCIES.md)
assets/qpdf.js, qpdf.wasm   QPDF loader + WASM (Protect/Unlock PDF)
sw.js                       Service worker (generated per release)
manifest.webmanifest        PWA manifest
tools/generate-manifest.mjs Dev-only hash/manifest generator (Node built-ins)
tests/                      regression.mjs (Node) + browser/ (Playwright)
```

## How a tool loads

1. `index.html` holds the tool catalogue (`id`, name, category, module
   path). All 30 tools are lazy: opening a tool loads its module with a
   versioned URL (`?v=APP_VERSION`) via `loadToolModule()`.
2. `TOOL_DEPS` maps a tool to extra modules it needs first — currently
   only Passport Photo Studio depends on `assets/cloud-api.js`.
3. The core inline script in `index.html` owns: navigation, search,
   favourites, recents, settings/preferences, the Universal Drop Zone,
   file-import snapshotting, progress + wake lock, IndexedDB drafts,
   and the offline-pack download/verification.
4. Tool modules register `RENDER` blocks and call shared core helpers
   (`loadTableUI`, `multiPdfPanel`, `pdfPageCount`, …). They must not
   duplicate core helpers; shared code lives in the core script or in
   `cloud-api.js` (cloud only).

## Tool groups (v1.2.6)

| Module | Tools |
|---|---|
| tool-scicalc.js | Scientific Calculator |
| tool-qr.js | QR Code Generator |
| tool-receipt.js | Receipt Generator |
| tool-pdf-watermark.js | PDF Watermark |
| tool-pdf-sign.js | PDF Signature |
| tool-pdf-organizer.js | PDF Page Organizer |
| tool-pdf-nup.js | PDF N-up |
| tool-frontpage.js | Assignment Front Page Generator |
| tool-unit-converter.js | Unit Converter + Scientific Constants |
| tool-graph-plotter.js | Graph Plotter |
| tool-passport.js | Passport Photo Studio (uses cloud-api.js) |
| tool-spreadsheet.js | Excel/CSV Analyzer, Duplicate Row Finder, Missing Value Finder, Compare Two Sheets/Files, Excel to PDF, TAG_BAG Generator |
| tool-pdf-tools.js | Merge PDF, Split/Extract Pages, Compress PDF, PDF to Image, Add Page Numbers, Protect PDF, Unlock PDF |
| tool-scanner.js | Document Scanner, Photo to PDF (shared editor + engine) |
| tool-image-tools.js | Compress/Resize/Convert Images, Blur/Redact, Remove Photo Metadata, CSV Charts |

## Shared cloud module (assets/cloud-api.js)

The toolbox's ONE cloud capability: Cloudflare background removal.
Contains the public Worker endpoint, the public Turnstile site key,
lazy Turnstile script loading, widget lifecycle, fresh single-use token
acquisition, validated no-retry POST, cancel/timeout, and friendly
errors. Passport keeps only its own UI/state. No secrets are embedded
anywhere (TURNSTILE_SECRET lives in the Worker only). Prepared for
reuse by a future standalone AI Background Remover (not built).

## Workers

- Scanner processing and QPDF run as inline Blob workers, built from
  strings in the tool modules — kept inline deliberately: extracting
  them to files was judged a compatibility/performance risk with no
  benefit, and Blob workers work offline.
- Workers are terminated and canvases/bitmaps/URLs released in
  `finally` blocks / tool cleanup.

## Libraries (exact bytes, never upgraded without reason)

SheetJS 0.20.3 (`lib-2.js`), pdf-lib 1.17.1 (`lib-3.js`),
jsPDF 4.2.1 (`lib-4.js`) + AutoTable 5.0.9 (`lib-5.js`),
pdf.js 6.5.438 legacy ESM (`lib-6.mjs` + worker `lib-7.mjs`),
qrcode-generator 2.0.4 (`lib-8.js`), QPDF 12.2.0 (`qpdf.js` +
`qpdf.wasm`). The old `lib-9.js` was byte-identical to `qpdf.js` and
was removed from the offline pack in v1.2.6. File names stay `lib-N`
on purpose: renaming would churn every versioned reference for no
functional gain; the mapping lives in DEPENDENCIES.md.

## Offline + cache rules

- `OFFLINE_FILES` = shell (incl. `assets/app.css`) + `OFFLINE_LIBS` +
  `OFFLINE_TOOLS`, declared in `index.html`. `OFFLINE_HASHES` holds a
  SHA-256 per file (index.html cannot hash itself).
- `tools/generate-manifest.mjs` regenerates both `OFFLINE_HASHES` and
  the service worker's `ASSET_HASHES` from that single list.
  Run it after any asset change, then run the regression suite.
- Cache name is `chirags-toolbox-v<APP_VERSION>`; exact-version
  isolation is preserved. Versioned assets are immutable; unversioned
  or other-version requests bypass the cache. Navigation is cached
  only when its APP_VERSION matches the worker.
- Essential startup files (index, CSS, manifest, icons) are cached
  with the shell, so offline startup works even without the full pack.

## Security

- CSP meta policy: no wildcards; `connect-src` allows only the
  Cloudflare Worker origin; `script-src`/`frame-src` also allow only
  `https://challenges.cloudflare.com` (Turnstile).
- CSV formula-injection neutralisation, magic-byte file validation,
  innerHTML audit, safe calculator parser (no eval).
- Passwords (Unlock PDF) stay in memory only, never stored/logged.

## Backend

The Cloudflare Worker source is NOT in this repository. See
`backend/cloudflare/README.md` (kept outside the GitHub Pages tree so
it is never served) for the API contract and how to add the real
source. Never store TURNSTILE_SECRET or any private credential here.

## Adding a tool / cutting a release

1. Add the module under `assets/tool-*.js`, register it in the
   catalogue in `index.html` (id, name, category, module path).
2. Add its path to `OFFLINE_TOOLS` in `index.html`.
3. Bump `APP_VERSION` (and JSON-LD) in `index.html`.
4. Run `node tools/generate-manifest.mjs` from `github-pages/`.
5. Run `node tests/regression.mjs` and `npm run test:browser`.
6. Deploy only after approval; verify live APP_VERSION + hashes.
