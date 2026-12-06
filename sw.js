// Chirag's Toolbox service worker v1.3.2 — GitHub Pages subdirectory safe.
// Cache-consistency rules:
// - This worker owns exactly one cache: chirags-toolbox-v1.3.2.
// - Versioned assets (?v=1.3.2) are immutable: exact-match lookup in the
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
const VERSION = '1.3.2';
const CACHE = 'chirags-toolbox-v1.3.2';
const SHELL = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'assets/app.css'];
const ASSET_HASHES = {
  "manifest.webmanifest":"2f8386b6a47c54e6386f953107b95ead62582aa1da9771e9a982561904df2233",
  "icon.svg":"1e58532297c13170c929b1ca672868834d6c3e09e4118ce266d08441431a341f",
  "icon-192.png":"557a742748829873d3b9c1bfed067c1120bc86653643e138683981e692fbef9c",
  "icon-512.png":"d1bc0ca3bdf8c611a05a3ae048ad75f1199a483d3b8c1057b15d105789393642",
  "assets/app.css":"8953aff9e86b531d839c21e8c35a2febd557cca41099b63a325c0a5b8f86e5ce",
  "assets/qpdf.wasm":"69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd",
  "assets/qpdf.js":"c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884",
  "assets/lib-2.js":"cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41",
  "assets/lib-3.js":"0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f",
  "assets/lib-4.js":"e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54",
  "assets/lib-5.js":"83dd8e5ae29436bd3d3ef4f4a915125b3951264994c25de0359d3fbd105abe15",
  "assets/lib-6.mjs":"522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42",
  "assets/lib-7.mjs":"b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31",
  "assets/lib-8.js":"79ec86f82856005b1c887905cfccfcfbec3821ca61c7fd5a952faa5f778f791c",
  "assets/tool-resume.js":"50a8a1d9363cc8279bbf5b9cc86d18845e455a03c526d04cf4353ab7ec850a89",
  "assets/tool-background-remover.js":"b4bfe18f8b2bd03c3e8fb3eba4384c8a13f3fa9eaa3432910263008ab6a25f97",
  "assets/tool-delhi-metro.js":"f0f647a55641a89330c2a71822ef97916d9a05567a6453369ea06bb0a430e3b8",
  "assets/metro-data.js":"deba2ca404b94b0b6800ae8a7b985b9a4a83356801c9cfaeb5b8d7522154f7bc",
  "assets/tool-scicalc.js":"e7fe189e818bb41f0be73fd4d9ce41f7ee2088319b92dc772134f8a193106955",
  "assets/tool-qr.js":"c88202afeddcd11c8027b3866ad010398398858ffddfbfe82ce92da6eea99bfc",
  "assets/tool-receipt.js":"2d08adb781222ca412a7bdc8d2dd87573fe00d4a5e75c7bb06f0963ea2ea2b62",
  "assets/tool-pdf-watermark.js":"e84dda890d9cf8723f30d6a5a50c55c332cd187eebaf109c4fec9cdf56fa34b7",
  "assets/tool-pdf-sign.js":"9eab206f16976332d7cdd4181b1b3c26bfb10b3ec3a6277a0c4367fedd627ee2",
  "assets/tool-pdf-organizer.js":"de8fbf0fcdb64b16f7b19b328913b52188240dae252168fb93b8bd14cfb8b437",
  "assets/tool-pdf-nup.js":"adcf75b3215f2c4ac503948f230c4182da0cfc174f87cb5d5da7919bcd02fc42",
  "assets/tool-frontpage.js":"7257eb7afb37a71ec0ad136e0358361e197fcce844c3a2d200d94c912a19a243",
  "assets/tool-unit-converter.js":"c123f9360a279e253ecadaa6b3d835cefb1ca25fc38390abae23b26c2ff9161b",
  "assets/tool-graph-plotter.js":"5a04a29cba5fc5e1bd63680d431e625a813c7ebdd651f085d9fb98425b5e5170",
  "assets/cloud-api.js":"3249265ec7d628b13a4aabc2eae06305ad1e8793c1aeae701d5f089c2298fe7a",
  "assets/tool-passport.js":"beb3447fa65206708373420f37d66e25662d46d27d0047940dff4886f94c02dc",
  "assets/tool-spreadsheet.js":"a12e96290e58050495e38e31b50bd4bd3fd87290338fd019d5d27406dbd4831b",
  "assets/tool-pdf-tools.js":"50f8d1441c0c12b0d0c7964c0b188234943b556274067e0eab7f7ef5addff13f",
  "assets/tool-scanner.js":"5fbabe54306ef8559a2974018bab3f60997179014b53b69281e727eb459fc5fa",
  "assets/tool-image-tools.js":"169490f0a780b44b3cc8be1cf7a74ed85921f982d1650ab5d8cf9a8ef7a2058e"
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
    // Fetch the shell fresh and verify it belongs to this version before
    // storing anything; a failed install leaves the old worker in charge.
    const fetched = [];
    for (const rel of SHELL) {
      const url = new URL(rel, self.registration.scope).href;
      const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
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
  // them versioned (?v=1.3.2) and the worker install stores them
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
