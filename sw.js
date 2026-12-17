/* Storyteller Pocket service worker: keeps the app working with no connection.
   It only ever serves the app's own files. It never fetches anything else.
   Version 1.9: it asks the network first (new versions show up on the next open),
   and falls back to the saved copy when you are offline or the connection is slow. */
const CACHE = 'pocket-v1.9.3';
const FILES = ['./', 'index.html', 'pocket.css', 'pocket.js', 'bundle.js', 'types.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // cloud-brain calls are never touched here
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r && r.ok) cache.put(e.request, r.clone()); return r; });
    if (!saved) return net;
    return Promise.race([net.catch(() => saved), new Promise(res => setTimeout(() => res(saved), 2500))]);
  })());
});
