// Garde l'appli utilisable sans réseau. Les données passent par /api et ne sont jamais mises en cache ici.
const VERSION = 'v3';
const SHELL = ['/', '/index.html', '/app.css', '/app.js', '/program.js', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/outfit.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')));
    return;
  }
  // Réseau d'abord pour le code (mises à jour immédiates), cache en secours ; cache d'abord pour images et données.
  const cacheFirst = url.pathname.startsWith('/img/') || url.pathname.startsWith('/data/');
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    if (cacheFirst) {
      const hit = await cache.match(e.request);
      if (hit) return hit;
    }
    try {
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request)) || Response.error();
    }
  })());
});
