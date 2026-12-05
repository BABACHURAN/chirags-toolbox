# Dependency Inventory — Chirag's Toolbox v1.1.1

All libraries are bundled locally (no runtime CDN) and lazy-loaded where practical.
Versions below are taken from the bundled files themselves; where a bundle embeds
no version string, that is stated rather than guessed.

| File | Library | Version / build | License | Purpose |
|---|---|---|---|---|
| assets/lib-1.js | ExcelJS | build 19-10-2023 (no semver embedded) | MIT | Writes .xlsx exports |
| assets/lib-2.js | SheetJS (xlsx.js) | 0.18.5 | Apache-2.0 | Reads xlsx/xls/csv |
| assets/lib-3.js | pdf-lib | not embedded in bundle | MIT | PDF create/merge/split/edit |
| assets/lib-4.js | jsPDF | 2.5.1 (2022-01-28) | MIT | Simple PDF generation |
| assets/lib-5.js | jsPDF-AutoTable | 3.8.2 | MIT | Tables in jsPDF documents |
| assets/lib-6.js | Mozilla pdf.js | 3.11.174 | Apache-2.0 | PDF rendering/previews |
| assets/lib-7.js | Mozilla pdf.js worker | 3.11.174 | Apache-2.0 | Required pdf.js worker (not a duplicate) |
| assets/lib-8.js | qrcode-generator (Kazuhiko Arase) | no version in source | MIT | QR code generation |
| assets/lib-9.js / assets/qpdf.js | QPDF (Emscripten loader) | QPDF 12.2.0 | Apache-2.0 | PDF encrypt/decrypt worker loader |
| assets/qpdf.wasm | QPDF WebAssembly | 12.2.0, 1,334,286 bytes | Apache-2.0 | PDF encryption engine |

## Why several PDF libraries?

They are complementary, not duplicates: pdf-lib builds and edits PDFs,
pdf.js renders pages for previews/thumbnails, QPDF encrypts/decrypts,
and jsPDF generates simple documents/tables.

## Notes

- Older release lines (jsPDF 2.5.1, pdf.js 3.11.174, SheetJS 0.18.5) are
  documented here and were not blindly upgraded in v1.1.1; upgrades require
  compatibility testing of PDF/spreadsheet flows.
- Uploaded documents are parsed as data only. Macros and embedded document
  scripts are never executed.
- CSV exports neutralise spreadsheet formula injection.
