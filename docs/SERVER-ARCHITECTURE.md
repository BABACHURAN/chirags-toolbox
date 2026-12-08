# Chirag's Toolbox — Future Hybrid Server Architecture (RESEARCH ONLY)

**Status: research document, v1.3.5 Phase 7. No backend exists. No backend is
being built. No paid infrastructure. No new cloud dependency. Nothing in this
document is a decision — it records the options, costs and risks so a decision
can be made later, if ever, with Chirag's explicit approval.**

## 0. Where things stand today

- The toolbox is local-first: every tool except background removal runs
  entirely in the browser. No accounts, no uploads, no analytics.
- The one exception is **background removal** (Passport Photo Studio and the
  standalone AI Background Remover): on an explicit tap, the chosen photo is
  uploaded to Chirag's own Cloudflare Worker
  (`https://chirags-toolbox-api.city16448.workers.dev/remove-background`,
  raw image ≤ 5 MB, transparent PNG back, gated by a Cloudflare Turnstile
  bot check). The footer copy now says this (fixed in Phase 7 — it previously
  claimed files are "never uploaded", which was false).
- **The live Worker is a black box: its source and its retention behaviour
  are UNVERIFIED.** The Worker source is not in the repo. Nobody on this
  project has confirmed what it logs, what it stores, or how long it keeps
  anything. Before any server work, Chirag must supply the Worker source or
  confirm what it logs/stores. The current upload is a single photo, on
  explicit tap, after a bot check — that scope must not grow silently.
- The client transport cannot carry large jobs today: 5 MB cap, 60 s client
  timeout, whole-buffer upload. LibreOffice conversion of a large document
  and multi-page OCR exceed 60 s for exactly the large jobs a server would
  be for. A real design needs async jobs (POST → job id → poll → download)
  plus result storage — which *creates* the retention problem.

## 1. What a server would be for (and what it would NOT be for)

