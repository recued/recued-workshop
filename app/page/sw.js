/** Cache only this build's static files, scoped to this installation. The
 * server always gets the first say on opening a remote staff address. */
import { background, canReopen, tag } from './background.js';
import { base, openStore } from './store.js';
import { request } from './staff-request.js';

const BUILD = '__BUILD__', FILES = __FILES__;
const prefix = 'workshop:' + base + ':', name = prefix + BUILD;
const remote = base.startsWith('/staff/');
const files = new Set(FILES.map((file) => base + file.slice(1)));
const index = base + 'index.html';

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(name);
  const requests = [...files].map((path) => new Request(path, { cache: 'reload' }));
  if (remote) {
    // Phones on one Wi-Fi share Reception's request budget. Loading the page
    // and immediately fetching the whole app again can crowd out live work.
    // Pace only the background copy. Activate only after every batch succeeds.
    const batch = 8;
    for (let i = 0; i < requests.length; i += batch) {
      if (i) await new Promise((resume) => setTimeout(resume, 200));
      await cache.addAll(requests.slice(i, i + batch));
    }
  } else await cache.addAll(requests);
  await self.skipWaiting();
})()));
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== name) await caches.delete(key);
  await self.clients.claim();
})()));

async function openRemote(req) {
  let answer;
  try { answer = await fetch(req); }
  catch {
    const store = await openStore();
    if (await canReopen(store)) return (await (await caches.open(name)).match(index)) ?? Response.error();
    return Response.error();
  }
  if ([401, 403, 404].includes(answer.status)) {
    const store = await openStore();
    await store.remove('kept', 'remoteAccess');
  }
  return answer;
}

self.addEventListener('fetch', (event) => {
  const req = event.request, url = new URL(req.url);
  if (remote && req.method === 'POST' && url.origin === self.location.origin &&
      url.pathname === base && url.searchParams.has('pair')) {
    event.respondWith((async () => {
      const reply = await fetch(req);
      // A new pairing must finish opening online before any offline access.
      if (reply.ok) await (await openStore()).remove('kept', 'remoteAccess');
      return reply;
    })());
    return;
  }
  // Pairing links, live data, exports and media are never cached.
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  const path = url.pathname;
  if (path !== base && !files.has(path)) return;
  if (remote && (path === base || path === index)) { event.respondWith(openRemote(req)); return; }
  if (remote && req.mode === 'navigate') return;
  event.respondWith((async () => (await (await caches.open(name)).match(path === base ? index : path)) ?? fetch(req))());
});

self.addEventListener('sync', (event) => {
  if (event.tag !== tag) return;
  event.waitUntil((async () => {
    const store = await openStore();
    if (!store.lasting) throw new Error('Device storage unavailable');
    const done = await background(store, request);
    if (!done) throw new Error('Still waiting for the shop');
    for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage(tag);
  })());
});
