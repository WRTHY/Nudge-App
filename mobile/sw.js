// Keeps the app's own files on the phone so Nudge opens offline. Serves the saved copy at once and
// fetches a fresh one behind it for next time. The relay's /v1/ endpoints are never touched.
const VERSION = '__VERSION__'; // filled in by scripts/build-mobile.mjs
const CACHE = `nudge-${VERSION}`;
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('nudge-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/v1/')) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const key = url.pathname.endsWith('/') ? new Request(new URL('index.html', url)) : e.request;
    const hit = await c.match(key, { ignoreSearch: true });
    const fresh = fetch(e.request).then((r) => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => hit);
    return hit || fresh;
  }));
});
