// Uhr der Generalprobe. Rein: keine eigene Zeit, kein Speicher, kein DOM. `jetzt` kommt immer als Parameter in Millisekunden.
// Alle Fristen sind feste Zeitpunkte. Die Restzeit wird immer neu daraus berechnet, deshalb darf die App dazwischen beliebig lange zu sein.
export const MIN = 60000;
const KURZ = 1000; // so ein kurzer Halt der Aufnahme (etwa an ihrem Ende) ist keinen Vermerk wert

export const laeuft = v => v.stand === 'teil1' || v.stand === 'teil2';
const mitTon = P => P.teil1Ende === 'ton';
const richtwert = P => P.minuten.teil1Richtwert || P.minuten.teil1 || 0;
const vermerk = (v, text) => { if (!v.vermerke.includes(text)) v.vermerke.push(text); };
const pausenMs = (v, bis = Infinity) => v.pausen.reduce((s, p) => s + Math.max(0, Math.min(p.bis, bis) - p.von), 0);
// In der Pause steht die Zeit
const zeit = (v, jetzt) => (v.pause ? Math.min(jetzt, v.pause.von) : jetzt);

// Offizielle Dauer eines Umfangs in Minuten. Hängt sie an der Aufnahme, zählt deren Richtwert.
export function dauerMinuten(P, umfang, eineWahl = false) {
  if (umfang === 'teil1') return P.nurTeil.teil1 || richtwert(P);
  if (umfang === 'teil2') return eineWahl ? P.nurTeil.teil2EineWahl : P.nurTeil.teil2;
  return mitTon(P) ? richtwert(P) + P.fristen.endeNachTeil1 : P.fristen.endeNachStart;
}
export const fertigUm = (P, umfang, jetzt, { eineWahl = false } = {}) => jetzt + dauerMinuten(P, umfang, eineWahl) * MIN;

export function starten(v, P, jetzt) {
  if (v.stand !== 'offen') return false;
  v.start = jetzt; v.stand = v.umfang === 'teil2' ? 'teil2' : 'teil1';
  v.fristen = { teil1: null, ende: null }; v.abgaben = { teil1: null, ende: null };
  v.pause = null; v.pausen = [];
  if (mitTon(P) && v.umfang !== 'teil2') { if (!v.ton) v.ton = { stelle: 0, dauer: 0, gestartet: false, fertig: null }; return true; } // Frist erst nach der Aufnahme
  if (v.umfang === 'komplett') v.fristen.teil1 = jetzt + P.fristen.teil1AbgabeNachStart * MIN;
  v.fristen.ende = fertigUm(P, v.umfang, jetzt, { eineWahl: !!v.nurWahl });
  return true;
}

// Prüfung zu Ende. Was die App noch braucht, entscheidet danach naechsterStand().
function beenden(v, wann) {
  if (v.umfang !== 'teil2' && v.abgaben.teil1 == null) v.abgaben.teil1 = wann;
  v.abgaben.ende = wann; v.stand = 'uebertragen'; v.pause = null;
}
function teil1Zu(v, wann) { v.abgaben.teil1 = wann; v.stand = 'teil2'; }

// Holt alles nach, was inzwischen passiert ist. Eine Frist, die vor Beginn der Pause abgelaufen ist, gilt.
export function fortschreiben(v, P, jetzt) {
  let neu = false;
  const t = zeit(v, jetzt), { teil1, ende } = v.fristen;
  if (v.stand === 'teil1' && teil1 != null && t >= teil1) { teil1Zu(v, teil1); neu = true; }
  if (laeuft(v) && ende != null && t >= ende) { beenden(v, ende); neu = true; }
  return neu;
}

// Abgeben: Kommt der Tipp erst nach der Frist, zählt die Frist. Ergebnis: Ist der Teil jetzt zu?
export function teil1Abgeben(v, P, jetzt) {
  fortschreiben(v, P, jetzt);
  if (v.stand !== 'teil1') return v.abgaben.teil1 != null;
  if (mitTon(P)) return false; // schließt nur mit dem Ende der Aufnahme
  pauseBeenden(v, jetzt);
  if (v.umfang === 'teil1') beenden(v, jetzt); else teil1Zu(v, jetzt);
  return true;
}
export function pruefungAbgeben(v, P, jetzt) {
  if (v.umfang === 'teil1') return teil1Abgeben(v, P, jetzt);
  fortschreiben(v, P, jetzt);
  if (v.stand !== 'teil2') return v.abgaben.ende != null;
  pauseBeenden(v, jetzt);
  beenden(v, jetzt);
  return true;
}
export function abbrechen(v, jetzt) {
  fortschreiben(v, null, jetzt);
  if (!laeuft(v) && v.stand !== 'offen') return false;
  pauseBeenden(v, jetzt);
  v.stand = 'abgebrochen';
  return true;
}

