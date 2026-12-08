// Chirag's Toolbox service worker v1.3.5 — GitHub Pages subdirectory safe.
// Cache-consistency rules:
// - This worker owns exactly one cache: chirags-toolbox-v1.3.5.
// - Versioned assets (?v=1.3.5) are immutable: exact-match lookup in the
//   CURRENT cache only (never across caches, never ignoreSearch), no
//   background revalidation, and network responses are SHA-256 verified
//   against ASSET_HASHES before they are cached or served.
// - Unversioned or other-version non-shell asset requests bypass the
//   cache entirely (network only), so a stale page can never be served
//   mixed-version code from this cache and can never poison it.
// - Shell files (index.html, manifest, icons, assets/app.css) are
//   immutable for this release and SHA-256 verified at install / pack
//   time, so they are served from this version's cache by exact,
//   canonical or versioned URL — the page requests app.css unversioned
//   while the pack stores it versioned. The worker script itself is
//   never served from cache.
// - Navigation is network-first; the response is cached only if its
//   APP_VERSION matches this worker, so a newer release cannot poison the
//   current cache before its own worker installs.
// - Previous packs are preserved for rollback/offline until the app
//   promotes a fully verified new pack and deletes them itself.
const VERSION = '1.3.5';
const CACHE = 'chirags-toolbox-v1.3.5';
const SHELL = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'assets/app.css'];
const ASSET_HASHES = {
  "manifest.webmanifest":"2f8386b6a47c54e6386f953107b95ead62582aa1da9771e9a982561904df2233",
  "icon.svg":"1e58532297c13170c929b1ca672868834d6c3e09e4118ce266d08441431a341f",
  "icon-192.png":"557a742748829873d3b9c1bfed067c1120bc86653643e138683981e692fbef9c",
  "icon-512.png":"d1bc0ca3bdf8c611a05a3ae048ad75f1199a483d3b8c1057b15d105789393642",
  "assets/app.css":"15400ddeaa97e2bafd4d594aebc9cd60a0b0ea73848caef3ef588a50f63386d1",
  "assets/qpdf.wasm":"69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd",
  "assets/qpdf.js":"c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884",
  "assets/lib-2.js":"cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41",
  "assets/lib-3.js":"0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f",
  "assets/lib-4.js":"e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54",
  "assets/lib-5.js":"83dd8e5ae29436bd3d3ef4f4a915125b3951264994c25de0359d3fbd105abe15",
  "assets/lib-6.mjs":"522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42",
  "assets/lib-7.mjs":"b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31",
  "assets/lib-8.js":"79ec86f82856005b1c887905cfccfcfbec3821ca61c7fd5a952faa5f778f791c",
  "assets/tool-resume.js":"986b4294a23ac8c06f177edadea48646aa42dc5047760669cf44db51b311aa1c",
  "assets/tool-background-remover.js":"f46dcac61aed7e1152c515421113c2091a52ac5e475693849741a93a66474bc9",
  "assets/tool-delhi-metro.js":"a5997914dcaa3d41d6713f69a38fc02bf2722d7c1aa889a6e8389e4c3c108a74",
  "assets/metro-data.js":"deba2ca404b94b0b6800ae8a7b985b9a4a83356801c9cfaeb5b8d7522154f7bc",
  "assets/tool-scicalc.js":"e4d9fa6f55f3abb489579005fa95963106d755516ae7882d441d6ac1f2b21800",
  "assets/tool-qr.js":"8ca0bcd0adcb8fb136a663fedf6add320a0838260a3e937251a5472c3c5231c3",
  "assets/tool-receipt.js":"11099e17036a03e9f3b8d2b369c5e7c2989f100206ff5e888c165055220fc216",
  "assets/tool-pdf-watermark.js":"ec7cdb867e8da632cf02a9dd3d8e40737b49d519861b9a7851583c6b3bd82934",
  "assets/tool-pdf-sign.js":"6cbe510cfd7a538cc0d4d28793c0b627e4b70d8b49cf970d7e0b79d0eb040f75",
  "assets/tool-pdf-organizer.js":"bc58766cb11712d180a8eb135ae2cfb76139bf45c2d4b726c49eebc2b8804635",
  "assets/tool-pdf-nup.js":"1d9cc4333e66c80cdd80ed0f77d09f32a45e8105766122fe683e3d88cfef47c6",
  "assets/tool-frontpage.js":"94c2acf0a12f2eff2003c3e2b7a3fb205ba6df8a622dcd46050ea82ae2ad7a4a",
  "assets/tool-unit-converter.js":"c475b4c0ef9a7682251a89ae126450a86806bd1f72ba690f971ab9b310ada7c4",
  "assets/tool-graph-plotter.js":"35fa9530e10ec8cf58e3043013dcf12e7605d355bc02513916dd284f418f9616",
  "assets/cloud-api.js":"3249265ec7d628b13a4aabc2eae06305ad1e8793c1aeae701d5f089c2298fe7a",
  "assets/tool-passport.js":"5eac59f0ab632e8508491cbf6a84972ca367778f0cff8e0603d6517814a1ae82",
  "assets/tool-spreadsheet.js":"eebabfd66a420fdd8129e3dfcb2e9f75213b48d076fce8bdc6e126e7d46ed11e",
  "assets/tool-pdf-tools.js":"b7945d345d49a462317dd70c1ceeba62c29ef9a14580d83a6484964908c65a01",
  "assets/tool-scanner.js":"82779819664198175bc79aa0596652c898a871b44ca65252cef8944a2966b965",
  "assets/tool-image-tools.js":"25fd527c4988add8f10aede375c5ac2be0800b396c19f99382b3cdaaa54b42ac",
  "assets/settings.js":"3cc322719d7d097b29f33c92dd92ca69e964d62586c0bd7b5ddf4a7c82e105c5"
};

