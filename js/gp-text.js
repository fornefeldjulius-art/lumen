// Texte der Generalprobe: Zeilennummern, Auszeichnung, Belege. Rein, läuft in der App und in den Bau-Skripten (Node).
export const ZEICHEN = 72; // längste Zeile im Heft

// „**fett**“ und „*kursiv*“ aus dem Text lösen → { text, stile: [{ von, bis, stil }] }
export function klar(roh) {
  let text = '', offen = null;
  const stile = [];
  // Ein Stern zwischen zwei Zeichen ist ein Malzeichen, zum Beispiel in =B2*C2
  for (const teil of String(roh).replace(/([\p{L}\d)])\*(?=[\p{L}\d($])/gu, '$1\u0001').split(/(\*\*|\*)/)) {
    if (teil === '**' || teil === '*') {
      const stil = teil === '**' ? 'b' : 'i';
      if (offen && offen.stil === stil) { stile.push({ ...offen, bis: text.length }); offen = null; } else offen = { von: text.length, stil };
    } else text += teil.replaceAll('\u0001', '*');
  }
  return { text, stile };
}
// Zahl und Einheit, Malpunkt und kurze Rechnungen in Klammern bleiben in einer Zeile. Ohne Lookbehind, das kennt ein älteres iPhone nicht.
export const zusammen = s => String(s)
  .replace(/(\d) (?=(?:€|%|°C|ct|mm|cm|dm|km|m|kg|g|t|ml|cl|l|h|min|s|Minuten|Stunden)(?![\p{L}\d]))/gu, '$1\u00a0')
  .replace(/\((Z|ll?)\. (?=\d)/g, '($1.\u00a0').replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u00a0').replace(/(\d) ([:|]) (?=[−\d])/g, '$1\u00a0$2\u00a0') // 12 000, 1 : 50, (3 | 4)
  .replace(/([\d)²³]|(?:^|[^\p{L}])[a-zπ]) · (?=[\d(√a-zπ])/gu, '$1\u00a0·\u00a0')
  .replace(/\([^()\n]{1,20}\)/g, k => (/\d/.test(k) && /[=+−·:]/.test(k) ? k.replace(/ /g, '\u00a0') : k));
// Anfang jeder Zeile als Zeichenstelle. Feste Umbrüche (\n) bleiben, sonst höchstens `breite` Zeichen je Zeile.
export function umbrechen(roh, breite = ZEICHEN) {
  const { text } = klar(roh), starts = [];
  let von = 0;
  for (const stueck of text.split('\n')) {
    let a = 0;
    starts.push(von);
    while (stueck.length - a > breite) {
      let b = stueck.lastIndexOf(' ', a + breite);
      if (b <= a) b = a + breite; else b += 1;
      a = b; starts.push(von + a);
    }
    von += stueck.length + 1;
  }
  return starts;
}
// Absätze als Stücke: [[{ text, stil: ''|'b'|'i', zeile: Nummer oder 0, neu: fester Umbruch davor }]]. zeile steht nur am Anfang einer Zeile.
export function stuecke(material) {
  let nr = 0;
  return (material.absaetze || []).map((roh, i) => {
    const { text, stile } = klar(roh), starts = (material.zeilen || [])[i] || umbrechen(roh);
    const schnitte = [...new Set([0, text.length, ...starts, ...stile.flatMap(s => [s.von, s.bis])])].filter(x => x <= text.length).sort((a, b) => a - b);
    const out = [];
    schnitte.slice(0, -1).forEach((a, k) => {
      const anfang = starts.includes(a), s = stile.find(x => x.von <= a && a < x.bis);
      if (anfang) nr++;
      out.push({ text: text.slice(a, schnitte[k + 1]).replace(/\n$/, ''), stil: s ? s.stil : '', zeile: anfang ? nr : 0, neu: anfang && a > 0 && text[a - 1] === '\n' });
    });
    return out;
  });
}
// Fertige Zeilen fürs Heft: [{ nr, teile: [{ text, stil }], absatz: erster einer neuen Gruppe }]
export function zeilen(material) {
  const out = [];
  stuecke(material).forEach(a => a.forEach((s, i) => { if (s.zeile) out.push({ nr: s.zeile, absatz: i === 0, teile: [] }); out[out.length - 1].teile.push({ text: s.text, stil: s.stil }); }));
  return out;
}

// Anführungszeichen in einem Zitat werden zu einfachen, damit Anfang und Ende klar bleiben
export const innen = (zitat, en) => (en ? String(zitat).replace(/“/g, '‘').replace(/”/g, '’') : String(zitat).replace(/„/g, '‚').replace(/“/g, '‘'));
const glatt = s => String(s).replace(/\s+/g, ' ').trim();
// Zeilen eines wörtlichen Zitats → [erste, letzte] oder null. „…“ oder „[…]“ steht für eine Auslassung.
export function zitatZeilen(material, zitat) {
  let nr = 0;
  const starts = []; // [Zeichenstelle im Gesamttext, Zeile]
  let ganz = '';
  (material.absaetze || []).forEach((roh, i) => {
    const { text } = klar(roh);
    ((material.zeilen || [])[i] || umbrechen(roh)).forEach(a => starts.push([ganz.length + a, ++nr]));
    ganz += text.replace(/\n/g, ' ') + ' ';
  });
  const zeile = p => { let z = 0; for (const [a, n] of starts) if (a <= p) z = n; return z; };
  let ab = 0, erste = 0, letzte = 0;
  for (const teil of glatt(zitat).split(/\s*\[?…\]?\s*/).filter(Boolean)) {
    const p = ganz.indexOf(teil, ab);
    if (p < 0) return null;
    if (!erste) erste = zeile(p);
    letzte = zeile(p + teil.length - 1); ab = p + teil.length;
  }
  return erste ? [erste, letzte] : null;
}
export const BELEG = /\{\{Z:([a-z0-9-]+)\|([^}]+)\}\}/g;
// „{{Z:t1|er schwieg}}“ → „er schwieg“ (Z. 12)
export function mitBelegen(text, probe) {
  const en = probe.fach === 'englisch';
  return String(text).replace(BELEG, (_, mid, zitat) => {
    const m = probe.materialien[mid], z = m && zitatZeilen(m, zitat);
    const wo = !z ? '' : en ? (z[0] === z[1] ? ` (l. ${z[0]})` : ` (ll. ${z[0]}–${z[1]})`) : (z[0] === z[1] ? ` (Z. ${z[0]})` : ` (Z. ${z[0]}–${z[1]})`);
    return (en ? `“${innen(zitat, en)}”` : `„${innen(zitat, en)}“`) + wo;
  }).replace(/([.!?…][’‘]?[“”] \((?:Z|ll?)\. [^)]*\))(?=\s+\p{Lu})/gu, '$1.'); // nach der Fundstelle endet der Satz
}
// Alle Aufgaben einer Probe mit ihrem Platz: [{ aufgabe, gruppe, teil, fuer: ''|'A'|'B', wahl: Gruppen-id }]
export function alleAufgaben(probe) {
  const out = [];
  for (const teil of probe.teile) for (const g of teil.gruppen) {
    if (g.wahl) g.wahl.forEach(w => w.aufgaben.forEach(aufgabe => out.push({ aufgabe, gruppe: w, teil: teil.nr, fuer: w.id, wahl: g.id })));
    else g.aufgaben.forEach(aufgabe => out.push({ aufgabe, gruppe: g, teil: teil.nr, fuer: '', wahl: '' }));
  }
  return out;
}
