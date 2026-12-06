<div align="center">

<img src="icon-512.png" width="96" alt="Chirag's Toolbox logo">

# Chirag's Toolbox

**33 tools. One lightweight workspace.**

PDFs · Scanning · Images · Spreadsheets · Study · Delhi Metro

[**Open Toolbox ↗**](https://babachuran.github.io/chirags-toolbox/) · [Releases](https://github.com/BABACHURAN/chirags-toolbox/releases) · [Report an issue](https://github.com/BABACHURAN/chirags-toolbox/issues)

![Source version](https://img.shields.io/badge/source-v1.3.4-2563eb?style=flat-square)
![Tools](https://img.shields.io/badge/tools-33-334155?style=flat-square)
![Offline pack](https://img.shields.io/badge/offline%20pack-5.95%20MiB-0d9488?style=flat-square)
![PWA](https://img.shields.io/badge/PWA-installable-334155?style=flat-square)
![Tests](https://github.com/BABACHURAN/chirags-toolbox/actions/workflows/toolbox-tests.yml/badge.svg)

A free, offline-first browser toolbox for students and everyday productivity. No account required.

</div>

---

## At a glance

| 33 tools | 35 offline resources | 512 automated tests passed | 0 new production dependencies |
| :---: | :---: | :---: | :---: |
| Local-first productivity | 5.95 MiB download | v1.3.4 CI | Vanilla HTML, CSS & JS |

Optional AI background removal uses an online service with explicit consent. Other local workflows are designed to work offline after the resource pack is downloaded.

## What's new · v1.3.4

- **Settings finished:** System theme, Compact layout, Reduced motion, a start-screen choice, and Quick Access you can add, reorder and reset.
- **Offline you can trust:** Verify and Repair for the offline pack, honest Offline Ready states, and an on-demand storage breakdown.
- **Backup & diagnostics:** settings backup/restore, on-demand diagnostics, Copy bug report, and Metro map labels that no longer overlap.

[Changelog](CHANGELOG.md) · [Implementation report](docs/reports/V1.3.4_REPORT.md)

## What's new · v1.3.3

- **Home & catalogue:** category cards, compact tool lists, search, filters and Quick Access editing.
- **Delhi Metro:** journey/network views, automatic fitting, collision-aware station labels, route diagram and fare statistics.
- **Scanner:** action-first layout, concise quality choices and conditional draft controls.
- **Interface:** clearer copy across all 33 tools, expandable help and eight organized Settings categories.
- **Reliability:** v1.3.2 offline stylesheet fix, versioned assets and SHA-256 verification.
- **Architecture:** central registry, shared components, versioned preferences and optional resource-pack foundations.

[Changelog](CHANGELOG.md) · [Implementation report](docs/reports/V1.3.3_REPORT.md) · [CI evidence](https://github.com/BABACHURAN/chirags-toolbox/actions/runs/47612694255)

Real-device acceptance remains pending.

## Explore the toolbox

| Workspace | Tools |
| --- | --- |
| **PDF & scanning** | Document Scanner · Photo to PDF · Merge · Split · Compress · PDF to Image · Page Numbers · Protect · Unlock · Watermark · Signature · Page Organizer · N-up |
| **Images** | Compress, Resize & Convert · Blur/Redact Screenshot · Remove Metadata · Passport Photo Studio · AI Background Remover |
| **Audit & Excel** | Excel to PDF · Excel/CSV Analyzer · Duplicate Row Finder · Missing Value Finder · Compare Two Sheets/Files · Tata Expiry Audit TAG_BAG Generator |
| **Study & utilities** | Scientific Calculator · Assignment Front Page · Unit Converter & Constants · Graph Plotter · Resume / CV Builder · Receipt Generator · QR Code · CSV Charts |
| **Travel** | Delhi Metro Route & Fare Planner |

## Get started

1. [Open Chirag's Toolbox](https://babachuran.github.io/chirags-toolbox/) in a modern browser.
2. Install it using **Install app** or **Add to Home screen**, if available.
3. Go to **Settings → Offline & Storage → Download offline pack** while online.
4. Confirm the pack is downloaded, then try reopening in airplane mode.

Download the new version's pack after an update. Optional cloud background removal requires internet. Browser storage may be evicted by the device or browser.

## Privacy & security

- Local tools process documents, images and passwords on the device.
- Optional AI background removal uploads only the selected photo after explicit consent and Cloudflare Turnstile verification. Cloudflare retention follows its policies.
- Preferences, favourites, optional profiles and opt-in scanner drafts remain in browser storage.
- Server-side token verification, upload validation and rate limits protect the optional cloud service; they are not guarantees against abuse.
- Camera permission is used only for scanning or photo capture. Data-clearing controls are available in Settings.

## Built for lightweight devices

Vanilla JavaScript, HTML, CSS, WebAssembly and a service worker. Heavy libraries and tools load on demand; memory-conscious processing targets low-RAM phones.

Historical user-reported results on a 4 GB Android device (earlier versions, not controlled v1.3.3 benchmarks):

| Operation | Result |
| --- | --- |
| 10-page PDF generation | 5 s |
| 58-page PDF generation | 21 s |
| 91-page PDF generation | 47 s |
| 91-page PDF compression | 45 MB → 4 MB in 25 s |
| 750+ page PDF compression | 190 MB → 43 MB in 8 min |

## Repository layout

```text
chirags-toolbox/
├── .github/             # CI workflows
├── assets/              # Tool modules, CSS, libraries, Metro data
├── docs/                # Architecture and developer documentation
│   └── reports/         # Historical release and audit reports
├── tests/               # Regression and browser tests
├── tools/               # Manifest and dataset build scripts
├── index.html           # App shell and registry
├── sw.js                # Service worker
├── manifest.webmanifest # PWA metadata
├── README.md
└── CHANGELOG.md
```

Runtime entry points, icons, package files and hosting metadata remain at root to preserve deployment and cache paths.

## Development

Serve the repository over localhost or HTTPS. Install development dependencies and run:

```sh
npm ci
npx playwright install chromium
node tools/generate-manifest.mjs
npm test
npm run test:browser
```

Keep new tools lazy-loaded and resource hashes synchronized with the service worker.

| Documentation | Purpose |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Runtime, caching and module design |
| [Adding new tools](docs/ADDING_NEW_TOOLS.md) | Registry, preferences, components and tests |
| [Dependencies](docs/DEPENDENCIES.md) | Bundled libraries and licenses |
| [Release history](CHANGELOG.md) | Version-by-version changes |
| [Reports archive](docs/reports/) | Implementation and remediation evidence |

## Known limitations

- PDF unlocking requires a known password when applicable; it does not brute-force passwords.
- PDF signatures are visual, not cryptographic. Excel-to-PDF preserves basic formatting, not every workbook feature.
- Resume PDF export is Latin-script only; fictional sample data is clearly labeled.
- Metro fares are estimates; bundled DMRC data may become outdated. Rapid Metro and Noida Aqua Line are excluded. No live arrivals or disruptions.
- Camera, torch and installation support depend on the device/browser.

<details>
<summary><strong>Reporting a bug</strong></summary>

Include the app version, device, browser, tool name, reproduction steps and exact error. Do not attach private documents.

[Open an issue](https://github.com/BABACHURAN/chirags-toolbox/issues)

</details>

---

<div align="center">

**Free · Lightweight · Offline-first**

Made with ❤️ Chirag (baba_churan)

[Launch Toolbox](https://babachuran.github.io/chirags-toolbox/) · [Public releases](https://github.com/BABACHURAN/chirags-toolbox/releases)

</div>
