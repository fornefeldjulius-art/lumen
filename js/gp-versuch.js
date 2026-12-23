// Versuche der Generalprobe speichern: jeder Durchlauf ist ein eigener Datensatz und überschreibt nie einen anderen.
// Schlüssel: versuche:<pid> (kurze Liste), versuch:<pid>:<id> (Datensatz), probe-aktiv ({ pid, id } oder null, gilt fürs ganze Gerät)
import { store, kvGet, kvSet, kvDel, kvChange } from './store.js';
import { fortschreiben } from './gp-uhr.js';

const STAENDE = ['offen', 'teil1', 'teil2', 'uebertragen', 'korrektur', 'fertig', 'abgebrochen'];
const LAUFEND = ['teil1', 'teil2'], ZU_TUN = ['uebertragen', 'korrektur'];
const GESEHEN = 'Aufgaben schon gesehen';
const listeKey = pid => 'versuche:' + pid, key = (pid, id) => `versuch:${pid}:${id}`, AKTIV = 'probe-aktiv';

// ---------- Prüfen und Säubern ----------
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x, max) => (typeof x === 'string' ? x.slice(0, max) : '');
const idOk = x => typeof x === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(x) && !['__proto__', 'constructor', 'prototype'].includes(x);
const pidOk = x => typeof x === 'string' && /^p[a-z0-9]{1,12}$/.test(x);
const zahl = (x, lo, hi) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : 0);
const ganz = (x, lo, hi) => Math.round(zahl(x, lo, hi));
const ms = x => (typeof x === 'number' && x >= 1e12 && x <= 1e14 ? Math.round(x) : null); // echter Zeitpunkt oder null
const aus = (x, liste, sonst) => (liste.includes(x) ? x : sonst);
// Objekt mit geprüften Schlüsseln. fn gibt undefined zurück, wenn der Wert nicht taugt.
const karte = (o, fn) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k]) => idOk(k)).map(([k, x]) => [k, fn(x)]).filter(([, x]) => x !== undefined));
const siebe = (x, fn) => (Array.isArray(x) ? x : []).map(fn).filter(y => y !== undefined);

function antwort(a) {
  if (!isObj(a)) return undefined;
  const out = {}, wert = x => (typeof x === 'string' ? x.slice(0, 200) : typeof x === 'boolean' ? x : undefined);
  if (typeof a.w === 'string') out.w = a.w.slice(0, 200);
  else if (Array.isArray(a.w)) out.w = siebe(a.w, x => (typeof x === 'string' ? x.slice(0, 200) : undefined)).slice(0, 60);
  else if (isObj(a.w)) out.w = karte(a.w, wert);
  if (typeof a.beleg === 'string') out.beleg = a.beleg.slice(0, 4000);
  if (typeof a.t === 'string') out.t = a.t.slice(0, 10000);
  return Object.keys(out).length ? out : undefined;
}
// Punkte je Kriterium. p darf noch fehlen, wenn erst der Absatz eingetragen ist.
function bewertung(b) {
  if (!isObj(b)) return undefined;
  const p = Number.isInteger(b.p) && b.p >= 0 && b.p <= 100 ? b.p : null, absatz = Number.isInteger(b.absatz) && b.absatz >= 1 && b.absatz <= 200 ? b.absatz : null;
  return p == null && absatz == null ? undefined : { p, ...(absatz == null ? {} : { absatz }) };
}
const spanne = p => (isObj(p) && ms(p.von) != null ? { von: ms(p.von), art: aus(p.art, ['notfall', 'ton'], 'notfall') } : undefined);

