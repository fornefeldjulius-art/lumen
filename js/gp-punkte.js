// Punkte und Übungsnote der Generalprobe. Rein: keine Uhr, kein Speicher, kein DOM.
import { alleAufgaben } from './gp-text.js';

const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const hat = (o, k) => isObj(o) && Object.hasOwn(o, k);
const glatt = s => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim();

// ---------- Zahlen vergleichen ----------
const LEER = /[\s\u00a0\u2000-\u200b\u202f\u205f\u2060\ufeff]+/g;
const BRUCH = /[¼-¾⅐-⅞]/g; // ein Zeichen wie ½
const HOCH = '⁰¹²³⁴⁵⁶⁷⁸⁹';
// Einheiten, die hinter einer Zahl stehen dürfen. Ob sie passen, zählt nicht hier, sondern bei den Punkten für Maßeinheiten.
const WORT = '(?:mm|cm|dm|m|km|ha|a|qmm|qcm|qdm|qm|qkm|ccm|cbm|ml|cl|dl|l|hl|mg|g|kg|t|s|sek|sekunden?|min|minuten?|h|std|stunden?|d|tage?n?|wochen?|monate?n?|jahre?n?|€|eur|euros?|ct|cents?|%|prozent|°c?|grad|v|a|w|kw|kwh|j|kj|n|meter|zentimeter|kilometer|liter|gramm|kilogramm|tonnen?|stück|mal)';
const EINHEIT = new RegExp(`^${WORT}(?:\\^?[23²³])?(?:(?:/|pro|je)${WORT}(?:\\^?[23²³])?)?$`);

function normal(s) {
  return String(s == null ? '' : s).slice(0, 80).replace(BRUCH, z => ' ' + z.normalize('NFKC')).replace(/⁄/g, '/').replace(/[−–—‐‑‒]/g, '-').replace(LEER, ' ').trim().toLowerCase();
}
// Alle Werte, die eine Zahl ohne Einheit bedeuten kann. „1.200“ ist 1,2 oder 1200, das entscheidet das Feld.
function werte(s) {
  let m;
  if (/^\d+$/.test(s)) return [Number(s)];
  if (/^\d*,\d+$/.test(s)) return [Number('0' + s.replace(',', '.'))];
  if (/^\d{1,3}( \d{3})+(,\d+)?$/.test(s)) return [Number(s.replace(/ /g, '').replace(',', '.'))];
  if (/^\d*\.\d+$/.test(s)) return /^[1-9]\d{0,2}\.\d{3}$/.test(s) ? [Number(s), Number(s.replace('.', ''))] : [Number('0' + s)];
  if (/^[1-9]\d{0,2}((\.\d{3}){2,}|(\.\d{3})+,\d+)$/.test(s)) return [Number(s.replace(/\./g, '').replace(',', '.'))];
  if ((m = /^(?:(\d+) )?(\d+) ?\/ ?(\d+)$/.exec(s))) return Number(m[3]) ? [Number(m[1] || 0) + Number(m[2]) / Number(m[3])] : [];
  if ((m = /^(?:(.+?) ?[·*x×] ?)?10(?:\^ ?(-? ?\d{1,2})|(⁻?)([⁰¹²³⁴⁵⁶⁷⁸⁹]{1,2}))$/.exec(s))) {
    const hoch = Number(m[2] != null ? m[2].replace(' ', '') : (m[3] ? '-' : '') + [...m[4]].map(z => HOCH.indexOf(z)).join(''));
    return (m[1] ? werte(m[1]) : [1]).map(w => w * 10 ** hoch);
  }
  return [];
}
// feld: { wert, von, bis, gleich?, einheit? }
export function zahlOk(eingabe, feld) {
  if (!isObj(feld)) return false;
  let s = normal(eingabe);
  if (!s) return false;
  const eng = x => normal(x).replace(/ ?([/·*^+-]) ?/g, '$1'); // „1 1/2“ und „11/2“ bleiben verschieden
  if (Array.isArray(feld.gleich) && feld.gleich.some(g => eng(g) && eng(g) === eng(s))) return true;
  s = s.replace(/^[a-z] ?= ?/, '').replace(/^(?:≈|~|=|ca\.?|etwa|rund|ungefähr) ?/, '').replace(/^€ ?/, '');
  const vor = /^[+-]/.test(s) ? s[0] : '';
  s = s.slice(vor.length).trim().replace(/^(\d+) ?: ?(\d+)$/, '$1/$2'); // „5 : 6“ ist auch ein Bruch
  // Zahl und Einheit trennen: längster Anfang, der eine Zahl ist und dessen Rest nichts oder eine Einheit ist
  const eigene = normal(feld.einheit).replace(/ /g, ''), von = Number(feld.von ?? feld.wert), bis = Number(feld.bis ?? feld.wert);
  if (!Number.isFinite(von) || !Number.isFinite(bis)) return false;
  for (let i = s.length; i > 0; i--) {
    const zahl = s.slice(0, i).trim().replace(/,-+$/, ''), rest = s.slice(i).replace(/ /g, '').replace(/\.$/, '');
    if (rest && rest !== eigene && !EINHEIT.test(rest)) continue;
    const w = werte(zahl);
    if (!w.length) continue;
    const e = 1e-9 * Math.max(1, Math.abs(von), Math.abs(bis));
    return w.some(x => { const y = vor === '-' ? -x : x; return y >= Math.min(von, bis) - e && y <= Math.max(von, bis) + e; });
  }
  return false;
}

