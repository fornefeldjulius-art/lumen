// Generalprobe: Bereich unter „Prüfungen“, Übersicht, Vorbereitung in drei Schritten und die Seite eines Versuchs.
import { store } from './store.js';
import { h, pageHead, row, group, fold, empty, toast } from './ui.js';
import { TEST } from './ns.js';
import { profile as meinProfil } from './profile.js';
import { mitGeneralprobe, NRW } from './schule.js';
import { keepUnlocked } from './lock.js';
import * as U from './gp-uhr.js';
import { neuerVersuch, ladeVersuch, liste as versuche, speichern, aktiver, setzeAktiv } from './gp-versuch.js';
import { probenListe, probe as eintragVon, profile as pruefungen, profilFuer, eintragFuer, ladeAufgaben, ladeLoesungen, hilfen, cacheFuellen, cacheBereit } from './gp-daten.js';
import { schritteFuer, offenText } from './gp-auswertung.js';
import { tonTest, tonFreigeben } from './gp-ton.js';
import { bildschirmAn, bildschirmAus, SPERRE_AUS } from './wach.js';
import { extern, merk, FACHNAME, FACHFOLGE, UMFANG, uhr, tag, minuten, liste, knopf, wahlen, teileFuer, hoertZu, heftKnopf, punkte as punkteText } from './gp-bausteine.js';
import { oeffneLauf, nachDemEnde, aufnahmeUrl } from './gp-lauf.js';
import { renderUebertragen, renderKorrektur, PFLICHT } from './gp-korrektur.js';
import { renderErgebnis } from './gp-ergebnis.js';

// Der Haupt-Agent setzt hier die Verbindungen zur App: { melde, backup, neuZeichnen, navigate }
export function anschluss(neu) { for (const [k, f] of Object.entries(neu || {})) if (typeof f === 'function') extern[k] = f; }

const START = '/generalprobe/start/', VERSUCH = '/generalprobe/versuch/';
const UNGEPRUEFT = 'Noch nicht von einem Menschen geprüft.';
const NUR_ZP10 = `Die Generalprobe gibt es nur für die ZP10 zum Mittleren Schulabschluss in ${NRW}, Klasse 10.`;
const gesperrt = e => TEST && e.fach !== 'testlauf';

// ---------- Empfohlene Termine ----------
// Samstag oder Sonntag um 9 Uhr. Probe 1 so früh wie möglich, Probe 2 rund acht, Probe 3 rund zwei Wochen vor der Prüfung.
// proben: [{ id, fach, nr }], termine: { fach: '2027-05-11' }, fertig: Set von ids → { id: ms }
export function empfohlen(proben, termine, jetzt, fertig = new Set()) {
  const neun = d => { const x = new Date(d); x.setHours(9, 0, 0, 0); return x.getTime(); }, plusTage = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return neun(x); };
  const we = d => [0, 6].includes(new Date(d).getDay()), belegt = new Set(), out = {};
  const frei = (ab, bis) => { let d = neun(ab); for (let i = 0; i < 400; i++, d = plusTage(d, 1)) { if (d >= bis) return null; if (d >= jetzt && we(d) && !belegt.has(d)) return d; } return null; };
  const offen = proben.filter(p => termine[p.fach] && !fertig.has(p.id));
  // zuerst die festen Abstände zur Prüfung, danach füllen die ersten Proben die nächsten freien Wochenenden
  for (const p of [...offen].sort((a, b) => (a.nr === 1) - (b.nr === 1) || b.nr - a.nr || termine[a.fach].localeCompare(termine[b.fach]))) {
    const pruefung = neun(termine[p.fach] + 'T12:00:00'), t = p.nr === 1 ? frei(jetzt, pruefung) : frei(plusTage(pruefung, p.nr === 2 ? -59 : -17), pruefung);
    if (t) { out[p.id] = t; belegt.add(t); }
  }
  return out;
}
const terminText = ms => `Empfohlen: ${new Date(ms).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}, 9 Uhr`;

