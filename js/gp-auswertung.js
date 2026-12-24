// Auswertung der Generalprobe: Korrekturschritte, Sprachrichtigkeit, Augenmaß und die drei nächsten Schritte. Rein: keine Uhr, kein Speicher, kein DOM.
import { aufgabenVon, kriterienVon, pruefeAufgabe, wertVon, wahlVon, teilVon, werZaehlt } from './gp-punkte.js';

// ---------- Sprachrichtigkeit in Deutsch ----------
// Vorschlag nach Fehlern pro 100 Wörter (Annahme, nicht amtlich): [bis so viele, Punkte]
const TABELLE = [[1, 8], [2, 7], [3, 6], [4, 5], [5, 4], [6, 3], [8, 2], [10, 1]];
export function sprachPunkte(fehler, woerter) {
  if (!(woerter > 0) || !(fehler >= 0)) return 0; // ohne Text keine Punkte
  const z = TABELLE.find(([bis]) => fehler * 100 <= bis * woerter);
  return z ? z[1] : 0;
}
// Wörter in 5 vollen Zeilen, hochgerechnet auf alle Zeilen
export const woerter = (woerter5, zeilen) => Math.round(Math.max(0, woerter5 || 0) / 5 * Math.max(0, zeilen || 0));
export const fehlerSumme = arten => Object.values(arten || {}).reduce((s, n) => s + (n || 0), 0);
export const FEHLERARTEN = {
  gross: { titel: 'Groß- und Kleinschreibung', themen: ['de-gross'], erklaerung: 'Prüf bei jedem Wort: Passt „der“, „die“ oder „das“ davor, dann schreibst du es groß. Auch Verben und Adjektive können zu Nomen werden.', beispiel: '„beim Lesen“, „etwas Neues“' },
  dass: { titel: 'das oder dass', themen: ['de-dassdas'], erklaerung: 'Setz „dieses“, „jenes“ oder „welches“ ein. Passt eins davon, schreibst du „das“, sonst „dass“.', beispiel: '„Ich weiß, dass er kommt.“ „Das Rad, das im Keller steht.“' },
  komma: { titel: 'Kommas setzen', themen: ['de-komma'], erklaerung: 'Such in jedem Satz die gebeugten Verben. Zwischen Hauptsatz und Nebensatz steht ein Komma, oft vor „weil“, „dass“, „wenn“ oder „obwohl“.', beispiel: '„Sie wartet, weil der Bus zu spät ist.“' },
  endung: { titel: 'Endungen, Fälle und Zeitformen', themen: ['de-zeiten'], erklaerung: 'Lies langsam bis zum Ende jedes Wortes. Frag „wem?“ oder „wen?“ und bleib in einer Zeitform.', beispiel: '„mit dem alten Rad“, nicht „mit den alten Rad“' },
  wort: { titel: 'Unsichere Wörter nachschlagen', themen: ['de-zusammen'], erklaerung: 'Markier beim Schreiben jedes Wort, bei dem du zögerst. Schlag am Ende genau diese Wörter nach.', beispiel: '„Rhythmus“, „ein bisschen“, „irgendjemand“',
    korrektur: 'Geh jedes Wort durch, bei dem du zögerst, und schlag es im Wörterbuch nach. War es falsch, zählt es hier.' },
};

// ---------- Korrekturschritte ----------
// → [{ id, titel, minuten, art, fuer, aufgaben, kriterien, fertig: ms oder null }]. aufgaben und kriterien sind ids.
export function schritteFuer(v, probe, loesungen, P, ersteMalFach) {
  const da = aufgabenVon(probe, v), gewaehlt = new Set(da.map(x => x.fuer).filter(Boolean)), ks = kriterienVon(probe, loesungen, v);
  const selbst = new Set(ks.map(k => k.aufgabe).filter(Boolean)), gesamt = new Set(ks.filter(k => !k.aufgabe).map(k => k.id));
  const sprache = ks.some(k => k.art === 'sprachrichtigkeit');
  const out = (loesungen.schritte || []).filter(s => !s.fuer || gewaehlt.has(s.fuer))
    .map(s => ({ ...s, aufgaben: (s.aufgaben || []).filter(i => selbst.has(i)), kriterien: (s.kriterien || []).filter(i => gesamt.has(i)) }))
    .filter(s => s.aufgaben.length || s.kriterien.length || (s.art === 'sprache1' && sprache));
  const mittel = textZur(loesungen.mittel, v, probe), muster = textZur(loesungen.muster, v, probe);
  if (ersteMalFach && mittel) out.unshift({ id: 'augenmass', titel: 'Augenmaß üben', minuten: 5, art: 'augenmass', fuer: null, aufgaben: [], kriterien: Object.keys(mittel.kriterien || {}) });
  if (muster) out.push({ id: 'muster', titel: 'Musterlösung ansehen', minuten: 3, art: 'muster', fuer: null, aufgaben: [], kriterien: [] });
  return out.map(s => ({ ...s, titel: String(s.titel || '').replace(/ (\d+)$/, '\u00a0$1'), fertig: ((v.schritte || {})[s.id] || {}).fertig || null }));
}
// Muster- oder mittlere Lösung zur gewählten Schreibaufgabe. Ohne Schreibteil: null
export function textZur(texte, v, probe) {
  const gruppen = probe.teile.filter(t => !teilVon(v) || t.nr === teilVon(v)).flatMap(t => t.gruppen).filter(g => g.wahl);
  const x = gruppen.map(g => (texte || {})[wahlVon(v, g.id)]).find(Boolean);
  return x && x.text ? x : null;
}
export const kriterienImSchritt = (schritt, kriterien) => kriterien.filter(k => (k.aufgabe ? schritt.aufgaben.includes(k.aufgabe) : schritt.kriterien.includes(k.id)));
// „noch 3 Schritte, etwa 25 Minuten“, '' wenn alles erledigt ist
export function offenText(v, schritte) {
  const offen = schritte.filter(s => !((v.schritte || {})[s.id] || {}).fertig), min = Math.round(offen.reduce((s, x) => s + (x.minuten || 0), 0));
  return offen.length ? `noch ${offen.length} ${offen.length === 1 ? 'Schritt' : 'Schritte'}, etwa ${min} ${min === 1 ? 'Minute' : 'Minuten'}` : '';
}

