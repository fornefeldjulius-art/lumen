// Zentrale Prüfungen: Aus den Angaben in content/laender/*.json werden hier Modul, Termine, Stoff und Übungsprobe.
// Nur Rechnen, ohne Oberfläche und ohne Speicher. Welche Prüfung zu welchem Profil gehört, steht in schule.js, der Aufbau der
// Dateien in content/FORMAT.md. Kein Land hat hier einen Sonderfall.
import { FAECHER } from './schule.js';

const FACHS = FAECHER.map(f => f[0]);
const vor = (alle, f) => alle.indexOf(f) < 0 ? 99 : alle.indexOf(f);

// ---------- Fächer und Niveaus ----------
// Name eines Fachs, wie er in dieser Prüfung heißt („Gemeinschaftskunde“, „Wahlpflichtfach“), ohne das Niveau („Leistungskurs Englisch“)
export function fachIn(x, fach) {
  const alle = Object.values(x.jahre).flatMap(j => j.termine).filter(t => t.fach === fach && t.name), t = alle.find(t => !(t.niveau && t.name.includes(x.niveaus[t.niveau])));
  return (x.faecher[fach] || {}).name || (t && t.name) || (FAECHER.find(f => f[0] === fach) || [])[1] || (alle.length ? alle[0].name : fach);
}
// Niveaus, zwischen denen man im Fach wählt. Leer, wenn alle dieselbe Prüfung schreiben.
export function niveauWahl(x, fach) {
  const f = x.faecher[fach], alle = Object.keys(x.niveaus || {});
  if (!f) return alle;
  return f.niveaus ? alle.filter(n => f.niveaus[n] && !f.niveaus[n].satz) : [];
}
// Unter welchem Namen das gewählte Niveau im Profil steht: im Abitur das Fach, sonst mit dem Abschluss davor. Wer in Klasse 10 das
// grundlegende Niveau schreibt, kann im Abitur trotzdem einen Leistungskurs haben.
export const niveauKey = (x, fach) => (x.abschluss === 'Abitur' ? fach : `${x.abschluss}-${fach}`);
// Das Niveau eines Profils in diesem Fach: das einzig mögliche oder das gewählte. Leer, solange es offen ist.
export function niveauVon(x, fach, p) {
  const l = niveauWahl(x, fach), n = ((p && p.niveau) || {})[niveauKey(x, fach)];
  return l.length === 1 ? l[0] : l.includes(n) ? n : '';
}
// Angaben zu einem Fach, mit denen des Niveaus verrechnet. Leer, wenn das Land dazu nichts veröffentlicht hat.
export function fachDaten(x, fach, niveau = '') {
  const f = x.faecher[fach];
  if (!f) return null;
  const n = (f.niveaus || {})[niveau];
  return n ? { ...f, ...n, hinweis: [f.hinweis, n.hinweis].filter(Boolean).join(' ') } : f;
}
// Frühester und spätester Tag eines Termins. Manche Länder nennen nur den Zeitraum („von“ und „bis“ statt „datum“), den Tag sagt die Schule.
export const frueh = t => t.datum || t.von;
export const spaet = t => t.datum || t.bis;
// Schriftliche Fächer: alle mit Termin oder mit Angaben zu den Prüfungsteilen, in der Reihenfolge der Termine
export function faecher(x, jahr = 0) {
  const tage = ((x.jahre[jahr] || Object.values(x.jahre)[0] || {}).termine || []).slice().sort((a, b) => frueh(a).localeCompare(frueh(b))).map(t => t.fach);
  const da = new Set([...Object.values(x.jahre).flatMap(j => j.termine.map(t => t.fach)), ...Object.keys(x.faecher).filter(f => !x.faecher[f].satz)]);
  return [...da].sort((a, b) => vor(tage, a) - vor(tage, b) || vor(FACHS, a) - vor(FACHS, b));
}