// ---------- Stand aller Proben ----------
async function lage() {
  const proben = await probenListe(), alle = await versuche(), termine = {};
  try { for (const p of await pruefungen()) termine[p.fach] = p.probe.termin; } catch { /* ohne Netz und Speicher: keine Termine */ }
  const letzte = Object.fromEntries(proben.map(p => [p.id, alle.find(v => v.probe === p.id) || null]));
  const plan = empfohlen(proben.filter(p => p.fach !== 'testlauf'), termine, Date.now(), new Set(proben.filter(p => letzte[p.id] && letzte[p.id].stand !== 'abgebrochen').map(p => p.id)));
  return { proben, alle, letzte, plan };
}
async function offeneKorrektur(kurz) {
  try { const c = await kontext(await ladeVersuch(kurz.id)); return offenText(c.v, c.schritte.filter(PFLICHT)); } catch { return ''; }
}
const standText = x => ({ teil1: 'Läuft gerade. Tippe zum Weitermachen', teil2: 'Läuft gerade. Tippe zum Weitermachen', uebertragen: 'Antworten übertragen', korrektur: 'Korrektur offen', fertig: x.note ? `Übungsnote ${x.note}` : 'Fertig', abgebrochen: 'Abgebrochen' }[x.stand] || '');
function probenZeile(e, l) {
  const x = l.letzte[e.id], zu = gesperrt(e);
  const sub = zu ? 'In der Testversion gesperrt' : x ? [x.stand === 'fertig' && x.umfang !== 'komplett' ? `${UMFANG[x.umfang]} fertig` : standText(x), x.start ? tag(x.start) : ''].filter(Boolean).join(' · ') : e.fach === 'testlauf' ? '5 Minuten zum Ausprobieren. Zählt nicht' : l.plan[e.id] ? terminText(l.plan[e.id]) : 'Noch nicht geschrieben';
  // Eine fertige komplette Probe öffnet ihr Ergebnis, dort geht es auch zu „Noch einmal schreiben“
  const ergebnis = x && x.stand === 'fertig' && x.umfang === 'komplett' && e.fach !== 'testlauf';
  const ziel = x && (ergebnis || !['fertig', 'abgebrochen'].includes(x.stand)) ? VERSUCH + x.id : START + e.id;
  return row({ title: e.titel, sub, onClick: () => (zu ? toast('In der Testversion lässt sich nur der Testlauf starten.') : extern.navigate(ziel)) });
}
// Offene Korrekturen: „Deutsch: noch 3 Schritte, etwa 25 Minuten.“
async function offeneZeilen(l) {
  return Promise.all(l.alle.filter(x => x.stand === 'korrektur').map(async x => {
    const e = l.proben.find(p => p.id === x.probe), t = await offeneKorrektur(x);
    return row({ title: e ? e.titel : 'Generalprobe', sub: `${e ? FACHNAME[e.fach] : 'Korrektur'}: ${t || 'Korrektur offen'}.`, onClick: () => extern.navigate(VERSUCH + x.id) });
  }));
}

// ---------- Bereich auf der Seite „Prüfungen“ ----------
// Nur wer die ZP10 schreibt, sieht die Proben. Schon geschriebene bleiben auch nach einem Wechsel erreichbar.
const passt = () => TEST || mitGeneralprobe(meinProfil());
export function probenBereich() {
  const s = h('section', 'group gp-bereich');
  s.append(h('h2', 'group-title', 'ZP10-Generalprobe'));
  zeichneBereich(s);
  return s;
}
async function zeichneBereich(s) {
  const titel = s.firstChild;
  s.hidden = true;
  let l;
  try { l = await lage(); } catch (e) { console.warn('Lumen: Generalprobe', e); return; }
  if (!passt()) l.proben = l.proben.filter(e => l.letzte[e.id]);
  if (!l.proben.length) return;
  const offen = await offeneZeilen(l), zeilen = [];
  for (const f of FACHFOLGE) {
    const p = l.proben.filter(e => e.fach === f);
    if (p.length === 1) zeilen.push(probenZeile(p[0], l));
    else if (p.length) zeilen.push(fachZeile(f, p, l));
  }
  const test = l.proben.find(e => e.fach === 'testlauf');
  if (test) zeilen.push(probenZeile(test, l));
  const karte = (z) => { const c = h('div', 'card rows'); c.append(...z); return c; };
  s.replaceChildren(titel, ...(offen.length ? [h('p', 'muted small', 'Offene Korrekturen'), karte(offen), h('p', 'muted small', 'Alle Proben')] : []), karte(zeilen));
  s.hidden = false;
}
// Mehrere Proben in einem Fach: eine Zeile, die aufklappt
function fachZeile(f, p, l) {
  const n = p.filter(e => l.letzte[e.id] && l.letzte[e.id].stand !== 'abgebrochen').length, naechste = p.map(e => l.plan[e.id]).filter(Boolean).sort()[0];
  const innen = h('div', 'rows'); innen.append(...p.map(e => probenZeile(e, l)));
  const d = fold(FACHNAME[f], innen, `${n} von ${p.length} geschrieben${naechste ? '. ' + terminText(naechste) : ''}`);
  d.classList.remove('card'); d.classList.add('gp-fach');
  return d;
}