// ---------- Eine Aufgabe ----------
// Punkte nach der Zahl richtiger Teile. Ohne stufen: alles oder nichts.
function nachStufen(aufgabe, loesung, richtige, alle) {
  if (!Array.isArray(loesung.stufen)) return alle && richtige === alle ? aufgabe.punkte : 0;
  const s = [...loesung.stufen].sort((a, b) => b[0] - a[0]).find(x => richtige >= x[0]);
  return s ? Math.min(aufgabe.punkte, s[1]) : 0;
}
// einzeln: je Teil (Option, Aussage, Feld, Lücke, Element) true oder false. Bei Aufgaben mit Beleg zählt hier nur das Kreuz.
export function pruefeAufgabe(aufgabe, loesung, antwort) {
  const leer = { punkte: 0, richtig: false, einzeln: {} };
  if (!isObj(aufgabe) || !isObj(loesung) || !isObj(antwort)) return leer;
  const w = antwort.w, o = isObj(w) ? w : {}, soll = isObj(loesung.richtig) ? loesung.richtig : {}, reihe = Array.isArray(loesung.richtig) ? loesung.richtig : [];
  const teile = (ids, ok) => {
    const einzeln = Object.fromEntries(ids.map(i => [i, !!ok(i)])), n = Object.values(einzeln).filter(Boolean).length;
    return { punkte: nachStufen(aufgabe, loesung, n, ids.length), richtig: ids.length > 0 && n === ids.length, einzeln };
  };
  const ids = x => (Array.isArray(x) ? x : []).map(y => y.id);
  switch (aufgabe.format) {
    case 'auswahl': {
      if (typeof w !== 'string' || !w) return leer;
      const ok = w === loesung.richtig;
      return { punkte: ok ? aufgabe.punkte : 0, richtig: ok, einzeln: { [w]: ok } };
    }
    case 'mehrfach': {
      const da = [...new Set(Array.isArray(w) ? w : [])].filter(x => ids(aufgabe.optionen).includes(x));
      const einzeln = Object.fromEntries(da.map(x => [x, reihe.includes(x)])), n = Object.values(einzeln).filter(Boolean).length;
      if (da.length > aufgabe.anzahl) return { ...leer, einzeln }; // zu viele Kreuze
      return { punkte: nachStufen(aufgabe, loesung, n, reihe.length), richtig: n > 0 && n === reihe.length, einzeln };
    }
    case 'richtigfalsch': return teile(ids(aufgabe.aussagen), i => hat(o, i) && typeof o[i] === 'boolean' && o[i] === soll[i]);
    case 'zuordnen': return teile(ids(aufgabe.links), i => hat(o, i) && o[i] === soll[i]);
    case 'ordnen': return teile(reihe, i => Array.isArray(w) && w.indexOf(i) === reihe.indexOf(i));
    case 'zahl': case 'rechnung': return teile(ids(aufgabe.felder), i => {
      const f = (loesung.felder || {})[i], a = aufgabe.felder.find(x => x.id === i);
      return hat(o, i) && !!f && zahlOk(o[i], { einheit: a.einheit, ...f });
    });
    case 'einsetzen': {
      const klein = s => (aufgabe.woerter ? glatt(s) : glatt(s).toLowerCase());
      return teile(Object.keys(soll), i => hat(o, i) && !!glatt(o[i]) && soll[i].some(r => klein(r) === klein(o[i])));
    }
    default: return leer;
  }
}
// Rechnung: Punkte, die die App für das Kriterium „Ergebnis“ vorschlägt → Zahl oder null (kein solches Kriterium oder nichts übertragen)
export function ergebnisVorschlag(aufgabe, loesung, antwort) {
  const k = ((loesung && loesung.kriterien) || []).find(x => x.art === 'ergebnis');
  const w = isObj(antwort) && isObj(antwort.w) ? antwort.w : {};
  if (!k || !(aufgabe.felder || []).some(f => glatt(w[f.id]))) return null;
  return pruefeAufgabe({ ...aufgabe, format: 'zahl' }, loesung, antwort).richtig ? k.punkte : 0;
}

