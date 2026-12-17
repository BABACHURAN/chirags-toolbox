# Changelog

Development versions are listed separately from official GitHub releases. Intermediate versions are included in later releases; they need not be published independently. See [GitHub Releases](https://github.com/BABACHURAN/chirags-toolbox/releases) for published packages.

## 1.3.5 — Development update (branch feature/v1.3.5)
- Memory optimisation & large-file stability. Compression: sample-based Target estimation (≤5 sample pages, one full pass, max one justified retry, honest target-miss reporting) replaces the up-to-9 full-pass ladder; no `buf.slice()` on the pdf.js path; per-page cleanup + yields + pre-page cancel; batched rasterisation (>100 pages, >25 in Safe Mode) joined with qpdf `--empty --pages` — **fixed in this version: the join was broken for every job over 100 pages** (qpdf 12.2.0 rejects a bare filename list, "invalid range syntax"; every batch file now carries an explicit `1-z` range — found by the new 250-page stress test, verified live). Central Adaptive Memory Engine: shared `workloadLimits()` (Normal/Heavy/Unsafe bands from measured thresholds; a 4 GB 8-core phone is never called safe) + `preflightSheet()` (Safe Mode or Cancel) across Compress, PDF-to-Image, Merge, Split, Watermark, Page Numbers; `beginHeavy`/`endHeavy` in `finally` everywhere; Page Numbers gains progress + Cancel. Gallery import: windowed early snapshots, HEIC/HEIF detection by ftyp brand, per-file failure classification with a full expandable list and Retry Failed. Unified progress state (one authoritative stage/done/total/percent/elapsed/ETA; `done()` paints 100% + "Done" briefly). Settings lazy-loaded into `assets/settings.js` (cold payload 633,184 → 298,515 B, under the 550,000 B budget). Metro second placement pass (Kaushambi → Civil Lines now places all 11 labels, 0 overlaps). Privacy copy corrected (footer names the background-removal upload exception); future server architecture documented only (`docs/SERVER-ARCHITECTURE.md`, research only — do not build yet). CI/deployment reliability: workflow triggers now cover push `main` + feature/fix branches + PRs + tags + dispatch, payload and git-history gates, post-deployment verification, `docs/DEPLOYMENT.md` — the workflow file itself cannot be pushed by the GitHub integration (403) and must be applied by hand; no merge may be claimed from a snapshot commit.
- Benchmarks (`tools/benchmark.mjs`, baseline v1.3.4 vs final v1.3.5, 3 runs/metric, headless Chromium 360×800): cold startup 220.5 → 123 ms, load event 156.7 → 66.1 ms, JS before DCL 131.8 → 61.9 ms, long tasks 46 → 0 ms, initial payload 633,184 → 298,515 B, DOM nodes 825 → 327; JS heap measurement fixed with `--enable-precise-memory-info` (was a constant 10,000,000; now a real 2,588,827 B median). Compression matrix on the 50-page fixture (2 runs/mode): light/balanced/small/target all ~3.05 s, 1 pass each, 0 ms long tasks, outputs integrity-checked (pdf.js + pdfinfo; `qpdf --check` unavailable in this VM — no qpdf binary). Cancel latency 74 ms. Large runs: 250-page Balanced 8,435 ms (peak heap 72 MB), 505-page Target 10,727 ms (peak heap 79 MB, target honestly missed at the lowest rung). Offline pack 36 files / 6,277,509 B (5.99 MiB). Regression 460/460, Playwright 73/73 (533 total). Real-device acceptance still pending (POCO M5 50 → 505-page gate, live Turnstile, scanner torch, Resume export, Metro pinch-zoom, offline cold starts). No new tools, no new production dependencies, all 33 tools preserved. See docs/reports/V1.3.5_REPORT.md.

## 1.3.4 — Development update (branch feature/v1.3.4)
- Settings now deliver what their labels promised: System theme that follows the OS, Comfortable/Compact layout, Reduced motion; start screen, customisable Quick Access, show/hide recents and remembered last category; offline Verify and Repair, last-download time and storage breakdown; centralised tool defaults (default scan quality, PDF compression mode, image export format/quality) honoured by their tools, with per-tool reset; settings backup/restore as versioned JSON (validated import, preview + confirmation, 64 KB cap, prototype-pollution safe); on-demand diagnostics and a technical-only Copy bug report; About gains What's New, a GitHub repository link and a release-notes link; Help gains a troubleshooting section; the Wake Lock toggle carries a battery-use notice.
- Real preference migration: `migratePrefs()` is now a v0→v2 / v1→v2 migration (Quick Access seeded from favourites, corrupt stored values normalised, unknown keys left alone) instead of a version stamp. `PREFS_SCHEMA_VERSION` is 2.
- Metro map labels now use measured text bounds (canvas `measureText`, cached per font+text) instead of character-count estimates, with balanced two-line wrapping and leader lines for displaced labels; Full Network mode shows zoom-dependent labels instead of hiding route labels. No station, routing or fare changes.
- Fixed the v1.3.2 D1 browser-test flake at its root: the Metro picker blur timer could wipe freshly rendered suggestions on a fast retype; it now clears only if the input is still unfocused. Playwright 67/67, regression 445/445.
- First real performance benchmarks (`tools/benchmark.mjs`, baseline v1.3.3 vs final v1.3.4, identical files, repeated runs): cold startup 199 → ~200 ms (unchanged), warm startup 119 → ~130 ms, initial payload 458,958 → 633,184 B (+38%, entirely the +83 KB index.html from the new Settings code, counted twice in the payload), offline pack 6,144,038 → 6,241,035 B (35 files, 5.95 MiB, still under the 6 MiB target). No new tools, no new production dependencies, all 33 tools preserved. See docs/reports/V1.3.4_REPORT.md.

## 1.3.3 — Development update (branch feature/v1.3.3)
- Global UI cleanup across all 33 tools: lengthy intros, repeated privacy explanations and oversized descriptions cut to concise copy with progressive disclosure (`<details class="help">`); privacy disclosures, upload consent, destructive-action warnings and critical errors stay visible. Every tool row now carries a one-line blurb (≤55 chars) written for the row.
- Document Scanner redesigned: "Save scan draft" + "Resume unfinished scans on this device.", "Delete draft after export" shown only when draft saving is on, gallery hint "Select multiple photos to add pages.", quality Fast — 720p / Balanced — 1080p / Ultra — 4K. No functionality or default changes.
- Delhi Metro map fixed for real: route auto-fit with tighter vertical padding, collision-aware label placement, source/destination rings drawn under labels, label halos for legibility, route labels hidden in Full Network mode (every station stays tappable), Journey/Network switch at the top of the tool, timeline From/To inputs with swap, Stations/Changes/Fare stats row, linear route diagram, "Route details" section, "Fit Route" zoom reset. No station, routing or fare changes.
- Home (New UI): title + "33 offline tools" subtitle, Quick Access tiles with Edit (remove a favourite with a toast confirmation), Recent Tools with Clear, category cards with chevron + plain count. Tools catalogue: short filter chips (All, Excel, PDF, Image, Science, Study, Tuition, Calc, Travel), "All Tools (33)" heading. Settings (New): header card with version + offline-ready state, 8 icon rows incl. new Home & Navigation (Quick Access, recents) and renamed Tool Preferences / Help & Diagnostics.
- Future-proof architecture (no new features): central tool/category registry, shared components incl. new global toast, versioned preference schema (`PREFS_SCHEMA_VERSION` + `migratePrefs()`), resource packs (`RESOURCE_PACKS` + `resourcePackFiles()`, manifest generator enforces SHA-256 for pack files), cloud services kept separate in `assets/cloud-api.js`. See docs/ADDING_NEW_TOOLS.md and docs/ARCHITECTURE.md. No new tools in v1.3.3.
- Fixes found by the v1.3.3 visual audit: Metro viewBox NaN (bounds object passed where an array was expected), scanner auto-delete label not hiding (`.checkline` display:flex overrides the `hidden` attribute), file pickers showing raw MIME types (now friendly "JPG, PNG or WebP"). Regression 280/280, Playwright 37/37. Offline pack 35 files. See docs/reports/V1.3.3_REPORT.md.

## 1.3.2 — Development update (branch feature/v1.3.2, not merged/deployed)
- Hotfix from live phone testing of v1.3.1 (owner's screenshots): Delhi Metro dataset/source text moved from the top of the tool to the bottom (below Saved/Recent journeys); the network map now labels only the selected route's stations (other stations are plain dots) so central-Delhi labels no longer overlap; Document Scanner draft checkboxes are compact 20px boxes aligned to the first line of their text instead of floating mid-paragraph; Resume section overflow (•••) menu is no longer clipped by the section card on collapsed sections (the open section lifts its overflow clipping) and reports its expanded state.
- No behaviour, fare, routing, data or default changes. See docs/reports/V1.3.2_REPORT.md.

## 1.3.1 — Development update (branch feature/v1.3.1, not merged/deployed)
- New: Delhi Metro Route & Fare Planner (Travel & Transport). Offline Dijkstra routing with fastest / fewest-interchanges / shortest-distance options, station search with aliases and Hindi names, DMRC fare calculator (25 Aug 2025 slabs, Sunday/holiday fares, smart-card/NCMC discounts, Airport Express pair fares), schematic SVG network map with zoom/pan/tap, saved journeys and recents (local only, managed in Settings → Privacy & data). Dataset: 244 stations, 9 DMRC lines, verified 2026-12-06 from Delhi Open Transit Data static GTFS (patched with Phase-4 openings). DMRC lines only — Rapid Metro Gurugram and the Noida Aqua Line are excluded at the owner's request. Offline pack grows 33 → 35 files, 5,907,145 → 6,109,135 bytes.
- Redesigned AI Background Remover: Passport-style upload screen (no actions before a photo), tabbed editor (Background / Refine / Shadow / Export), tiled brush history (no full-resolution snapshot per stroke), original-pixel Restore, Turnstile/cloud flow unchanged (explicit consent, fresh token, no auto-retry).
- Rebuilt Resume / CV Builder: Edit / Templates / Preview / Profiles tabs, structured data model with versioned migration from v1.3.0 profiles and backups, 6 genuinely distinct PDF templates rendered by a redesigned jsPDF engine (real miniature previews, pdf.js preview that matches the export, searchable text), fictional sample prefilled on first open (clearly labelled, Start blank available), ATS checklist and offline writing help. Latin-script export only.
- Settings polish kept (7 categories); resume label overlap on narrow screens fixed by the redesign.
- Known limitations: metro offline data may become outdated; Airport Express smart-card discount unverified (QR fare shown); brush history budget is bounded on very large images; Resume export is Latin-script only. Real-device acceptance testing pending. See docs/reports/V1.3.1_REPORT.md.

## 1.3.0 — Development update (on main)
- New: standalone AI Background Remover with local mask editing (brush, feather, backgrounds, shadow, target-KB export). Reuses the shared Cloudflare/Turnstile integration; a photo uploads only after explicit confirmation and Turnstile verification.
- New: offline Resume / CV Builder (3 templates, PDF export, profiles saved only on this device). Latin-script text only.
- Settings grouped into seven categories; all existing settings, favourites, recents, drafts and profiles preserved.
- Fixed the QPDF fallback loader to use `assets/qpdf.js` (the deleted `lib-9.js` duplicate is no longer referenced).
- CI now verifies the offline manifest and runs regression + browser tests.
- Known limitations: all Settings categories start collapsed; brush Undo is silently ineffective on large images (history cap); Resume export supports Latin text only. Real-device acceptance testing pending.

## 1.2.6 — Development update (on main)
- All 30 tools now lazy-loaded through 15 modules.
- Extracted application CSS and shared Cloudflare API integration.
- Removed duplicate QPDF loader from offline pack.
- Added manifest/hash generator and architecture documentation.
- Preserved existing tool IDs and runtime library versions.
- Real-device acceptance testing pending.

## 1.2.5 — Published (release tag currently v1.25)
- Corrected Turnstile public site key (error 400020).
- Includes 1.2.2–1.2.4 improvements.

## 1.2.4 — Development update
- Integrated Cloudflare Turnstile for optional background removal.

## 1.2.3 — Development update
- Mobile layout, crop controls, processing locks and file selection reliability.

## 1.2.2 — Development update
- Stability remediation for PDF compression, Android imports, passport request races, offline lifecycle and export validation.

## 1.2.1 — Published
- Android file snapshots and reliability hotfix.
- Includes Passport Photo Studio from 1.2.0.

## 1.2.0 — Development update
- Passport Photo Studio: optional cloud background removal, crop and alignment, printable sheets and target-size exports.

## 1.1.2 — Development update
- Dependency updates, removal of ExcelJS, versioned assets and SHA-256 verified offline staging.

## 1.1.1 — Development update
- Cache reliability, CSP, accessibility, wake lock, optional scanner drafts and data controls.

## 1.1.0 — Published
- PDF watermark, visual signature, organizer and N-up; assignment covers, unit conversion and graph plotting; scanner improvements.

## 1.0.1 — Published
- Offline stability update.

## 1.0.0 — Published
- Initial scanner-stable toolbox.
