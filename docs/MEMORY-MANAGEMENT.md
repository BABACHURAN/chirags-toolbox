# Memory management — Chirag's Toolbox v1.3.5

How the app keeps large files from crashing the tab, what still runs on
the main thread, and what the numbers actually say. Written for the
v1.3.5 post-review verification round (6 Dec 2026). Numbers are from
`benchmarks/v135-phase8b.json` (headless Chromium 360×800, VM with
4 CPUs / 8 GB RAM) unless stated otherwise. Desktop numbers are **not**
proof of Android stability — the POCO M5 gate is still pending.

## The model in one paragraph

Everything is on-device. A job's memory lives in three places: the
main-thread JS heap (pdf.js parse, pdf-lib documents, JPEG bytes),
canvases (one decoded page at a time), and the qpdf WASM worker (a
disposable Worker whose whole heap is released when it is terminated).
The v1.3.5 engine never holds a whole rasterized document in one
pdf-lib object: jobs over 100 pages (25 in Safe Mode) are rendered in
batches, each batch is saved on its own, and the parts are joined by
qpdf. The input buffer is handed to pdf.js without copying
(`rasterizePdf` — no `buf.slice()`).

## QPDF batch-join memory overhead (Task 6)

`qpdfConcat(parts)` → `qpdfRunMulti` → `qpdfRunMultiInWorker`
(`index.html`, `qpdfConcat` / `qpdfRunMultiInWorker`).

- Batch part buffers are **transferred** to the worker (their buffers are
  detached in the main thread — zero-copy, nothing else references them).
- Inside the worker each part is written into the Emscripten FS
  (`q.FS.writeFile` — a copy into WASM memory), qpdf runs
  `qpdf --empty --pages p0.pdf 1-z p1.pdf 1-z … -- /out.pdf`, the output
  is read back out of the FS and transferred back to the main thread.
- Worker peak is roughly **2 × sum(parts) + output + qpdf's working
  set**. Measured finalization (concat stage) for 505-page jobs:
  50 MB fixture 1.1 s, 100 MB 2.1 s, 186 MB 4.0 s (9.2 s on the first
  8b run — varies with memory/GC state, so report the range, not one
  number), 500 MB balanced 3.2 s, 500 MB target 0.5 s. Concat time
  scales with part size more than with total bytes (11 × ~21 MB parts
  took longer than 11 × ~16 MB parts).
- The worker is terminated after every job, so its heap is released.
  The 90 s worker timeout is a real limit: a join slower than 90 s
  fails over to the in-page engine (below), which has no timeout but
  blocks the main thread.
- Fallback `qpdfRunMainMulti` runs the same FS model in the **main
  thread's** long-lived qpdf instance: the join blocks the UI for its
  whole duration and the instance's heap persists until the page is
  reloaded. It only runs if the worker itself fails to start.

## Remaining main-thread blocking (measured or labelled)

| Path | Where it blocks | Measured evidence |
|---|---|---|
| **Light mode** (lossless tidy-up) | Entirely main-thread: `PDFDocument.load(buf)` parses the whole file into JS objects, `save()` serializes synchronously. No yield, no worker, no batching. | 500 MB light: JS heap peak **2,069 MB** (~3.8× input), total Chromium RSS peak **3,212 MB**, **25 long tasks totalling 2,729 ms (max 1,084 ms)**, 10.6 s total. This is the single biggest remaining OOM risk on a 4 GB phone. Preflight does warn first ("Very large file — this may run out of memory", continue-anyway). |
| **Rasterizing render** (balanced/small/target) | pdf.js renders each page on the main thread; `canvas.toBlob` JPEG-encodes each page on the main thread. `await uiYield()` between pages keeps chunks short. | 50-page matrix: **0 long tasks** on an uncontended VM (all 20 reps). Large runs: 52–867 ms total long tasks (1–9 tasks). Under load the same 50-page job showed 273–788 ms (smoke run, contended VM) — long tasks appear when the device is busy, which is the normal low-end Android case. |
| **Per-batch `save()`** | Synchronous pdf-lib serialization per batch, main thread. | 8–120 ms per batch; totals 95–632 ms per job. Not a significant blocker. |
| **Per-page JPEG encoding** | Inside `renderPageToJpeg` (`canvas.toBlob`); time is inside `renderMs`, **not split out — unmeasured** as a separate stage. | — |
| **pdf.js parsing** | The pdf.js *worker* parses; rendering is main-thread (see above). | Init (parse + preflight) 90–1,150 ms across the large runs. |
| **Download** | `download()` creates a Blob URL and clicks an anchor; the 538 MB light output took 7.6 s to land on disk. The blob URL is revoked 4 s after the click (`index.html:149`) — the download completed in the VM, but on a slow device a very large download could lose the blob mid-read. **Unmeasured on real hardware; flagged, not fixed in this round.** | 500 MB light download 7.6 s (first 8b run 3.3 s). |

