# Changelog

Development versions are listed separately from official GitHub releases. Intermediate versions are included in later releases; they need not be published independently. See [GitHub Releases](https://github.com/BABACHURAN/chirags-toolbox/releases) for published packages.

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
