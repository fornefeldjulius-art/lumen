// Generalprobe: Dateien der Proben laden, offline bereithalten und mit Lernzeit, Flamme und Tagesrunde verbinden.
// Inhalte der Proben kommen nie in content.tasks, Suche, Karte oder Tagesrunde.
import { content, themaId } from './content.js';
import { store, dayKey, dayNum } from './store.js';
import { NS } from './ns.js';
import { wahlVon } from './gp-punkte.js';
import { currentPlan, mondayOf } from './plan.js';
export { stuecke as textStuecke, mitBelegen, alleAufgaben } from './gp-text.js';

const BASIS = new URL('../content/generalprobe/', import.meta.url);
const holen = async (pfad, opt = { cache: 'no-cache' }) => { const r = await fetch(new URL(pfad, BASIS), opt); if (!r.ok) throw new Error('Datei fehlt'); return r; };

// ---------- Liste der Proben und Prüfungsprofil ----------
let liste = null, nw = null;
export async function probenListe() {
  if (!liste) { try { liste = (await (await holen('index.json')).json()).proben || []; } catch { return []; } }
  return liste;
}
export async function probe(id) { return (await probenListe()).find(p => p.id === id) || null; }
export async function profile() {
  if (!nw) nw = (await (await fetch(new URL('../content/laender/NW.json', import.meta.url), { cache: 'no-cache' })).json()).generalprobe.filter(p => p.probe);
  return nw;
}
// P für eine Probe. Beim Testlauf steht es in seiner eigenen Datei.
export async function profilFuer(eintrag) {
  if (eintrag.fach === 'testlauf') return (await ladeAufgaben(eintrag)).pruefung;
  const p = (await profile()).find(x => x.abschluss === eintrag.abschluss && x.fach === eintrag.fach);
  return p ? p.probe : null;
}

// ---------- Proben-Cache: gehört zu genau einer Fassung der Inhalte ----------
const cacheName = e => `${NS}-probe-${e.id}-${e.inhalt}`;
const url = (e, name) => new URL(`${e.ordner}/${name}?v=${e.inhalt}`, BASIS).href;
const kannCache = () => 'caches' in globalThis;
// Alle Dateien der Probe laden. fortschritt(fertig, alle). Ergebnis: { ok, fehlt: [Dateinamen], neu: auf dem Server liegt schon eine neuere Fassung von Lumen }
export async function cacheFuellen(e, fortschritt = () => {}) {
  const r = await fuellen(e, fortschritt);
  // Manchmal nimmt ein vorhandener Cache nichts mehr an, ohne einen Fehler zu melden (gesehen in WebKit). Dann einmal neu anlegen.
  if (!r.ok || !kannCache() || await cacheBereit(e)) return r;
  await caches.delete(cacheName(e));
  return fuellen(e, fortschritt);
}
async function fuellen(e, fortschritt) {
  if (!kannCache()) return { ok: false, fehlt: [...e.dateien] };
  const c = await caches.open(cacheName(e)), fehlt = [];
  let n = 0, neu = false;
  await Promise.all(e.dateien.map(async name => {
    try {
      if (!await c.match(url(e, name))) {
        const r = await fetch(url(e, name), { cache: 'reload' });
        if (r.status === 409) neu = true; // sw.js lässt keine Dateien aus einer anderen Fassung durch
        if (!r.ok || r.status !== 200) throw new Error('fehlt');
        const b = await r.blob();
        if (!b.size) throw new Error('leer');
        await c.put(url(e, name), new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || b.type || 'application/octet-stream', 'Content-Length': String(b.size) } }));
      }
    } catch { fehlt.push(name); }
    fortschritt(++n, e.dateien.length);
  }));
  try { await profile(); } catch { fehlt.push('Prüfungsprofil'); }
  if (neu) navigator.serviceWorker.getRegistration().then(x => x && x.update()).catch(() => {}); // die neue Fassung schon mal holen
  return { ok: !fehlt.length, fehlt, neu };
}
export async function cacheBereit(e) {
  if (!kannCache()) return false;
  try { const c = await caches.open(cacheName(e)); return (await Promise.all(e.dateien.map(n => c.match(url(e, n))))).every(Boolean); } catch { return false; }
}
async function datei(e, name) {
  if (kannCache()) { try { const r = await caches.open(cacheName(e)).then(c => c.match(url(e, name))); if (r) return r; } catch { /* dann aus dem Netz */ } }
  return holen(`${e.ordner}/${name}?v=${e.inhalt}`);
}
export async function dateiBlob(e, name) {
  const b = await (await datei(e, name)).blob(), typ = { pdf: 'application/pdf', svg: 'image/svg+xml', mp3: 'audio/mpeg' }[name.split('.').pop()];
  return typ && b.type !== typ ? new Blob([b], { type: typ }) : b;
}
// Adresse für <img> und <audio>. Mit Service Worker die echte Datei (er beantwortet Range-Anfragen), sonst eine Blob-Adresse.
export async function dateiUrl(e, name) {
  if (navigator.serviceWorker && navigator.serviceWorker.controller) return url(e, name);
  return URL.createObjectURL(await dateiBlob(e, name));
}
// Alte Proben-Caches löschen. gebraucht: [{ probe, inhalt }] der laufenden und offenen Versuche
export async function aufraeumen(gebraucht) {
  if (!kannCache()) return;
  const behalten = new Set(gebraucht.map(g => cacheName({ id: g.probe, inhalt: g.inhalt })));
  for (const e of await probenListe()) behalten.add(cacheName(e));
  for (const k of await caches.keys()) if (k.startsWith(NS + '-probe-') && !behalten.has(k)) await caches.delete(k);
}
// Eintrag in der Fassung, mit der ein Versuch begonnen hat. Fehlt sie im Speicher, gilt die aktuelle.
export async function eintragFuer(v) {
  const e = await probe(v.probe);
  if (!e || !v.inhalt || v.inhalt === e.inhalt) return e;
  const alt = { ...e, inhalt: v.inhalt };
  return kannCache() && await caches.has(cacheName(alt)) ? alt : e;
}

