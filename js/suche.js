// Die Suche (nur Rechnen, gezeichnet wird in review.js). Stichwörter und Seiten stehen in data/suche.json.
//   const ix = neuerIndex(); const r = finde(ix, 'pq formel');
//   r = { themen, andere, seiten, seitenZuerst, aufgaben, aehnlich }
import { content } from './content.js';
import { store } from './store.js';
import { kidMode, onMap, fitsLevel, topicChosen, topicFach } from './learn.js';
import { schreibtZP10, mitGeneralprobe, pruefungen } from './schule.js';
import { meinePruefung, modulZu } from './plan.js';
import { questionText } from './album.js';

// ---------- Schreibweisen angleichen ----------
// Groß und klein, ä/ae/a, ß/ss und ph/f werden gleich. Beide Seiten laufen hier durch, deshalb darf das Ergebnis seltsam aussehen.
export const glatt = s => String(s).toLowerCase().replace(/\u00ad/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/([aou])e/g, '$1').replace(/ph(?!wert)(?=\p{L}{2})/gu, 'f').replace(/(\p{L}{2})ph/gu, '$1f'); // „pH-Wert“ bleibt
const teile = s => glatt(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// Endungen weg: Kommas → komma, Brüche → bruch, Zellen → zell
const stamm = w => { const s = w.length > 4 ? w.replace(/(en|er|es|e|s)$|([lr])n$/, '$2') : w; return s.length > 3 ? s : w; };
// Zählen nur, wenn sonst kein Wort da ist („was ist fotosynthese“)
const FUELL = new Set(teile('und oder mit ohne im in am an auf bei von vom zu zum zur für über der die das den dem des ein eine einen einer was ist sind wie man macht geht the of and to'));

// Höchstens ein Tippfehler: ein Buchstabe falsch, zu viel, zu wenig oder zwei vertauscht
export function fastGleich(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let x = a.length, y = b.length; while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; }
  return (x - i <= 1 && y - i <= 1) || (x - i === 2 && y - i === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]);
}

// ---------- Ein gesuchtes Wort gegen ein Wort im Stoff ----------
// 1 = gleich … 0 = passt nicht. Unter vier Buchstaben zählt nur der Wortanfang.
const LANG = 4, TIPP = 5;
function vergleiche(w, t, tipp) {
  if (w.w === t.w) return 1;
  if (w.w.length < 2) return 0; // das „e“ in „e-Funktion“ steht für sich
  if (w.s === t.s) return 0.97;
  if (t.w.startsWith(w.w)) return 0.9;
  if (w.w.length >= LANG && t.w.includes(w.w)) return 0.8;
  if (tipp && w.w.length >= TIPP && (fastGleich(w.w, t.w) || fastGleich(w.s, t.s))) return 0.6;
  if (tipp && w.w.length > TIPP && t.w.length > w.w.length && fastGleich(w.w, t.w.slice(0, w.w.length))) return 0.55;
  // Zusammengesetzt: „Kommasetzung“ fängt mit „Komma“ an, „Bruchrechnung“ hört mit „Rechnung“ auf
  if (t.s.length >= 5 && w.w.startsWith(t.s)) return 0.5;
  if (t.w.length >= 5 && w.w.endsWith(t.w)) return 0.3;
  return 0;
}
// Viele Wörter kommen bei mehreren Themen vor. Jedes wird je Suche nur einmal verglichen.
function passt(w, t, tipp) {
  const m = tipp ? w.mit : w.ohne; let v = m.get(t);
  if (v === undefined) m.set(t, v = vergleiche(w, t, tipp));
  return v;
}
const gesucht = w => ({ w, s: stamm(w), mit: new Map(), ohne: new Map() });
const bekannt = new Map(); // jedes Wort im Stoff gibt es nur einmal als Objekt
const wort = w => { let t = bekannt.get(w); if (!t) bekannt.set(w, t = { w, s: stamm(w), paare: null }); return t; };
const satz = s => { const t = teile(s); return { ganz: t.join(''), worte: t.map(wort) }; };
const woerter = s => String(s || '').split(',').map(x => satz(x)).filter(x => x.ganz);