// ---------- Termine ----------
// Termine eines Jahrgangs: { key, fach, niveau, titel: „Mathe“, name: „ZP10 Mathe“, datum (oder von und bis), nach, einzeln }. Leer, solange hier
// keine stehen. offen: Dann bekommt jedes schriftliche Fach einen Termin ohne Tag, den man selbst einträgt.
export function termine(x, jahr, offen = false) {
  return (x.jahre[jahr] ? x.jahre[jahr].termine : offen ? offene(x, jahr) : []).map(t => {
    const n = t.niveau && x.niveaus[t.niveau], fach = t.name || fachIn(x, t.fach), titel = n && !fach.includes(n) ? `${fach} (${n})` : fach;
    return { ...t, key: `${x.id}/${t.fach}${t.niveau ? '@' + t.niveau : ''}`, titel, name: `${x.kurz} ${titel}` };
  });
}
// Die Fächer des letzten bekannten Jahrgangs und alle mit Angaben. Die Schlüssel bleiben gleich, deshalb erkennt Lumen einen selbst
// eingetragenen Tag wieder, wenn die amtlichen Termine später dazukommen.
function offene(x, jahr) {
  const alt = (Object.values(x.jahre).pop() || { termine: [] }).termine, rest = Object.keys(x.faecher).filter(f => !x.faecher[f].satz && !alt.some(t => t.fach === f));
  return [...alt, ...rest.map(fach => ({ fach }))].map(({ fach, name, niveau, einzeln }) => ({ fach, name, niveau, einzeln, offen: true, von: `${jahr}-01-01`, bis: `${jahr}-07-31` }));
}
// Zu welcher Prüfung ein Termin gehört, den Lumen eingetragen hat: „nw-abitur/gesch@eA“ → { id, fach, niveau }
export function zerlege(amt) {
  const m = /^([\w-]+)\/([\w-]+)(?:@(\w+))?$/.exec(amt || '');
  return m ? { id: m[1], fach: m[2], niveau: m[3] || '' } : null;
}
// Modul einer Prüfung mit allem, was vom Prüfungsjahr abhängt. e: Eintrag aus pruefungen() in schule.js, offen: siehe termine()
export function fuerJahr(m, { jahr, klasse }, offen = false) {
  const { x } = m.pruefung, j = x.jahre[jahr];
  return { ...m, jahr, klasse, termine: { jahr, uhr: (j && j.uhr) || '', liste: termine(x, jahr, offen), dazu: (j && j.dazu) || [] } };
}

