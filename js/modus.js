// Kopf- oder Papier-Aufgabe? Regeln aus Update 2, Teil 2:
// kopf:   höchstens zwei Rechenschritte, kleine Zahlen, Begriffe, Erkennen, Zuordnen, Regeln, Vokabeln, kurze Antworten
// papier: mehrere Rechenschritte, große Zahlen, Zeichnen, Konstruieren, Gleichungssysteme, Kurvendiskussion,
//         längere Schreibaufgaben
// Ein Feld „modus“ in der Aufgabe hat immer Vorrang (von Hand oder vom Einordnungs-Skript gesetzt).

// Themen, die man ohne Notizen kaum lösen kann
const PAPER_WORDS = /gleichungssystem|\bLGS\b|kurvendiskussion|wendepunkt|hochpunkt|tiefpunkt|extrem(stelle|punkt|wert)|konstruier|zeichne|skizzier|beweise|integral|∫|fläche (zwischen|unter|einschl)|schnittpunkt|schnittgerade|abstand|winkel zwischen|kreuzprodukt|vektorprodukt|normalenvektor|koordinatenform|spurpunkt|korrelationskoeffizient|regressionsgerade|bestimmtheitsmaß|konfidenzintervall|P\(X\s*[≤≥<>]|zinseszins|barwert|kapitalwert|herstellkosten|prüfgröße|nachkommastellen|rekursiv|kumuliert/i;
// mit einer Zahlenreihe: nur diese Kennwerte brauchen Papier
const SERIES_PAPER = /varianz|standardabweichung|kovarianz|korrelation|regression|bestimmtheit|r²|steigung b|achsenabschnitt/i;
// gerechnet mit dem Kopf noch gut machbar, trotz Fachwort
const HEAD_WORDS = /^(was|welche[rs]?|wie heißt|ordne|nenne|wofür|woran|wann|warum)\b/i;

const numbersIn = s => (String(s || '').replace(/(\d)\.(\d{3})\b/g, '$1$2').match(/-?\d+(?:[.,]\d+)?/g) || []);
const steps = s => (String(s || '').match(/=|⇒|→/g) || []).length;
// Zahlenreihe „4, 8, 6, 5, 7“ (Komma mit Leerzeichen, damit Dezimalzahlen nicht zählen)
const seriesLen = s => Math.max(0, ...(String(s || '').match(/-?\d+(?:,\d+)?(?:\s*,\s+-?\d+(?:,\d+)?)+/g) || []).map(x => x.split(/,\s+/).length));

export function classify(t, topic = t && t.topic) {
  if (!t) return 'kopf';
  if (t.modus === 'kopf' || t.modus === 'papier') return t.modus;
  // Logik-Rätsel und Gedächtnisspiele sind fürs Kopfrechnen gemacht
  if (/^(lo|ge)-/.test(topic || '')) return 'kopf';
  const q = String(t.q || '');
  const type = t.type;
  if (type === 'write') return 'papier';
  if (type === 'short') return String(t.sample || '').length > 400 ? 'papier' : 'kopf';
  if (t.code && t.code.split('\n').length >= 10) return 'papier';
  if (type === 'mc' || type === 'gap' || type === 'tf') {
    // Auswahl: nur Papier, wenn man erst richtig rechnen muss
    if (PAPER_WORDS.test(q) && !HEAD_WORDS.test(q) && /^(berechne|bestimme|löse|ermittle)\b/i.test(q)) return 'papier';
    return 'kopf';
  }
  if (type !== 'number') return 'kopf'; // Zuordnen, Reihenfolge, Fehler, Gedächtnis, Muster …
  // Rechenaufgaben
  const series = seriesLen(q);
  if (series >= 4) return SERIES_PAPER.test(q) || (series >= 7 && /mittel/i.test(q)) ? 'papier' : 'kopf';
  if (PAPER_WORDS.test(q)) return 'papier';
  const nums = numbersIn(q).map(x => Math.abs(parseFloat(x.replace(',', '.'))));
  // große, „krumme“ Zahlen (runde Beträge wie 250.000 gehen im Kopf)
  const big = nums.some(n => n >= 1000 && n % 100 !== 0);
  const fine = numbersIn(q).some(x => /[.,]\d{2,}/.test(x));
  // sehr viele Angaben (Koordinaten wie A(1 | 2 | 3) zählen als eine Angabe)
  if (numbersIn(q.replace(/\([^()]*\|[^()]*\)/g, ' P ')).length >= 9) return 'papier';
  if (steps(t.explain) >= 6) return 'papier'; // lange Rechenkette in der Lösung
  if (big || (fine && nums.length >= 3)) return 'papier';
  return 'kopf';
}

export const isPaper = t => classify(t) === 'papier';
