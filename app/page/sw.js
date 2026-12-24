/** Keeps the app's own files on the device, so it opens without a connection. Nothing of the shop is kept here: that is in the
 *  page's own storage, and goes when the device is signed out. All files are of one build, never some new and some old. */
const BUILD = '__BUILD__', FILES = __FILES__;

self.addEventListener('install', (event) => { event.waitUntil((async () => { const cache = await caches.open(BUILD); await cache.addAll(['/', ...FILES].map((file) => new Request(file, { cache: 'reload' }))); await self.skipWaiting(); })()); });
self.addEventListener('activate', (event) => { event.waitUntil((async () => { for (const name of await caches.keys()) if (name !== BUILD) await caches.delete(name); await self.clients.claim(); })()); });
self.addEventListener('fetch', (event) => {
  const { pathname, origin } = new URL(event.request.url);
  if (event.request.method !== 'GET' || origin !== self.location.origin || (pathname !== '/' && !FILES.includes(pathname))) return;
  event.respondWith((async () => (await (await caches.open(BUILD)).match(pathname)) ?? fetch(event.request))());
});