// ---------- Stoff ----------
// Was in dieser Prüfung nicht drankommt: { themen: Set, aufgaben: Set, namen, quellen }. Zuerst gilt, was für den Abschluss überall gilt
// (data/stoff.json), dann, was das Land ergänzt (ohne) oder zurückholt (dazu). „+name“ ist ein Merkmal: einzelne Aufgaben aus einem Thema.
let merk = new Map();
export function stoff(content, x, fach, niveau = '', jahr = 0) {
  const k = [x.id, fach, niveau, jahr].join('|');
  if (merk.has(k)) return merk.get(k);
  const S = content.stoff || {}, std = ((S.abschluss || {})[x.abschluss] || {})[fach] || {}, l = (x.stoff || {})[fach] || {}, g = niveau === 'gA' ? l.gA || {} : {};
  const dazu = new Set([...(l.dazu || []), ...(g.dazu || [])]);
  const weg = [...new Set([...[...(std.ohne || []), ...(niveau === 'gA' ? std.gA || [] : [])].filter(s => !dazu.has(s)), ...(l.ohne || []), ...(g.ohne || []), ...((l.jahr || {})[jahr] || [])])];
  const themen = new Set(), aufgaben = new Set(), namen = [], merkmal = s => (S.merkmale || {})[s.slice(1)];
  for (const s of weg) {
    if (s[0] !== '+') { themen.add(s); if (content.byTopic[s]) namen.push(content.byTopic[s].name); }
    else if (merkmal(s)) { merkmal(s).aufgaben.forEach(id => aufgaben.add(id)); namen.push(merkmal(s).name); }
  }
  const gew = g.gewichte || l.gewichte;
  // Thema und Merkmal heißen manchmal fast gleich („Lineare Gleichungssysteme“ und „Gleichungssysteme“): Der längere Name reicht
  const klein = [...new Set(namen.map(n => n.toLowerCase()))], nochmal = n => klein.some(m => m.startsWith(n + ' ') || m.endsWith(' ' + n));
  const out = { themen, aufgaben, namen: klein.filter(n => !nochmal(n)).map(n => namen.find(m => m.toLowerCase() === n)), gewichte: gew ? gew.anteile : null, quellen: [std.quelle && S.quellen[std.quelle]].filter(Boolean), quelle: l.quelle || '' };
  merk.set(k, out);
  return out;
}
// Schreibaufgaben, die es so auch in der Prüfung gibt
function schreiben(content, x, fach) {
  const arten = ((x.stoff || {})[fach] || {}).schreiben, f = x.faecher[fach], teile = f ? [f, ...Object.values(f.niveaus || {})].flatMap(d => d.teile || []) : null;
  if (teile && teile.some(t => (t.art || []).length) && !teile.some(t => (t.art || []).includes('schreiben'))) return [];
  return content.writing.filter(w => w.subject === fach && (w.abschluss || []).includes(x.abschluss) && (arten ? arten.includes(w.art) : w.art !== 'dreiteilig')).map(w => w.id);
}
// Themen und Schreibaufgaben eines Fachs: { topics, writing, ohne: Set von Aufgaben, die nicht drankommen, gewicht: Map Thema → Anteil oder null }
// Bleiben von einem Thema nur ein oder zwei Aufgaben übrig, lohnt es sich nicht mehr und fällt weg.
const MINDESTENS = 3;
export function auswahl(content, m, fach, niveau = '', jahr = 0) {
  const s = m.pruefung ? stoff(content, m.pruefung.x, fach, niveau, jahr) : { themen: new Set(), aufgaben: new Set() }, topics = [], writing = [];
  const lohnt = l => !!l && l.filter(t => !s.aufgaben.has(t.id)).length >= Math.min(MINDESTENS, l.length || 1);
  const bereiche = m.sections.filter(b => b.fach === fach), gewicht = s.gewichte ? new Map() : null;
  for (const b of bereiche) {
    const da = (b.topics || []).filter(id => content.byTopic[id] && !s.themen.has(id) && lohnt(content.taskList[id]));
    if (gewicht) for (const id of da) gewicht.set(id, (s.gewichte[b.title] || 0) / da.length);
    for (const id of da) if (!topics.includes(id)) topics.push(id);
    for (const id of b.writing || []) if (content.writing.some(w => w.id === id) && !writing.includes(id)) writing.push(id);
  }
  return { topics, writing, ohne: s.aufgaben, gewicht };
}

