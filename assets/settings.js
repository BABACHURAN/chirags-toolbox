/* Chirag's Toolbox — Settings view (lazy-loaded, v1.3.5 Phase 5).
   The Settings markup, renderSettings() and every settings-button wiring
   live here instead of in index.html, so the app shell stays small on
   cold load. This module is fetched the first time Settings is opened
   (see ensureSettings() in index.html) and is part of the offline pack
   (OFFLINE_TOOLS). It is a classic script: var/function declarations are
   globals the core shell calls (renderSettings, initSettings,
   SETTINGS_HTML). Boot-critical preference resolvers/getters stay in
   index.html — this file only renders and wires the view. */
var SETTINGS_HTML = `    <div class="viewhead"><h2>Settings</h2><p>Manage your toolbox.</p></div>
    <button type="button" class="panel set-about-card" id="setAboutCard"><span class="tile" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l8 4.5v9l-8 4.5-8-4.5v-9l8-4.5z"/><path d="M12 11.5L4 7M12 11.5L20 7M12 11.5v9"/></svg></span><span class="grow"><b>Chirag&rsquo;s Toolbox</b><p id="setVersionLine">Version 1.3.3</p></span><span class="set-check" id="setCheck" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2e7d32" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span><span class="sr-only">Open About — version, what&rsquo;s new, licenses</span></button>
    <details class="panel" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-.8 2-1.8 0-1.2-1-1.7-1-2.9 0-1.3 1-2.3 2.5-2.3H17a4 4 0 0 0 4-4c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="11" cy="7.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.1" fill="currentColor" stroke="none"/></svg></span><span class="set-t"><b>Appearance</b><span>Theme, layout and animations</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <div class="setrow"><div class="grow"><b>Theme</b><p>System follows your device. Dark is easier on the eyes at night.</p></div></div>
      <div class="seg" role="group" aria-label="Theme">
        <button data-theme-set="system" aria-pressed="false"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg> System</button>
        <button data-theme-set="light" aria-pressed="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg> Light</button>
        <button data-theme-set="dark" aria-pressed="false"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg> Dark</button>
      </div>
      <div class="setrow"><div class="grow"><b>Layout</b><p>Compact fits more on screen with tighter spacing. Text size and touch targets stay the same.</p></div></div>
      <div class="seg" role="group" aria-label="Layout density">
        <button data-density-set="comfortable" aria-pressed="true">Comfortable</button>
        <button data-density-set="compact" aria-pressed="false">Compact</button>
      </div>
      <div class="setrow"><div class="grow"><b>Motion</b><p>Reduced motion turns off transitions and animations. Follow system uses your device&rsquo;s setting.</p></div></div>
      <div class="seg" role="group" aria-label="Motion">
        <button data-motion-set="system" aria-pressed="true">Follow system</button>
        <button data-motion-set="reduced" aria-pressed="false">Reduced motion</button>
      </div>
      </div>
    </details>
    <details class="panel" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M9 20v-6h6v6"/></svg></span><span class="set-t"><b>Home &amp; Navigation</b><span>Start screen, Quick Access, recent tools</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <div class="setrow"><div class="grow"><b>Start screen</b><p>Which screen opens when the app launches.</p></div></div>
      <div class="seg" role="group" aria-label="Start screen">
        <button data-start-set="home" aria-pressed="true">Home</button>
        <button data-start-set="tools" aria-pressed="false">Tools</button>
        <button data-start-set="favs" aria-pressed="false">Saved</button>
      </div>
      <div class="setrow"><div class="grow"><b>Quick Access</b><p id="qaCountLine"></p></div><button class="btn" id="qaCustomiseBtn">Customise</button></div>
      <div class="setrow"><div class="grow"><b>Favourites</b><p id="favCountLine"></p></div><button class="btn danger" id="clearFavsBtn">Clear</button></div>
      <div class="setrow"><div class="grow"><b>Recent tools</b><p id="recentCountLine"></p></div><button class="btn danger" id="clearRecentBtn">Clear</button></div>
      <div class="setrow"><div class="grow"><b>Show recent tools</b><p>Hide to remove Recent Tools from Home.</p></div></div>
      <div class="seg" role="group" aria-label="Show recent tools">
        <button data-recents-set="on" aria-pressed="true">Show</button>
        <button data-recents-set="off" aria-pressed="false">Hide</button>
      </div>
      <div class="setrow"><div class="grow"><b>Last category</b><p id="lastCatLine"></p></div></div>
      </div>
    </details>
    <details class="panel" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 21h16"/></svg></span><span class="set-t"><b>Offline & Storage</b><span>Offline pack, storage and repair</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <p style="margin:0;color:var(--ink2);font-size:var(--fs-body)">A home-screen shortcut only saves the page you opened. The offline pack saves the app shell and <b>all</b> tool libraries in one go — download once while online, then all local features work offline (AI background removal needs internet). Packs are per-version: a new version needs its own pack.</p>
      <div class="setrow"><div class="grow"><b>Service worker</b><p id="swStatus">Checking service worker status&hellip;</p></div></div>
      <div class="setrow"><div class="grow"><b>Offline pack</b><p id="offlineStatus">Checking what&rsquo;s saved on this device&hellip;</p></div></div>
      <div class="setrow"><div class="grow"><b>Installed version</b><p id="offlineInstalledVersion">Version 1.3.3</p></div></div>
      <div class="setrow"><div class="grow"><b>Cached version</b><p id="offlineCachedVersion">Checking what&rsquo;s saved on this device&hellip;</p></div></div>
      <div class="setrow"><div class="grow"><b>Last successful download</b><p id="offlineLastDownload">Never downloaded</p></div></div>
      <div class="setrow"><div class="grow"><b>Storage</b><p id="storageStatus">Checking storage on this device&hellip;</p></div></div>
      <div class="setrow"><div class="grow"><b>Storage breakdown</b><p>How much space each kind of saved data uses. Measured where the app can measure it; anything else is labelled honestly.</p></div><button class="btn" id="storageBreakdownBtn" aria-expanded="false">Show breakdown</button></div>
      <div id="storageBreakdown" class="hidden" style="padding:0 0 4px"></div>
      <div class="offline-progress hidden" id="offlineProgressWrap">
        <progress id="offlineProgress" max="26" value="0" aria-label="Offline pack download progress" aria-describedby="offlineProgressText"></progress>
        <p id="offlineProgressText" aria-live="polite"></p>
        <button class="btn small hidden" id="offlineCancelBtn" type="button">Cancel download</button>
      </div>
      <div class="status" id="offlineMsg" role="status" aria-live="polite"></div>
      <div class="offline-actions">
        <button class="btn primary" id="offlineDownloadBtn"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 11l5 5 5-5"/><path d="M4 21h16"/></svg> Download offline pack</button>
        <button class="btn" id="offlineVerifyBtn">Verify offline resources</button>
        <button class="btn" id="offlineRepairBtn">Repair offline pack</button>
        <button class="btn danger" id="offlineClearBtn">Clear offline pack</button>
      </div>
      <div class="setrow"><div class="grow"><b>App updates</b><p id="updateStatus">Updates come from the published site. After an update, download the new version&rsquo;s offline pack — the old pack can&rsquo;t run the new version. Favourites, recents, preferences and saved profiles are never touched.</p></div><button class="btn" id="updateCheckBtn">Check for updates</button></div>

      <div class="setrow"><div class="grow"><b>Add to Home screen</b><p>Opens full-screen like an app. Uses your browser&rsquo;s install prompt when offered, otherwise shows the steps.</p></div>
      <button class="btn primary" id="installBtn"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 11l5 5 5-5"/><path d="M4 21h16"/></svg> Install</button></div>
      </div>
    </details>
    <details class="panel" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19a9 9 0 1 1 14 0"/><path d="M12 13l4-4"/><path d="M12 13l-2.5 2"/></svg></span><span class="set-t"><b>Performance</b><span>Keep awake, device capabilities</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <div class="setrow"><div class="grow"><b>Low Memory Mode</b><p>Checks every large file before starting, warns when a job may run this device out of memory, and offers a steadier Safe Mode. Smaller previews and one-at-a-time decoding on low-memory phones. Export quality is never lowered.</p></div></div>
      <div class="seg" role="group" aria-label="Low Memory Mode">
        <button data-lowmem-set="off" aria-pressed="true">Off</button>
        <button data-lowmem-set="on" aria-pressed="false">On</button>
      </div>
      <div class="setrow"><div class="grow"><b>Keep screen awake during processing</b><p>During long jobs (compression, scanning, batch imports, large exports, the offline download), the screen stays on so the job isn&rsquo;t interrupted. The lock releases when the job ends, is cancelled or fails, or you leave the tool. On by default; unsupported browsers ignore it.</p></div></div>
      <div class="seg" role="group" aria-label="Keep screen awake during processing">
        <button data-wakelock-set="off" aria-pressed="false">Off</button>
        <button data-wakelock-set="on" aria-pressed="true">On</button>
      </div>
      <p class="kbd-note" style="margin:8px 0 0">Keeping the screen awake uses more battery while a job runs. The lock is only held during a job — never while the app is idle — so it costs nothing when nothing is processing.</p>
      <p class="kbd-note" id="perfInfo" style="margin-top:10px"></p>
      </div>
    </details>
    <details class="panel" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg></span><span class="set-t"><b>Tool Preferences</b><span>Default quality and export options</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <div class="setrow"><div class="grow"><b>Scanner draft recovery</b><p>Off by default. When on, the Document Scanner and Photo to PDF keep an unfinished scan&rsquo;s pages in this browser (as images), so you can restore them after a refresh or if the browser closes. Page order, crop, corners, rotation and filters are kept. Drafts are never uploaded.</p></div></div>
      <div class="seg" role="group" aria-label="Scanner draft recovery">
        <button data-drafts-set="off" aria-pressed="true">Off</button>
        <button data-drafts-set="on" aria-pressed="false">On</button>
      </div>
      <div class="setrow"><div class="grow"><b>Saved drafts</b><p id="draftInfoLine">Checking saved drafts&hellip;</p></div><button class="btn danger" id="clearDraftsBtn">Clear</button></div>
      <div class="setrow"><div class="grow"><b>Default scan quality</b><p>The quality the Document Scanner opens with. Changing it here also resets the quality the scanner remembers from your last scan.</p></div></div>
      <div class="seg quality" role="group" aria-label="Default scan quality">
        <button data-def-scanq-set="fast" aria-pressed="false">Fast<small>720p</small></button>
        <button data-def-scanq-set="balanced" aria-pressed="true">Balanced<small>1080p</small></button>
        <button data-def-scanq-set="ultra" aria-pressed="false">Ultra<small>4K</small></button>
      </div>
      <div class="setrow"><div class="grow"><b>Default PDF compression</b><p>Compress PDF opens with this mode. Target size asks for the size each time — no size is stored.</p></div></div>
      <select data-def-pdfmode aria-label="Default PDF compression mode" style="width:100%">
        <option value="light">Light — lossless tidy-up (keeps text sharp)</option>
        <option value="balanced">Balanced — 150 DPI images</option>
        <option value="small">Small — 110 DPI images</option>
        <option value="target">Target size…</option>
      </select>
      <div class="setrow"><div class="grow"><b>Default image export</b><p>Image Tools opens with this format and quality. A preset tapped inside the tool still overrides them for that photo.</p></div></div>
      <div class="row"><div><label class="f">Format</label><select data-def-imgfmt aria-label="Default image export format"><option value="jpeg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option><option value="same">Keep original</option></select></div><div><label class="f">Quality %</label><input type="number" data-def-imgq min="5" max="100" value="82" aria-label="Default image export quality percent"></div></div>
      <p class="kbd-note" style="margin:8px 0 0">Remembered settings: the Document Scanner remembers the quality you last picked inside it — the default above applies the first time, or after you change it here. PDF compression and Image Tools have no last-used memory; their defaults above are the whole setting.</p>
      <div class="setrow"><div class="grow"><b>Reset one tool&rsquo;s preferences</b><p>Only that tool&rsquo;s settings return to defaults. Its files, drafts, profiles and saved journeys are never touched — and neither are other tools&rsquo; settings.</p></div></div>
      <div class="setrow"><div class="grow"><b>Document Scanner</b><p>Scan quality, default quality, draft recovery.</p></div><button class="btn danger" data-tool-reset="scanner">Reset</button></div>
      <div class="setrow"><div class="grow"><b>Compress PDF</b><p>Default compression mode.</p></div><button class="btn danger" data-tool-reset="compress">Reset</button></div>
      <div class="setrow"><div class="grow"><b>Image Tools</b><p>Default export format and quality.</p></div><button class="btn danger" data-tool-reset="img-tools">Reset</button></div>
      <div class="status" id="toolResetMsg" role="status" aria-live="polite"></div>

      </div>
    </details>
    <details class="panel" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"/></svg></span><span class="set-t"><b>Privacy & Data</b><span>Clear data, backup and restore</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <p style="margin:0;color:var(--ink2);font-size:var(--fs-body)">Files, passwords and numbers you enter are never uploaded; there are no accounts, analytics or tracking. Internet is only needed for the first downloads and app updates. Camera access is used only while you scan or capture a photo.</p>
      <p style="margin:10px 0 0;color:var(--ink2);font-size:var(--fs-body)">Saved on this device only: theme, layout, motion, start screen, Quick Access, recent-tools visibility, last category, Low Memory Mode, scan quality and tool defaults, and keep-screen-awake choices, favourite and recent tool names, profiles or a signature you chose to save, and &mdash; only if you turn it on &mdash; scanner drafts. Offline resources live in the browser cache, which the browser can evict if space runs very low. Each kind of data can be cleared separately below; every clear asks first.</p>
      <div class="setrow"><div class="grow"><b>Optional online processing</b><p>Every tool is fully on-device — including Passport Photo Studio and AI Background Remover, unless you tap their &ldquo;Remove background&rdquo; button. That first runs a Cloudflare bot check, then uploads only that one photo to the toolbox&rsquo;s Cloudflare Worker for AI background removal. The upload never happens automatically, and the app never stores the photo.</p><details class="help"><summary>How background removal works</summary><p>The bot check is Cloudflare Turnstile: its script loads only at that moment, it may show a short challenge, and it confirms the request comes from a person rather than a bot. Only after it passes is the photo uploaded; the transparent PNG result comes straight back to this device. Cloudflare processes the photo and returns a cutout; its retention is governed by its policies. The verification token is single-use, travels only with that one upload, and is never stored — not in localStorage, not in IndexedDB, and never in the offline pack. Turnstile is not part of the offline pack, so background removal needs internet while everything else keeps working offline. Keeping the original photo stays fully on-device, and editing and export remain local.</p></details></div></div>
      <div class="setrow"><div class="grow"><b>Local storage</b><p>Preferences, lists, optional profiles and scanner drafts are saved on this device. Clearing data always asks for confirmation first.</p></div></div>
      <div class="setrow"><div class="grow"><b>Saved profiles</b><p>Front-page and resume profiles, plus a saved signature, if you chose to keep them on this device.</p></div><button class="btn danger" id="clearProfilesBtn">Clear</button></div>
      <div class="setrow"><div class="grow"><b>Saved metro journeys</b><p>Favourite and recent Delhi Metro journeys saved in the Route &amp; Fare Planner on this device.</p></div><button class="btn danger" id="clearMetroBtn">Clear</button></div>
      <div class="setrow"><div class="grow"><b>Offline resources</b><p>The downloaded offline pack (tool libraries and the QPDF engine) stored in the browser cache. The app shell stays cached.</p></div><button class="btn danger" id="clearOfflineResBtn">Clear</button></div>
      <div class="setrow"><div class="grow"><b>Reset preferences</b><p>Theme, layout, motion, start screen, Quick Access, recent-tools visibility, last category, Low Memory Mode, scan quality, tool defaults, keep-screen-awake and draft-recovery choices return to defaults. Favourites, recents, profiles and drafts are kept.</p></div><button class="btn danger" id="resetPrefsBtn">Reset</button></div>
      <div class="setrow"><div class="grow"><b>Back up settings</b><p>Downloads your settings as a small file on this device — appearance, navigation, Quick Access, favourites and tool defaults. No documents, drafts, profiles, photos, journeys or passwords are included, and nothing is uploaded anywhere.</p></div><button class="btn" id="backupExportBtn">Back up</button></div>
      <div class="setrow"><div class="grow"><b>Restore settings</b><p>Load a settings file you backed up earlier. You see exactly what will change before anything is applied.</p></div><button class="btn" id="backupImportBtn">Restore&hellip;</button><input type="file" id="backupImportFile" accept=".json,application/json" class="hidden" aria-label="Choose a settings backup file"></div>
      <div class="setrow"><div class="grow"><b>Clear all app data</b><p>Everything above in one go: favourites, recent tools, saved profiles, saved drafts, offline resources and all preferences.</p></div><button class="btn danger" id="clearAllBtn">Clear all</button></div>
      <div class="status" id="dataMsg" role="status" aria-live="polite"></div>
      </div>
    </details>
    <details class="panel" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.8.3-.9 1-.9 1.7"/><circle cx="12" cy="16.8" r=".6" fill="currentColor" stroke="none"/></svg></span><span class="set-t"><b>Help & Diagnostics</b><span>Diagnostics, bug report and help</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <p style="margin:0;color:var(--ink2);font-size:var(--fs-body)"><b>Excel to PDF</b> keeps values and basic layout — charts, images and macros don&rsquo;t carry over. <b>PDF compression</b> to an exact target size re-renders pages as images, which can soften text. <b>Password protection</b> uses 256-bit AES locally; a password is never guessed or brute-forced. Each tool page notes its own limits.</p>
      <div class="setrow"><div class="grow"><b>Diagnostics</b><p>Run an on-demand check of this device — version, offline pack, storage and what this browser supports. Nothing is sent anywhere, and nothing is checked in the background.</p></div><button class="btn" id="diagnosticsBtn">Run diagnostics</button></div>
      <div id="diagnosticsBox" class="hidden" style="padding:0 0 4px"></div>
      <div class="setrow"><div class="grow"><b>Bug report</b><p>Copies a short technical report to the clipboard — app version, browser and offline status only. No names, files, journeys or passwords, and it is never sent automatically.</p></div><button class="btn" id="bugReportBtn">Copy bug report</button></div>
      <div class="status" id="diagMsg" role="status" aria-live="polite"></div>
      <details class="help"><summary>Troubleshooting</summary>
      <p><b>The offline pack won&rsquo;t download.</b> Check you are online, then try again — downloads need internet the first time. If it keeps failing, use Check for updates in Offline &amp; Storage first, then download again.</p>
      <p><b>A tool won&rsquo;t open offline.</b> The tool&rsquo;s library lives in the offline pack — download the pack while online (Offline &amp; Storage), then reopen the tool. AI background removal always needs internet.</p>
      <p><b>The scanner camera won&rsquo;t open.</b> Allow camera permission when the browser asks — the permission is only used while you scan. If the browser blocked it, allow the camera for this site in the browser&rsquo;s site settings and try again. You can still add pages from your photos without the camera.</p>
      <p><b>A file is too large.</b> Very large files can run a 2 GB phone out of memory. Turn on Low Memory Mode in Performance and try a smaller file, or fewer pages at a time.</p>
      <p><b>The app doesn&rsquo;t look updated.</b> Use Check for updates in Offline &amp; Storage — if a newer version is published, reload, then download the new version&rsquo;s offline pack. Packs are per-version.</p>
      <p><b>Something else is wrong.</b> Run diagnostics above and copy a bug report — it holds only technical details, no personal data — then paste it into a GitHub issue (Report an issue below).</p>
      </details>
      <details class="help"><summary>Install the app / add to Home screen</summary><p>Open Offline &amp; Storage and tap Install — the browser&rsquo;s install prompt appears when offered, otherwise the steps are shown. A home-screen shortcut opens the toolbox full-screen like an app; the offline pack is still a separate download.</p></details>
      <div class="setrow"><div class="grow"><b>Report an issue</b><p>Include your device, browser and steps to reproduce. Do not attach private files.</p></div><a class="btn" href="https://github.com/BABACHURAN/chirags-toolbox/issues" target="_blank" rel="noopener noreferrer">GitHub</a></div>
      </div>
    </details>
    <details class="panel" id="setAboutDetails" style="padding:0">
      <summary class="set-summary"><span class="set-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".6" fill="currentColor" stroke="none"/></svg></span><span class="set-t"><b>About</b><span>Version, what&rsquo;s new, licenses</span></span><span class="set-chev" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></summary>
      <div style="padding:0 16px 16px;border-top:1px solid var(--line-soft)">
      <p style="margin:0;color:var(--ink2);font-size:var(--fs-body);text-align:center">Made with ❤️ Chirag (baba_churan)</p>
      <p id="appVersionLine" style="margin:6px 0 0;color:var(--ink2);font-size:var(--fs-body-sm)"></p>
      <div class="setrow"><div class="grow"><b>Installed version</b><p id="installedVersionLine">Installed version: 1.3.3</p></div></div>
      <details style="margin-top:4px"><summary style="cursor:pointer;padding:12px 0;font-weight:600">What&rsquo;s new in 1.3.5</summary>
      <p style="margin:0 0 6px;color:var(--ink2);font-size:var(--fs-body)">Large files are stable now — and the app tells you before a big job starts:</p>
      <ul style="margin:0 0 6px 18px;color:var(--ink2);font-size:var(--fs-body);line-height:1.55">
        <li>PDF compression estimates your target size from a few sample pages instead of re-rendering the whole file again and again; big files are compressed in batches and joined without holding every page in memory.</li>
        <li>Before a heavy job starts, the app shows what it will cost and offers Safe Mode (same quality, steadier pace) or Cancel.</li>
        <li>Gallery import reads each photo soon after you pick it, names the files it can&rsquo;t open (HEIC, corrupt, not an image) and lets you retry just the failed ones.</li>
        <li>Settings loads only when you open it, so the app starts faster and downloads less on first open.</li>
        <li>Metro map: every station on the Kaushambi &rarr; Civil Lines route now shows its label.</li>
        <li>Privacy wording now names the one upload: the photo you choose for background removal, sent only when you tap Remove background after a bot check.</li>
      </ul>
      <p style="margin:0;color:var(--ink2);font-size:var(--fs-body)">No new tools, no new dependencies, all 33 tools unchanged.</p>
      </details>
      <details style="margin-top:4px"><summary style="cursor:pointer;padding:12px 0;font-weight:600">What&rsquo;s new in 1.3.4</summary>
      <p style="margin:0 0 6px;color:var(--ink2);font-size:var(--fs-body)">Settings finally do what their labels promised:</p>
      <ul style="margin:0 0 6px 18px;color:var(--ink2);font-size:var(--fs-body);line-height:1.55">
        <li>Appearance: System theme that follows your device, Comfortable/Compact layout, Reduced motion.</li>
        <li>Home &amp; Navigation: start screen, customisable Quick Access, show/hide recents, remembered last category.</li>
        <li>Offline &amp; Storage: Verify and Repair for the offline pack, last-download time, storage breakdown.</li>
        <li>Tool Preferences: default scan quality, PDF compression and image export settings — plus reset one tool at a time.</li>
        <li>Privacy &amp; Data: back up settings to a file and restore them with a preview first.</li>
        <li>Help &amp; Diagnostics: on-demand diagnostics and a technical-only Copy bug report.</li>
      </ul>
      <p style="margin:0;color:var(--ink2);font-size:var(--fs-body)">No new tools, no new dependencies, all 33 tools unchanged.</p>
      </details>
      <div class="setrow"><div class="grow"><b>GitHub repository</b><p>Source code, issues and releases.</p></div><a class="btn" href="https://github.com/BABACHURAN/chirags-toolbox" target="_blank" rel="noopener noreferrer">GitHub</a></div>
      <div class="setrow"><div class="grow"><b>Release notes</b><p>What changed in each published version.</p></div><a class="btn" href="https://github.com/BABACHURAN/chirags-toolbox/releases" target="_blank" rel="noopener noreferrer">Releases</a></div>
      <div class="setrow"><div class="grow"><b>Share Toolbox</b><p>Send the link to the free, offline toolbox to someone who could use it.</p></div><button class="btn" id="shareBtnSettings" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg> Share</button></div>
      <div class="status" id="shareMsg" role="status" aria-live="polite"></div>
      <details style="margin-top:14px"><summary style="cursor:pointer;padding:12px 0;font-weight:600">Libraries &amp; licenses</summary>
      <p style="margin:0 0 6px;color:var(--ink2);font-size:var(--fs-body)">All processing libraries are bundled with the app and run locally. Cloudflare Turnstile is fetched on demand, only when Remove background is tapped in either image tool (see Privacy &amp; Data above).</p>
      <div class="setrow"><div class="grow"><b>SheetJS (xlsx.js)</b><p>0.20.3 · Apache-2.0 · Reads and writes .xlsx / .xls / .csv spreadsheets.</p></div></div>
      <div class="setrow"><div class="grow"><b>Built-in XLSX writer</b><p>No external library · The TAG_BAG export is written by the app's own minimal OpenXML writer.</p></div></div>
      <div class="setrow"><div class="grow"><b>pdf-lib</b><p>1.17.1 · MIT · Creates, merges, splits and edits PDFs while keeping text selectable.</p></div></div>
      <div class="setrow"><div class="grow"><b>jsPDF</b><p>4.2.1 · MIT · Builds simple generated PDFs (receipts, Excel-to-PDF, front pages fallback).</p></div></div>
      <div class="setrow"><div class="grow"><b>jsPDF-AutoTable</b><p>5.0.9 · MIT · Table layout plugin for jsPDF (companion to jsPDF, not a duplicate).</p></div></div>
      <div class="setrow"><div class="grow"><b>pdf.js (Mozilla)</b><p>6.5.438 · Apache-2.0 · Renders PDF pages for previews, thumbnails and PDF-to-image. Ships as viewer library + Web Worker — both are required. Always runs with PDF script evaluation disabled.</p></div></div>
      <div class="setrow"><div class="grow"><b>qrcode-generator</b><p>2.0.4 · Kazuhiko Arase · MIT · QR code generation.</p></div></div>
      <div class="setrow"><div class="grow"><b>QPDF (WebAssembly)</b><p>QPDF 12.2.0 via @neslinesli93/qpdf-wasm 0.3.1 · Apache-2.0 · PDF encryption (Protect) and decryption (Unlock) with 256-bit AES.</p></div></div>
      <div class="setrow"><div class="grow"><b>Cloudflare Turnstile</b><p>Not bundled · Bot verification for optional background removal. Cloudflare&rsquo;s script loads on demand when Remove background is tapped — never at app load, never for other tools, never in the offline pack. Only the public site key is in the app; verification is checked by the toolbox&rsquo;s Cloudflare Worker.</p></div></div>
      <p style="margin:10px 0 0;color:var(--ink2);font-size:var(--fs-body)"><b>Why multiple PDF libraries?</b> pdf-lib builds and edits PDFs; pdf.js only renders them; QPDF only encrypts/decrypts. Each does a job the others cannot. jsPDF is kept for simple generated documents.</p>
      <p style="margin:10px 0 0;color:var(--ink2);font-size:var(--fs-body)"><b>Security notes.</b> Uploaded files are checked by signature bytes before parsing and only ever read as data — scripts and macros are never executed, and pdf.js renders with script evaluation off. CSV exports neutralise formula injection. Passwords you type are used in memory only and never stored or sent. The offline pack verifies each file&rsquo;s SHA-256 fingerprint before saving it.</p>
      </details>
      </div>
    </details>`;