// Ein Treffer im Namen zählt immer mehr als einer in den Stichwörtern. Halbe Treffer (Teilwort, Tippfehler) liegen darunter.
const NAME = { ganz: 110, mal: 100 }, STICH = { ganz: 72, mal: 64 }, FACH = 25, GUT = 40, MAX = 12;
const mal = (p, v) => (p >= 0.8 ? p * v : p * v * 0.8);

function punkte(e, q, tipp) {
  const ganz = (x, v) => (x.ganz === q.ganz ? v : tipp && q.ganz.length >= TIPP && fastGleich(x.ganz, q.ganz) ? v * 0.6 : q.worte.length > 1 && q.ganz.length >= LANG && x.ganz.startsWith(q.ganz) ? v * 0.85 : 0);
  let best = ganz(e.name, NAME.ganz), platz = -1;
  e.stich.forEach((x, k) => { const p = ganz(x, STICH.ganz); if (p > best) { best = p; platz = k; } });
  // Wort für Wort: Jedes muss irgendwo passen, im Namen, in den Stichwörtern oder im Fach
  let summe = 0, getroffen = 0, starke = 0, stellen = 0;
  for (const w of q.worte) {
    let p = 0, wo = -1;
    for (const t of e.name.worte) p = Math.max(p, mal(passt(w, t, tipp), NAME.mal));
    e.stich.forEach((x, k) => { for (const t of x.worte) { const n = mal(passt(w, t, tipp), x.worte.length > 1 ? STICH.mal - 4 : STICH.mal); if (n > p) { p = n; wo = k; } } });
    for (const t of e.fach) if (passt(w, t, false) >= 0.9) p = Math.max(p, q.worte.length === 1 && w.w === t.w ? 65 : FACH); // „Mathe“ allein zeigt die Themen des Fachs
    if (p) getroffen++;
    if (p >= GUT) starke++;
    summe += p; stellen += wo;
  }
  const schnitt = summe / q.worte.length, alle = getroffen === q.worte.length;
  if (schnitt > best) platz = stellen; // wie weit vorn die Stichwörter stehen, entscheidet bei Gleichstand
  return { p: Math.max(best, alle ? schnitt : 0), teil: !alle && starke ? schnitt * 0.6 : 0, platz };
}

// ---------- Index ----------
function eintrag(t) {
  const d = content.suche, f = topicFach(t);
  return { t, name: satz(t.name), stich: woerter((d.themen || {})[t.id]), fach: [f, t.subject].filter((x, i, a) => x && a.indexOf(x) === i).flatMap(x => teile((d.faecher || {})[x] || (content.bySubject[x] || {}).name || x)).map(wort) };
}
const gibtEs = t => !t.special && (content.taskList[t.id] || []).length > 0;

function seiten() {
  const p = store.state.profile, kind = kidMode(), probe = !!p && mitGeneralprobe(p);
  const wann = { zp10: () => !kind && probe, ohneZp10: () => !kind && !probe, gross: () => !kind };
  const out = (content.suche.seiten || []).filter(s => !s.wann || wann[s.wann]()).map(s => ({ s, name: satz(s.titel), stich: woerter(s.woerter), fach: [] }));
  // Die eigene Abschlussprüfung, in NRW die ZP10
  const m = kind || !p ? null : modulZu(meinePruefung(p) || pruefungen(p).find(e => e.ueblich) || pruefungen(p)[0]);
  if (m) out.unshift({ s: { titel: m.name, sub: 'Üben und Termine für deine Prüfung', pfad: '/modul/' + m.id }, name: satz(m.name), stich: woerter(['Abschlussprüfung', m.pruefung.x.kurz, m.pruefung.x.name, ...(schreibtZP10(p) || /^zp10/.test(m.id) ? ['ZAP', 'ZP10', 'ZP', 'zentrale Prüfung', 'zentrale Abschlussprüfung', 'ZP10 Prüfung', 'ZAP Prüfung'] : [])].filter(Boolean).join(',')), fach: [] });
  return out;
}