// ---------- Was gehört zu diesem Versuch? ----------
export const teilVon = v => (v.umfang === 'teil1' ? 1 : v.umfang === 'teil2' ? 2 : 0);
// Gewählte Schreibaufgabe einer Gruppe, '' solange keine gewählt ist
export const wahlVon = (v, gruppe) => (v.wahl && v.wahl[gruppe]) || v.nurWahl || '';
// Aufgaben des Umfangs, von den Wahlaufgaben nur die gewählte → wie alleAufgaben()
export const aufgabenVon = (probe, v) => alleAufgaben(probe).filter(x => (!teilVon(v) || x.teil === teilVon(v)) && (!x.wahl || wahlVon(v, x.wahl) === x.fuer));
export const bereicheVon = (P, v) => P.bereiche.filter(b => !teilVon(v) || b.teil === teilVon(v));
// Fehlt noch die Wahl der Schreibaufgabe? → Gruppen-ids
export function fehlendeWahl(probe, v) {
  return probe.teile.filter(t => !teilVon(v) || t.nr === teilVon(v)).flatMap(t => t.gruppen.filter(g => g.wahl && !g.wahl.some(w => w.id === wahlVon(v, g.id))).map(g => g.id));
}
// Aufgaben ohne eigene Kriterien (kurze Antwort, Beleg, freies Einsetzen) bekommen eine einzige Frage. id = id der Aufgabe
function kuenstlich(a, l) {
  const stufen = Array.isArray(l.stufen) ? [...l.stufen.map(([n, p]) => [p, `${n} richtig`]), [0, 'weniger']] : [[a.punkte, 'ja'], [0, 'nein']];
  const frage = a.beleg ? 'Stimmen Kreuz und Zitat?' : a.format === 'einsetzen' ? 'Passt, was du eingesetzt hast?' : 'Stimmt deine Antwort mit der Lösung überein?';
  return { id: a.id, titel: `Aufgabe ${a.nr}`, frage, punkte: a.punkte, stufen, beispiele: [], fertigkeit: l.fertigkeit, kuenstlich: true };
}
// Alle Kriterien, die für Umfang und Wahl gelten. Dazu je Kriterium: aufgabe (id oder null), bereich, themen
export function kriterienVon(probe, loesungen, v) {
  const out = [], teil = teilVon(v), gewaehlt = new Set(), da = aufgabenVon(probe, v);
  for (const { aufgabe: a, gruppe, fuer } of da) {
    if (fuer) gewaehlt.add(fuer);
    if (a.auswertung !== 'selbst') continue;
    const l = (loesungen.loesungen || {})[a.id] || {}, ks = l.kriterien && l.kriterien.length ? l.kriterien : [kuenstlich(a, l)];
    out.push(...ks.map(k => ({ ...k, fertigkeit: k.fertigkeit || l.fertigkeit, aufgabe: a.id, bereich: gruppe.bereich, themen: a.themen || [] })));
  }
  // Kriterien für den ganzen Text gehören zur Schreibaufgabe, die für die ganze Arbeit (Mathe) nur zu „Komplett“
  const mitWahl = probe.teile.some(t => (!teil || t.nr === teil) && t.gruppen.some(g => g.wahl));
  for (const g of loesungen.gesamt || []) {
    if (g.fuer ? !gewaehlt.has(g.fuer) : teil && !(teil === 2 && mitWahl)) continue;
    out.push(...g.kriterien.map(k => ({ ...k, aufgabe: null, bereich: g.bereich, themen: [] })));
  }
  return out;
}

