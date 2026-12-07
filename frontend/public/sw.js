// Service Worker for Gandhara Arts
//
// Kept deliberately small. It only handles:
//   - page navigations: network first, the cached shell when offline
//   - the app's hashed /assets/ files: cache first (their names change
//     whenever their content does, so a cached copy is always correct)
// Everything else (product photos, uploads, videos, the API, analytics,
// other sites) goes straight to the network and the browser's own HTTP
// cache. Routing those through this worker added a delay to every image
// and filled the device with duplicate copies of them.

const CACHE_VERSION = 'gandhara-v5';
const ASSET_CACHE = 'gandhara-assets-v5';
const MAX_ASSETS = 120;

const SHELL_URLS = ['/', '/GandharaImages/Gandharalogo.webp'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

// Remove every cache from earlier versions, including the old runtime cache of images
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((name) => name !== CACHE_VERSION && name !== ASSET_CACHE).map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

const trimAssets = async () => {
  const cache = await caches.open(ASSET_CACHE);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)));
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: always fresh when online; the cached shell keeps the site usable offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/').then((cached) => cached || Response.error()))
    );
    return;
  }

  // Hashed build files: never change under the same name
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy)).then(trimAssets));
        }
        return response;
      }))
    );
  }
  // Anything else: not handled here
});