## Measured memory envelope (phase 8b, total Chromium process RSS)

| Workload | Input | JS heap peak | Total RSS peak |
|---|---|---|---|
| 50-page matrix, balanced (median) | 2.1 MB | ~17–31 MB | 611 MB cold / ~960 MB warm |
| 150 pp, 50 MB, balanced | 52.9 MB | 148 MB | 1,385 MB |
| 300 pp, 100 MB, balanced | 105.7 MB | 283 MB | 1,847 MB |
| 505 pp, 186 MB, balanced | 178.0 MB | 433 MB | 2,650 MB |
| 505 pp, 186 MB, target 20 MB | 178.0 MB | 351 MB | 1,101 MB |
| 505 pp, 500 MB, light | 538.0 MB | 2,069 MB | 3,212 MB |
| 505 pp, 500 MB, balanced | 538.0 MB | 1,037 MB | 3,031 MB |
| 505 pp, 500 MB, small | 538.0 MB | 1,037 MB | 2,232 MB |
| 505 pp, 500 MB, target 20 MB | 538.0 MB | 1,037 MB | 1,856 MB |

Notes: RSS is the sum of every `chrome-headless-shell` process (browser +
renderers + workers), sampled before / peak during / after each job. Warm
reps run hotter than cold ones (matrix balanced: 611 MB cold vs ~960 MB
warm) — the browser does not return all memory between jobs. RSS after a
job stays elevated (e.g. 500 MB light: 850 → 3,212 peak → 2,757 after);
that is Chromium heap retention, not proven leakage. Worker / WASM /
canvas-decoded allocations are **unavailable** as separate numbers in
this harness (CDP `Performance.getMetrics` returned nulls in headless
shell); they are inside the RSS total, not zero.

## What the preflight bands do

Bands are driven mostly by input size (a 250-page 2 MB file shows no
sheet; a 52 MB / 150-page file shows none either; 105 MB shows "Large
file — this may take a while"; 538 MB shows "Very large file — this may
run out of memory" with a continue-anyway path). Every 500 MB run in
phase 8b showed the red band and completed only after the harness
clicked continue-anyway — the protection layer warns, it does not
block. Safe Mode (25-page batches) was not exercised by the benchmark
runs; it is covered by the Task 3 verification script
(`tools/verify-preflight.mjs`).

## Known gaps (not fixed in v1.3.5)

- Light mode has no worker, no batching, no yield — the largest
  remaining crash risk, mitigated only by the preflight warning.
- Cancel during finalization (save/concat) is unsupported by design:
  cancel is checked before `save()`/`concat()`, not during them.
- `qpdf --check` on outputs: see the verification report
  (`docs/reports/V1.3.5_REPORT.md`, post-review section) — run per
  output, not assumed.
- The 4 s blob-URL revoke in `download()` (see table above).
- No per-stage RSS attribution: the RSS sampler records the peak over
  the whole job, so a peak cannot be attributed to render vs concat
  vs save — only stage *times* are per-stage.