function scopePath() { return new URL(self.registration.scope).pathname; }
function relPath(url) {
  const scope = scopePath();
  return url.pathname.startsWith(scope) ? url.pathname.slice(scope.length) : null;
}
async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function verifiedResponse(rel, response) {
  const expected = ASSET_HASHES[rel];
  if (!expected) return response;
  const buffer = await response.clone().arrayBuffer();
  if ((await sha256Hex(buffer)) !== expected) {
    return new Response('Asset integrity check failed for ' + rel + '. Reload to fetch a consistent copy.', {
      status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // v1.3.5 (audit #1 Issue 4): the shell used to be fetched with
    // cache:'no-store', so EVERY cold load downloaded index.html and
    // app.css twice — once for the navigation/stylesheet, once here
    // (baseline payload 633,184 B for a 332,835 B file set). The fetch
    // now uses cache:'default': the navigation fetched index.html and
    // the page fetched assets/app.css?v=<version> seconds earlier, and
    // both are fresh in the HTTP cache (GitHub Pages sends max-age=600),
    // so the install reuses those bytes instead of downloading them
    // again. app.css is requested at its VERSIONED url — the canonical
    // url is a different cache entry and would miss. The version /
    // integrity verification below still runs on whatever is returned,
    // so a stale or wrong copy fails the install safely and the old
    // worker stays in charge.
    const fetched = [];
    for (const rel of SHELL) {
      const reqRel = rel === 'assets/app.css' ? rel + '?v=' + VERSION : rel;
      const url = new URL(reqRel, self.registration.scope).href;
      const response = await fetch(url, { cache: 'default', credentials: 'same-origin' });
      if (!response.ok) throw new Error('shell fetch failed: ' + rel);
      if (rel === 'index.html') {
        const text = await response.clone().text();
        if (!text.includes('APP_VERSION="' + VERSION + '"')) throw new Error('shell version mismatch');
      } else {
        const checked = await verifiedResponse(rel, response);
        if (!checked.ok) throw new Error('shell integrity failed: ' + rel);
      }
      fetched.push([url, response]);
    }
    for (const [url, response] of fetched) await cache.put(url, response);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  // Preserve previous offline packs until the app verifies and promotes the
  // new pack; only claim clients. Asset serving below never reads them.
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  const rel = relPath(url);
  if (rel === null) return;

  const isNavigation = event.request.mode === 'navigate' || rel === '' || rel === 'index.html';
  if (isNavigation) {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request);
        if (response.ok) {
          const text = await response.clone().text().catch(() => '');
          if (text.includes('APP_VERSION="' + VERSION + '"')) {
            const cache = await caches.open(CACHE);
            await cache.put(new URL('index.html', self.registration.scope).href, response.clone()).catch(() => {});
          }
        }
        return response;
      } catch (e) {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(new URL('index.html', self.registration.scope).href);
        if (cached) return cached;
        return new Response('Offline — Chirag\'s Toolbox shell is not cached yet. Open it once online and download the offline pack in Settings.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // The worker script must never be served from cache.
  if (rel === 'sw.js') {
    event.respondWith(fetch(event.request));
    return;
  }

  // The manifest is network-first (never serve a stale one while online),
  // with this version's cached copy as the offline fallback.
  if (rel === 'manifest.webmanifest') {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request);
        if (response.ok) return response;
      } catch (e) { /* offline: fall through to cache */ }
      const cache = await caches.open(CACHE);
      const canon = await cache.match(new URL(rel, self.registration.scope).href);
      if (canon) return canon;
      const ver = await cache.match(new URL(rel + '?v=' + VERSION, self.registration.scope).href);
      if (ver) return ver;
      return new Response('Offline — manifest not cached yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  // Shell files: serve from this version's cache by exact, canonical or
  // versioned URL, then network (verified + cached) on a miss. The page
  // requests assets/app.css and the icons unversioned, the pack stores
  // them versioned (?v=1.3.5) and the worker install stores them
  // canonically — without all three lookups a fresh offline page with
  // the browser HTTP cache disabled loads unstyled.
  if (SHELL.includes(rel)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const bypass = ['reload', 'no-cache', 'no-store'].includes(event.request.cache);
      if (!bypass) {
        const exact = await cache.match(event.request);
        if (exact) return exact;
        const canon = await cache.match(new URL(rel, self.registration.scope).href);
        if (canon) return canon;
        const ver = await cache.match(new URL(rel + '?v=' + VERSION, self.registration.scope).href);
        if (ver) return ver;
      }
      const response = await fetch(event.request);
      if (!response.ok) return response;
      const checked = await verifiedResponse(rel, response);
      if (!checked.ok) return checked;
      await cache.put(event.request, checked.clone()).catch(() => {});
      return checked;
    })());
    return;
  }

  const versioned = url.searchParams.get('v') === VERSION;
  const isAsset = rel.startsWith('assets/');
  if (!isAsset) return; // README, sitemap, tests etc.: plain network.

  if (!versioned) {
    // Unversioned/other-version code: network only, never cached, never
    // served from cache. Prevents mixed-version execution and poisoning.
    event.respondWith(fetch(event.request));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const bypass = ['reload', 'no-cache', 'no-store'].includes(event.request.cache);
    if (!bypass) {
      const cached = await cache.match(event.request); // exact URL incl. ?v=
      if (cached) return cached;
    }
    const response = await fetch(event.request);
    if (!response.ok) return response;
    const checked = await verifiedResponse(rel, response);
    if (!checked.ok) return checked;
    await cache.put(event.request, checked.clone()).catch(() => {});
    return checked;
  })());
});
