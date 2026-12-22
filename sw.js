// Service Worker: alles offline verfügbar. Antwortet sofort aus dem Speicher
// und holt im Hintergrund die neueste Fassung (neue Aufgaben sind beim nächsten Start da).
const CACHE = 'lumen-v25';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/map.css', 'css/flame.css',
  'js/app.js', 'js/store.js', 'js/lock.js', 'js/content.js', 'js/learn.js', 'js/map.js', 'js/tasks.js', 'js/session.js', 'js/media.js', 'js/album.js', 'js/write.js', 'js/probe.js', 'js/spick.js', 'js/duel.js', 'js/nav.js', 'js/ui.js', 'js/profile.js', 'js/modus.js', 'js/fsrs.js', 'js/focus.js', 'js/review.js', 'js/hub.js', 'vendor/ts-fsrs/ts-fsrs.umd.js', 'js/own.js', 'js/exams.js', 'js/trainer.js', 'js/fahrplan.js', 'js/plan.js', 'js/packs.js', 'js/kids.js', 'js/home.js', 'js/mapview.js', 'js/repeat.js', 'js/flame.js',
  'data/topics.json', 'data/writing.json', 'data/regeln.json', 'data/modules/index.json', 'content/packs/index.json', 'content/packs/abi-mathe-analysis.json', 'content/packs/abi-mathe-stochastik.json', 'content/packs/abi-mathe-geometrie.json', 'content/packs/abi-deutsch-literatur.json', 'content/packs/abi-deutsch-sachtexte.json', 'content/packs/abi-englisch-skills.json', 'content/packs/abi-englisch-topics.json', 'content/packs/msa-mathe.json', 'content/packs/msa-kontexte.json', 'content/packs/msa-deutsch-lesen.json', 'content/packs/msa-deutsch-sprache.json', 'content/packs/msa-englisch-sprache.json', 'content/packs/msa-englisch-skills.json', 'content/packs/gs-mathe.json', 'content/packs/gs-deutsch.json', 'content/packs/studium-brueckenkurs-mathe.json', 'content/packs/abi-biologie.json', 'content/packs/abi-chemie.json', 'content/packs/abi-physik.json', 'content/packs/studium-wissenschaftliches-arbeiten.json', 'content/packs/studium-statistik.json', 'content/packs/studium-bwl.json', 'content/packs/studium-vwl.json', 'content/packs/studium-programmieren.json', 'content/packs/sek-deutsch-sprachliche-mittel.json', 'content/laender/index.json', 'data/modules/zp10-nrw.json', 'data/modules/msa-mathe.json', 'data/modules/msa-deutsch.json', 'data/modules/msa-englisch.json', 'data/modules/brueckenkurs-mathe.json', 'data/modules/abi-nawi.json', 'data/modules/studium-grundlagen.json', 'data/modules/abi-deutsch.json', 'data/modules/abi-mathe.json', 'data/modules/abi-englisch.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' umgeht den HTTP-Cache des Browsers, sonst landen alte Dateien unter der neuen Version
    const fresh = url => new Request(url, { cache: 'reload' });
    await cache.addAll(SHELL.map(fresh));
    try {
      const meta = await (await fetch('data/topics.json', { cache: 'no-cache' })).json();
      await cache.addAll(meta.topics.map(t => fresh('data/tasks/' + t.file)));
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

// Nur die App-Adresse selbst (Ordner oder index.html) ist die App. Andere direkt geöffnete Dateien behalten ihre Adresse.
const ROOT = new URL(self.registration.scope).pathname;
const isApp = url => { const p = new URL(url).pathname; return p === ROOT || p === ROOT + 'index.html'; };

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = req.mode === 'navigate' && isApp(req.url) ? 'index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    const network = fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' })).then(res => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { event.waitUntil(network); return cached; }
    const res = await network;
    return res || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
