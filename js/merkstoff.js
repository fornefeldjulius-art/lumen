// Gedächtnis-Training: würfelt Wortlisten, Einkaufslisten, Namen und Rechenketten bei jedem Öffnen neu.
// Die Aufgabe (data/tasks/ge-*.json) sagt nur, wie schwer es ist: { liste, n, secs } oder { schritte, speed }, dazu die Stufe lv.
// Die Wörter stehen in data/merkvorrat.json.
import { content } from './content.js';
import { store } from './store.js';

// So viele Listen zurück kommt nichts doppelt: bei Listen kein einziges Wort, bei Rechenketten nicht dieselbe Kette
export const MERKEN = { woerter: 3, einkauf: 3, namen: 3, kette: 60 };
// Rechenketten: größte Zahl unterwegs (bis), so weit muss es mindestens einmal hinaufgehen (ab), kleinste und größte Zahl beim Plus und Minus,
// größte beim Mal. Geteilt wird durch 2 bis 5.
export const GROESSE = { 1: { bis: 30, ab: 10, plus: [1, 9], mal: 3 }, 2: { bis: 60, ab: 20, plus: [2, 12], mal: 4 }, 3: { bis: 100, ab: 40, plus: [3, 15], mal: 5 } };

const zahl = (von, bis) => von + Math.floor(Math.random() * (bis - von + 1));
const eins = l => l[zahl(0, l.length - 1)];
// n verschiedene aus der Liste, in zufälliger Reihenfolge. Nichts davon steht in ohne.
function ziehe(liste, n, ohne = new Set()) {
  const l = liste.filter(x => !ohne.has(x));
  return Array.from({ length: n }, () => l.splice(zahl(0, l.length - 1), 1)[0]);
}
const fest = s => s.replace(/ /g, '\u00a0'); // hier bricht die Zeile nicht um: „2 Äpfel“, „12 · 2 = 24“
const wahl = (q, richtig, falsche) => ({ type: 'mc', q, options: [richtig, ...falsche], answer: 0 }); // gemischt wird beim Anzeigen

// Jede Art gibt zurück: was auf dem Zettel steht (memo), die Frage dazu (ask), die Erklärung und womit man sie wiedererkennt (merk)
const ARTEN = {
  woerter({ n }, v, alt) {
    const liste = ziehe(v.woerter, n, alt), andere = k => ziehe(v.woerter, k, new Set([...alt, ...liste]));
    return {
      memo: [liste.join(', ')], merk: liste,
      ask: zahl(0, 1) ? wahl('Welches Wort stand auf der Liste?', eins(liste), andere(3)) : wahl('Welches Wort stand NICHT auf der Liste?', andere(1)[0], ziehe(liste, 3)),
      explain: `Die Liste war: ${liste.join(', ')}. Tipp: Verbinde die Wörter zu einer kleinen Geschichte.`,
    };
  },
  einkauf({ n }, v, alt) {
    const dinge = ziehe(v.lebensmittel.filter(([, viele]) => !alt.has(viele)), n), mengen = ziehe([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], n), j = zahl(0, n - 1);
    const memo = dinge.map(([eines, viele], k) => `${mengen[k]} ${mengen[k] === 1 ? eines : viele}`);
    return {
      memo, merk: dinge.map(d => d[1]),
      ask: { type: 'number', q: `Wie viele ${dinge[j][1]} standen auf der Liste?`, answer: mengen[j] },
      explain: `Die Liste war: ${memo.map(fest).join(', ')}. Tipp: Stell dir vor, wo die Dinge in deiner Küche liegen.`,
    };
  },
  namen({ n }, v, alt) {
    const wer = ziehe(v.vornamen, n, alt), wo = ziehe(v.staedte, n, alt), was = ziehe(v.hobbys, n, alt), j = zahl(0, n - 1);
    const memo = wer.map((x, k) => `${x} wohnt in ${wo[k]} und mag ${was[k]}.`);
    // Falsch sind zuerst die anderen vom Zettel, sonst müsste man sich nicht merken, was zu wem gehört. Den Rest füllt der Vorrat auf.
    const frage = (q, liste, vorrat) => {
      const falsche = ziehe(liste, Math.min(3, n - 1), new Set([liste[j]]));
      return wahl(q, liste[j], [...falsche, ...ziehe(vorrat, 3 - falsche.length, new Set([...alt, ...liste]))]);
    };
    return {
      memo, merk: [...wer, ...wo, ...was],
      ask: eins([
        () => frage(`Wo wohnt ${wer[j]}?`, wo, v.staedte), () => frage(`Was mag ${wer[j]}?`, was, v.hobbys),
        () => frage(`Wer wohnt in ${wo[j]}?`, wer, v.vornamen), () => frage(`Wer mag ${was[j]}?`, wer, v.vornamen),
      ])(),
      explain: `${memo.join(' ')} Tipp: Denk dir zu jedem Namen ein Bild aus, zum Beispiel ${wer[j]} in ${wo[j]} beim ${was[j]}.`,
    };
  },
  kette({ schritte, lv }, v, alt) {
    const { bis, ab, plus: [klein, gross], mal } = GROESSE[lv];
    for (;;) {
      const start = zahl(2, 12), ops = [], stand = [start]; let x = start, davor = '';
      while (ops.length < schritte) {
        const moeglich = {
          '+': [klein, Math.min(gross, bis - x)], '−': [klein, Math.min(gross, x)], '·': [2, x ? Math.min(mal, Math.floor(bis / x)) : 0], ':': [2, 5],
        };
        const z = eins(['+', '−', '·', ':']), n = moeglich[z][1] < moeglich[z][0] ? 0 : zahl(...moeglich[z]);
        if (!n || (z === ':' && (x % n || x <= n)) || { '+': '−', '−': '+', '·': ':', ':': '·' }[z] + n === davor) continue; // geht nicht auf oder hebt den letzten Schritt auf
        x = z === '+' ? x + n : z === '−' ? x - n : z === '·' ? x * n : x / n;
        ops.push(davor = z + n); stand.push(x);
      }
      const schritt = ops.map(o => `${o[0]} ${o.slice(1)}`), kette = [start, ...schritt].join(' ');
      if (alt.has(kette) || Math.max(...stand) < ab) continue;
      return {
        start, ops: schritt, answer: x, merk: [kette],
        explain: `So ging die Kette: ${schritt.map((o, k) => fest(`${stand[k]} ${o} = ${stand[k + 1]}`)).join(', ')}. Tipp: Sag dir nach jedem Schritt nur das neue Ergebnis vor.`,
      };
    }
  },
};
export const artVon = task => (task.type === 'chain' ? 'kette' : task.liste);

// Würfelt zu einer Aufgabe eine neue Liste mit Frage und merkt sie sich, damit sie nicht gleich wiederkommt
export function wuerfle(task) {
  const art = artVon(task), merk = store.state.merk || (store.state.merk = {}), alt = merk[art] || [];
  const { merk: neu, ...wurf } = ARTEN[art](task, content.vorrat, new Set(alt.flat()));
  merk[art] = [...alt, neu].slice(-MERKEN[art]);
  store.save();
  return { ...task, ...wurf };
}
