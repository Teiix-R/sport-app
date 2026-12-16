// Garde l'appli utilisable sans réseau. Les données passent par /api et ne sont jamais mises en cache ici.
// Deux caches : le code (remplacé à chaque version) et "media" (images et bibliothèque, gardés entre les versions).
const VERSION = 'v4';
const MEDIA = 'media';
const SHELL = ['/', '/index.html', '/app.css', '/app.js', '/program.js', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/outfit.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const shell = await caches.open(VERSION);
    await shell.addAll(SHELL);
    // Bibliothèque et images des exercices de base : disponibles hors connexion dès l'installation.
    const media = await caches.open(MEDIA);
    const code = await (await fetch('/program.js')).text();
    const ids = [...new Set([...code.matchAll(/img: '([^']+)'/g)].map((m) => m[1]))];
    const urls = ['/data/exercises.json', ...ids.flatMap((id) => [`/img/ex/${id}/0.jpg`, `/img/ex/${id}/1.jpg`])];
    await Promise.all(urls.map(async (u) => { if (!(await media.match(u))) await media.add(u).catch(() => {}); }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== MEDIA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')));
    return;
  }
  const media = url.pathname.startsWith('/img/') || url.pathname.startsWith('/data/');
  e.respondWith((async () => {
    if (media) {
      const hit = await caches.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(e.request);
        if (res.ok) (await caches.open(MEDIA)).put(e.request, res.clone());
        return res;
      } catch { return Response.error(); }
    }
    // Code : réseau d'abord pour avoir la dernière version, cache en secours.
    try {
      const res = await fetch(e.request);
      if (res.ok) (await caches.open(VERSION)).put(e.request, res.clone());
      return res;
    } catch {
      return (await caches.match(e.request)) || Response.error();
    }
  })());
});
