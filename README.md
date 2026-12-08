<div align="center">

<img src="icon-512.png" width="96" alt="Chirag's Toolbox logo">

# Chirag's Toolbox

**33 tools. One lightweight workspace.**

PDFs · Scanning · Images · Spreadsheets · Study · Delhi Metro

[**Open Toolbox ↗**](https://babachuran.github.io/chirags-toolbox/) · [Releases](https://github.com/BABACHURAN/chirags-toolbox/releases) · [Report an issue](https://github.com/BABACHURAN/chirags-toolbox/issues)

![Source version](https://img.shields.io/badge/source-v1.3.5-2563eb?style=flat-square)
![Tools](https://img.shields.io/badge/tools-33-334155?style=flat-square)
![Offline pack](https://img.shields.io/badge/offline%20pack-5.99%20MiB-0d9488?style=flat-square)
![PWA](https://img.shields.io/badge/PWA-installable-334155?style=flat-square)
![Tests](https://github.com/BABACHURAN/chirags-toolbox/actions/workflows/toolbox-tests.yml/badge.svg)

A free, offline-first browser toolbox for students and everyday productivity. No account required.

</div>

---

## At a glance

| 33 tools | 36 offline resources | 533 local automated tests passed | 0 new production dependencies |
| :---: | :---: | :---: | :---: |
| Local-first productivity | 5.99 MiB download | v1.3.5 local test run | Vanilla HTML, CSS & JS |

Optional AI background removal uses an online service with explicit consent. Other local workflows are designed to work offline after the resource pack is downloaded.

## What's new · v1.3.5

- **Large files are stable:** compression estimates the target size from a few sample pages instead of re-rendering the whole file again and again; big jobs are split into batches and joined without holding every page in memory. A 505-page Target run finishes in ~11 s; a 250-page Balanced run in ~8 s.
- **Warned before heavy work:** the app shows what a big job will cost and offers Safe Mode (same quality, steadier pace) or Cancel — and Cancel answers in ~74 ms.
- **Gallery import that doesn't give up:** photos are read soon after you pick them, files the browser can't open are named (HEIC, corrupt, not an image) and listed in full, and Retry Failed re-attempts just the failed ones.
- **Faster start:** Settings loads only when you open it — cold startup 220 → 123 ms, first download 633 → 299 KB (under the 550 KB budget).
- **Metro map:** every station on the Kaushambi → Civil Lines route now shows its label.
- **Honest privacy copy:** the footer now names the one upload — the photo you choose for background removal, sent only when you tap Remove background after a bot check.

[Changelog](CHANGELOG.md) · [Implementation report](docs/reports/V1.3.5_REPORT.md)

## What's new · v1.3.4

- **Settings finished:** System theme, Compact layout, Reduced motion, a start-screen choice, and Quick Access you can add, reorder and reset.
- **Offline you can trust:** Verify and Repair for the offline pack, honest Offline Ready states, and an on-demand storage breakdown.
- **Backup & diagnostics:** settings backup/restore, on-demand diagnostics, Copy bug report, and improved collision-aware Metro map labels.

[Changelog](CHANGELOG.md) · [Implementation report](docs/reports/V1.3.4_REPORT.md)

Selected Android workloads have been tested; full real-device acceptance remains pending.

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

### v1.3.4 · Real-device benchmarks

Device: POCO M5, 4 GB RAM. Informal user-reported timings and screenshot estimates; not controlled measurements or guaranteed performance.

| Operation | Workload | Time | Output |
| --- | --- | ---: | ---: |
| PDF generation | Mixed-resolution photos | 2 s | — |
| PDF generation | 50 photos, 1080p | 20 s | 21 MB |
| PDF compression | 50 pages, 21 MB input | 10 s | 1.46 MB |
| PDF generation | 101 pages, 1080p | ~66 s | 34 MB |
| PDF compression | 101 pages, 34 MB input | ~10 s | 6 MB |
| PDF to JPG | 101 pages, 300 DPI, 100% quality | 8 s | 71 MB |
| Passport sheet | 300 copies of one photo | 2 s | 65 KB |
| PDF merge | Five PDFs, 505 expected pages | ~1 s | 186 MB |

The 50-page compression reduced file size by approximately **93%**, with no reported UI freezing. Merge output opened successfully; timing was informal and may exclude final saving.

**Stress-test limitations:** Compressing the 186 MB, approximately 505-page merged PDF to a 20 MB target caused intermittent freezes and crashes. One large gallery import also skipped 12 of 52 selected photos. These workloads require further investigation; use smaller batches where practical.

### Reproducible desktop benchmarks

Headless Chromium, identical fixtures, median timings reported by the v1.3.4 implementation report.

| Metric | v1.3.3 | v1.3.4 |
| --- | ---: | ---: |
| Cold startup | 199 ms | 200 ms |
| Warm startup | 119 ms | 134 ms |
| Scanner PDF generation | 481 ms | 486 ms |
| Light PDF compression | 82 ms | 78 ms |
| Metro route results | 71 ms | 61 ms |
| Initial network payload | 458,958 B | 633,184 B |
| Offline pack | 5.86 MiB | 5.95 MiB |

The expanded Settings increased initial payload by 38%. Processing timings remain broadly comparable within benchmark variability. Final PR-based CI was blocked by a GitHub mergeability issue; 445 regression and 67 browser tests passed locally, and deployment was reported verified.

[Benchmark data](benchmarks/) · [Benchmark harness](tools/benchmark.mjs) · [Detailed report](docs/reports/V1.3.4_REPORT.md)

## Repository layout

```text
chirags-toolbox/
├── .github/             # CI workflows
├── assets/              # Tool modules, CSS, libraries, Metro data
├── benchmarks/          # Benchmark results and fixture metadata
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