// ---------- Seiten ----------
export function renderGeneralprobe(view, a, b) {
  const box = h('div', 'stack fade-in');
  // Der Kopf steht sofort da (sonst setzt der Router einen zweiten Zurück-Knopf davor) und verschwindet, sobald die Seite geladen ist
  const kopf = h('div', 'gp-vorlaeufig'); kopf.append(pageHead('Generalprobe', { back: ['/pruefen', 'Prüfungen'] }));
  box.append(kopf); view.append(box);
  const los = a === 'start' && b ? vorbereitung(box, b) : a === 'versuch' && b ? versuchSeite(box, b) : uebersicht(box);
  los.catch(e => {
    console.warn('Lumen: Generalprobe', e);
    if (box.isConnected) box.replaceChildren(pageHead('Generalprobe', { back: ['/pruefen', 'Prüfungen'] }), empty('Diese Seite lädt gerade nicht. Prüf deine Verbindung.', 'Noch mal laden', () => extern.neuZeichnen(), true));
  });
}
async function uebersicht(box) {
  box.append(pageHead('ZP10-Generalprobe', { back: ['/pruefen', 'Prüfungen'], sub: 'Beide Prüfungsteile mit echten Zeiten. Am Ende steht eine Übungsnote.' }));
  const l = await lage(), offen = await offeneZeilen(l);
  if (!box.isConnected) return;
  if (!passt()) l.proben = l.proben.filter(e => l.letzte[e.id]);
  if (!l.proben.length && !passt()) { box.append(empty(NUR_ZP10, 'Zu den Prüfungen', () => extern.navigate('/pruefen'))); return; }
  if (!l.proben.length) { box.append(empty('Hier liegen noch keine Proben.', 'Zu den Prüfungen', () => extern.navigate('/pruefen'))); return; }
  if (offen.length) box.append(group('Offene Korrekturen', offen));
  for (const f of [...FACHFOLGE, 'testlauf']) { const p = l.proben.filter(e => e.fach === f); if (p.length) box.append(group(f === 'testlauf' ? 'Zum Ausprobieren' : FACHNAME[f], p.map(e => probenZeile(e, l)))); }
  if (l.proben.some(e => !e.geprueft && e.fach !== 'testlauf')) box.append(h('p', 'muted small', UNGEPRUEFT));
  if (TEST) box.append(h('p', 'muted small', 'In der Testversion lässt sich nur der Testlauf starten.'));
}

