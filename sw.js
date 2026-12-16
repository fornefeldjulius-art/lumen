// Service Worker: alles offline verfügbar. Antwortet sofort aus dem Speicher
// und holt im Hintergrund die neueste Fassung (neue Aufgaben sind beim nächsten Start da).
const CACHE = 'lumen-v4';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/store.js', 'js/lock.js', 'js/content.js', 'js/learn.js', 'js/map.js', 'js/tasks.js', 'js/session.js', 'js/media.js', 'js/album.js', 'js/write.js', 'js/duel.js', 'js/nav.js', 'js/ui.js', 'js/profile.js', 'js/own.js', 'js/exams.js', 'js/trainer.js',
  'data/topics.json', 'data/writing.json', 'data/modules/index.json', 'data/modules/zp10-nrw.json', 'data/modules/abi-deutsch.json', 'data/modules/abi-mathe.json', 'data/modules/abi-englisch.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    try {
      const meta = await (await fetch('data/topics.json', { cache: 'no-cache' })).json();
      await cache.addAll(meta.topics.map(t => 'data/tasks/' + t.file));
    } catch (e) { /* beim nächsten Start erneut */ }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    const network = fetch(req).then(res => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { event.waitUntil(network); return cached; }
    const res = await network;
    return res || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