function initSettings(){
  /* Version card (v1.3.5 UI round 2): it always looked like a tappable
     settings row but wasn't; now it carries the chevron and opens the
     About section it points at. */
  const _aboutCard=$("#setAboutCard");
  if(_aboutCard)_aboutCard.addEventListener("click",()=>{
    const d=$("#setAboutDetails");if(!d)return;
    d.open=true;
    const reduced=document.documentElement.getAttribute("data-motion")==="reduced"||(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    d.scrollIntoView({behavior:reduced?"auto":"smooth",block:"start"});
    const sum=d.querySelector("summary");if(sum)sum.focus({preventScroll:true});
  });
  $$("[data-theme-set]").forEach(b=>b.addEventListener("click",()=>applyTheme(b.dataset.themeSet)));
  $$("[data-density-set]").forEach(b=>b.addEventListener("click",()=>{applyDensity(b.dataset.densitySet);renderSettings()}));
  $$("[data-motion-set]").forEach(b=>b.addEventListener("click",()=>{applyMotion(b.dataset.motionSet);renderSettings()}));
  $$("[data-lowmem-set]").forEach(b=>b.addEventListener("click",()=>{setLowMem(b.dataset.lowmemSet==="on");renderSettings()}));
  $$("[data-wakelock-set]").forEach(b=>b.addEventListener("click",()=>{setWakeLockPref(b.dataset.wakelockSet==="on");renderSettings()}));
  $$("[data-drafts-set]").forEach(b=>b.addEventListener("click",()=>{setDraftPref(b.dataset.draftsSet==="on");renderSettings()}));
  $$("[data-def-scanq-set]").forEach(b=>b.addEventListener("click",()=>{setScanDefault(b.dataset.defScanqSet);renderSettings()}));
  const _dpmSet=$("[data-def-pdfmode]");if(_dpmSet)_dpmSet.addEventListener("change",()=>{setPdfCompressDefault(_dpmSet.value);renderSettings()});
  const _dimfSet=$("[data-def-imgfmt]");if(_dimfSet)_dimfSet.addEventListener("change",()=>{setImageExportFormatDefault(_dimfSet.value);renderSettings()});
  const _dimqSet=$("[data-def-imgq]");if(_dimqSet)_dimqSet.addEventListener("change",()=>{setImageExportQualityDefault(_dimqSet.value);renderSettings()});
  $$("[data-tool-reset]").forEach(b=>b.addEventListener("click",()=>{
    const id=b.dataset.toolReset,label=TOOL_PREF_LABELS[id]||id;
    const keys=toolPrefKeys(id);
    confirmSheet("Reset "+label+" preferences?","Only these settings return to defaults: "+keys.map(toolPrefKeyLabel).join(", ")+". Files, drafts, profiles, saved journeys and other tools are not affected.","Reset "+label,()=>{
      const removed=resetToolPrefs(id);renderSettings();
      const el=$("#toolResetMsg");
      if(el)statusBox(el,"ok",esc(removed.length?label+" preferences reset to defaults ("+removed.length+" setting"+(removed.length===1?"":"s")+" cleared).":label+" was already at its defaults — nothing changed."));
    });
  }));
  $$("[data-start-set]").forEach(b=>b.addEventListener("click",()=>{setStartScreen(b.dataset.startSet);renderSettings()}));
  $$("[data-recents-set]").forEach(b=>b.addEventListener("click",()=>{setShowRecents(b.dataset.recentsSet==="on");renderSettings()}));
  const _qac=$("#qaCustomiseBtn");if(_qac)_qac.addEventListener("click",()=>{qaEditing=true;homeCatView=null;showView("home");const ed=$("#qaEditor");if(ed)ed.scrollIntoView();});
  /* Check for Updates: (1) ask the service worker to re-check its script, then
     (2) fetch the published page with cache:"no-store" — never from any
     cache, so a cached older index can never be mistaken for the latest —
     and read its embedded APP_VERSION marker. The page and its version
     travel together, so this is the reliable signal for "a newer version
     exists". Installed version is APP_VERSION; the fetched one is reported
     as the available version. A failed check is reported as a failure,
     never as "up to date". */
  const _ucb=$("#updateCheckBtn");if(_ucb)_ucb.addEventListener("click",async()=>{const st=$("#updateStatus");if(!st)return;st.textContent="Checking for updates… You have version "+APP_VERSION+".";
    if("serviceWorker" in navigator){try{const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update()}catch(e){}}
    try{
      const res=await fetch("index.html",{credentials:"same-origin",cache:"no-store"});
      if(!res||!res.ok)throw new Error("HTTP "+(res?res.status:"no response"));
      const html=await res.text();
      const m=html.match(/APP_VERSION\s*=\s*"([^"]+)"/);
      if(!m){st.textContent="Checked — the published copy has no readable version marker, so no update can be confirmed. You have version "+APP_VERSION+".";return}
      const avail=m[1];
      if(avail===APP_VERSION){st.textContent="You're up to date — version "+APP_VERSION+" is the latest published version."}
      else{st.textContent="Update available: version "+avail+" (you have "+APP_VERSION+"). Reload to switch, then download the new version's offline pack — packs are per-version.";const b=$("#updateBanner");if(b){const p=b.querySelector("p");if(p)p.innerHTML="<b>Update available.</b> Version "+esc(avail)+" is published — you have "+esc(APP_VERSION)+".";b.classList.remove("hidden")}}
    }catch(e){st.textContent="Could not check for updates — check your connection and try again. You have version "+APP_VERSION+"."}
  });
  const _shS=$("#shareBtnSettings");if(_shS)_shS.addEventListener("click",()=>shareToolbox($("#shareMsg")));
  $("#clearFavsBtn").addEventListener("click",()=>confirmSheet("Clear favourites?","All starred tools will be unstarred. This only affects this device.","Clear favourites",()=>{setFavs([]);renderSettings()}));
  $("#clearRecentBtn").addEventListener("click",()=>confirmSheet("Clear recent tools?","The Recent tools list on Home will be emptied. This only affects this device.","Clear recents",()=>{try{localStorage.removeItem("ptb-recent")}catch(e){}renderSettings()}));
  const _cmb=$("#clearMetroBtn");if(_cmb)_cmb.addEventListener("click",()=>confirmSheet("Clear saved metro journeys?","Favourite journeys and recent metro searches saved in the Delhi Metro planner will be deleted from this device. Tools and other data are not affected.","Clear journeys",()=>{let had=false;try{had=!!(localStorage.getItem("ptb-metro-favs")||localStorage.getItem("ptb-metro-history"));localStorage.removeItem("ptb-metro-favs");localStorage.removeItem("ptb-metro-history")}catch(e){}renderSettings();dataReport(had?"Cleared: saved metro journeys were deleted from this device.":"No saved metro journeys were stored, so nothing was cleared.")}));
  const _dpb=$("#clearProfilesBtn");if(_dpb)_dpb.addEventListener("click",()=>confirmSheet("Clear saved profiles?","Front-page and resume profiles and your saved signature will be deleted from this device. Tools and other data are not affected.","Clear profiles",()=>{const had=clearSavedProfiles();renderSettings();dataReport(had?"Cleared: saved profiles and saved signature were deleted from this device.":"No saved profiles or signature were stored, so nothing was cleared.")}));
  const _ddb=$("#clearDraftsBtn");if(_ddb)_ddb.addEventListener("click",()=>confirmSheet("Clear saved drafts?","Unfinished Document Scanner and Photo to PDF drafts kept on this device will be deleted. Pages currently open in a tool are not affected.","Clear drafts",async()=>{const info=await draftInfoAll();await draftDeleteAll();renderSettings();dataReport(info.count?("Cleared: "+info.count+" saved draft page"+(info.count===1?"":"s")+" (about "+fmtBytes(info.bytes)+") deleted."):"No saved drafts were stored, so nothing was cleared.")}));
  const _dob=$("#clearOfflineResBtn");if(_dob)_dob.addEventListener("click",()=>confirmSheet("Clear offline resources?","The saved tool libraries and the QPDF engine will be removed from this device. Tools will then need internet the first time each one is opened again. The app shell stays cached.","Clear offline resources",async()=>{await clearOfflinePack();dataReport("Offline resources cleared — the saved tool libraries and QPDF engine were removed. Download the offline pack again before using tools offline.")}));
  const _rpb=$("#resetPrefsBtn");if(_rpb)_rpb.addEventListener("click",()=>confirmSheet("Reset preferences?","Theme, layout, motion, start screen, Quick Access, recent-tools visibility, last category, Low Memory Mode, scan quality, keep-screen-awake and draft-recovery choices return to their defaults. Favourites, recent tools, saved profiles and saved drafts are kept.","Reset preferences",()=>{resetPreferences();renderSettings();dataReport("Preferences reset to defaults. Favourites, recent tools, saved profiles and drafts were kept.")}));
  const _cab=$("#clearAllBtn");if(_cab)_cab.addEventListener("click",()=>confirmSheet("Clear all app data?","Favourites, recent tools, saved profiles, saved drafts, offline resources and all preferences will be removed from this device. This cannot be undone.","Clear all data",async()=>{
    setFavs([]);
    try{localStorage.removeItem("ptb-recent")}catch(e){}
    clearSavedProfiles();
    await draftDeleteAll();
    resetPreferences();
    try{const keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.indexOf("ptb-")===0)keys.push(k)}keys.forEach(k=>localStorage.removeItem(k))}catch(e){}
    await clearOfflinePack();
    renderSettings();
    dataReport("Cleared everything: favourites, recent tools, saved profiles, saved drafts, offline resources and all preferences were removed from this device.");
  }));
  const _bke=$("#backupExportBtn");
  if(_bke)_bke.addEventListener("click",()=>{
    try{
      download(new Blob([JSON.stringify(buildSettingsBackup(),null,2)],{type:"application/json"}),smartName("chirags-toolbox-settings","json"));
      dataReport("Settings backed up — the file holds appearance, navigation, Quick Access, favourites and tool defaults only. Nothing was uploaded.");
    }catch(e){dataReport("Could not create the backup file on this device.")}
  });
  const _bki=$("#backupImportBtn"),_bkf=$("#backupImportFile");
  if(_bki&&_bkf)_bki.addEventListener("click",()=>_bkf.click());
  if(_bkf)_bkf.addEventListener("change",async()=>{
    const f=_bkf.files&&_bkf.files[0];_bkf.value="";
    if(!f)return;
    let text="";
    try{text=await f.text()}catch(e){dataReport("Could not read that file — no settings were changed.");return}
    const res=validateSettingsBackup(text);
    if(!res.ok){dataReport(res.error);return}
    const current=collectSettingsForBackup();
    const changes=describeSettingsChanges(current,res.settings);
    const rowsHtml=changes.length
      ?changes.map(c=>'<div class="setrow"><div class="grow"><b>'+esc(c.label)+'</b><p>'+esc(c.from)+' → '+esc(c.to)+'</p></div></div>').join("")
      :'<p>No settings would change — everything in this backup already matches this device.</p>';
    const notesHtml=res.ignored.length?'<p style="margin:10px 0 0;color:var(--ink2);font-size:var(--fs-body-sm)">Ignored: '+esc(res.ignored.join("; "))+'.</p>':"";
    openSheet("Restore settings?",rowsHtml+notesHtml,
      '<div class="row"><button class="btn" data-sheet-close>Cancel</button><button class="btn primary" id="sheetApplyBackup"'+(changes.length?"":" disabled")+'>Apply settings</button></div>');
    const ab=$("#sheetApplyBackup");
    if(ab)ab.addEventListener("click",()=>{closeSheet();applySettingsBackup(res.settings);renderSettings();dataReport("Settings restored from the backup"+(res.ignored.length?" — "+res.ignored.length+" item"+(res.ignored.length===1?"":"s")+" ignored.":"."));});
  });
  const _dgb=$("#diagnosticsBtn");if(_dgb)_dgb.addEventListener("click",()=>{runDiagnostics()});
  const _sbb=$("#storageBreakdownBtn");
  if(_sbb)_sbb.addEventListener("click",async()=>{
    const box=$("#storageBreakdown"); if(!box)return;
    const opening=box.classList.contains("hidden");
    box.classList.toggle("hidden",!opening);
    _sbb.textContent=opening?"Hide breakdown":"Show breakdown";
    _sbb.setAttribute("aria-expanded",opening?"true":"false");
    if(opening)await refreshStorageBreakdown();
  });
  $("#offlineDownloadBtn").addEventListener("click",downloadOfflinePack);
  const _ovb=$("#offlineVerifyBtn");if(_ovb)_ovb.addEventListener("click",verifyOfflinePack);
  const _orb=$("#offlineRepairBtn");if(_orb)_orb.addEventListener("click",()=>confirmSheet("Repair offline pack?","Only the missing or corrupted files are re-downloaded — the files that already work are kept, and your favourites, preferences, profiles and drafts are never touched. If the repair fails, your existing offline pack stays exactly as it is.","Repair offline pack",repairOfflinePack));
  const _ocb=$("#offlineCancelBtn");if(_ocb)_ocb.addEventListener("click",()=>{offlineCancel=true;_ocb.disabled=true;const t=$("#offlineProgressText");if(t)t.textContent="Cancelling — the file being downloaded will finish, then the download stops and the partial download is discarded. Your existing offline pack is not affected."});
  $("#offlineClearBtn").addEventListener("click",()=>confirmSheet("Clear offline pack?","The saved tool libraries and the QPDF engine will be removed from this device. Tools will then need internet the first time each one is opened again. The app shell stays cached, and your favourites, preferences and scanner drafts are kept — this is not the same as clearing all app data (that's in Privacy & data).","Clear offline pack",clearOfflinePack));
  /* Install button lives in Settings (About) — its wiring must run after
     the markup exists, so it lives here, not in the core shell. */
  const _brb=$("#bugReportBtn");if(_brb)_brb.addEventListener("click",()=>{copyBugReport()});
  const _inb=$("#installBtn");if(_inb)_inb.addEventListener("click",async()=>{
    if(deferredInstall){
      try{deferredInstall["prompt"]();await deferredInstall.userChoice}catch(e){}
      deferredInstall=null;updateInstallBtn();return;
    }
    const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
    openSheet("Add to Home screen", ios
      ?"<p>In Safari, tap the <b>Share</b> button, then <b>Add to Home Screen</b>, then <b>Add</b>. The toolbox gets its own icon and opens full-screen.</p>"
      :"<p>In Chrome, tap the <b>⋮ menu</b>, then <b>Add to Home screen</b> or <b>Install app</b>. The toolbox gets its own icon and opens full-screen.</p><p>If the option isn't there, this copy can't be installed — it still works fully in the browser. The installable, offline version is the published site.</p>",
      '<button class="btn primary block" data-sheet-close>Got it</button>');
  });
}