// ---------- Selbst vergebene Punkte ----------
const eintrag = (v, wer, id) => { const p = (v.punkte || {})[wer]; return hat(p, id) && isObj(p[id]) ? p[id] : null; };
const zahlP = e => (e && Number.isInteger(e.p) ? e.p : null);
// Punkte eines Kriteriums → { p: Zahl oder null (noch offen), ohneAbsatz: bool }
// Der Absatz steht bei mir. Die zweite Person und die Einigung nehmen ihn von dort, wenn sie keinen eigenen nennen.
export function wertVon(k, v, wer = 'ich') {
  const e = eintrag(v, wer, k.id), ich = eintrag(v, 'ich', k.id), zweite = eintrag(v, 'zweite', k.id);
  let p = zahlP(e);
  if (p == null && wer === 'vereinbart' && zahlP(ich) != null && zahlP(ich) === zahlP(zweite)) p = zahlP(ich); // schon einig
  if (p == null) return { p: null, ohneAbsatz: false };
  p = Math.max(0, Math.min(k.punkte, p));
  const absatz = [e, ...(wer === 'ich' ? [] : [ich, zweite])].some(x => x && x.absatz);
  return k.absatz && !absatz ? { p: 0, ohneAbsatz: true } : { p, ohneAbsatz: false };
}

// ---------- Ergebnis und Note ----------
export function note(punkte, notenAb) {
  for (let n = 1; n < 6; n++) if (punkte >= notenAb[n]) return n;
  return 6;
}
// Der bessere Wert kommt aus den Punkten. Für den schlechteren gehen 10 Prozent der selbst vergebenen ab, aufgerundet.
export function spanne(gesamt, selbst, notenAb) {
  const mitAbzug = Math.max(0, gesamt - Math.ceil(Math.max(0, selbst) / 10)), von = note(gesamt, notenAb), bis = note(mitAbzug, notenAb);
  return { von, bis, mitAbzug, text: von === bis ? String(von) : `${von} bis ${bis}` };
}
// Tabelle [[ab, Punkte], …] absteigend: Der erste Eintrag, dessen Grenze erreicht ist, gilt.
export function umrechnen(be, tabelle) { const z = tabelle.find(x => be >= x[0]); return z ? z[1] : 0; }