// ---------- Module ----------
// Zu jeder Prüfung ein Modul für den Prüfungstrainer. Die Themen kommen aus dem Baukasten (data/modules, Feld „baukasten“), ohne das, was
// nicht drankommt. Hat eine Prüfung ein eigenes Modul (Feld „modul“ in der Länderdatei), wird das genommen.
export function baueModule(content, laender) {
  merk = new Map();
  const basis = content.modules, neu = [];
  for (const l of laender) for (const x of l.pruefungen) {
    const pruefung = { id: x.id, land: l.name, x, quellen: l.quellen }, eigenes = x.modul && basis.find(m => m.id === x.modul);
    if (eigenes) eigenes.pruefung = pruefung; else neu.push(ausBaukasten(content, basis, pruefung));
  }
  content.modules = [...basis.filter(m => m.pruefung), ...neu, ...basis.filter(m => !m.pruefung)];
}
const aufzaehlen = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1] : l.join(''));
function ausBaukasten(content, basis, pruefung) {
  const { x, land } = pruefung, kasten = basis.filter(m => m.baukasten === (x.abschluss === 'Abitur' ? 'abitur' : 'mittel'));
  const da = faecher(x), sections = [], arten = {};
  for (const f of FACHS.filter(f => !da.length || da.includes(f))) {
    const weg = stoff(content, x, f), ws = schreiben(content, x, f);
    for (const m of kasten) for (const s of [...m.sections, ...(m.dazu || [])].filter(s => s.fach === f)) {
      Object.assign(arten[f] || (arten[f] = {}), m.arten);
      const topics = s.topics.filter(t => content.byTopic[t] && !weg.themen.has(t)), writing = s.writing ? ws : [];
      if (topics.length || writing.length) sections.push({ title: s.title, fach: f, topics, writing });
    }
  }
  const mitStoff = [...new Set(sections.map(s => s.fach))];
  const modi = mitStoff.flatMap(f => (ohneHilfsmittel(x, f)
    ? [{ fach: f, label: 'Ohne Hilfsmittel üben', hilfsmittel: 'ohne', n: 10 }, { fach: f, label: 'Mit Hilfsmitteln üben', hilfsmittel: 'mit', n: 6 }]
    : [{ fach: f, label: 'Gemischt üben', n: 10 }]));
  return { id: x.id, name: x.name, long: `${land} · ${aufzaehlen(mitStoff.map(f => fachIn(x, f)))}`, region: land, pruefung, sections, modi, arten };
}
const alleTeile = (x, f) => { const d = x.faecher[f]; return d ? [...(d.teile || []), ...Object.values(d.niveaus || {}).flatMap(n => n.teile || [])] : []; };
const ohneHilfsmittel = (x, f) => alleTeile(x, f).some(t => t.ohne);

// ---------- Übungsprobe ----------
// Aufbau: { gesamt, auswahl, restzeit, weg, teile: [{ titel, min, max, plus, hilfen, pause, fehlt, aufgaben, wahl }] }. Die ZP10 hat ihren Aufbau
// im Modul (Feld „probe“), sonst entsteht er aus den Prüfungsteilen der Länderdatei. Deren Feld „art“ sagt, was in einem Teil drankommt.
// Teile mit „fehlt“, aber ohne „art“ kann Lumen gar nicht üben. Sie fallen weg und stehen in „weg“.
// Zeiten je Aufgabe wie dort: 16 kurze Aufgaben in 30 Minuten, 20 mit Kontext in 100 Minuten, ein Text in 10 Minuten.
const JE_AUFGABE = { ohne: 30 / 16, mit: 5 }, JE_TEXT = 10, HOECHSTENS = 40, IM_KONTEXT = 5;
const TEXTE = ['hoeren', 'lesen', 'sachtext', 'literatur'];
const EINZELN = new Set(['short', 'write', 'digits', 'pattern', 'sequence', 'pairs', 'chain', 'memo']);