// Alles, was Korrektur und Ergebnis brauchen. Lösungen nur, wenn der Stand es erlaubt (gp-daten.js wirft sonst).
async function kontext(v) {
  const eintrag = await eintragFuer(v);
  const [probe, P, L, hilf] = [await ladeAufgaben(eintrag), await profilFuer(eintrag), ['korrektur', 'fertig'].includes(v.stand) ? await ladeLoesungen(eintrag, v) : null, await hilfen(eintrag.fach)];
  const c = { v, eintrag, probe, P, L, hilfen: hilf, schritte: [], neu: () => extern.neuZeichnen() };
  if (L) c.schritte = schritteFuer(v, probe, L, P, !!(v.schritte.augenmass || await ersteKorrektur(v, eintrag.fach)));
  return c;
}
// Beim ersten Mal je Fach kommt der Schritt „Augenmaß üben“ dazu
async function ersteKorrektur(v, fach) {
  const ids = new Set((await probenListe()).filter(e => e.fach === fach).map(e => e.id));
  for (const x of await versuche()) if (x.id !== v.id && ids.has(x.probe) && ['korrektur', 'fertig'].includes(x.stand)) { const y = await ladeVersuch(x.id); if (y && y.schritte.augenmass) return false; }
  return true;
}
async function versuchSeite(box, id) {
  let v = await ladeVersuch(id);
  const zurueck = { back: ['/pruefen', 'Prüfungen'] };
  if (!box.isConnected) return;
  if (!v) { box.append(pageHead('Generalprobe', zurueck), empty('Diesen Durchlauf gibt es nicht mehr.', 'Zu den Proben', () => extern.navigate('/generalprobe'))); return; }
  if (U.laeuft(v)) {
    const a = await aktiver();
    if (a && a.id !== v.id) { box.append(pageHead('Generalprobe', zurueck), empty('Es läuft schon eine andere Probe.', 'Zu den Proben', () => extern.navigate('/generalprobe'))); return; }
    if (!a) await setzeAktiv(v);
    await oeffneLauf(v);
    return;
  }
  if (v.stand === 'abgebrochen' || v.stand === 'offen') {
    const e = await eintragVon(v.probe);
    box.append(pageHead(e ? e.titel : 'Generalprobe', zurueck), empty('Diesen Durchlauf hast du abgebrochen. Er bekommt keine Note.', 'Neu vorbereiten', () => extern.navigate(START + v.probe), true));
    return;
  }
  if (v.stand === 'uebertragen') { const e = await eintragFuer(v); await nachDemEnde(v, await ladeAufgaben(e), await profilFuer(e)); }
  const c = await kontext(v);
  if (!box.isConnected) return;
  if (v.stand === 'uebertragen') renderUebertragen(box, c);
  else if (v.stand === 'korrektur' && c.schritte.some(s => PFLICHT(s) && !s.fertig)) renderKorrektur(box, c);
  else renderErgebnis(box, c);
}

// ---------- Vorbereitung ----------
let vor = null; // { probe, schritt, umfang, arbeitsweise, haken: Set } bleibt beim Neuzeichnen stehen
const istIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const alsApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