function renderSettings(){
  const f=getFavs().length,r=getRecent().length;
  $$("[data-lowmem-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.lowmemSet===(getLowMem()?"on":"off")?"true":"false"));
  $$("[data-wakelock-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.wakelockSet===(getWakeLockPref()?"on":"off")?"true":"false"));
  $$("[data-drafts-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.draftsSet===(getDraftPref()?"on":"off")?"true":"false"));
  $$("[data-def-scanq-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.defScanqSet===getScanDefault()?"true":"false"));
  const _dpm=$("[data-def-pdfmode]");if(_dpm)_dpm.value=getPdfCompressDefault();
  const _dimf=$("[data-def-imgfmt]");if(_dimf)_dimf.value=getImageExportFormatDefault();
  const _dimq=$("[data-def-imgq]");if(_dimq)_dimq.value=String(getImageExportQualityDefault());
  refreshDraftInfo();
  const pi=$("#perfInfo");if(pi)pi.textContent="This device: "+(navigator.deviceMemory?("about "+navigator.deviceMemory+" GB RAM reported"):"RAM size not reported by this browser")+" · "+(navigator.hardwareConcurrency||"?")+" CPU cores · Automatic low-end protection: "+(lowEndDevice()?"on":"off")+" · Low-memory behaviour currently: "+(lowMemEffective()?"ON":"off")+" · Memory budget for one job: about "+fmtBytes(deviceMemoryBudget())+".";
  const av=$("#appVersionLine");if(av)av.textContent="Version "+APP_VERSION;
  const iv=$("#installedVersionLine");if(iv)iv.textContent="Installed version: "+APP_VERSION;
  $("#favCountLine").textContent=f?f+" tool"+(f===1?"":"s")+" starred":"No favourites yet";
  $("#recentCountLine").textContent=r?r+" recent tool"+(r===1?"":"s"):"Nothing recent";
  $$("[data-start-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.startSet===getStartScreen()?"true":"false"));
  $$("[data-recents-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.recentsSet===(getShowRecents()?"on":"off")?"true":"false"));
  const qa=getQuickAccess(),ql=$("#qaCountLine");if(ql)ql.textContent=qa.length?qa.length+" tool"+(qa.length===1?"":"s")+" pinned on Home":"Nothing pinned yet";
  const lc=$("#lastCatLine");if(lc){const c=CATS.find(x=>x.id===homeCat);lc.textContent=homeCat==="all"?"All categories — your last filter is remembered.":(c?c.name:homeCat)+" — remembered from your last visit.";}
  $$("[data-theme-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.themeSet===getThemePref()?"true":"false"));
  $$("[data-density-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.densitySet===getDensity()?"true":"false"));
  $$("[data-motion-set]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.motionSet===getMotionPref()?"true":"false"));
  updateInstallBtn();
  refreshSwStatus();
  /* Header card: version + offline readiness. The readiness text is set
     by refreshOfflineStatus() (via refreshSwStatus above), from the
     required resources for the CURRENT version — presence in the
     versioned cache plus completed SHA-256 verification — never from
     service-worker control alone. "Offline ready" appears only when
     the pack is present AND verified for this version. */
}
