// Hörtexte: fertige Aufnahmen laden, aufheben und abspielen. Aufgenommen werden sie mit tools/hoertexte_ton.py.
// - content/hoertexte/index.json sagt, welche Aufnahmen es gibt. v ist die Kennung des Inhalts und steht in der Adresse (?v=…).
// - Geladen wird eine Aufnahme erst, wenn eine Übung mit ihr beginnt. Danach liegt sie in einem eigenen Speicher (…-ton). Den räumt sw.js bei
//   einem Update nicht weg, deshalb geht sie auch später ohne Netz.
// - Die Stimme des Handys (media.js) spricht nur Texte, zu denen es gar keine Aufnahme gibt.
import { content } from './content.js';
import { NS } from './ns.js';
import { bildschirmAn, bildschirmAus } from './wach.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const BASIS = new URL('../content/hoertexte/', import.meta.url), SPEICHER = NS + '-ton';
const kannCache = () => 'caches' in globalThis;
export const HOER_ARTEN = ['mc', 'number', 'tf']; // diese Aufgaben gehen im Hörblock (hoerblock.js)
export const LANGSAM = 0.8;

const da = new Set();       // Aufnahmen, die im Speicher liegen
const imKopf = new Map();   // geladen, aber der Speicher nimmt sie nicht an: gilt, solange Lumen offen ist
const unterwegs = new Map();
const aufnahme = id => content.aufnahmen[id] || null;
const url = id => new URL(`${aufnahme(id).datei}?v=${aufnahme(id).v}`, BASIS).href;
export const hatAufnahme = id => !!aufnahme(id);

// Beim Start: nachsehen, was schon da ist. Aufnahmen, die es so nicht mehr gibt, fliegen raus.
export async function initHoeren() {
  const ids = Object.keys(content.aufnahmen);
  if (!kannCache() || !ids.length) return;
  try {
    if (!await caches.has(SPEICHER)) return;
    const c = await caches.open(SPEICHER), gibt = new Map(ids.map(id => [url(id), id]));
    for (const r of await c.keys()) { const id = gibt.get(r.url); if (id) da.add(id); else await c.delete(r); }
  } catch { /* dann wird neu geladen */ }
}
// Kann man den Hörtext jetzt hören? Ohne Netz nur, wenn die Aufnahme schon da ist.
export function hoerbar(id) {
  if (!aufnahme(id)) return 'speechSynthesis' in globalThis;
  return geladen(id) || (globalThis.navigator || {}).onLine !== false;
}
export const geladen = id => da.has(id) || imKopf.has(id);

// Aufnahme laden. Ergebnis: true, wenn sie da ist
export function hole(id) {
  if (!aufnahme(id)) return Promise.resolve(false);
  if (geladen(id)) return Promise.resolve(true);
  if (!unterwegs.has(id)) unterwegs.set(id, laden(id).catch(() => false).finally(() => unterwegs.delete(id)));
  return unterwegs.get(id);
}
async function laden(id) {
  const halt = new AbortController(), uhr = setTimeout(() => halt.abort(), 20000);
  let b;
  try {
    const r = await fetch(url(id), { cache: 'reload', signal: halt.signal });
    if (r.status !== 200) return false;
    b = await r.arrayBuffer();
  } finally { clearTimeout(uhr); }
  // Nach dem Hochladen liefert GitHub noch bis zu zehn Minuten alte Dateien aus
  if (globalThis.crypto && crypto.subtle) {
    const s = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b), 0, 6)].map(x => x.toString(16).padStart(2, '0')).join('');
    if (s !== aufnahme(id).v) return false;
  }
  const antwort = () => new Response(b, { headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(b.byteLength) } });
  try {
    const c = await caches.open(SPEICHER);
    await c.put(url(id), antwort());
    if (await c.match(url(id))) { da.add(id); return true; } // nachsehen: Das iPhone nimmt manchmal etwas nicht an, ohne es zu melden
  } catch { /* kein Speicher frei */ }
  imKopf.set(id, new Blob([b], { type: 'audio/mpeg' }));
  return true;
}
// Adresse für <audio>. Mit Service Worker die echte Datei (er beantwortet Range-Anfragen), sonst eine Blob-Adresse.
async function adresse(id) {
  if (!imKopf.has(id)) {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) return url(id);
    const r = await (await caches.open(SPEICHER)).match(url(id));
    if (!r) { da.delete(id); throw new Error('Aufnahme fehlt'); }
    imKopf.set(id, new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }));
  }
  return URL.createObjectURL(imKopf.get(id));
}