// Jedes Mal neu, wenn die Seite aufgeht: Stoff, Fächer und eigene Karten können sich geändert haben
export function neuerIndex() {
  const alle = content.topics.filter(gibtEs), mein = alle.filter(onMap);
  return {
    mein: mein.map(eintrag),
    andere: alle.filter(t => !onMap(t) && fitsLevel(t) && !topicChosen(t)).map(eintrag),
    rest: alle.filter(t => !onMap(t) && !fitsLevel(t)), restIndex: null, // andere Klassen: nur, um ähnliche Themen vorzuschlagen
    seiten: seiten(), aufgaben: null, offen: mein.flatMap(t => content.taskList[t.id]).filter(t => !t.text && !t.listen && t.type !== 'write'), worte: new Map(),
  };
}

// Aufgaben: ein Wörterbuch mit allen Wörtern aus Fragen und Antworten. Gesucht wird nur darin, das geht auch auf alten Handys schnell.
export const fragetext = t => questionText(t).replace(/\s+/g, ' ').trim();
const merke = new WeakMap(); // Aufgabe → ihre Wörter, damit der zweite Aufbau fast nichts kostet
function lies(t) {
  let l = merke.get(t);
  if (!l) merke.set(t, l = [...new Set(teile(fragetext(t) + ' ' + (t.options ? t.options.join(' ') : '')))]);
  return l;
}
// Baut ms Millisekunden lang am Wörterbuch weiter. true = fertig
export function baueWeiter(ix, ms = Infinity) {
  const ende = performance.now() + ms, l = ix.offen;
  ix.aufgaben = ix.aufgaben || [];
  while (ix.aufgaben.length < l.length) {
    const t = l[ix.aufgaben.length], k = ix.aufgaben.push(t) - 1;
    for (const w of lies(t)) { const x = ix.worte.get(w); if (x) x.push(k); else ix.worte.set(w, [k]); }
    if (k % 50 === 49 && performance.now() > ende) return false;
  }
  if (ms < Infinity && !ix.restIndex) { restIndex(ix); return false; }
  return true;
}
function findeAufgaben(ix, q, themen) {
  baueWeiter(ix);
  let treffer = null; // Nummer der Aufgabe → true, wenn bisher jedes Wort als ganzes oder am Wortanfang vorkam
  for (const { w } of q.worte) {
    const neu = new Map(), nimm = (l, vorn) => { for (const k of l) if (!treffer || treffer.has(k)) neu.set(k, neu.get(k) || (vorn && (!treffer || treffer.get(k)))); };
    for (const [x, l] of ix.worte) if (w.length > 1 ? x.startsWith(w) : x === w) nimm(l, true); else if (w.length >= LANG && x.includes(w)) nimm(l, false);
    if (!neu.size && w.length >= TIPP) for (const [x, l] of ix.worte) if (fastGleich(w, x)) nimm(l, true);
    treffer = neu;
    if (!neu.size) return [];
  }
  // zuerst Aufgaben aus passenden Themen, dann ganze Wörter, dann Wortteile
  const da = new Set(themen.map(t => t.id)), rang = ([k, vorn]) => (da.has(ix.aufgaben[k].topic) ? 0 : vorn ? 1 : 2);
  return [...treffer].map(x => [rang(x), x[0]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => ix.aufgaben[x[1]]);
}

// ---------- Ähnliche Themen, wenn es gar nichts gibt ----------
const restIndex = ix => ix.restIndex || (ix.restIndex = ix.rest.map(eintrag));
const paare = s => { const o = new Set(); for (let i = 0; i < s.length - 1; i++) o.add(s.slice(i, i + 2)); return o; };
const aehnlichkeit = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return a.size + b.size ? 2 * n / (a.size + b.size) : 0; };
function aehnlich(ix, q) {
  const wert = new Map(ix.mein.map(e => [e, 0]));
  // Gibt es das Wort in einer anderen Klasse, dann zählen gleiches Fach und gemeinsame Stichwörter
  const fremd = ordne(restIndex(ix), q, true).filter(x => x.p >= GUT)[0];
  if (fremd) {
    const worte = e => new Set([...e.name.worte, ...e.stich.flatMap(x => x.worte)].map(t => t.s).filter(s => s.length > 3)), da = worte(fremd.e), f = topicFach(fremd.e.t);
    for (const e of ix.mein) { let n = topicFach(e.t) === f ? 2 : 0; if (n) for (const s of worte(e)) if (da.has(s)) n++; wert.set(e, n); }
  } else {
    const ws = q.worte.filter(w => w.w.length > 2).map(w => paare(w.w));
    const gemerkt = new Map(), nah = t => { let n = gemerkt.get(t); if (n === undefined) { n = 0; const p = t.paare || (t.paare = paare(t.w)); for (const w of ws) n = Math.max(n, aehnlichkeit(w, p)); gemerkt.set(t, n); } return n; };
    for (const e of ix.mein) { let n = 0; for (const x of [e.name, ...e.stich]) for (const t of x.worte) n = Math.max(n, nah(t)); wert.set(e, n); }
  }
  return [...wert].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0].t);
}