// ---------- Augenmaß ----------
// mittel: { kriterien: { id: { punkte } } }, meine: { id: Zahl oder { p } }
export function augenmass(mittel, meine) {
  const soll = Object.entries((mittel || {}).kriterien || {}), wert = x => (typeof x === 'number' ? x : (x && x.p) || 0);
  const richtig = Object.fromEntries(soll.map(([id, k]) => [id, k.punkte])), diff = soll.map(([id, k]) => wert((meine || {})[id]) - k.punkte);
  const summe = diff.reduce((a, b) => a + b, 0), n = Math.abs(summe), punkte = n === 1 ? '1 Punkt' : `${n} Punkte`;
  const text = summe > 0 ? `Du warst ${punkte} zu großzügig. Schau bei deinem eigenen Text genauer hin.`
    : summe < 0 ? `Du warst ${punkte} zu streng. Gib dir Punkte, wenn die Frage klar mit Ja beantwortet ist.`
      : diff.some(Boolean) ? 'In der Summe passt es. Bei einzelnen Kriterien lagst du daneben.' : 'Genau getroffen. So kannst du deinen eigenen Text bewerten.';
  return { richtig, zuGrosszuegig: summe, text };
}

// ---------- Drei nächste Schritte ----------
const NOTFALL = [ // falls es zu wenig Daten gibt
  { fertigkeit: 'auftrag', titel: 'Aufträge genau lesen', erklaerung: 'Unterstreich in jeder Aufgabe das Verb und alles, was du liefern sollst. Hak es ab, wenn es dasteht.', beispiel: '„Nenne zwei Gründe“ heißt: zwei, nicht einer.' },
  { fertigkeit: 'zeit', titel: 'Zeit einteilen', erklaerung: 'Teil die Minuten nach Punkten auf und geh weiter, wenn du festhängst. Am Ende kommst du zurück.', beispiel: 'Bei 30 Minuten für 15 Punkte sind das 2 Minuten je Punkt.' },
  { fertigkeit: 'pruefen', titel: 'Am Ende noch einmal prüfen', erklaerung: 'Lass 5 Minuten übrig. Such zuerst leere Aufgaben, dann Flüchtigkeitsfehler.', beispiel: 'Leere Kreuze sind sichere Nullen, ein Versuch kostet nichts.' },
];
const einmalig = l => [...new Set(l.filter(Boolean))];
const unterHaelfte = s => s.max > 0 && s.punkte * 2 < s.max;
// Vorn stehen Fertigkeiten unter der Hälfte der Punkte, dann zählt, wie viele Punkte fehlen
const reihenfolge = (a, b) => unterHaelfte(b) - unterHaelfte(a) || (b.max - b.punkte) - (a.max - a.punkte) || a.punkte / (a.max || 1) - b.punkte / (b.max || 1);

