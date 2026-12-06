# Chirag's Toolbox — Architecture

Credit: Made with ❤️ Chirag (baba_churan)

Vanilla HTML/CSS/JavaScript, no framework, no production dependencies,
no bundler. Hosted as static files on GitHub Pages
(`https://babachuran.github.io/chirags-toolbox/`).

## Layout (v1.3.3; registry, components, prefs schema and packs added — see below)

```
index.html                  App shell: metadata, CSP, catalogue, core script
assets/app.css              All styles (extracted from index.html in v1.2.6)
assets/cloud-api.js         Shared Cloudflare/Turnstile module (lazy dep)
assets/tool-*.js            One lazy module per tool group (see below)
assets/metro-data.js        Delhi Metro dataset (stations, lines, fares)
assets/lib-*.js / lib-*.mjs Bundled vendor libraries (exact bytes, see DEPENDENCIES.md)
assets/qpdf.js, qpdf.wasm   QPDF loader + WASM (Protect/Unlock PDF)
sw.js                       Service worker (generated per release)
manifest.webmanifest        PWA manifest
tools/generate-manifest.mjs Dev-only hash/manifest generator (Node built-ins)
tools/build-metro-data.mjs  Dev-only metro dataset builder (GTFS → metro-data.js)
tests/                      regression.mjs (Node) + browser/ (Playwright)
```

## How a tool loads

1. `index.html` holds the tool catalogue (`id`, name, category, module
   path). All 33 tools are lazy: opening a tool loads its module with a
   versioned URL (`?v=APP_VERSION`) via `loadToolModule()`.
2. `TOOL_DEPS` maps a tool to extra modules it needs first — Passport
   Photo Studio and AI Background Remover depend on `assets/cloud-api.js`;
   Delhi Metro depends on `assets/metro-data.js` (dataset, loaded first).
3. The core inline script in `index.html` owns: navigation, search,
   favourites, recents, settings/preferences, the Universal Drop Zone,
   file-import snapshotting, progress + wake lock, IndexedDB drafts,
   and the offline-pack download/verification.
4. Tool modules register `RENDER` blocks and call shared core helpers
   (`loadTableUI`, `multiPdfPanel`, `pdfPageCount`, …). They must not
   duplicate core helpers; shared code lives in the core script or in
   `cloud-api.js` (cloud only).

## Tool groups (v1.3.1)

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
| tool-background-remover.js | AI Background Remover (uses cloud-api.js) |
| tool-resume.js | Resume / CV Builder |
| tool-delhi-metro.js | Delhi Metro Route & Fare Planner (uses metro-data.js) |
| tool-spreadsheet.js | Excel/CSV Analyzer, Duplicate Row Finder, Missing Value Finder, Compare Two Sheets/Files, Excel to PDF, TAG_BAG Generator |
| tool-pdf-tools.js | Merge PDF, Split/Extract Pages, Compress PDF, PDF to Image, Add Page Numbers, Protect PDF, Unlock PDF |
| tool-scanner.js | Document Scanner, Photo to PDF (shared editor + engine) |
| tool-image-tools.js | Compress/Resize/Convert Images, Blur/Redact, Remove Photo Metadata, CSV Charts |

## Delhi Metro dataset (assets/metro-data.js, v1.3.1)

Data and logic are separate: `metro-data.js` holds the network
(`window.METRO_DATA`), `tool-delhi-metro.js` holds routing, fares, map
and UI. The dataset is built by `tools/build-metro-data.mjs` from the
Delhi Open Transit Data static GTFS feed, patched with stations opened
after the feed snapshot (14 stations: Yashobhoomi, Krishna Park
Extension, Pink Majlis Park–Maujpur section, Magenta Deepali
Chowk–Majlis Park section). Coverage: 244 stations, 9 DMRC lines
(Red, Yellow, Blue + branches, Green + branches, Violet, Pink,
Magenta, Grey, Airport Express). Rapid Metro Gurugram and the Noida
Aqua Line are excluded at the owner's request (6 Dec 2026).
Routing is Dijkstra over (station, line) states with three modes
(fastest / fewest interchanges / shortest distance); fares are priced
on the shortest-distance route using the DMRC slabs effective
25 Aug 2025, with Sunday/holiday slabs, smart-card/NCMC discounts and
the published Airport Express pair matrix. The module exposes a
`RENDER["delhi-metro"]._test` hook (routing + fare functions) used by
the regression and browser suites. Saved journeys use
`ptb-metro-favs` / `ptb-metro-history` in localStorage; Settings →
Privacy & data can clear them. See V1.3.1_REPORT.md for sources,
licences, verification date and known limitations.

## Resume engine (assets/tool-resume.js, v1.3.1)

The Resume Builder was rebuilt in v1.3.1 around a structured data
model (v2 schema, versioned migration from v1.3.0 generic-text
profiles and JSON backups — legacy text is preserved, never silently
discarded). Four tabs (Edit / Templates / Preview / Profiles); six
templates rendered by a redesigned jsPDF engine (separate data /
template config / typography / measurement / layout / pagination /
rendering; searchable text, never rasterised). Template-gallery
miniatures are real renders of the engine with fictional sample data.
Preview renders the actual generated PDF via pdf.js. On first open
with no saved profile, the fictional sample is prefilled and labelled
"Sample resume — replace with your details", with a Start blank action;
a saved profile loads instead. Profiles live under
`ptb-resume-profiles` and are saved only on explicit action.

## Background Remover editor (assets/tool-background-remover.js, v1.3.1)