// ---------- Abspielen ----------
// Ein <audio> für alle Hörtexte: Einmal angetippt, darf es auf dem iPhone weiterspielen.
let el = null, chef = null;
function element() {
  if (!el) { el = document.createElement('audio'); el.preload = 'auto'; el.setAttribute('playsinline', ''); document.body.append(el); }
  return el;
}
const zeit = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Knopf, Balken und „Langsamer“ für eine Aufnahme. beiAnfang: es spielt von vorn los, beiEnde: einmal bis zum Schluss gehört.
// Ergebnis: Element mit spiele(), halt(), cleanup() und laeuft
export function spieler(id, { beiAnfang = () => {}, beiEnde = () => {}, beiWechsel = () => {} } = {}) {
  const box = h('div', 'spieler'), a = element(), ich = {}, weg = new AbortController(), hoer = (was, fn) => a.addEventListener(was, () => { if (chef === ich) fn(); }, { signal: weg.signal });
  const play = h('button', 'btn primary sp-los', 'Anhören'), lang = h('button', 'btn sp-lang', 'Langsamer');
  const balken = h('input', 'sp-balken'), uhr = h('span', 'sp-zeit'), info = h('p', 'muted small sp-info'), dauer = () => (chef === ich && Number.isFinite(a.duration) && a.duration > 0 ? a.duration : aufnahme(id).sek);
  balken.type = 'range'; balken.min = 0; balken.step = 0.1; balken.setAttribute('aria-label', 'Stelle in der Aufnahme');
  lang.setAttribute('aria-pressed', 'false'); info.setAttribute('role', 'status'); info.hidden = true;
  let zieht = false, bereit = false, langsam = false, gewollt = false, gespielt = false, blob = '', zu = false;
  const sage = t => { info.textContent = t; info.hidden = !t; };
  const zeige = () => {
    const s = zieht ? +balken.value : chef === ich && bereit ? a.currentTime : 0, d = dauer();
    balken.max = d; if (!zieht) balken.value = s;
    balken.style.setProperty('--weit', Math.min(100, s / d * 100) + '%');
    uhr.textContent = `${zeit(s)} / ${zeit(d)}`; balken.setAttribute('aria-valuetext', `${zeit(s)} von ${zeit(d)}`);
  };
  const knopf = () => { play.textContent = box.laeuft ? 'Pause' : chef === ich && bereit && a.currentTime > 0.3 && !a.ended ? 'Weiter' : gespielt ? 'Nochmal' : 'Anhören'; };
  const wechsel = an => { if (box.laeuft === an) return; box.laeuft = an; if (an) bildschirmAn('hoeren'); else bildschirmAus('hoeren'); knopf(); beiWechsel(an); };
  // Aufnahme in das Element legen. Das passiert schon vor dem Tipp, sonst darf das iPhone nicht abspielen.
  async function legen() {
    play.disabled = true;
    if (!geladen(id)) sage('Die Aufnahme wird geladen …');
    const ok = await hole(id), wo = ok && await adresse(id).catch(() => '');
    if (zu) { if (wo && wo.startsWith('blob:')) URL.revokeObjectURL(wo); return false; }
    play.disabled = false;
    if (!wo) { sage('Die Aufnahme ist noch nicht auf deinem Handy. Dafür brauchst du kurz Internet.'); play.textContent = 'Neu laden'; return false; }
    if (chef && chef !== ich && chef.raus) chef.raus();
    chef = ich; if (wo.startsWith('blob:')) blob = wo;
    a.src = wo; tempo(); a.load(); bereit = true;
    sage(''); knopf(); zeige();
    return true;
  }
  const tempo = () => { a.defaultPlaybackRate = a.playbackRate = langsam ? LANGSAM : 1; };
  ich.raus = () => { bereit = false; wechsel(false); if (blob) { URL.revokeObjectURL(blob); blob = ''; } };
  box.laeuft = false;
  box.spiele = () => {
    if (!bereit || chef !== ich) return legen().then(ok => { if (ok) return box.spiele(); });
    if (a.ended) a.currentTime = 0;
    gewollt = true; tempo();
    if (a.currentTime < 0.3) beiAnfang();
    return a.play().then(() => sage(''), e => {
      if (zu || (e && e.name === 'AbortError')) return;
      wechsel(false);
      if (e && e.name === 'NotAllowedError') return; // zu lange geladen: Der nächste Tipp klappt
      bereit = false; sage('Das hat nicht geklappt. Tipp noch einmal.');
    });
  };
  box.halt = () => { gewollt = false; if (chef === ich) a.pause(); };
  box.cleanup = () => {
    zu = true; weg.abort(); box.halt(); wechsel(false);
    if (chef === ich) { chef = null; ich.raus(); a.removeAttribute('src'); a.load(); }
  };
  play.onclick = () => (box.laeuft ? box.halt() : box.spiele());
  lang.onclick = () => { langsam = !langsam; lang.setAttribute('aria-pressed', String(langsam)); lang.classList.toggle('an', langsam); if (chef === ich) tempo(); };
  balken.oninput = () => { zieht = true; zeige(); };
  balken.onchange = () => { if (bereit && chef === ich) a.currentTime = Math.min(+balken.value, Math.max(0, dauer() - 0.05)); zieht = false; zeige(); knopf(); };
  hoer('playing', () => wechsel(true));
  hoer('pause', () => { wechsel(false); knopf(); });
  hoer('ended', () => { gespielt = true; wechsel(false); knopf(); zeige(); if (gewollt) beiEnde(); gewollt = false; });
  hoer('timeupdate', zeige); hoer('seeked', zeige); hoer('loadedmetadata', zeige);
  hoer('error', () => { if (!bereit) return; bereit = false; wechsel(false); sage('Das hat nicht geklappt. Tipp noch einmal.'); });
  const oben = h('div', 'sp-zeile'), unten = h('div', 'sp-zeile');
  oben.append(play, lang); unten.append(balken, uhr);
  box.append(oben, unten, info);
  zeige(); legen();
  return box;
}