// Geübt wird genau diese Fertigkeit. Nennt die Hilfe eine leere Liste, passt keine Übung und es bleibt bei der Erklärung. Die Themen der ganzen Aufgabe zählen nur ohne Hilfe.
const eigene = (hilfe, sonst) => einmalig(hilfe.themen || sonst || []);
export function naechsteSchritte(v, probe, loesungen, P, hilfen = {}) {
  const wer = werZaehlt(v, probe, loesungen), ks = kriterienVon(probe, loesungen, v), topf = new Map(), h = f => hilfen[f] || {};
  const dazu = (f, titel, punkte, max, themen, mehr = {}) => {
    if (!topf.has(f)) topf.set(f, { fertigkeit: f, titel: h(f).titel || titel, punkte: 0, max: 0, themen: [], erklaerung: h(f).erklaerung || '', beispiel: h(f).beispiel || '', ...mehr });
    const s = topf.get(f);
    s.punkte += punkte; s.max += max; s.themen = einmalig([...s.themen, ...themen]);
  };
  for (const { aufgabe: a } of aufgabenVon(probe, v)) {
    if (a.auswertung === 'selbst') continue;
    const l = (loesungen.loesungen || {})[a.id] || {};
    dazu(l.fertigkeit || a.id, `Aufgabe ${a.nr}`, pruefeAufgabe(a, l, (v.antworten || {})[a.id]).punkte, a.punkte, a.themen || []);
  }
  const bewertet = ks.map(k => ({ k, p: wertVon(k, v, wer).p })).filter(x => x.p != null); // Offenes sagt noch nichts
  for (const { k, p } of bewertet) {
    // Sprachrichtigkeit: die häufigste Fehlerart ist der Schritt
    const arten = Object.entries((v.sprache || {}).arten || {}).filter(([a, n]) => n > 0 && FEHLERARTEN[a]).sort((a, b) => b[1] - a[1]);
    if (k.art === 'sprachrichtigkeit' && arten.length) {
      const [art, fehler] = arten[0];
      dazu(k.fertigkeit + ':' + art, '', p, k.punkte, FEHLERARTEN[art].themen, { ...FEHLERARTEN[art], fertigkeit: k.fertigkeit, fehlerart: art, fehler });
    } else dazu(k.fertigkeit || k.id, k.titel, p, k.punkte, k.themen);
  }
  const alle = [...topf.values()].map(s => ({ ...s, themen: s.fehlerart ? s.themen : eigene(h(s.fertigkeit), s.themen) })).sort(reihenfolge);

  const absatz = ['mathe'].includes(probe.fach) ? null : absatzSchritt(bewertet, v, h);
  const n = absatz ? 2 : 3, fehlt = s => s.punkte < s.max;
  // Was der Absatz schon übt, steht nur dann ein zweites Mal da, wenn sonst nichts verloren ging
  const frei = alle.filter(s => !absatz || s.fertigkeit !== absatz.fertigkeit), wahl = [...frei.filter(fehlt), ...alle.filter(s => fehlt(s) && !frei.includes(s)), ...frei.filter(s => !fehlt(s))].slice(0, n);
  const belegt = f => wahl.some(s => s.fertigkeit === f) || (absatz && absatz.fertigkeit === f);
  for (const s of [...Object.entries(hilfen).map(([fertigkeit, x]) => ({ fertigkeit, ...x })), ...NOTFALL]) {
    if (wahl.length < n && !belegt(s.fertigkeit)) wahl.push({ fertigkeit: s.fertigkeit, titel: s.titel, punkte: 0, max: 0, themen: s.themen || [], erklaerung: s.erklaerung || '', beispiel: s.beispiel || '' });
  }
  return [...wahl.map(s => ({ ...s, art: s.themen.length ? 'karte' : 'erklaerung' })), ...(absatz ? [absatz] : [])].sort(reihenfolge);
}
// „Schreib diesen einen Absatz neu“: das Inhalts-Kriterium, bei dem am meisten fehlt. Bei Gleichstand eins, zu dem es schon einen Absatz gibt.
function absatzSchritt(bewertet, v, h) {
  const nr = k => ['vereinbart', 'ich', 'zweite'].map(w => ((((v.punkte || {})[w] || {})[k.id]) || {}).absatz).find(Boolean) || null;
  let da = bewertet.filter(x => x.k.absatz);
  if (!da.length) da = bewertet.filter(x => x.k.aufgabe && !x.k.kuenstlich && !x.k.art); // „Nur Teil 1“ in Deutsch: die kurze Stellungnahme
  const x = da.map(({ k, p }) => ({ k, punkte: p, max: k.punkte })).sort((a, b) => reihenfolge(a, b) || !!nr(b.k) - !!nr(a.k) || b.max - a.max)[0];
  if (!x) return null;
  const hf = h(x.k.fertigkeit);
  return {
    fertigkeit: x.k.fertigkeit || x.k.id, titel: 'Schreib diesen einen Absatz neu', punkte: x.punkte, max: x.max, themen: eigene(hf, x.k.themen),
    erklaerung: hf.erklaerung || x.k.frage || '', beispiel: hf.beispiel || (x.k.beispiele || [])[0] || '', kriterium: x.k, absatz: nr(x.k), art: 'absatz',
  };
}
// Themen für die Karte (eine Woche lang mehr Gewicht)
export const themenFuer = schritte => einmalig(schritte.flatMap(s => s.themen || []));