// ---------- Aufgaben und Lösungen ----------
export async function ladeAufgaben(e) { return (await datei(e, 'aufgaben.json')).json(); }
export const darfLoesungen = v => !!v && ['korrektur', 'fertig'].includes(v.stand);
// Nur das, was zu diesem Versuch gehört: Der andere Teil und die nicht gewählte Schreibaufgabe in Deutsch bleiben verschlossen.
export async function ladeLoesungen(e, v) {
  if (!darfLoesungen(v) || v.probe !== e.id) throw new Error('Noch verschlossen');
  const [L, A] = await Promise.all([datei(e, 'loesungen.json').then(r => r.json()), ladeAufgaben(e)]);
  const teil = v.umfang === 'teil1' ? 1 : v.umfang === 'teil2' ? 2 : 0;
  const da = new Set(), wahl = new Set();
  for (const t of A.teile) for (const g of t.gruppen) {
    if (teil && t.nr !== teil) continue;
    if (!g.wahl) { g.aufgaben.forEach(a => da.add(a.id)); continue; }
    for (const w of g.wahl) if (wahlVon(v, g.id) === w.id) { wahl.add(w.id); w.aufgaben.forEach(a => da.add(a.id)); }
  }
  const passt = x => !x || wahl.has(x), nimm = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => wahl.has(k) || (!hatWahl(A) && teil !== 1)));
  const P = await profilFuer(e), bereich = new Map(P.bereiche.map(b => [b.id, b.teil]));
  L.loesungen = Object.fromEntries(Object.entries(L.loesungen).filter(([k]) => da.has(k)));
  L.gesamt = (L.gesamt || []).filter(g => passt(g.fuer) && (!teil || bereich.get(g.bereich) === teil));
  L.muster = nimm(L.muster); L.mittel = nimm(L.mittel);
  const krit = new Set(L.gesamt.flatMap(g => g.kriterien.map(k => k.id)));
  L.schritte = (L.schritte || []).filter(s => passt(s.fuer)).map(s => ({ ...s, aufgaben: (s.aufgaben || []).filter(i => da.has(i)), kriterien: (s.kriterien || []).filter(i => krit.has(i)) }))
    .filter(s => s.aufgaben.length || s.kriterien.length || (s.art === 'sprache1' && teil !== 1));
  if (teil === 2) L.hoertexte = [];
  return L;
}
const hatWahl = A => A.teile.some(t => t.gruppen.some(g => g.wahl));
const hilf = {};
export async function hilfen(fach) {
  if (!hilf[fach]) { try { hilf[fach] = await (await holen(`hilfen-${fach}.json`)).json(); } catch { return {}; } }
  return hilf[fach];
}

// ---------- Verbindung zu Lernzeit, Flamme und Tagesrunde ----------
// Gutgeschrieben wird je Versuch unter einem festen Schlüssel. Zweimal dasselbe zu melden, zählt also nur einmal.
// Auch Sprints und Abschluss-Test laufen hierüber (focus.js), ihre Schlüssel beginnen mit „arbeit:“.
export function tagPlus(tag, schluessel, minuten, ziel) {
  const days = store.state.days;
  const d = days[tag] || (days[tag] = { done: false, total: 0, correct: 0, secs: 0, span: 0, minutes: 0, riddle: null, kind: 'probe', before: {}, after: {}, bonus: false });
  d.extra = { ...(d.extra || {}), [schluessel]: Math.max(0, Math.min(200, Math.round(minuten))) };
  if (ziel) d.done = true;
  store.save();
}
const tagVon = ms => dayKey(dayNum(new Date(ms)));
// Abgegebene Probe: Zeit für den Starttag, Tagesziel nur bei „Komplett“. Der Testlauf zählt nicht.
export function gutschreiben(v, minuten) {
  if (v.probe === 'testlauf' || !v.start) return false;
  tagPlus(tagVon(v.start), v.id + ':p', minuten, v.umfang === 'komplett');
  // im Fahrplan die Probeprüfung dieser Woche abhaken
  const plan = currentPlan(), fach = { deutsch: 'de', mathe: 'ma', englisch: 'en' }[v.probe.split('-')[1]], tag = dayNum(new Date(v.start));
  if (plan && fach && v.umfang === 'komplett') { plan.p.log[`probe-${fach}-${mondayOf(tag)}`] = tag; store.save(); }
  return true;
}
// Fertiger Korrekturschritt: aktive Zeit, höchstens 10 Minuten, der Tag zählt als erreicht.
export function schrittGutschreiben(v, schritt, minuten, jetzt = Date.now()) {
  if (v.probe === 'testlauf') return false;
  tagPlus(tagVon(jetzt), v.id + ':' + schritt, Math.min(10, minuten), true);
  return true;
}
// Themen der drei nächsten Schritte: eine Woche lang etwa 30 Prozent der Tagesrunde
export function themenNachProbe(v, ids, jetzt = Date.now()) {
  if (v.probe === 'testlauf') return;
  const topics = [...new Set(ids.map(themaId))].filter(t => content.byTopic[t]).slice(0, 12);
  const alt = (store.state.nach || []).filter(x => x.v !== v.id);
  store.state.nach = topics.length ? [{ v: v.id, topics, bis: dayNum(new Date(jetzt)) + 7 }, ...alt].slice(0, 6) : alt;
  store.save();
}