Candidate jobs only — things the browser cannot do at all:
- Word / PowerPoint → PDF (Stage 5, paused — resume only on Chirag's say-so).
- OCR (scanned pages → searchable text).
- Large-file work that exceeds the phone's memory budget.

Never for: anything the browser already does, user accounts, sync, analytics,
file storage, or any job the user did not explicitly send. Local-first stays
the default; server is opt-in per job, with consent shown before upload.

## 2. Free-host comparison (researched Dec 2026; re-verify on the vendor page before any decision — free tiers change without notice)

| Host | Free allowance (Dec 2026) | Can it run LibreOffice / OCR? | Catch |
|---|---|---|---|
| **Oracle Cloud Always Free (ARM VM)** | 2 OCPU + 12 GB RAM total (Ampere A1; halved from 4/24 in June 2026 with no announcement); 2× AMD micro VMs; 200 GB block storage; 10 TB egress/mo | **Yes — the only free option that can actually run LibreOffice + Tesseract concurrently.** 2 OCPU ≈ 1–2 concurrent jobs; needs a queue. | **Idle reclamation is the headline risk:** Oracle may reclaim an Always Free instance idle for 7 days (p95 CPU < 20% *and* network < 20% *and*, ARM only, memory < 20%). A lightly-used toolbox server *is* an idle server by that definition — expect to rebuild it. Card required at signup; home region locked forever; ARM capacity is often unavailable when provisioning. Do not build anything on it you cannot rebuild from scripts in < 1 hour. |
| Google Cloud free tier | Cloud Run: 2M req/mo, 180,000 vCPU-s, 360,000 GiB-s/mo; Compute Engine: 1× e2-micro (2 vCPU shared, 1 GB RAM); Cloud Storage 5 GB-mo; $300 credit 90 days (separate) | Cloud Run can run small jobs if they fit in ~1 GB; 1 GB is marginal for LibreOffice on a large document (~2 GB practical) and fatal for multi-page OCR spikes (1.5–2 GB). | The e2-micro VM is free but its public IPv4 costs ~$3.65/mo — the "free" VM bills. Trial ending deletes everything after a 30-day grace period unless upgraded. |
| Cloudflare Workers (current host) | 100,000 req/day; 10 ms CPU per request; 128 MB memory/isolate | **No.** 10 ms CPU and 128 MB rule out LibreOffice, Tesseract and Ghostscript outright. Paid ($5/mo) lifts CPU to 30 s / 5 min max, still 128 MB — still too small. | The current Worker can only proxy to an external AI API. Using it as a front door in front of a VM is viable, but then you are paying (in complexity) for two hosts. |
| Render free tier | 750 instance hours/mo; 512 MB RAM, 0.1 CPU; 5 GB bandwidth | **No.** 512 MB / 0.1 CPU cannot run LibreOffice or Tesseract. | Spins down after 15 min idle (~1 min cold start). Render's own docs: "Do not use them for production applications." Free Postgres expires after 30 days. |
| Hugging Face Spaces | CPU Basic free (2 vCPU, 16 GB RAM) — but since a 2026 change, a free account can only create static Spaces and up to 2 Gradio Spaces on ZeroGPU; Docker/CPU Spaces need PRO $9/mo | Hardware is the best free fit on paper (16 GB), but the usable Docker/CPU path is $9/mo, not free. | Public-by-default culture; private document processing on a public demo platform is a category error. |
| Fly.io | Conflicting sources, UNVERIFIED (free plan discontinued Oct 2024 per some sources; $5/mo usage for a personal org per others) | A 256 MB Machine cannot run LibreOffice; a usable 1–2 GB Machine is ~$7–13/mo — paid. | The free story changed twice in two years. No spending cap by default. |
| GitHub Student Developer Pack | Azure for Students $100 credit, 12 months, no card; Heroku $13/mo for 24 months; DigitalOcean credit ended 31 July 2026 | Credits are funding, not hosting. | **Expiry cliff:** every line expires (Azure 12 mo, Heroku 24 mo) and then bills or disables. A service built on Heroku credit needs a migration plan for month 25. |

**In one line:** of the free hosts, only Oracle's ARM VM can actually run the
jobs, and it can be reclaimed for being idle; Cloud Run can run small jobs if
they fit in ~1 GB; Workers/Pages/Render-free cannot run them at all; the
Student Pack is funding, not hosting.

## 3. Desktop companion (user's own PC) — the only $0, zero-upload option

A small local service on Chirag's Asus Vivobook (i3, 8 GB) runs
LibreOffice/Tesseract locally; the PWA talks to `http://localhost:<port>`
when the companion is running. LibreOffice runs fine on that hardware
(documented minimum 512 MB, ~2 GB practical for large spreadsheets).

- **Best privacy posture of all options:** documents never leave the user's
  own machines; retention is a local temp folder the user can see and delete.
  No third party, no account, no card.
- **Limits:** breaks when the laptop is off, asleep, or off-LAN — the phone
  cannot use it on the go, which is when Chirag most uses the toolbox
  (POCO M5). Distribution (Windows installer/updater), localhost trust
  (PWA + `localhost` is allowed; a LAN IP is not without TLS), firewall
  prompts, a second codebase to maintain, and phone→laptop discovery/pairing
  (a naive LAN-exposed port is a security hole on public Wi-Fi).
- Highest maintenance burden for a one-person project; Windows-only in
  practice. Still the only option with zero marginal cost *and* zero upload.
  Worth prototyping as a companion *alongside* — not instead of — the local
  tools, if the laptop use-case (large audit PDFs at home) is the real one.

## 4. Costs

- **$0 options that can run the jobs:** Oracle ARM VM only (with the
  reclamation risk above); desktop companion only (with the laptop-on
  requirement). Everything else that can run the jobs costs money
  (Cloudflare Workers paid $5/mo still cannot; HF PRO $9/mo; Fly.io ~$7–13/mo
  for a usable Machine; GCP beyond the free tier).
- **Hidden costs:** a card on file for Oracle/GCP (expiry cliffs, accidental
  billing); time — patching, abuse monitoring, expiry management — for any
  VM; rebuild-from-scripts is mandatory on Oracle.
- **Student credits (GitHub Student Pack):** Azure $100 / 12 months, Heroku
  $13/mo / 24 months. These fund a runway; they do not remove the expiry
  cliff or the need for a migration plan.

## 5. Limits that bind a document server

- **Job model:** async jobs are required (POST → job id → poll → download).
  Synchronous request/response inside a 60 s client timeout cannot serve
  large jobs. Result storage is then mandatory — and storage *is* the
  retention problem.
- **Resource budget (rough, needs measurement, not a guess):** LibreOffice
  conversion ~0.5–2 GB RAM, 1 vCPU, 5–60 s; OCR ~1–2 GB RAM, 1 vCPU,
  seconds/page; PDF rasterize ~100–300 MB RAM per page at 300 DPI. About
  1 CPU-heavy job per vCore — a 2 OCPU box runs 1–2 jobs at once and needs
  a queue.
- **Transport:** upload time dominates (Indian mobile upload is the
  bottleneck, not server CPU): a 50 MB file at 5 Mbps up takes ~80 s before
  processing even starts. The UI needs real progress + a cancellable job,
  not a spinner. Server cold starts add ~1 min (Render) / 4–8 s (LibreOffice
  fresh profile) / 48 h sleep wake (HF).
- **Status display:** there is currently no health/status endpoint and no UI
  showing whether the cloud step is up. A server whose free tier sleeps
  needs a status indicator, or users tap, wait 60 s, and conclude the tool
  is broken.

## 6. Licensing

- LibreOffice (MPL-2.0), Tesseract (Apache-2.0), QPDF (Apache-2.0) —
  unproblematic for this use.
- **Ghostscript (AGPL):** AGPL applies to server use if the service is
  offered over a network. Get this checked in a licensing review before any
  Ghostscript use on a server — it is the one licence here with network-use
  consequences.
- Fonts: Carlito / Liberation are metric-compatible substitutes — do not ship
  Calibri/Arial without a licence.
- Repo licence itself is still undecided (LICENSE section is a TODO — Chirag
  to pick).

## 7. Security

- **Sandboxing:** one container per job, resource caps (CPU/RAM/time),
  no network egress from the worker except the job result, temp files on
  tmpfs, deletion cron. On Oracle you own all of this — patching, TLS,
  secrets, abuse handling. On Cloud Run, gVisor gives per-request isolation.
- **Abuse:** Turnstile (already used for background removal) + per-user rate
  limiting + file-type/size validation + a status/health UI. A free server
  with no rate limiting is a free compute farm for strangers.
- **Secrets:** Turnstile secret and any API keys live server-side only,
  never in the frontend, never in the repo. (The Turnstile secret was never
  requested or embedded — that rule stands.)
- **No result storage by default:** results stream back to the client and
  are deleted immediately after delivery (or after a short, stated TTL if
  async polling requires storage — see §8).

## 8. Consent and retention (the rules any server must satisfy)

- **Consent:** per job, before upload, the UI states exactly what is sent,
  where it goes, and how long it is kept. No silent uploads, no background
  uploads, no "upload to improve the service".
- **Retention:** files are deleted immediately after the result is delivered.
  If async polling requires storage, the TTL is short (minutes, not days),
  stated in the UI, and enforced by a deletion job — not by convention.
  Nothing is kept for training, debugging, or analytics.
- **What the app stores today (local only, unchanged):** favourites, recent
  tool names, preferences, saved profiles, scanner drafts (opt-in),
  saved Metro journeys — all on-device, all deletable from Settings
  (Privacy & data → Clear all app data).
- **Unresolved:** the live background-removal Worker's retention is
  UNVERIFIED (see §0). That must be resolved before any new server upload
  is added.

## 9. What would have to be built (rough scope: large, multi-week + ongoing ops)

Async job API + queue + result storage + deletion scheduler; sandboxed worker
(container per job, resource caps); streaming transport replacing the current
whole-buffer upload; Turnstile + per-user rate limiting; status/health UI;
consent UI per job; CSP + manifest + docs; hosting setup with
rebuild-from-scripts (mandatory on Oracle); retention audit. The desktop
companion is also large (installer, localhost service, discovery/pairing,
updater) but with no hosting ops afterwards.

## 10. Recommendation (audit #1's, adopted here)

**Do not build yet.** The decision that matters first is not which host —
it is whether a server is wanted at all, given the $0 constraint, the ops
burden, and the privacy posture. The research + measurement steps are small
(copy fix: done in Phase 7; local-ceiling measurement: an afternoon on the
POCO M5); the build is not. Revisit only if a concrete job (Word/PowerPoint
to PDF, OCR) is requested and the local ceiling is measured first.

## Sources

- Audit #1 (`~/workspace/reviews/v134/AUDIT-TECHNICAL.md`, Issue 7, §7) —
  free-host comparison table, resource budgets, licensing notes. Free-tier
  figures as reported in Dec 2026 secondary sources (official docs where
  linked); all subject to silent change — Oracle halved its ARM allowance in
  June 2026 with no announcement.
- Current app behaviour: `assets/cloud-api.js`, `assets/tool-passport.js`,
  `assets/tool-background-remover.js` (Turnstile gating, 5 MB / 60 s limits).
