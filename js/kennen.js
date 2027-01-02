// Kennenlern-Runde: Nach der Einrichtung kommt eine ruhige Zwischenseite, dann der Einstufungstest (profile.js) als allererste Tagesrunde.
// Sie setzt den Startwert je Fach, zählt als Tagesziel und zündet die Flamme an. Wer sie überspringt, holt sie über die Karte auf dem Start nach.
// profile.kennen: Sie steht noch aus. Gab es schon eine fertige Tagesrunde oder ist die von heute angefangen, zählt sie nur für das Niveau.
import { store, dayKey } from './store.js';
import { finishDay, snapshotBrightness, resetUnstartedRound } from './learn.js';
import { runSession } from './session.js';
import { profile, testAufgaben, testWerten, fachName } from './profile.js';
import { celebrateIfDue } from './flame.js';
import { navigate } from './nav.js';
import { h, pageHead, openSheet, closeSheet, toast } from './ui.js';

const TITEL = 'Zuerst zehn Aufgaben zum Kennenlernen', WOZU = 'Danach weiß Lumen, was zu dir passt.', DAUER = 'Das dauert etwa fünf Minuten.', MINUTEN = 5; // geschätzt: 3 bis 5, je nach Klasse
// Angefangene Kennenlern-Runde von heute
export const kennenRunde = () => { const r = store.state.round; return r && r.date === dayKey() && r.kind === 'kennen' ? r : null; };

// Seite zwischen der letzten Frage der Einrichtung und der ersten Aufgabe
export function renderKennen(view) {
  if (!profile().kennen || kennenRunde()) { setTimeout(() => navigate('/heute', { replace: true }), 0); return; }
  view.className = 'view setup';
  const box = h('div', 'stack fade-in kennen-seite'), kopf = pageHead(TITEL + '.', { sub: WOZU }), mark = h('div', 'done-mark');
  mark.append(h('span')); kopf.classList.add('center'); kopf.prepend(mark);
  const los = h('button', 'btn primary wide', 'Los geht’s'), nein = h('button', 'link', 'Überspringen');
  los.onclick = starteKennen;
  nein.onclick = () => navigate('/heute', { replace: true });
  box.append(kopf, h('p', 'muted small center', DAUER), los, nein);
  view.append(box);
}

// Karte auf dem Start, solange die Runde aussteht. null: nicht nötig
export function kennenKarte() {
  const p = profile();
  if (!p.kennen || kennenRunde() || !testAufgaben().length) return null;
  const c = h('div', 'backup-note kennen-karte'), t = h('div', 'row-text'), acts = h('div', 'row');
  t.append(h('b', null, 'Zehn Aufgaben zum Kennenlernen'), h('span', 'muted small', `${WOZU} ${DAUER}`));
  const los = h('button', 'btn small-btn', 'Los geht’s'), nein = h('button', 'link', 'Nein danke');
  los.onclick = starteKennen;
  nein.onclick = () => { p.kennen = false; store.save(); c.remove(); };
  acts.append(los, nein); c.append(t, acts);
  return c;
}

export function starteKennen() {
  const r = kennenRunde() || neueRunde();
  if (!r) return;
  const fertig = async results => {
    const stufen = testWerten(results);
    if (r.date) {
      finishDay(r).stufen = stufen; store.save();
      await celebrateIfDue().catch(() => {});
      if (r.date === dayKey()) { navigate('/ergebnis', { replace: true }); return; }
    } else resetUnstartedRound(); // die Runde von heute gleich mit dem neuen Niveau bauen
    navigate('/heute', { replace: true });
    blatt(stufen);
  };
  if (!r.date) { runSession({ items: r.items, rate: false, onEnd: ({ results, aborted }) => { if (aborted) navigate('/heute', { replace: true }); else fertig(results); } }); return; }
  runSession({ items: r.items, round: r, rate: false, onEnd: () => { if (r.idx < r.items.length) navigate('/heute', { replace: true }); else fertig(r.results); } });
}
// Als Tagesrunde (mit Datum, in state.round gemerkt) oder nur als Test (ohne Datum)
function neueRunde() {
  const items = testAufgaben(), st = store.state, heute = st.round && st.round.date === dayKey() ? st.round : null;
  if (!items.length) { toast('Für deine Fächer gibt es hier noch keine Aufgaben.'); return null; }
  if ((heute && heute.idx) || Object.values(st.days).some(d => d.done && d.total)) return { items };
  st.round = { date: dayKey(), kind: 'kennen', minutes: MINUTEN, items, idx: 0, results: [], riddle: null, before: snapshotBrightness(), started: Date.now() };
  store.save();
  return st.round;
}

// ---------- Ergebnis ----------
// Ein Satz ohne Note: „In Mathe startest du mit schweren Aufgaben, in Deutsch und Englisch mit mittleren.“
export function ergebnisSatz(stufen) {
  const teile = [[3, 'schweren'], [2, 'mittleren'], [1, 'leichten']].map(([s, wort]) => [Object.keys(stufen).filter(f => stufen[f] === s).map(fachName), wort]).filter(x => x[0].length);
  const und = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} und ${l[l.length - 1]}` : l[0]);
  if (!teile.length) return '';
  const satz = teile.map(([f, wort], i) => (i ? `in ${und(f)} mit ${wort}` : `In ${und(f)} startest du mit ${wort} Aufgaben`));
  return und(satz.length > 2 ? satz : [satz.join(', ')]) + '.';
}
export const ERGEBNIS_TITEL = 'Jetzt kennt Lumen dich';
function blatt(stufen) {
  const el = h('div', 'stack'), ok = h('button', 'btn primary wide', 'Fertig');
  ok.onclick = () => closeSheet();
  el.append(h('h2', null, ERGEBNIS_TITEL), h('p', null, ergebnisSatz(stufen)), ok);
  openSheet(el);
}