export function sauber(roh) {
  if (!isObj(roh) || !idOk(roh.id) || !pidOk(roh.pid) || !idOk(roh.probe)) return null;
  if (!STAENDE.includes(roh.stand) || !['komplett', 'teil1', 'teil2'].includes(roh.umfang)) return null;
  const start = ms(roh.start), o = x => (isObj(x) ? x : {});
  if (start == null && !['offen', 'abgebrochen'].includes(roh.stand)) return null; // ohne Start keine Uhr
  const s = o(roh.sprache), arten = o(s.arten), pu = o(roh.punkte), t = roh.ton;
  return {
    id: roh.id, rev: ganz(roh.rev, 0, 1e9), pid: roh.pid, probe: roh.probe, inhalt: str(roh.inhalt, 80), durchlauf: ganz(roh.durchlauf, 1, 1e4) || 1,
    umfang: roh.umfang, arbeitsweise: aus(roh.arbeitsweise, ['app', 'druck'], 'app'), nurWahl: aus(roh.nurWahl, ['A', 'B'], ''), stand: roh.stand, start,
    fristen: { teil1: ms(o(roh.fristen).teil1), ende: ms(o(roh.fristen).ende) }, abgaben: { teil1: ms(o(roh.abgaben).teil1), ende: ms(o(roh.abgaben).ende) },
    pause: spanne(roh.pause) || null,
    pausen: siebe(roh.pausen, p => { const x = spanne(p), bis = x && ms(p.bis); return x && bis != null && bis >= x.von ? { von: x.von, bis, art: x.art } : undefined; }),
    ton: isObj(t) ? { stelle: zahl(t.stelle, 0, 36000), dauer: zahl(t.dauer, 0, 36000), gestartet: t.gestartet === true, fertig: ms(t.fertig), ...(ms(t.um) == null ? {} : { um: ms(t.um) }) } : null,
    wahl: karte(roh.wahl, x => (idOk(x) ? x : undefined)), antworten: karte(roh.antworten, antwort),
    punkte: { ich: karte(pu.ich, bewertung), zweite: karte(pu.zweite, bewertung), vereinbart: karte(pu.vereinbart, bewertung) },
    sprache: { woerter5: ganz(s.woerter5, 0, 1000), zeilen: ganz(s.zeilen, 0, 2000), arten: Object.fromEntries(['gross', 'dass', 'komma', 'endung', 'wort'].map(k => [k, ganz(arten[k], 0, 1000)])) },
    schritte: karte(roh.schritte, x => (isObj(x) && ms(x.fertig) != null ? { fertig: ms(x.fertig), minuten: zahl(x.minuten, 0, 600) } : undefined)),
    zweifel: [...new Set(siebe(roh.zweifel, x => (idOk(x) ? x : undefined)))], vermerke: [...new Set(siebe(roh.vermerke, x => str(x, 80) || undefined))].slice(0, 20),
    gutschrift: roh.gutschrift === true, note: str(roh.note, 12),
  };
}
// Kurzer Eintrag für die Liste
const kurz = v => ({ id: v.id, probe: v.probe, durchlauf: v.durchlauf, umfang: v.umfang, stand: v.stand, start: v.start, ende: v.abgaben.ende, note: v.note || '', inhalt: v.inhalt, wahl: { ...v.wahl } });
function kurzSauber(x) {
  if (!isObj(x) || !idOk(x.id) || !idOk(x.probe) || !STAENDE.includes(x.stand)) return undefined;
  return {
    id: x.id, probe: x.probe, durchlauf: ganz(x.durchlauf, 1, 1e4) || 1, umfang: aus(x.umfang, ['komplett', 'teil1', 'teil2'], 'komplett'), stand: x.stand,
    start: ms(x.start), ende: ms(x.ende), note: str(x.note, 12), inhalt: str(x.inhalt, 80), wahl: karte(x.wahl, y => (idOk(y) ? y : undefined)),
  };
}
const neuesteZuerst = l => l.sort((a, b) => (b.start || 1e15) - (a.start || 1e15));

// ---------- Vorgänge nacheinander ----------
let kette = Promise.resolve();
function nacheinander(fn) {
  const p = kette.then(fn);
  kette = p.catch(() => {}); // ein Fehler hält die folgenden nicht auf
  return p;
}
const veraltet = new WeakSet(); // Objekte, zu denen es im Speicher schon einen neueren Stand gibt
let cache = null; // { liste, aktiv } des eigenen Profils für offeneArbeit()

async function listeLesen(pid) { return siebe(await kvGet(listeKey(pid)), kurzSauber); }
// Datensatz schreiben, wenn er neuer ist als der gespeicherte. Danach die Liste. → true, wenn er steht
async function schreiben(neu) {
  let ok = false;
  await kvChange(key(neu.pid, neu.id), alt => { ok = !isObj(alt) || ganz(alt.rev, 0, 1e9) < neu.rev; return ok ? neu : undefined; });
  if (ok) await eintragen(neu.pid, [neu]);
  return ok;
}
async function eintragen(pid, neue) {
  const l = await kvChange(listeKey(pid), alt => {
    const out = siebe(alt, kurzSauber);
    for (const v of neue) { const i = out.findIndex(x => x.id === v.id); if (i < 0) out.push(kurz(v)); else out[i] = kurz(v); }
    return out;
  });
  if (cache && pid === store.pid) cache.liste = l;
}

