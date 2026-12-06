# Adding New Tools — Chirag's Toolbox (v1.3.3)

Credit: Made with ❤️ Chirag (baba_churan)

How to extend the toolbox without rewriting the shell. Vanilla HTML/CSS/JS,
no framework, no production dependencies, no bundler. The rules below are
the v1.3.3 architecture: a central registry, shared components, versioned
preferences, resource packs, and a manifest that must stay in sync.

## 1. Register a new tool

Everything a tool needs to appear is driven by the registry in `index.html`.
Do not hardcode tool names, counts or category layouts anywhere else —
Home, Tools, search, favourites, recents, the offline pack check and the
tests all read the registry.

1. **Add the category first if needed** (see §2), or reuse an existing
   `cat` id from `CATS` (index.html, near the top of the inline script).
2. **Add one entry to `TOOLS`** (same place):
   ```js
   {id:"word-pdf", cat:"pdf", icon:"doc",
    name:"Word to PDF",
    blurb:"Convert .docx files to PDF, on-device.",
    desc:"Convert Word documents to PDF without uploading them. …",
    kw:"word docx convert document"},
   ```
   - `id`: lowercase slug, unique. Used in URLs of state, favourites,
     recents and `TOOL_MODULES`.
   - `cat`: must match a `CATS[].id`.
   - `icon`: a key from the `icon()` set in the core script.
   - `blurb`: one short line (≤55 chars) shown on tool rows everywhere.
     Write it for the row; never truncate `desc` to make one.
   - `desc`: the full sentence shown at the top of the tool's own page.
   - `kw`: search keywords, space-separated, lowercase.
   - Optional `short`: the compact header title shown while the tool is
     open (e.g. `short:"Resume"` for "Resume / CV Builder").
3. **Add the module to `TOOL_MODULES`** (index.html, near `RENDER`):
   ```js
   "word-pdf":"assets/tool-word-pdf.js"
   ```
   Several tools may share one module (e.g. all spreadsheet tools share
   `assets/tool-spreadsheet.js`). If the module needs another file first
   (a dataset, the cloud module), add it to `TOOL_DEPS`:
   ```js
   "word-pdf":["assets/word-engine.js"]
   ```
4. **Write the module** as `assets/tool-word-pdf.js`. It must only define
   `RENDER["word-pdf"]=function(root){ … }` and use `onToolCleanup(fn)`
   for anything that needs releasing (workers, listeners, timers) when
   the user leaves the tool. It must not touch the shell, the nav, or
   other tools' state. Load heavy engines inside an action, not on open.
5. **Add its path to `OFFLINE_TOOLS`** (index.html, offline-pack section)
   so the tool works offline, then run the manifest generator (§6).
6. **Add tests** (§7). Do not ship a tool with no regression + browser
   coverage.

## 2. Create a category

1. Add one entry to `CATS` (index.html):
   ```js
   {id:"writing", name:"Writing Tools", short:"Writing",
    sub:"Grammar, spelling and drafting help"},
   ```
   - `id`: slug; `name`: shown on cards and headings; `short`: the
     filter-chip label on the Tools screen; `sub`: a longer description
     (currently unused on cards — kept for future use).
2. Add an icon mapping in `CAT_ICONS` (same file):
   ```js
   writing:"pen"
   ```
3. Category counts, cards, tool lists, chips and search scoping are all
   generated from `CATS` + `TOOLS` — no other file needs the new
   category. Verify: Home shows the card with the right count, Tools
   shows the chip, and search finds the category's tools.

## 3. Reuse shared UI components

New tools inherit the design system, themes, compact mode and
accessibility standards by using these — do not rebuild them per tool.
All live in the core inline script in `index.html` unless noted.

| Need | Use | Notes |
|---|---|---|
| File upload | `pickPanelHTML(accept, label)` + `wirePick(root, onFile)` | Single-file picker panel; the accept string is shown as a friendly label ("JPG, PNG or WebP"), never raw MIME types. For multi-file, follow the scanner's snapshotting pattern (copy `FileList` to an array before resetting the input — Android revokes access otherwise). |
| Forms & inputs | `.f` labels, `.seg` segmented controls, `.btn` / `.btn.primary` / `.btn.danger`, `.panel`, global input/select styles in `assets/app.css` | Labels stay visible; placeholders are hints, not labels. |
| Progress indicators | `<progress>` + `WakeLock.acquire()/release()` + a status line | Long jobs keep the screen awake and report progress with a safe Cancel. See the offline-pack download and PDF compression for the pattern. |
| Dialogs & bottom sheets | `openSheet(title, bodyHTML, actionsHTML)`, `confirmSheet(title, text, btnLabel, onYes)` | Every destructive action goes through `confirmSheet` first and reports what was cleared. |
| Toast notifications | `showToast(msg)` | One transient banner for shell-level confirmations only (e.g. "Removed X from Quick Access"). Tool work reports in its own inline `.status` line via `statusBox(el, kind, msg)`; errors and privacy notices never use the toast. |
| File previews | pdf.js render helpers (`libPdfLib`, pdf.js viewer) | Previews are real renders of the engine that will export — never a placeholder. |
| Export controls | `download(blob, name)`, `shareOrDownload(blob, name)` | Smart dated output names; share sheet where supported, download otherwise. |
| Advanced options | `<details class="help"><summary>…</summary>…</details>` | Progressive disclosure: concise copy on screen, details in an expandable. Never hide privacy disclosures, upload consent, destructive-action warnings or critical errors inside one. |
| Settings controls | `.seg` with `data-*-set` buttons + `aria-pressed` | See §4 for registering a new preference behind one. |