Redesigned to Passport style: upload screen, selected-image screen,
processing with Turnstile inside a styled container, and a tabbed
editor (Background / Refine / Shadow / Export). Brush history uses
tiled alpha-only patches with a bounded adaptive budget — no
full-resolution snapshot per stroke. Restore recovers original pixels
through the editable mask. The Cloudflare/Turnstile flow is unchanged
(explicit consent, fresh single-use token, no auto-upload, no
auto-retry) and still goes through `cloud-api.js`.

## Shared cloud module (assets/cloud-api.js)

The toolbox's ONE cloud capability: Cloudflare background removal.
Contains the public Worker endpoint, the public Turnstile site key,
lazy Turnstile script loading, widget lifecycle, fresh single-use token
acquisition, validated no-retry POST, cancel/timeout, and friendly
errors. Passport keeps only its own UI/state, and the standalone AI
Background Remover (v1.3.0, redesigned v1.3.1) reuses the same module.
No secrets are embedded anywhere (TURNSTILE_SECRET lives in the
Worker only).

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
  the service worker's `ASSET_HASHES` from that single list, and keeps
  the stylesheet link versioned (`assets/app.css?v=<APP_VERSION>`) in
  step with `APP_VERSION`. Run it after any asset change, then run the
  regression suite.
- Cache name is `chirags-toolbox-v<APP_VERSION>`; exact-version
  isolation is preserved. Versioned assets are immutable; unversioned
  or other-version requests bypass the cache, **except shell files**
  (index, CSS, manifest, icons): they are immutable for the release
  and hash-verified at install / pack time, so the worker serves them
  from this version's cache by exact, canonical or versioned URL.
  (Fixed in v1.3.2: the page used to request `assets/app.css`
  unversioned while the pack stored it versioned, so a fresh offline
  page with the browser HTTP cache disabled loaded unstyled.)
  Navigation is cached only when its APP_VERSION matches the worker.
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

See `ADDING_NEW_TOOLS.md` for the full guide (registry, categories,
shared components, preferences, resource packs, offline updates, tests).
Short version:

1. Add the module under `assets/tool-*.js`, register it in the
   catalogue in `index.html` (id, name, category, module path).
2. Add its path to `OFFLINE_TOOLS` in `index.html`.
3. Bump `APP_VERSION` (and JSON-LD) in `index.html`.
4. Run `node tools/generate-manifest.mjs` from `github-pages/`.
5. Run `node tests/regression.mjs` and `npm run test:browser`.
6. Deploy only after approval; verify live APP_VERSION + hashes.

## v1.3.3 — future-proof architecture (no new tools, no new features)

The v1.3.3 redesign (global copy cleanup, Scanner, Metro map, Home/Tools
catalogue, mockup screens) is built on these seams so future updates do
not rewrite the shell. Nothing below implements a future feature — it
only makes the architecture ready for one.

- **Central registry.** `CATS` + `TOOLS` in `index.html` are the single
  source of truth. Home (title count, Quick Access, recents, category
  cards), Tools (chips, counts, lists), search, favourites, recents and
  the offline-pack module check all generate from the registry — no
  hardcoded tool counts or category layouts. Tool rows use the short
  `blurb` field (≤55 chars) written for the row.
- **Lazy, independent tools.** One module per tool group in
  `assets/tool-*.js`, registered in `TOOL_MODULES`, extra files in
  `TOOL_DEPS`, rendered via `RENDER[id]` with `onToolCleanup(fn)`.
  Heavy engines load inside an action, never on open.
- **Shared components.** File upload (`pickPanelHTML`/`wirePick`),
  forms/inputs (`.f`, `.seg`, `.btn`, `.panel`), progress + wake lock,
  dialogs/sheets (`openSheet`/`confirmSheet`), toast (`showToast`),
  inline status (`statusBox`), file previews (pdf.js), export
  (`download`/`shareOrDownload`), advanced options
  (`<details class="help">`), settings controls (`.seg` +
  `data-*-set`). New tools inherit the design system, themes, compact
  mode and accessibility by using them.
- **Versioned preferences.** `PREFS_SCHEMA_VERSION` +
  `migratePrefs()` (boot) stamp the shape of the `ptb-*` keys.
  New preferences add a get/set pair, a version bump and an `if(v<N)`
  migration step that never deletes user data. `resetPreferences()`
  lists every key that returns to default.
- **Resource packs.** `RESOURCE_PACKS` + `resourcePackFiles()` describe
  downloadable packs; the shipped "core" pack is `OFFLINE_FILES`
  (shell + `OFFLINE_LIBS` + `OFFLINE_TOOLS`). The downloader and status
  reads go through the registry, and `tools/generate-manifest.mjs`
  fails if any pack file lacks a SHA-256 entry in `OFFLINE_HASHES`.
  Optional packs (language packs, heavier engines) register here and
  load independently; the manifest stays auto-generated and verified.
- **Backend separation.** All online services live in
  `assets/cloud-api.js` (Turnstile + Cloudflare Worker), separate from
  local processing. Offline tools never depend on it; a future optional
  backend plugs in the same way without touching local tools, privacy
  or security. Worker source stays out of the repo
  (`backend/cloudflare/README.md`).
- **Prepared, not implemented.** Word to PDF, PowerPoint to PDF,
  Offline Grammar and Sentence Corrector, offline language packs,
  additional writing utilities, Developer's Secret Space and additional
  tool categories are architecture-only in v1.3.3.
