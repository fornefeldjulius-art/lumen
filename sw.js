// Service Worker: alles offline verfügbar. Antwortet sofort aus dem Speicher
// und holt im Hintergrund die neueste Fassung (neue Aufgaben sind beim nächsten Start da).
// Auf GitHub Pages teilen sich alle Seiten eines Kontos die Caches. Deshalb eigener Vorname, abgeleitet aus dem Ordner (wie js/ns.js).
const ROOT = new URL(self.registration.scope).pathname;
const seg = ROOT.split('/')[1] || '';
const NS = /^lumen-[a-z0-9]{1,20}$/.test(seg) ? seg : 'lumen';
const CACHE = NS + '-v32';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/map.css', 'css/flame.css', 'css/gp.css', 'css/design.css', 'icons/leo-pink.svg', 'icons/leo-natur.svg', 'icons/leo-pfote.svg',
  'js/app.js', 'js/store.js', 'js/lock.js', 'js/content.js', 'js/learn.js', 'js/map.js', 'js/tasks.js', 'js/session.js', 'js/media.js', 'js/album.js', 'js/write.js', 'js/probe.js', 'js/ns.js', 'js/farben.js', 'js/gp-text.js', 'js/gp-daten.js', 'js/gp-uhr.js', 'js/gp-versuch.js', 'js/gp-punkte.js', 'js/gp-auswertung.js', 'js/gp-ton.js', 'js/gp-start.js', 'js/gp-lauf.js', 'js/gp-korrektur.js', 'js/gp-ergebnis.js', 'js/gp-bausteine.js', 'js/spick.js', 'js/duel.js', 'js/nav.js', 'js/ui.js', 'js/profile.js', 'js/schule.js', 'js/modus.js', 'js/fsrs.js', 'js/focus.js', 'js/review.js', 'js/hub.js', 'vendor/ts-fsrs/ts-fsrs.umd.js', 'js/own.js', 'js/exams.js', 'js/trainer.js', 'js/fahrplan.js', 'js/plan.js', 'js/pruefung.js', 'js/pruefinfo.js', 'js/packs.js', 'js/kids.js', 'js/home.js', 'js/mapview.js', 'js/repeat.js', 'js/flame.js',
  'data/topics.json', 'data/writing.json', 'data/regeln.json', 'data/stoff.json', 'data/modules/index.json', 'content/packs/index.json', 'content/packs/abi-mathe-analysis.json', 'content/packs/abi-mathe-stochastik.json', 'content/packs/abi-mathe-geometrie.json', 'content/packs/abi-deutsch-literatur.json', 'content/packs/abi-deutsch-sachtexte.json', 'content/packs/abi-englisch-skills.json', 'content/packs/abi-englisch-topics.json', 'content/packs/msa-mathe.json', 'content/packs/msa-kontexte.json', 'content/packs/msa-deutsch-lesen.json', 'content/packs/msa-deutsch-sprache.json', 'content/packs/msa-englisch-sprache.json', 'content/packs/msa-englisch-skills.json', 'content/packs/gs-mathe.json', 'content/packs/gs-deutsch.json', 'content/packs/studium-brueckenkurs-mathe.json', 'content/packs/abi-biologie.json', 'content/packs/abi-chemie.json', 'content/packs/abi-physik.json', 'content/packs/studium-wissenschaftliches-arbeiten.json', 'content/packs/studium-statistik.json', 'content/packs/studium-bwl.json', 'content/packs/studium-vwl.json', 'content/packs/studium-programmieren.json', 'content/packs/sek-deutsch-sprachliche-mittel.json', 'content/laender/index.json', 'content/laender/BW.json', 'content/laender/BY.json', 'content/laender/BE.json', 'content/laender/BB.json', 'content/laender/HB.json', 'content/laender/HH.json', 'content/laender/HE.json', 'content/laender/MV.json', 'content/laender/NI.json', 'content/laender/NW.json', 'content/laender/RP.json', 'content/laender/SL.json', 'content/laender/SN.json', 'content/laender/ST.json', 'content/laender/SH.json', 'content/laender/TH.json', 'content/generalprobe/index.json', 'content/generalprobe/hilfen-testlauf.json', 'content/generalprobe/hilfen-deutsch.json', 'content/generalprobe/hilfen-mathe.json', 'content/generalprobe/hilfen-englisch.json', 'content/generalprobe/tontest.mp3', 'data/modules/zp10-nrw.json', 'data/modules/msa-mathe.json', 'data/modules/msa-deutsch.json', 'data/modules/msa-englisch.json', 'data/modules/brueckenkurs-mathe.json', 'data/modules/abi-nawi.json', 'data/modules/studium-grundlagen.json', 'data/modules/abi-deutsch.json', 'data/modules/abi-mathe.json', 'data/modules/abi-englisch.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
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
    // nur eigene alte Fassungen. Proben-Caches (…-probe-…) räumt die Seite auf, wenn kein Versuch sie mehr braucht.
    for (const key of await caches.keys()) if (key.startsWith(NS + '-v') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Nur die App-Adresse selbst (Ordner oder index.html) ist die App. Andere direkt geöffnete Dateien behalten ihre Adresse.
const isApp = url => { const p = new URL(url).pathname; return p === ROOT || p === ROOT + 'index.html'; };

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const probe = new URL(req.url);
  if (probe.pathname.startsWith(ROOT + 'content/generalprobe/') && probe.searchParams.has('v')) { event.respondWith(ausProbe(req, probe.searchParams.get('v'))); return; }
  if (req.headers.has('range')) { event.respondWith((async () => teil(req, await (await caches.open(CACHE)).match(req.url, { ignoreSearch: true })))()); return; }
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

// Dateien einer Generalprobe: immer genau die Fassung, mit der die Probe begonnen hat. Die Seite füllt den Cache vor dem Start.
async function ausProbe(req, v) {
  for (const key of await caches.keys()) {
    if (!key.startsWith(NS + '-probe-') || !key.endsWith('-' + v)) continue;
    const hit = await (await caches.open(key)).match(req.url);
    if (hit) return teil(req, hit);
  }
  return teil(req, null);
}
// Ton: Das iPhone fragt nach Ausschnitten (Range) und spielt nur, wenn die Antwort 206 ist.
async function teil(req, hit) {
  if (!hit) return fetch(req).catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }));
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!range || (!range[1] && !range[2])) return hit;
  const b = await hit.blob(), typ = hit.headers.get('Content-Type') || b.type;
  const von = range[1] ? +range[1] : Math.max(0, b.size - +range[2]);
  const bis = range[1] && range[2] ? Math.min(+range[2], b.size - 1) : b.size - 1;
  if (von >= b.size || von > bis) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${b.size}` } });
  return new Response(b.slice(von, bis + 1, typ), { status: 206, statusText: 'Partial Content', headers: { 'Content-Type': typ, 'Content-Range': `bytes ${von}-${bis}/${b.size}`, 'Content-Length': String(bis - von + 1), 'Accept-Ranges': 'bytes' } });
}