// ---------- Schnittstelle ----------
// Neuer Durchlauf. Steht erst mit speichern(v) im Speicher.
export async function neuerVersuch({ probe, inhalt = '', umfang = 'komplett', arbeitsweise = 'app', nurWahl = '' }) {
  const alt = (await liste()).filter(x => x.probe === probe);
  return sauber({
    id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), pid: store.pid, probe, inhalt, umfang, arbeitsweise, nurWahl, stand: 'offen',
    durchlauf: Math.max(0, ...alt.map(x => x.durchlauf)) + 1, vermerke: alt.some(x => x.stand !== 'offen') ? [GESEHEN] : [],
  });
}
export async function ladeVersuch(id, pid = store.pid) {
  await kette;
  const v = sauber(await kvGet(key(pid, id)));
  return v && v.pid === pid && v.id === id ? v : null;
}
export async function liste(pid = store.pid) { await kette; return neuesteZuerst(await listeLesen(pid)); }
// Hält den Stand sofort fest und schreibt ihn der Reihe nach. → false, wenn es nicht geklappt hat oder im Speicher schon ein
// neuerer Stand liegt (dann neu laden: Dieses Objekt schreibt nichts mehr).
export function speichern(v) {
  v.rev = ganz(v.rev, 0, 1e9) + 1;
  const neu = JSON.parse(JSON.stringify(v));
  return nacheinander(async () => {
    if (veraltet.has(v)) return false;
    try {
      const ok = await schreiben(neu);
      if (!ok) veraltet.add(v);
      return ok;
    } catch (e) { console.warn('Lumen: Versuch nicht gespeichert', e); return false; }
  });
}
const aktivLesen = async () => { const a = await kvGet(AKTIV); return isObj(a) && pidOk(a.pid) && idOk(a.id) ? { pid: a.pid, id: a.id } : null; };
export async function aktiver() { await kette; return aktivLesen(); }
export function setzeAktiv(v) {
  const a = v ? { pid: v.pid, id: v.id } : null;
  const merken = () => { if (cache) cache.aktiv = a; };
  merken();
  return nacheinander(async () => { await kvSet(AKTIV, a); merken(); });
}

// ---------- Export, Import, Löschen ----------
export async function alleVersuche(pid = store.pid) {
  return (await Promise.all((await liste(pid)).map(x => ladeVersuch(x.id, pid)))).filter(Boolean);
}
// Import: Jeder Datensatz wird geprüft und gehört danach zu pid. Gleiche id: die höhere rev gewinnt. Gelöscht wird nie. → Zahl der übernommenen
export function uebernehmen(pid, datensaetze) {
  if (!pidOk(pid)) return Promise.resolve(0);
  const neue = siebe(datensaetze, x => sauber(isObj(x) ? { ...x, pid } : null) || undefined);
  return nacheinander(async () => {
    let n = 0;
    for (const v of neue) {
      fortschreiben(v, null, Date.now()); // lief beim Export noch: abgelaufene Fristen nachholen
      try { if (await schreiben(v)) n++; } catch (e) { console.warn('Lumen: Versuch nicht übernommen', e); }
    }
    return n;
  });
}
export function loescheAlle(pid) {
  return nacheinander(async () => {
    for (const x of await listeLesen(pid)) await kvDel(key(pid, x.id));
    await kvDel(listeKey(pid));
    const a = await aktivLesen();
    if (a && a.pid === pid) await kvSet(AKTIV, null);
    if (cache) { if (pid === store.pid) cache.liste = []; if (cache.aktiv && cache.aktiv.pid === pid) cache.aktiv = null; }
  });
}

// ---------- Läuft etwas oder ist etwas offen? ----------
export function bereit() { return nacheinander(async () => { cache = { liste: await listeLesen(store.pid), aktiv: await aktivLesen() }; }); }
// Vor bereit() gilt vorsichtshalber: ja
export function offeneArbeit() {
  if (!cache) { bereit().catch(() => {}); return true; }
  return !!cache.aktiv || cache.liste.some(x => ZU_TUN.includes(x.stand));
}
// Alle Proben-Fassungen, deren Dateien noch gebraucht werden (alle Profile), für aufraeumen() → [{ probe, inhalt }]
export async function gebraucht() {
  const out = [];
  for (const { id } of store.meta.list) for (const x of await liste(id)) if ([...LAUFEND, ...ZU_TUN].includes(x.stand)) out.push({ probe: x.probe, inhalt: x.inhalt });
  return out;
}