function rechne(v, probe, loesungen, P, { wer = 'ich', stand = 'vorlaeufig' } = {}, voll = new Set()) {
  const roh = {}, offen = [], fach = b => (roh[b] ||= { auto: 0, selbst: 0, offen: false });
  const ks = kriterienVon(probe, loesungen, v);
  for (const { aufgabe: a, gruppe } of aufgabenVon(probe, v)) {
    const b = fach(gruppe.bereich);
    if (a.auswertung !== 'selbst') { b.auto += voll.has(a.id) ? a.punkte : pruefeAufgabe(a, (loesungen.loesungen || {})[a.id], (v.antworten || {})[a.id]).punkte; continue; }
    if (voll.has(a.id)) { b.selbst += a.punkte; continue; }
    let summe = 0, luecke = false;
    for (const k of ks.filter(x => x.aufgabe === a.id)) {
      const p = voll.has(k.id) ? k.punkte : wertVon(k, v, wer).p;
      if (p == null) { offen.push(k.id); b.offen = true; }
      summe += p || 0;
      if (k.aspekt && p === 0) luecke = true;
    }
    b.selbst += Math.min(summe, luecke ? a.punkte - 1 : a.punkte); // volle Punkte nur, wenn kein verlangter Aspekt fehlt
  }
  for (const k of ks.filter(x => !x.aufgabe)) {
    const p = voll.has(k.id) ? k.punkte : wertVon(k, v, wer).p, b = fach(k.bereich);
    if (p == null) { offen.push(k.id); b.offen = true; }
    b.selbst += p || 0;
  }
  const fehlt = fehlendeWahl(probe, v), ohneWahl = new Set(probe.teile.flatMap(t => t.gruppen).filter(g => fehlt.includes(g.id)).flatMap(g => g.wahl.map(w => w.bereich)));
  let automatisch = 0;
  const bereiche = bereicheVon(P, v).map(b => {
    const r = fach(b.id), tab = (P.umrechnung || {})[b.id], um = x => Math.min(b.punkte, tab ? umrechnen(x, tab) : x);
    automatisch += um(r.auto);
    return { id: b.id, titel: b.titel, punkte: um(r.auto + r.selbst), max: b.punkte, offen: r.offen || ohneWahl.has(b.id) };
  });
  const summe = f => bereiche.reduce((s, b) => s + b[f], 0), gesamt = summe('punkte'), selbst = gesamt - automatisch;
  // Eine Note gibt es nur für „Komplett“. Offene Kriterien zählen erst als 0, wenn meine Korrektur fertig ist, bei der Einigung nie.
  const mitNote = v.umfang === 'komplett' && v.stand !== 'abgebrochen' && ((!offen.length && !fehlt.length) || (stand === 'fertig' && wer !== 'vereinbart'));
  const n = mitNote ? note(gesamt, P.notenAb) : null;
  return {
    bereiche, gesamt, max: summe('max'), automatisch, selbst, offen, note: n,
    spanne: n ? spanne(gesamt, wer === 'vereinbart' ? 0 : selbst, P.notenAb) : null,
    bisBesser: n > 1 ? { note: n - 1, punkte: P.notenAb[n - 1] - gesamt } : null,
  };
}
export const ergebnis = (v, probe, loesungen, P, opt) => rechne(v, probe, loesungen, P, opt);
// Dasselbe Ergebnis mit voller Punktzahl für alles, was in v.zweifel steht
export const mitZweifel = (v, probe, loesungen, P, opt) => rechne(v, probe, loesungen, P, opt, new Set(v.zweifel || []));
// Welche Punkte gelten? Die vereinbarten, sobald sie vollständig sind, sonst meine.
export function werZaehlt(v, probe, loesungen) {
  const ks = kriterienVon(probe, loesungen, v), zweite = Object.keys((v.punkte || {}).zweite || {}).length || Object.keys((v.punkte || {}).vereinbart || {}).length;
  return zweite && ks.every(k => wertVon(k, v, 'vereinbart').p != null) ? 'vereinbart' : 'ich';
}
