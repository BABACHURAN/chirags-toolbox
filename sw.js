// Chirag's Toolbox service worker — GitHub Pages subdirectory safe (all paths relative to this file).
const VERSION = '1.1.1';
const CACHE = 'chirags-toolbox-v1.1.1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  // Preserve previous offline packs until the app verifies the new pack and migrates; only claim clients.
  event.waitUntil(self.clients.claim());
});

function cacheIfOk(request, response) {
  if (response && response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  // Only handle this app's scope (/chirags-toolbox/ on GitHub Pages).
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;

  const isPage = event.request.mode === 'navigate'
    || url.pathname.endsWith('/')
    || url.pathname.endsWith('/index.html')
    || url.pathname.endsWith('/manifest.webmanifest')
    || url.pathname.endsWith('/sw.js');

  if (isPage) {
    // Network-first shell so updates arrive; cached homepage fallback offline.
    event.respondWith(
      fetch(event.request)
        .then(response => cacheIfOk(event.request, response))
        .catch(async () => {
          const cached = await caches.match(event.request, { ignoreSearch: true });
          if (cached) return cached;
          const home = await caches.match(new URL('index.html', self.registration.scope).href, { ignoreSearch: true })
            || await caches.match('./index.html', { ignoreSearch: true })
            || await caches.match('index.html', { ignoreSearch: true });
          if (home) return home;
          return new Response('Offline — Chirag\'s Toolbox shell is not cached yet. Open it once online and download the offline pack in Settings.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Explicit reload/no-cache (offline pack re-download) must fetch fresh copies.
  if (event.request.cache === 'reload' || event.request.cache === 'no-cache' || event.request.cache === 'no-store') {
    event.respondWith(fetch(event.request).then(response => cacheIfOk(event.request, response)));
    return;
  }

  // Libraries/assets: cache-first for offline speed, revalidate in background
  // so updated files replace stale ones without breaking offline use.
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cached => {
      const network = fetch(event.request)
        .then(response => cacheIfOk(event.request, response))
        .catch(() => cached);
      return cached || network;
    })
  );
});
