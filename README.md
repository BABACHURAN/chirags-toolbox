# Chirag's Toolbox

A lightweight, installable toolbox for students and everyday productivity: PDF tools, document scanning, image editing and spreadsheet utilities. Offline-first, with no account required. Optional AI background removal uses an online service.

**Live app:** https://babachuran.github.io/chirags-toolbox/
**Current source version:** 1.3.4 · [Public releases](https://github.com/BABACHURAN/chirags-toolbox/releases) · [Development changelog](CHANGELOG.md)

**v1.3.4 adds:** Settings completion — System theme, Comfortable/Compact layout, Reduced motion; default start screen, independent Quick Access (add/remove/reorder/reset, no longer tied to favourites), show/hide recents, remembered last category; offline Verify and Repair, corrected Offline Ready states, last-download time, on-demand storage breakdown; centralised tool defaults with per-tool reset; settings backup/restore (versioned JSON), on-demand diagnostics, Copy bug report; real preference migration (v0→v2, v1→v2); Metro map labels now use measured text bounds with wrapping and leader lines. No new tools; no behaviour, fare, routing or dataset changes.

**v1.3.2 fixes:** Delhi Metro dataset text moved to the bottom of the tool; the network map labels only the selected route's stations; Document Scanner draft checkboxes are compact and first-line aligned; Resume section overflow (•••) menu no longer clipped on collapsed sections.

**v1.3.1 adds:** Delhi Metro Route & Fare Planner (offline Dijkstra routing, DMRC fares, network map, saved journeys — DMRC lines only) and a professional UI/UX + Resume Engine overhaul: redesigned AI Background Remover (tabbed editor, tiled brush history) and a rebuilt Resume / CV Builder (4 tabs, structured data, 6 real PDF templates, real pdf.js preview, fictional sample prefilled on first open).

**Technology:** Vanilla JavaScript · HTML · CSS · WebAssembly · PWA

Made with ❤️ Chirag (baba_churan)

## Tools (33)

### Travel & Transport
Delhi Metro — Route & Fare Planner (offline; DMRC lines only)

### Audit & Excel
Excel to PDF · Excel/CSV Analyzer · Duplicate Row Finder · Missing Value
Finder · Compare Two Sheets/Files · Tata Expiry Audit TAG_BAG Generator

### PDF & Scanning
Document Scanner · Photo to PDF · Merge PDF · Split PDF · Compress PDF ·
PDF to Image · Add Page Numbers · Protect PDF · Unlock PDF · PDF Watermark ·
PDF Signature · PDF Page Organizer · PDF N-up

### Images
Compress, Resize and Convert Images · Blur/Redact Screenshot ·
Remove Photo Metadata · Passport Photo Studio · AI Background Remover

### Tuition & Utilities
Receipt Generator · QR Code Generator · CSV Charts

### Calculators & Student Tools
Scientific Calculator · Assignment Front Page Generator ·
Unit Converter + Scientific Constants · Graph Plotter · Resume / CV Builder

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
- One optional exception: Passport Photo Studio and AI Background Remover background removal uploads
  the chosen photo to a Cloudflare Worker only when you explicitly request
  background removal and complete Turnstile verification. Keeping the original stays on-device. Retention by
  Cloudflare is governed by their policies; no zero-retention claim is made.
- Offline resources live in the browser cache; preferences, favourites,
  optional profiles and optional scanner drafts are stored locally.
- Camera permission is used for document scanning (including torch) and photo capture in Passport Photo Studio.
- Browser storage can be cleared or evicted by the browser/OS.
- GitHub Pages hosts the static application files.
- Data controls (clear recents, favourites, profiles, drafts, offline
  resources, reset preferences, clear all) are in Settings → Privacy & data.

## Architecture

Static vanilla-JavaScript PWA hosted on GitHub Pages. Heavy libraries and
all 33 tools are lazy-loaded through 20 tool modules; expensive work uses Web Workers where
practical; processing is sequential and memory-conscious for low-RAM Android
phones. The service worker uses a versioned cache
(`chirags-toolbox-v1.3.4`) ; offline packs are per-version, so after an update the new version
needs its own offline download before it is offline-ready. The Delhi Metro dataset
(`assets/metro-data.js`, 244 stations, 9 DMRC lines) is a separate data file bundled
with the offline pack — no new production dependency.

Shared CSS lives in `assets/app.css`, and the reusable Cloudflare integration in `assets/cloud-api.js`. The development-time `tools/generate-manifest.mjs` regenerates resource hashes. See [ARCHITECTURE.md](ARCHITECTURE.md) and [DEPENDENCIES.md](DEPENDENCIES.md).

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
- The Resume / CV Builder exports Latin-script text only; on first open it
  shows a clearly labelled fictional sample resume — replace it with your
  details (Start blank is one tap away). Saved profiles load instead.
- Delhi Metro data is bundled offline and may become outdated after network
  extensions or fare revisions; fares are estimates — confirm at
  delhimetrorail.com. DMRC lines only: Rapid Metro Gurugram and the Noida
  Aqua Line are not included. Live arrivals and disruptions are out of scope.
- Torch, camera resolution and install prompts depend on device/browser
  support.

## Development

Static site: `index.html`, `sw.js`, `manifest.webmanifest`, `assets/`.
Serve the folder over HTTPS or localhost to test the service worker.
Keep tool modules lazy-loaded, add new resources to the offline manifest,
and bump the central app version and service-worker cache together. Run `node tools/generate-manifest.mjs`, `npm test`, and `npm run test:browser` before deploying.

## Bug reports

Open an issue in this repository with your device, browser, tool name,
steps to reproduce, and the exact error message. Do not attach private
documents.

## Public releases

Only published GitHub Releases are listed here. Intermediate versions, including the architecture update, are documented in [CHANGELOG.md](CHANGELOG.md).

| Version | Highlights |
| --- | --- |
| [v1.2.5](https://github.com/BABACHURAN/chirags-toolbox/releases/tag/v1.25) | Stability fixes, Turnstile security and site-key hotfix |
| [v1.2.1](https://github.com/BABACHURAN/chirags-toolbox/releases/tag/v1.2.1) | Passport Photo Studio and Android file handling |
| [v1.1.0](https://github.com/BABACHURAN/chirags-toolbox/releases/tag/v1.1.0) | Major productivity update |
| [v1.0.1](https://github.com/BABACHURAN/chirags-toolbox/releases/tag/v1.0.1) | Offline stability |
| [v1.0.0](https://github.com/BABACHURAN/chirags-toolbox/releases/tag/v1.0.0) | Scanner stable |

## Online service security

Optional AI background removal uses Cloudflare Turnstile and mandatory server-side token verification. The public site key is frontend configuration; the private verification secret belongs only in the Worker environment. Rate limiting and upload validation provide additional safeguards, not guarantees against abuse. The owner tested missing-token rejection and legitimate requests before the v1.2.6 refactor; real-device verification of the refactored integration remains pending. Cloudflare retention is governed by its policies.
