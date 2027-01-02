// Lernzeit: Wie lange braucht diese Person für eine Aufgabe? Danach richten sich Tagesrunde, Bonusrunde und Sprints (learn.js).
// Gemessen wird in session.js: die Zeit bis zur Antwort und das Lesen der Erklärung danach. Prüfungen und Generalproben haben ihre eigene Uhr.
import { store } from './store.js';
import { content } from './content.js';
import { stoffKlasse } from './schule.js';

// Feste Zeiten, mit denen Lumen bis v39 geplant hat. Sie sind jetzt die Grenzen: höchstens das Doppelte, mindestens ein Viertel davon.
const FEST = { mc: 30, gap: 30, tf: 40, error: 30, number: 45, match: 60, order: 60, short: 90, digits: 45, pattern: 40, write: 360, sequence: 45, pairs: 90, chain: 40, memo: 60, raetsel: 60 };
// Startwerte für Klasse 9 und 10: Lesen mit etwa 200 Wörtern in der Minute, dazu Nachdenken, Tippen und die Erklärung. Gerechnet, nicht gemessen.
// text: erste Frage zu einem Lesetext samt Lesen, frage: jede weitere dazu, hoertext und hoerfrage genauso: Der Hörtext läuft
// zweimal. Gemessen wird er nur im Hörblock (session.js).
const START = { mc: 17, gap: 14, tf: 18, error: 15, number: 21, match: 31, order: 31, short: 60, digits: 28, pattern: 22, write: 210, sequence: 25, pairs: 43, chain: 18, memo: 37, raetsel: 35, text: 62, frage: 35, hoertext: 105, hoerfrage: 17 };
// Jüngere lesen und tippen langsamer, in der Oberstufe sind die Aufgaben etwas länger
const STUFE = [[4, 1.5], [6, 1.25], [8, 1.1], [10, 1], [13, 1.05]];
const AB = 30, GANZ = 90;       // bis 30 Antworten gelten die Startwerte, bis 90 wächst der Anteil der eigenen Zeit
const GEWICHT = 10;             // so viele Antworten zählt das allgemeine Tempo, solange eine Art selten vorkam
const TRAEGE = 40, TRAEGE_ALLE = 100; // neue Antworten verschieben den Schnitt höchstens um ein Vierzigstel (je Art) und ein Hundertstel (insgesamt)
export const LESEN_MAX = 90;    // länger liest niemand eine Erklärung, dann liegt das Handy nur da

const klemme = (x, a, b) => Math.max(a, Math.min(b, x));
const raetsel = t => (content.byTopic[t.topic] || {}).special === 'riddle';
export const artVon = (task, erste) => (raetsel(task) ? 'raetsel' : task.type === 'write' ? 'write' : task.text ? (erste ? 'text' : 'frage') : task.listen ? (erste ? 'hoertext' : 'hoerfrage') : task.type);
// Zeit wie bis v39. Sie gilt weiter dort, wo sich nichts ändern soll: Wie viele Fragen zu einem Text kommen und ob die Schreibaufgabe passt.
export function festeZeit(task, erste = false) {
  return (raetsel(task) ? FEST.raetsel : FEST[task.type] || 40) + (task.text ? (erste ? 150 : 15) : 0) + (task.listen && erste ? 100 : 0);
}
// Lange Texte brauchen länger als kurze: Umfang dieser Aufgabe im Vergleich zum Mittel ihrer Art (1 = wie üblich). Gemerkt wird die Zeit für den
// üblichen Umfang. Bei kurzen Aufgaben zählt die Stufe, beim Rechnen auch, ob man Papier braucht.
const worte = x => String(x || '').split(/\s+/).filter(Boolean).length, UMFANG = { text: 110, hoertext: 105, write: 63 };
function umfang(task, erste) {
  const art = artVon(task, erste), l = (x, f) => ((x && x.lines) || []).reduce((a, z) => a + worte(f(z)), 0);
  const n = art === 'text' ? l(content.texts[task.text], z => z) : art === 'hoertext' ? l(content.audios[task.listen], z => z.t) : art === 'write' ? worte(task.sample) : 0;
  if (n) return klemme(0.4 + 0.6 * n / UMFANG[art], 0.5, 1.6);
  return art === 'number' ? ([0.7, 1, 1.5][task.lv - 1] || 1) * (task.modus === 'papier' ? 1.5 : 1) : [0.85, 1, 1.2][task.lv - 1] || 1;
}
const startwert = (task, erste) => (START[artVon(task, erste)] || 20) * (STUFE.find(([bis]) => (stoffKlasse(store.state.profile) || 10) <= bis) || [0, 1])[1];
const grenzen = (task, erste, secs) => { const f = festeZeit(task, erste); return klemme(secs, f / 4, f * 2); };
// So viele Sekunden zählt eine Antwort höchstens. Nur Schreiben und Lesen dürfen länger als 3 Minuten dauern.
export const hoechstens = (task, erste) => Math.max(180, 2 * festeZeit(task, erste));

// Geschätzte Sekunden für eine Aufgabe samt Erklärung
export function estimate(task, firstOfText = false) {
  const start = startwert(task, firstOfText), t = store.state.tempo, anteil = klemme((((t && t.n) || 0) - AB) / (GANZ - AB), 0, 1);
  let secs = start;
  if (anteil) {
    const a = t.art[artVon(task, firstOfText)] || { n: 0, s: 0 };
    secs += anteil * ((a.n * a.s + GEWICHT * start * t.f) / (a.n + GEWICHT) - start);
  }
  return Math.round(grenzen(task, firstOfText, secs) * umfang(task, firstOfText));
}

// Gemessene Zeit merken: secs bis zur Antwort, lesen für die Erklärung. Eine Pause zählt nicht mit: alles über dem Doppelten der oberen
// Grenze. Kennt Lumen die Person schon, zählt auch ein kurzer Ausreißer (mehr als das Vierfache ihrer üblichen Zeit) nur gedämpft.
// state.tempo = { n: Antworten, f: Tempo insgesamt (1 = wie der Startwert, 2 = doppelt so lang), art: { Art: { n, s: Sekunden } } }
export function merkeZeit(task, erste, secs, lesen) {
  let roh = secs + lesen;
  if (!(roh > 0) || lesen > LESEN_MAX || roh > 4 * festeZeit(task, erste)) return false;
  const ueblich = estimate(task, erste);
  if (((store.state.tempo || {}).n || 0) >= AB && roh > Math.max(40, 4 * ueblich)) roh = 2 * ueblich;
  const t = store.state.tempo || (store.state.tempo = { n: 0, f: 1, art: {} }), art = artVon(task, erste), a = t.art[art] || { n: 0, s: 0 };
  const s = grenzen(task, erste, roh / umfang(task, erste)), start = startwert(task, erste);
  // große Aufgaben sagen mehr über das Tempo als kleine: eine Schreibaufgabe zählt wie vier kurze
  const g = klemme(start / 20, 0.5, 4);
  t.f += (s / start - t.f) * g / (Math.min(t.n, TRAEGE_ALLE) + g);
  a.s += (s - a.s) / (Math.min(a.n, TRAEGE) + 1);
  t.f = Math.round(t.f * 1000) / 1000; a.s = Math.round(a.s * 10) / 10;
  t.n++; a.n++; t.art[art] = a;
  return true;
}
