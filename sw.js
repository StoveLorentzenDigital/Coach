// Coach service worker — offline app shell + install support.
// Network-first so the app updates as soon as the host serves new files,
// with a cache fallback so it still launches when the host is down.
const CACHE = 'coach-v2';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './coach.css', './main.js', './state.js', './nav.js', './tasks.js',
  './planning.js', './analysis.js', './pomodoro.js', './persistence.js',
  './icon-192.png', './icon-512.png', './icon-512-maskable.png', './coach.ico',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.allSettled(ASSETS.map((u) => c.add(u)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    } catch (err) {
      const cached = await caches.match(req);
      return cached || caches.match('./index.html');
    }
  })());
});
