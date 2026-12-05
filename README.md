# Chirag's Toolbox

Free offline PDF tools, document scanner, image compressor, Excel utilities
and student tools. Files are processed privately on your device — no account,
no mandatory server upload.

**Live app:** https://babachuran.github.io/chirags-toolbox/
**Version:** 1.2.2

Made with ❤️ Chirag (baba_churan)

## Tools (30)

### Audit & Excel
Excel to PDF · Excel/CSV Analyzer · Duplicate Row Finder · Missing Value
Finder · Compare Two Sheets/Files · Tata Expiry Audit TAG_BAG Generator

### PDF & Scanning
Document Scanner · Photo to PDF · Merge PDF · Split PDF · Compress PDF ·
PDF to Image · Add Page Numbers · Protect PDF · Unlock PDF · PDF Watermark ·
PDF Signature · PDF Page Organizer · PDF N-up

### Images
Compress, Resize and Convert Images · Blur/Redact Screenshot ·
Remove Photo Metadata · Passport Photo Studio

### Tuition & Utilities
Receipt Generator · QR Code Generator · CSV Charts

### Calculators & Student Tools
Scientific Calculator · Assignment Front Page Generator ·
Unit Converter + Scientific Constants · Graph Plotter

## Installation and offline use

1. Open the live app in Chrome (Android) or any modern browser.
2. Use **Install app / Add to Home screen** if offered.
3. Open **Settings → Download offline pack** once while online.
4. When Settings shows **Offline Ready**, every tool works without internet,
   including in airplane mode after a cold reopen (except optional cloud
   background removal, which needs internet).

## Privacy

- Files are processed locally in your browser (JavaScript/WebAssembly).
- Internet is needed for the first load, updates and the offline pack.
- One optional exception: Passport Photo Studio background removal uploads
  the chosen photo to a Cloudflare Worker only when you tap Remove
  background. Keeping the original stays on-device. Retention by
  Cloudflare is governed by their policies; no zero-retention claim is made.
- Offline resources live in the browser cache; preferences, favourites,
  optional profiles and optional scanner drafts are stored locally.
- Camera permission is used only for document scanning (including torch).
- Browser storage can be cleared or evicted by the browser/OS.
- GitHub Pages hosts the static application files.
- Data controls (clear recents, favourites, profiles, drafts, offline
  resources, reset preferences, clear all) are in Settings → Privacy & data.

## Architecture

Static vanilla-JavaScript PWA hosted on GitHub Pages. Heavy libraries and
several tools are lazy-loaded modules; expensive work uses Web Workers where
practical; processing is sequential and memory-conscious for low-RAM Android
phones. The service worker uses a versioned cache
(`chirags-toolbox-v1.2.2`) ; offline packs are per-version, so after an update the new version
needs its own offline download before it is offline-ready.

Dependencies and licenses: see [DEPENDENCIES.md](DEPENDENCIES.md).

## Real-device performance benchmarks

User-reported results from previous application versions on a 4 GB RAM
Android phone. Not guaranteed for every device or file.

- 10-page PDF generation: 5 seconds
- 58-page PDF generation: 21 seconds
- 91-page PDF generation: 47 seconds
- 91-page PDF compression: 45 MB to 4 MB in 25 seconds
- 750+ page PDF compression: 190 MB to 43 MB in 8 minutes
- All tools reported working offline after downloading the offline pack

## Known limitations

- Unlock PDF removes restrictions or opens PDFs with a password you know;
  it does not guess or brute-force unknown passwords.
- PDF Signature is a visual electronic signature, not a cryptographic
  digital signature.
- Excel-to-PDF preserves data and basic formatting, not every Excel layout
  feature.
- Hindi/Devanagari text in generated documents is rendered with device
  fonts where standard PDF fonts cannot encode it.
- Torch, camera resolution and install prompts depend on device/browser
  support.

## Development

Static site: `index.html`, `sw.js`, `manifest.webmanifest`, `assets/`.
Serve the folder over HTTPS or localhost to test the service worker.
Keep tool modules lazy-loaded, add new resources to the offline manifest,
and bump the central app version and service-worker cache together.

## Bug reports

Open an issue in this repository with your device, browser, tool name,
steps to reproduce, and the exact error message. Do not attach private
documents.

## Release history

- **v1.2.2** — Comprehensive Stability & Reliability Update: PDF Compressor
  cold-start + transparent-raster fixes, complete Android file handling,
  Passport request-race protection, offline lifecycle honesty, Passport
  mobile/export fixes (real 300 DPI metadata), rotated page numbers,
  empty-spreadsheet and N-up validation fixes, Settings cleanup.
- **v1.2.1** — Android File Handling Hotfix: picked photos are snapshotted
  into memory at selection (Passport Studio, Scanner/Photo to PDF, Remove
  Metadata, Drop Zone, Front Page logo), so Android picker permission loss
  can no longer break background removal or later reads.
- **v1.2.0** — Passport Photo Studio: optional Cloudflare AI background
  removal (only on explicit tap; photo uploaded to the Worker), background
  colours, crop/align editor, preset/custom sizes, printable multi-page
  sheets at exact physical size, 300 DPI + target-KB exports. 30 tools,
  26-file offline pack.
- **v1.1.2** — Security & cache consistency: SheetJS 0.20.3, pdf.js 6.5.438,
  jsPDF 4.2.1 + AutoTable 5.0.9, qrcode-generator 2.0.4, ExcelJS removed
  (built-in TAG_BAG OpenXML writer); versioned asset URLs, SHA-256 verified
  staging-cache offline promotion, exact current-cache matching.
- **v1.1.1** — Reliability & security: versioned offline cache, dependency
  inventory/CSP, ETA + wake lock, accessibility, optional scanner drafts,
  local data controls, SEO/privacy/sharing.
- **v1.1.0** — PDF Watermark/Signature/Organizer/N-up, Assignment Front
  Page, Unit Converter + Constants, Graph Plotter; scanner torch and
  batch-import fixes.
- **v1.0.0** — Initial toolbox: audit/Excel, PDF/scanning, image, tuition
  and calculator tools with offline PWA support.

## Pending backend task

Cloudflare Turnstile integration for the background-removal Worker is a
separate pending backend task; it is not implemented in the frontend and
no credentials are embedded in this repository. Photo retention by the
Worker/Cloudflare is governed by their policies; this app makes no
zero-retention claim.