Styling rules: light + dark themes via CSS variables (`--surface`,
`--ink`, `--line`, …); never hardcode white/black for neutral UI. No new
production dependencies; no external fonts, CDNs or animation libraries.

## 4. Register tool preferences

Preferences are `ptb-*` localStorage keys with a versioned schema.

1. Add a get/set pair next to the existing ones (`getLowMem`,
   `getWakeLockPref`, `getScanQuality`, `getDraftPref`):
   ```js
   function getWordQuality(){try{return localStorage.getItem("ptb-wordq")||"balanced"}catch(e){return "balanced"}}
   function setWordQuality(q){try{localStorage.setItem("ptb-wordq",q)}catch(e){}}
   ```
2. Bump `PREFS_SCHEMA_VERSION` and add a migration step in
   `migratePrefs()` — never delete or rewrite a user's existing keys:
   ```js
   if(v<2){
     /* v1 → v2: new key ptb-wordq defaults to "balanced"; existing
        keys are already in v2 shape, so nothing else moves. */
     if(localStorage.getItem("ptb-wordq")===null)
       localStorage.setItem("ptb-wordq","balanced");
     localStorage.setItem("ptb-prefs-version","2");
   }
   ```
   The stamp key is `ptb-prefs-version`. `resetPreferences()` lists every
   pref key that returns to default; add new keys there too. "Clear all
   app data" removes every `ptb-*` key, which re-stamps cleanly on next
   load.
3. If the preference has a Settings UI, add it to the matching Settings
   group (§5 of the settings markup in `index.html`) as a `.seg` with
   `data-*-set` buttons, and paint its state in `renderSettings()`.
4. Never store file names, file contents, passwords or document text in
   localStorage/IndexedDB/cookies — except explicitly opt-in scanner
   drafts/profiles, with permission.

## 5. Integrate optional resource packs

The offline system ships one required pack today; optional packs plug in
without touching the shell.

- `RESOURCE_PACKS` (index.html, offline-pack section) is the registry:
  ```js
  {id:"hindi-pack", name:"Hindi language pack", required:false,
   files:["assets/lang-hi.js"]}
  ```
  `id` is unique, `required:false` marks an optional pack, `files` are
  canonical asset paths.
- `resourcePack(id)` / `resourcePackFiles(id)` are the only way the
  downloader and status reads obtain a pack's files. The core pack's
  files are `OFFLINE_FILES` (shell + `OFFLINE_LIBS` + `OFFLINE_TOOLS`).
- **Every pack file must carry a SHA-256 entry in `OFFLINE_HASHES`.**
  `tools/generate-manifest.mjs` enforces this: a pack file with no hash
  fails the generator, so an unverifiable file can never ship.
- A new optional pack needs a download UI (a Settings row under Offline
  & Storage) that reuses the existing staged-download + verify-before-
  store flow (`downloadOfflinePack` is the pattern: staging cache,
  per-file verification, atomic-style promotion, cancel leaves the
  previous pack untouched). Do not invent a second download path.
- Heavier processing engines and language packs must load independently:
  register them as lazy modules/dependencies (`TOOL_MODULES` /
  `TOOL_DEPS`), never in the shell, so tools the user never opens cost
  nothing.

## 6. Update offline resources

1. Add the file to `OFFLINE_LIBS` (vendor library) or `OFFLINE_TOOLS`
   (tool module) — or to a pack in `RESOURCE_PACKS` (§5).
2. Bump `APP_VERSION` (and JSON-LD `softwareVersion`) in `index.html`.
3. Run `node tools/generate-manifest.mjs` from the repo root. It
   recomputes SHA-256 for every offline file and rewrites `OFFLINE_HASHES`
   in `index.html` and `ASSET_HASHES` in `sw.js`. It is idempotent — a
   second run changes nothing. It also fails if a resource-pack file has
   no hash (see §5).
4. `sw.js` is maintained in the deployment package, not the artifact
   source; keep its `VERSION`/`CACHE` and hashes in sync via the
   generator — never hand-edit a hash.
5. Verify: `node tests/regression.mjs` (includes hash checks) and the
   offline cold-start browser test.

## 7. Add regression and browser tests

- **Regression** (`tests/regression.mjs`, Node, no browser): add a
  `check('…', …)` line near the other v-current checks. Cover: the
  registry entry exists, the module file exists, the module is in
  `OFFLINE_TOOLS`, any new copy strings, and any new preference keys.
  Run: `node tests/regression.mjs` — must be green before any PR.
- **Browser** (`tests/browser/toolbox.spec.mjs`, Playwright): add a test
  that opens the tool by name through search, exercises its primary
  action, and asserts no horizontal overflow at 360px. Follow the
  existing `openTool(page, name)` helper. Run:
  `npm run test:browser` (starts its own dev server on 127.0.0.1:8765).
- **Visual audit** (`tests/browser/visual-v133.mjs`): it screenshots
  every tool at 360px light + dark and key screens at 320/390/412/768/
  1366. New tools are picked up automatically from the registry —
  inspect their screenshots manually before declaring the version done.
  Screenshots are local evidence only; never push binaries to the repo.
- **CI** (`.github/workflows/toolbox-tests.yml`, `pull_request` trigger):
  runs the manifest check, regression and browser suites. The GitHub App
  integration cannot push workflow files — change the workflow through
  the web UI / git, never through the push-files route.

## What v1.3.3 deliberately does NOT add

Word to PDF, PowerPoint to PDF, Offline Grammar and Sentence Corrector,
optional offline language packs, additional writing utilities,
Developer's Secret Space, and additional tool categories are
**architecture-only** in v1.3.3: the registry, components, preference
schema, pack system and docs above are the preparation. None of those
features is implemented, and no new tool ships in v1.3.3 itself.