// ---------- Suchen ----------
function ordne(liste, q, tipp) {
  return liste.map(e => ({ e, ...punkte(e, q, tipp) })).filter(x => x.p > 0 || x.teil > 0);
}
const reihe = (a, b) => b.p - a.p || a.platz - b.platz || a.e.name.worte.length - b.e.name.worte.length || (a.e.t ? a.e.t.name.localeCompare(b.e.t.name, 'de') : 0);

export function finde(ix, text) {
  const alle = teile(text).map(gesucht), ohne = alle.filter(w => !FUELL.has(w.w)), worte = ohne.length ? ohne : alle;
  const ganz = alle.map(w => w.w).join('');
  if (ganz.length < 2) return null;
  const q = { worte, ganz };
  const gruppen = [ix.mein, ix.andere, ix.seiten];
  const bester = l => Math.max(0, ...l.flat().map(x => x.p));
  let r = gruppen.map(l => ordne(l, q, false));
  if (bester(r) < GUT) r = gruppen.map(l => ordne(l, q, true));          // dann mit Tippfehler
  if (bester(r) < FACH && worte.length > 1) r = r.map(l => l.map(x => ({ ...x, p: Math.max(x.p, x.teil) }))); // dann reicht ein Teil der Wörter
  // Schwache Treffer nur zeigen, wenn es keine guten gibt
  // Gibt es genaue Treffer, fallen halbe weg: „Median“ ist nicht „Media“, „EU“ nicht „Euphemismus“
  const top = bester(r), grenze = top >= STICH.ganz && ganz.length < LANG ? STICH.mal - 4 : top >= 55 ? 45 : top >= GUT ? GUT : Math.max(1, top * 0.8);
  const [mein, andere, seite] = r.map(l => l.filter(x => x.p >= grenze).sort(reihe));
  const themen = mein.slice(0, MAX).map(x => x.e.t), aufgaben = findeAufgaben(ix, q, themen);
  const out = { themen, andere: andere.slice(0, MAX).map(x => x.e.t), seiten: seite.slice(0, 3).map(x => x.e.s), aufgaben, aehnlich: [],
    seitenZuerst: seite.length > 0 && seite[0].p > Math.max(0, ...mein.map(x => x.p), ...andere.map(x => x.p)) };
  if (!out.themen.length && !out.andere.length && !out.seiten.length && !aufgaben.length) out.aehnlich = aehnlich(ix, q);
  return out;
}