// ---------- Pausen ----------
export function pauseBeginnen(v, art, jetzt) {
  fortschreiben(v, null, jetzt);
  if (!laeuft(v)) return false;
  if (v.pause) {
    if (v.pause.art === art || v.pause.art === 'notfall') return true;
    pauseBeenden(v, jetzt); // Notfall-Pause löst die Ton-Pause ab, ohne Lücke
  }
  const letzte = v.pausen.length ? v.pausen[v.pausen.length - 1].bis : v.start;
  v.pause = { von: Math.max(jetzt, letzte), art };
  return true;
}
export function pauseBeenden(v, jetzt) {
  fortschreiben(v, null, jetzt);
  if (!v.pause) return false;
  const { von, art } = v.pause, bis = Math.max(von, jetzt), ms = bis - von;
  v.pause = null;
  if (!ms) return true;
  v.pausen.push({ von, bis, art });
  if (v.stand === 'teil1' && v.fristen.teil1 != null) v.fristen.teil1 += ms;
  if (v.fristen.ende != null) v.fristen.ende += ms;
  if (art === 'notfall' || ms >= KURZ) vermerk(v, 'mit Pause');
  return true;
}

// ---------- Aufnahme ----------
// jetzt ist freiwillig. Damit weiß tonUnterbrochen() nach dem Neuladen genau, wann der Ton stehen blieb.
export function tonStelle(v, sekunden, jetzt = null) {
  if (!v.ton) v.ton = { stelle: 0, dauer: 0, gestartet: false, fertig: null };
  if (v.ton.fertig != null) return;
  v.ton.gestartet = true;
  if (Number.isFinite(sekunden)) v.ton.stelle = Math.max(0, sekunden);
  if (jetzt != null) v.ton.um = jetzt;
}
export const tonOffen = v => v.stand === 'teil1' && !!v.ton && v.ton.gestartet && v.ton.fertig == null;
// Nach Schließen oder Neuladen: Lief die Aufnahme noch, beginnt die Ton-Pause rückwirkend in dem Moment, in dem sie verstummt ist.
// Muss vor fortschreiben() laufen, sonst läuft eine Frist ab, während kein Ton da war.
export function tonUnterbrochen(v, jetzt) {
  if (!tonOffen(v) || v.pause) return false;
  const letzte = v.pausen.length ? v.pausen[v.pausen.length - 1].bis : v.start;
  const wann = v.ton.um != null ? v.ton.um : v.start + pausenMs(v) + v.ton.stelle * 1000;
  return pauseBeginnen(v, 'ton', Math.min(jetzt, Math.max(letzte, wann))) && !!v.pause;
}
export function tonFertig(v, P, jetzt) {
  fortschreiben(v, P, jetzt);
  if (v.stand !== 'teil1' || (v.ton && v.ton.fertig != null)) return false;
  pauseBeenden(v, jetzt); // Browser melden am Ende der Aufnahme erst „Pause“, dann „Ende“
  if (!v.ton) tonStelle(v, 0);
  v.ton.gestartet = true; v.ton.fertig = jetzt;
  if (!mitTon(P)) return true;
  if (v.umfang === 'teil1') { beenden(v, jetzt); return true; }
  teil1Zu(v, jetzt);
  v.fristen.ende = jetzt + P.fristen.endeNachTeil1 * MIN;
  return true;
}

// ---------- Anzeige ----------
const rest = (v, frist, jetzt) => (!laeuft(v) || frist == null ? null : Math.max(0, frist - zeit(v, jetzt)));
export const restMs = (v, jetzt) => rest(v, v.stand === 'teil1' && v.fristen.teil1 != null ? v.fristen.teil1 : v.fristen.ende, jetzt);
export const endeRestMs = (v, jetzt) => rest(v, v.fristen.ende, jetzt);
// Zeiten für die Tafel. Während einer Pause wandern sie mit.
export function tafel(v, P, jetzt) {
  const plus = v.pause ? Math.max(0, jetzt - v.pause.von) : 0;
  if (v.start == null) return { teil1Bis: null, ende: fertigUm(P, v.umfang, jetzt, { eineWahl: !!v.nurWahl }), etwa: mitTon(P) && v.umfang !== 'teil2' };
  if (v.fristen.ende != null) return { teil1Bis: v.stand === 'teil1' && v.fristen.teil1 != null ? v.fristen.teil1 + plus : null, ende: v.fristen.ende + plus, etwa: false };
  if (v.abgaben.ende != null) return { teil1Bis: null, ende: v.abgaben.ende, etwa: false };
  const danach = v.umfang === 'komplett' ? P.fristen.endeNachTeil1 * MIN : 0; // ab dem Ende der Aufnahme
  // Läuft die Aufnahme schon, ist ihre echte Länge bekannt
  if (v.ton && v.ton.dauer > 0) return { teil1Bis: null, ende: jetzt + Math.max(0, v.ton.dauer - (v.ton.stelle || 0)) * 1000 + danach, etwa: true };
  return { teil1Bis: null, ende: Math.max(v.start + pausenMs(v) + plus + richtwert(P) * MIN, jetzt) + danach, etwa: true };
}

// ---------- Nach dem Ende ----------
export function lernMinuten(v, P) {
  if (v.start == null || v.abgaben.ende == null) return 0;
  const ms = v.abgaben.ende - v.start - pausenMs(v, v.abgaben.ende);
  return Math.min(dauerMinuten(P, v.umfang, !!v.nurWahl), Math.max(0, Math.round(ms / MIN)));
}
// Setzt den Stand nach dem Ende und gibt ihn zurück. Geht nie rückwärts.
export function naechsterStand(v, brauchtUebertragung) {
  if (v.stand === 'uebertragen' && !brauchtUebertragung) v.stand = 'korrektur';
  return v.stand;
}