export function probe(content, m, fach, niveau = '', jahr = 0) {
  if (m.probe) return m.probe[fach] || null;
  const x = m.pruefung && m.pruefung.x, d = x && fachDaten(x, fach, niveau);
  if (!d || !(d.teile || []).length) return null;
  const a = auswahl(content, m, fach, niveau, jahr), arten = (m.arten || {})[fach] || {};
  const weg = d.teile.filter(nurDort), gesamt = d.gesamt ? d.gesamt - weg.reduce((n, t) => n + (t.min || 0), 0) : 0;
  let rest = gesamt;
  const geht = d.teile.filter(t => !nurDort(t)), teile = geht.map((t, i) => {
    // Sagt das Land nicht, wie lange ein Teil dauert, bekommt er gleich viel wie die anderen, der Teil ohne Hilfsmittel ein Drittel
    const minuten = t.min || Math.min(rest, t.max || (i < geht.length - 1 ? rest / (t.ohne ? 3 : geht.length) : rest));
    rest -= minuten;
    const f = fuellung(content, a, arten, t, minuten + (t.dazu || 0));
    return f && { titel: t.name, min: t.min ? t.min + (t.dazu || 0) : 0, max: t.max || 0, plus: t.dazu ? `${t.min} und ${t.dazu} dazu` : '', hilfen: t.hilfen, pause: t.pause || 0, fehlt: t.fehlt || '', ...f };
  });
  return teile.length && teile.every(Boolean) ? { gesamt, auswahl: 0, restzeit: !!d.restzeit, eigene: true, weg: weg.map(t => ({ titel: t.name, min: t.min || 0 })), teile } : null;
}
const nurDort = t => !!t.fehlt && !(t.art || []).length;
// Aufgaben für einen Prüfungsteil oder null, wenn Lumen dafür keine passenden hat
function fuellung(content, a, arten, t, minuten) {
  const liste = (t.art || []).filter(k => k !== 'schreiben'), text = (t.art || []).includes('schreiben'), zeit = minuten / Math.max(1, liste.length);
  if (!(t.art || []).length || (text && !a.writing.length)) return null;
  const da = k => (arten[k] || []).filter(id => a.topics.includes(id));
  const frei = (id, hilfe) => (content.taskList[id] || []).filter(q => !a.ohne.has(q.id) && !EINZELN.has(q.type) && (!hilfe || q.aid === hilfe));
  const einzeln = (themen, hilfe) => themen.reduce((n, id) => n + frei(id, hilfe).filter(q => !q.text && !q.listen).length, 0);
  const bloecke = themen => { const by = {}; for (const id of themen) for (const q of frei(id)) if (q.text || q.listen) { const k = q.text || q.listen; by[k] = (by[k] || 0) + 1; } return Object.values(by).filter(n => n >= 3).length; };
  const aufgaben = [];
  for (const k of liste) {
    if (k === 'ohne' || k === 'mit') {
      let n = Math.min(HOECHSTENS, Math.round(zeit / JE_AUFGABE[k]));
      const kontext = k === 'mit' ? da('kontext') : [], b = Math.min(bloecke(kontext), Math.round(n / 2 / IM_KONTEXT));
      if (b) { aufgaben.push({ themen: kontext, bloecke: b, max: IM_KONTEXT + 1 }); n -= b * IM_KONTEXT; }
      const themen = a.topics.filter(id => !kontext.includes(id));
      if (einzeln(themen, k) < Math.min(8, n)) return null;
      aufgaben.push({ themen, hilfe: k, aufgaben: n });
    } else if (TEXTE.includes(k)) {
      const n = bloecke(da(k));
      if (!n) return null;
      aufgaben.push({ themen: da(k), bloecke: text ? 1 : Math.min(3, n, Math.max(1, Math.round(zeit / JE_TEXT))), max: k === 'hoeren' ? 6 : 8 });
    } else {
      const n = k === 'sprachmittlung' ? 5 : text ? 10 : 15;
      if (einzeln(da(k)) < 5) return null;
      aufgaben.push({ themen: da(k), aufgaben: n });
    }
  }
  return { aufgaben, wahl: text ? wahl(content, a.writing) : undefined };
}
// Zwei bis drei Schreibaufgaben zur Auswahl: je Art eine, bei nur einer Art zwei verschiedene
function wahl(content, ids) {
  const arten = {};
  for (const id of ids) { const w = content.writing.find(w => w.id === id); (arten[w.art] = arten[w.art] || []).push(id); }
  const l = Object.values(arten);
  return l.length === 1 && l[0].length > 1 ? [l[0].filter((_, i) => i % 2 === 0), l[0].filter((_, i) => i % 2)] : l.slice(0, 3);
}
// Dauer in Minuten, ohne Pausen
export const dauer = c => (c.gesamt || c.teile.reduce((n, t) => n + t.min, 0)) + (c.auswahl || 0);
// Fehlt die Übungsprobe, weil Lumen keine passenden Aufgaben hat? (Sonst fehlen Angaben des Landes: Ein Teil ohne „art“ und ohne „fehlt“
// heißt, das Land sagt nicht, was darin drankommt.)
export function ohneProbe(content, m, fach, niveau = '', jahr = 0) {
  const d = m.pruefung && fachDaten(m.pruefung.x, fach, niveau);
  return !!d && !!(d.teile || []).length && d.teile.every(t => (t.art || []).length || t.fehlt) && !probe(content, m, fach, niveau, jahr);
}