async function vorbereitung(box, id) {
  const e = await eintragVon(id), zurueck = { back: ['/pruefen', 'Prüfungen'] };
  if (!box.isConnected) return;
  if (!e) { box.append(pageHead('Generalprobe', zurueck), empty('Diese Probe gibt es nicht.', 'Zu den Proben', () => extern.navigate('/generalprobe'))); return; }
  if (!passt() && !(await versuche()).some(x => x.probe === id)) { box.append(pageHead(e.titel, zurueck), empty(NUR_ZP10, 'Zu den Prüfungen', () => extern.navigate('/pruefen'))); return; }
  if (gesperrt(e)) { box.append(pageHead(e.titel, zurueck), empty('In der Testversion lässt sich nur der Testlauf starten.', 'Zu den Proben', () => extern.navigate('/generalprobe'))); return; }
  const a = await aktiver();
  if (a) {
    const eigen = a.pid === store.pid;
    box.append(pageHead(e.titel, zurueck), empty(eigen ? 'Es läuft schon eine Probe.' : 'Auf diesem Gerät läuft schon eine Probe in einem anderen Profil.', eigen ? 'Zur laufenden Probe' : 'Zu den Prüfungen', () => extern.navigate(eigen ? VERSUCH + a.id : '/pruefen'), true));
    return;
  }
  const [probe, P, alle] = [await ladeAufgaben(e), await profilFuer(e), (await versuche()).filter(x => x.probe === id)];
  if (!box.isConnected) return;
  if (!vor || vor.probe !== id) vor = { probe: id, schritt: 1, umfang: 'komplett', arbeitsweise: 'app', haken: new Set() };
  const c = { e, probe, P, alle, box, nurWahl: restWahl(probe, alle) };
  zeigSchritt(c);
}
// Eine Schreibaufgabe fertig korrigiert: „Nur Teil 2“ zeigt danach nur die andere (Deutsch, zum Ausprobieren auch im Testlauf)
function restWahl(probe, alle) {
  if (!['deutsch', 'testlauf'].includes(probe.fach)) return '';
  const g = wahlen(teileFuer({ umfang: 'teil2', nurWahl: '', wahl: {} }, probe))[0];
  if (!g) return '';
  const da = new Set(alle.filter(x => x.stand === 'fertig').map(x => x.wahl[g.id])), offen = g.wahl.filter(w => !da.has(w.id));
  return offen.length && offen.length < g.wahl.length ? offen[0].id : '';
}
function zeigSchritt(c) {
  const { box, e } = c, n = vor.schritt;
  clearInterval(c.takt); bildschirmAus('probe');
  const kopf = pageHead(e.titel, { back: ['/pruefen', 'Prüfungen'], sub: `Vorbereitung, Schritt ${n} von 3` });
  box.replaceChildren(kopf, ...[umfangSchritt, materialSchritt, technikSchritt][n - 1](c).filter(Boolean));
  window.scrollTo(0, 0);
}
const weiterReihe = (c, weiter) => { const r = h('div', 'gp-weiter'); if (vor.schritt > 1) r.append(knopf('Zurück', 'btn', () => { vor.schritt--; zeigSchritt(c); })); r.append(weiter); return r; };
const vorwaerts = c => weiterReihe(c, knopf('Weiter', 'btn primary', () => { vor.schritt++; zeigSchritt(c); }));
function auswahl(werte, jetzt, waehle) {
  const g = h('div', 'gp-auswahl');
  for (const [w, titel, text] of werte) {
    const b = knopf('', 'gp-opt', () => { waehle(w); [...g.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
    const t = h('span', 'gp-opt-text'); t.append(h('span', 'strong', titel), h('span', 'muted small', text));
    b.append(h('span', 'gp-kreuz gp-rund'), t); b.setAttribute('aria-pressed', String(w === jetzt)); g.append(b);
  }
  return g;
}
const karte = (titel, ...inhalt) => { const d = h('section', 'card stack-s'); if (titel) d.append(h('h2', null, titel)); d.append(...inhalt.filter(Boolean)); return d; };

// Schritt 1: Umfang
function umfangSchritt(c) {
  const { P, e, alle } = c, eine = u => u === 'teil2' && !!c.nurWahl, ansage = h('p', 'gp-kasten'), extra = h('p', 'muted small');
  const dauer = u => U.dauerMinuten(P, u, eine(u));
  const zeig = () => {
    ansage.textContent = `Wenn du jetzt startest, bist du ${P.teil1Ende === 'ton' && vor.umfang !== 'teil2' ? 'etwa ' : ''}um ${uhr(U.fertigUm(P, vor.umfang, Date.now(), { eineWahl: eine(vor.umfang) }))} Uhr fertig.`;
    extra.textContent = eine(vor.umfang) ? 'Du bekommst nur die Schreibaufgabe, die du noch nicht geschrieben hast. Dafür gibt es keine Auswahlzeit.' : '';
    extra.hidden = !extra.textContent;
  };
  const ton = P.teil1Ende === 'ton' ? 'etwa ' : '';
  const g = auswahl([
    ['komplett', 'Komplett', `${ton}${minuten(dauer('komplett'))}, beide Teile${P.minuten.bonus ? `, die ${P.minuten.bonus} Bonusminuten sind schon dabei` : ''}. Am Ende steht eine Übungsnote.`],
    ['teil1', 'Nur Teil 1', `${ton}${minuten(dauer('teil1'))}. Punkte und Prozent, keine Note.`],
    ['teil2', 'Nur Teil 2', `${minuten(dauer('teil2'))}. Punkte und Prozent, keine Note.`],
  ], vor.umfang, u => { vor.umfang = u; zeig(); });
  zeig();
  c.takt = setInterval(() => { if (c.box.isConnected) zeig(); else clearInterval(c.takt); }, 5000);
  const hinweise = [];
  if (!e.geprueft && e.fach !== 'testlauf') hinweise.push(h('p', 'muted small', UNGEPRUEFT));
  if (P.hinweisNoten) hinweise.push(h('p', 'muted small', P.hinweisNoten + '.'));
  if (e.fach === 'testlauf') hinweise.push(h('p', 'muted small', 'Der Testlauf zählt nicht für Flamme, Lernzeit und Auswertung.'));
  const gesehen = alle.some(x => x.stand !== 'offen') && e.fach !== 'testlauf' ? h('p', 'small', 'Du kennst diese Probe schon. An der Note steht dann „Aufgaben schon gesehen“.') : null;
  const frueher = alle.filter(x => x.stand !== 'offen').map(x => row({ title: `Durchlauf ${x.durchlauf}`, sub: [x.start ? tag(x.start) : '', UMFANG[x.umfang], standText(x)].filter(Boolean).join(' · '), onClick: () => extern.navigate(VERSUCH + x.id) }));
  return [h('h2', null, 'Was willst du schreiben?'), g, ansage, extra, gesehen, vorwaerts(c), ...hinweise, frueher.length ? group('Bisherige Durchläufe', frueher) : null];
}

// Schritt 2: Arbeitsweise, Checkliste, Hefte
function materialSchritt(c) {
  const { P, e } = c, fach = e.fach, heute = vor.umfang === 'teil2' ? P.hilfsmittel.teil2 : P.hilfsmittel.teil1;
  const spaeter = P.hilfsmittel.teil2.filter(x => !P.hilfsmittel.teil1.includes(x));
  const punkte = [];
  if (!heute.includes('Stift')) punkte.push('Zwei Stifte, die schreiben');
  punkte.push(fach === 'mathe' ? 'Kariertes Papier und Bleistift' : 'Liniertes Papier', ...heute.map(x => (x === 'Rechtschreibwörterbuch' ? 'Rechtschreibwörterbuch aus Papier' : x)));
  if (vor.umfang === 'komplett' && spaeter.length) punkte.push(`Für Teil 2 in Reichweite: ${liste(spaeter)}`);
  punkte.push('Etwas zu trinken', 'Ein ruhiger Tisch');
  const pruef = karte('Leg bereit', haken(punkte));
  if (vor.umfang !== 'teil2' && spaeter.length) pruef.append(h('p', 'gp-kasten', `${liste(spaeter)} noch weglegen.`));
  if (fach === 'englisch') pruef.append(h('p', 'small', 'In Englisch sind keine Hilfsmittel erlaubt, auch kein Wörterbuch.'));
  if (fach === 'deutsch') pruef.append(h('p', 'small', 'Elektronische Wörterbücher sind verboten.'));
  if (heute.length && fach !== 'testlauf') pruef.append(h('p', 'muted small', 'In Hilfsmitteln stehen keine eigenen Notizen.'));

  const hefte = h('div');
  const zeigHefte = () => {
    const l = ['heft-teil-1.pdf', 'heft-teil-2.pdf'].filter((x, i) => e.dateien.includes(x) && vor.umfang !== (i ? 'teil1' : 'teil2'));
    const inhalt = [h('p', 'strong', 'Nicht ansehen. Lass am besten jemand anderen drucken.'), ...l.map(x => heftKnopf(e, x))];
    if (!l.length) hefte.replaceChildren();
    else if (vor.arbeitsweise === 'druck') hefte.replaceChildren(karte('Prüfungshefte drucken', ...inhalt));
    else hefte.replaceChildren(fold('Prüfungshefte als PDF', inhalt, 'Falls du sie doch drucken willst'));
  };
  const wahl = auswahl([
    ['app', 'App und Papier', fach === 'mathe' ? 'Du liest die Aufgaben in der App und schreibst alles auf Papier.' : 'Du liest in der App. Kreuze und kurze Antworten trägst du dort ein, lange Texte schreibst du auf Papier.'],
    ['druck', 'Alles gedruckt', `Du arbeitest mit den Heften. Das Handy zeigt nur die Uhr${hoertZu(vor, c.probe) ? ' und spielt die Aufnahme' : ''}.`],
  ], vor.arbeitsweise, w => { vor.arbeitsweise = w; zeigHefte(); });
  zeigHefte();
  return [h('h2', null, 'Wie willst du arbeiten?'), wahl, fach === 'deutsch' ? h('p', 'muted small', 'Rat für Deutsch: am besten gedruckt, sonst Laptop oder Tablet, sonst Handy.') : null, hefte, pruef, vorwaerts(c)];
}
function haken(texte) {
  const d = h('div', 'gp-haken-liste');
  for (const t of texte) {
    const l = h('label', 'gp-haken'), i = h('input'); i.type = 'checkbox'; i.checked = vor.haken.has(t);
    i.onchange = () => { if (i.checked) vor.haken.add(t); else vor.haken.delete(t); };
    l.append(i, h('span', null, t)); d.append(l);
  }
  return d;
}

// Schritt 3: Technik und Start
function technikSchritt(c) {
  const { e, probe, P } = c, mitTon = hoertZu(vor, probe), lebt = () => c.box.isConnected && vor.schritt === 3;
  const start = knopf('Jetzt starten', 'btn primary', () => losgehen(c, start)); start.disabled = true;
  // Dateien
  const dateien = h('div', 'gp-status'), balken = h('div', 'bar'), fuell = h('i'); balken.append(fuell);
  async function laden() {
    start.disabled = true;
    dateien.replaceChildren(h('p', null, 'Dateien werden geladen …'), balken); fuell.style.width = '0%';
    const r = await cacheFuellen(e, (n, alle) => { fuell.style.width = `${Math.round(n / alle * 100)}%`; });
    if (!lebt()) return;
    const ohneCache = !('caches' in globalThis);
    if (r.neu) { dateien.replaceChildren(h('p', null, 'Es gibt eine neue Fassung von Lumen. Lade neu, dann kannst du die Probe starten.'), knopf('Neu laden', 'btn wide', () => location.reload())); return; }
    if (!ohneCache && (!r.ok || !await cacheBereit(e))) {
      dateien.replaceChildren(h('p', null, r.fehlt.length === 1 ? 'Eine Datei fehlt noch. Prüf deine Verbindung.' : `${r.fehlt.length || 'Einige'} Dateien fehlen noch. Prüf deine Verbindung.`), knopf('Noch mal laden', 'btn wide', laden));
      return;
    }
    if (mitTon) {
      const u = await aufnahmeUrl(e, probe.ton.datei, e.inhalt), ok = !!u;
      if (u.startsWith('blob:')) URL.revokeObjectURL(u);
      if (!lebt()) return;
      if (!ok) { dateien.replaceChildren(h('p', null, 'Die Aufnahme lädt nicht. Ohne sie kannst du nicht starten.'), knopf('Noch mal laden', 'btn wide', laden)); return; }
    }
    dateien.replaceChildren(h('p', null, ohneCache ? 'Dieser Browser speichert nichts für offline. Bleib während der Probe online.' : 'Alles ist geladen und läuft auch ohne Netz.'));
    start.disabled = false;
  }
  laden();
  const out = [karte('Dateien', dateien)];
  // Ton
  if (mitTon) {
    const t = h('p', 'small', 'Über Lautsprecher hören. Kopfhörer sind in der Prüfung verboten.');
    const b = knopf('Ton testen', 'btn wide', async () => { const { ok } = await tonTest(); t.textContent = ok ? 'Hast du den Ton gehört? Wenn nicht, mach lauter und schalte den Stummschalter aus.' : 'Der Ton ließ sich nicht abspielen. Tippe noch mal.'; });
    out.push(karte('Ton', t, b));
  }
  // Bildschirm und Gerät
  const an = h('p', 'small', 'Der Bildschirm wird geprüft …');
  bildschirmAn('probe').then(r => { if (lebt()) an.textContent = r.ok ? 'Der Bildschirm bleibt während der Probe an.' : 'Der Bildschirm kann ausgehen. ' + SPERRE_AUS; else bildschirmAus('probe'); });
  out.push(karte('Handy', an, haken(['Ladekabel steckt', 'Handy auf „Nicht stören“']), h('p', 'muted small', 'In der echten Prüfung ist dein Handy verboten. Heute ist es nur Uhr und Prüfungsheft' + (mitTon ? ' und spielt die Aufnahme ab.' : '.'))));
  // Speicher
  const fest = h('p', 'small'); fest.hidden = true;
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(ok => { store.persisted = ok; if (!ok) { fest.textContent = 'Der Browser sagt nicht fest zu, dass er deine Daten behält. Ein Backup schützt dich.'; fest.hidden = false; } }).catch(() => {}); } catch { /* geht auch ohne */ }
  if (istIPhone() && !alsApp()) {
    const o = h('ol', 'gp-weg'); for (const x of ['Backup exportieren', 'App zum Home-Bildschirm hinzufügen (Teilen-Menü)', 'App dort öffnen und das Backup importieren']) o.append(h('li', null, x));
    out.push(karte('Du bist im Safari-Tab', h('p', 'small', 'Safari löscht Daten im Tab nach 7 Tagen ohne Nutzung. Der Home-Bildschirm hat einen eigenen Speicher. Geh deshalb so vor:'), o, knopf('Backup exportieren', 'btn wide', sichereBackup)));
  } else if (e.fach !== 'testlauf' && !merk('backup.' + store.pid)) {
    const k = karte('Einmal vorher sichern', h('p', 'small', 'Vor deiner ersten Probe ist ein Backup gut. Dann geht nichts verloren.'), knopf('Backup exportieren', 'btn wide', async () => { await sichereBackup(); k.remove(); }), knopf('Nicht jetzt', 'link', () => { merk('backup.' + store.pid, 1); k.remove(); }));
    out.push(k);
  }
  out.push(fest);
  if (mitTon && P.umrechnung) for (const b of P.bereiche.filter(x => P.umrechnung[x.id])) out.push(h('p', 'small', `${b.titel} zählt am Ende höchstens ${punkteText(b.punkte)}. Die Punkte an den Aufgaben werden dafür mit der amtlichen Tabelle umgerechnet.`));
  if (P.teil1Ende === 'ton' && mitTon) out.push(h('p', 'small', 'Nach dem Start tippst du auf „Aufnahme starten“. Erst dann läuft die Zeit.'));
  else out.push(h('p', 'small', `Die Uhr läuft ab dem Tipp auf „Jetzt starten“. Sie läuft weiter, auch wenn du die App schließt.`));
  out.push(weiterReihe(c, start));
  return out;
}
async function sichereBackup() {
  try { await extern.backup(); merk('backup.' + store.pid, 1); } catch { toast('Das Backup hat nicht geklappt.'); }
}
async function losgehen(c, b) {
  if (b.disabled) return;
  b.disabled = true;
  tonFreigeben(); // im Fingertipp, damit das leise Signal später zu hören ist
  try {
    if (await aktiver()) { extern.neuZeichnen(); return; } // in einem anderen Fenster gestartet
    const v = await neuerVersuch({ probe: c.e.id, inhalt: c.e.inhalt, umfang: vor.umfang, arbeitsweise: vor.arbeitsweise, nurWahl: vor.umfang === 'teil2' ? c.nurWahl : '' });
    U.starten(v, c.P, Date.now());
    if (!await speichern(v)) throw new Error('nicht gespeichert');
    await setzeAktiv(v);
    await keepUnlocked();
    clearInterval(c.takt); vor = null;
    await oeffneLauf(v);
  } catch (e) { console.warn('Lumen: Start der Probe', e); toast('Die Probe ließ sich nicht starten. Versuch es noch mal.'); b.disabled = false; }
}
