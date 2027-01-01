// Generalprobe nach der Prüfung: Antworten übertragen, Korrektur in Schritten, zweite Person.
// c = { v, eintrag, probe, P, L, hilfen, schritte, neu() } aus gp-start.js
import { h, pageHead, row, group, fold, toast } from './ui.js';
import { speichern } from './gp-versuch.js';
import { schrittGutschreiben, themenNachProbe } from './gp-daten.js';
import { innen } from './gp-text.js';
import { pruefeAufgabe, ergebnisVorschlag, kriterienVon, wertVon, ergebnis, werZaehlt } from './gp-punkte.js';
import { sprachPunkte, woerter, fehlerSumme, FEHLERARTEN, textZur, offenText, augenmass, naechsteSchritte, themenFuer } from './gp-auswertung.js';
import { extern, merk, UMFANG, tag, punkte, minuten, knopf, mitZeilen, teileFuer, aufgabenIn, zuUebertragen, wahlen, istEn, vollbild, nachlesen, aufgabeEl, aufgabeKopf, antwortEl, loesungEl, warumEl, materialEl, textfeld, bogenName, heftKnopf, vonPunkten } from './gp-bausteine.js';
import { balken } from './gp-ergebnis.js';

export const PFLICHT = s => s.art !== 'muster';
const sichern = c => speichern(c.v).then(ok => { if (!ok) toast('Speichern hat nicht geklappt. Lade die Seite neu.'); return ok; });
const alleAufgabenVon = c => aufgabenIn(teileFuer(c.v, c.probe, true), c.v);
const loesung = (c, a) => c.L.loesungen[a.id] || {};

// ---------- Antworten übertragen ----------
export function renderUebertragen(box, c) {
  const { v, probe, eintrag } = c, gruppen = wahlen(teileFuer(v, probe)), l = zuUebertragen(v, probe);
  box.append(pageHead(l.length ? 'Antworten übertragen' : 'Eine Frage noch', { back: ['/pruefen', 'Prüfungen'], sub: eintrag.titel }));
  if (l.length) box.append(h('p', null, 'Trag ein, was auf deinem Papier steht. Ganze Sätze und lange Texte brauchst du nicht abzutippen.'));
  const fertig = knopf(l.length ? 'Übertragung fertig' : 'Weiter', 'btn primary wide', async () => {
    fertig.disabled = true;
    v.stand = 'korrektur';
    await sichern(c); c.neu();
  });
  const pruef = () => { fertig.disabled = gruppen.some(g => !v.wahl[g.id]); hinweis.hidden = !fertig.disabled; };
  const hinweis = h('p', 'muted small', 'Sag zuerst, welche Schreibaufgabe du genommen hast.');
  for (const g of gruppen) {
    if (v.nurWahl) { v.wahl[g.id] = v.nurWahl; continue; }
    const k = h('section', 'card stack-s'), t = [...g.wahl.map(w => [w.id, w.titel]), ['keine', 'Keine davon']];
    k.append(h('h2', null, 'Welche Aufgabe hast du geschrieben?'));
    const kn = t.map(([id, name]) => { const b = knopf('', 'gp-opt', () => { v.wahl[g.id] = id; sichern(c); zeig(); pruef(); }); b.append(h('span', 'gp-kreuz gp-rund'), h('span', 'gp-opt-text', name)); return b; });
    const zeig = () => kn.forEach((b, i) => b.setAttribute('aria-pressed', String(v.wahl[g.id] === t[i][0])));
    zeig(); k.append(...kn); box.append(k);
  }
  box.append(...eingaben(c, l, null));
  if (l.length) box.append(h('p', 'muted small', 'Die Lösungen erscheinen erst danach. Einen Tippfehler kannst du später noch ändern, das wird vermerkt.'));
  box.append(hinweis, fertig);
  pruef();
}
function eingaben(c, l, nachAenderung) {
  return l.map(a => {
    const k = h('section', 'card');
    k.append(aufgabeEl(a, c.probe, c.eintrag, { lies: () => c.v.antworten[a.id], schreib: x => { c.v.antworten[a.id] = x; if (nachAenderung) nachAenderung(); sichern(c); } }));
    return k;
  });
}
// Nach einer Änderung passen gemerkte Vorschläge nicht mehr: neu rechnen. In einem fertigen Schritt zählt sonst weiter der alte Punkt.
function vorschlaegeNeu(c, alt) {
  const ort = c.v.punkte.ich, geaendert = [];
  for (const a of alleAufgabenVon(c)) {
    const vorher = alt[a.id], jetzt = c.v.antworten[a.id];
    if (JSON.stringify(vorher || null) === JSON.stringify(jetzt || null)) continue;
    const l = loesung(c, a), schritt = c.schritte.find(s => (s.aufgaben || []).includes(a.id)), fertig = !!(schritt && schritt.fertig);
    const weg = id => { if (fertig) ort[id] = { ...ort[id], p: 0 }; else delete ort[id]; geaendert.push(a.nr); };
    for (const k of kriterienVon(c.probe, c.L, c.v).filter(x => x.aufgabe === a.id)) {
      if (!ort[k.id] || ort[k.id].p == null) continue;
      if (k.art === 'ergebnis') {
        const war = ergebnisVorschlag(a, l, vorher), ist = ergebnisVorschlag(a, l, jetzt);
        if (war === ist || ort[k.id].p !== (war || 0)) continue; // selbst anders bewertet
        if (ist > 0) { ort[k.id] = { p: ist }; geaendert.push(a.nr); } else weg(k.id);
      } else if (ort[k.id].p > 0 && kreuzFehler(c, a, jetzt)) weg(k.id);
    }
  }
  if (geaendert.length) toast(`Prüf die Punkte noch einmal: Aufgabe ${[...new Set(geaendert)].join(', ')}.`);
}
function antwortenAendern(c) {
  const alt = JSON.parse(JSON.stringify(c.v.antworten));
  const seite = vollbild('Antworten ändern', { beimSchliessen: () => { vorschlaegeNeu(c, alt); notiz(c); sichern(c).then(c.neu); } });
  seite.zeig([h('p', null, 'Nur für Tippfehler beim Übertragen. An der Probe steht danach „nachträglich geändert“.'),
    ...eingaben(c, zuUebertragen(c.v, c.probe).filter(a => alleAufgabenVon(c).includes(a) || a.format !== 'text'), () => { if (!c.v.vermerke.includes('nachträglich geändert')) c.v.vermerke.push('nachträglich geändert'); })],
  [knopf('Fertig', 'btn primary wide', () => seite.zu())]);
}
// Note für die Liste der Proben merken
function notiz(c) {
  if (c.v.stand !== 'fertig') return;
  const r = ergebnis(c.v, c.probe, c.L, c.P, { wer: werZaehlt(c.v, c.probe, c.L), stand: 'fertig' });
  c.v.note = r.spanne ? r.spanne.text : '';
}

// ---------- Übersicht der Korrektur ----------
export function kopfzeile(c, sub) {
  const { v, eintrag } = c, k = pageHead(eintrag.titel, { back: ['/pruefen', 'Prüfungen'], sub });
  const pillen = [UMFANG[v.umfang], tag(v.start), v.durchlauf > 1 ? `${v.durchlauf}. Durchlauf` : '', ...v.vermerke].filter(Boolean), p = h('div', 'gp-pillen');
  p.append(...pillen.map(x => h('span', 'pill', x))); k.append(p);
  return k;
}
export function renderKorrektur(box, c) {
  const { v, probe, P, L, schritte } = c, pflicht = schritte.filter(PFLICHT), offen = pflicht.filter(s => !s.fertig), naechster = offen[0];
  const r = ergebnis(v, probe, L, P, { wer: 'ich', stand: 'vorlaeufig' });
  box.append(kopfzeile(c, `Korrektur: ${offenText(v, pflicht)}`));
  const k = h('section', 'card stack-s');
  k.append(h('h2', null, 'Bisher'), balken(r.bereiche, c, r));
  if (!pflicht.some(s => s.fertig)) k.append(h('p', null, 'Mach jetzt am besten erst eine Pause. Die Korrektur wartet hier auf dich.'));
  box.append(k);
  if (naechster) box.append(knopf(`Weiter: ${naechster.titel}`, 'btn primary wide', () => schrittSeite(c, naechster)));
  box.append(group('Korrektur in Schritten', schrittZeilen(c)));
  box.append(group('Mehr', mehrZeilen(c)));
}
const schrittZeilen = c => {
  const offen = c.schritte.some(s => PFLICHT(s) && s.art !== 'augenmass' && !s.fertig);
  return c.schritte.map(s => {
    const zu = s.art === 'muster' && offen;
    return row({ title: s.titel, sub: zu ? 'Öffnet sich nach deiner Bewertung' : `etwa ${minuten(s.minuten)}`, value: s.fertig ? 'fertig' : zu ? '' : 'offen', onClick: () => (zu ? toast('Bewerte zuerst deinen eigenen Text.') : schrittSeite(c, s)) });
  });
};
export function mehrZeilen(c, fertig = false) {
  const { v, probe, eintrag } = c, bogen = bogenName(v, eintrag), out = [];
  if (fertig) out.push(...c.schritte.filter(s => !PFLICHT(s)).map(s => row({ title: s.titel, sub: 'So kann ein sehr guter Text aussehen', onClick: () => schrittSeite(c, s) })));
  if (alleAufgabenVon(c).some(a => a.auswertung === 'automatisch')) out.push(row({ title: 'Automatisch ausgewertete Aufgaben', sub: 'Deine Antworten, Lösungen und Erklärungen', onClick: () => automatisch(c) }));
  if (kriterienVon(probe, c.L, v).length) out.push(row({ title: 'Zweite Person bewertet mit', sub: Object.keys(v.punkte.zweite).length ? 'Weitermachen oder Unterschiede ansehen' : 'Das macht die Note genauer', onClick: () => zweitePerson(c) }));
  if (bogen) out.push(row({ title: 'Korrekturbogen als PDF', sub: 'Zum Ausdrucken für die zweite Person', onClick: () => heftKnopf(eintrag, bogen, 'Korrekturbogen').click() }));
  out.push(row({ title: 'Aufgaben und Texte nachlesen', onClick: () => nachlesen(v, probe, eintrag) }));
  if (fertig && (c.L.hoertexte || []).length) out.push(row({ title: 'Hörtexte nachlesen', onClick: () => vollbild('Hörtexte', { beimSchliessen: c.neu }).zeig(hoertexte(c)) }));
  if (zuUebertragen(v, probe).length) out.push(row({ title: 'Übertragene Antworten ändern', sub: 'Nur für Tippfehler', onClick: () => antwortenAendern(c) }));
  return out;
}

// Fertige Schritte noch einmal ansehen oder Punkte ändern
export function schritteNachher(c) {
  const l = c.schritte.filter(PFLICHT), d = h('div', 'card rows');
  if (!l.length) return null;
  d.append(...l.map(s => row({ title: s.titel, onClick: () => schrittSeite(c, s) })));
  return fold('Korrektur noch mal ansehen', d, 'Punkte prüfen oder ändern');
}

// ---------- „Lösung anzweifeln“ ----------
function zweifel(c, a) {
  const b = knopf('', 'btn small-btn', () => {
    const l = c.v.zweifel, i = l.indexOf(a.id);
    if (i >= 0) l.splice(i, 1); else { l.push(a.id); extern.melde(a.id); }
    sichern(c); zeig();
  }), t = h('p', 'muted small', 'Die Note steht im Ergebnis dann zweimal: wie gewertet und mit voller Punktzahl für diese Aufgabe.'), d = h('div', 'gp-zweifel'), s = extern.schickKnopf(a.id);
  const zeig = () => { const an = c.v.zweifel.includes(a.id); b.textContent = an ? 'Zweifel zurücknehmen' : 'Lösung anzweifeln'; t.hidden = s.hidden = !an; };
  zeig(); d.append(b, t, s);
  return d;
}

// ---------- Automatisch ausgewertete Aufgaben ----------
function hoerstelle(c, a) {
  for (const t of c.L.hoertexte || []) if (t.stellen && t.stellen[a.id]) { const p = h('p', 'small', `Im Hörtext: “${innen(t.stellen[a.id], true).replace(/'/g, '’')}”`); return p; }
  return null;
}
function hoertexte(c) {
  return (c.L.hoertexte || []).map(t => { const d = h('div', 'stack-s'); d.lang = 'en'; for (const [wer, text] of t.zeilen) { const p = h('p'); p.append(h('b', null, wer + ': '), text.replace(/'/g, '’')); d.append(p); } return fold(`Hörtext: ${t.titel}`, d); });
}
function automatisch(c) {
  const seite = vollbild('Automatisch ausgewertet', { beimSchliessen: c.neu });
  seite.zeig([...alleAufgabenVon(c).filter(a => a.auswertung === 'automatisch').map(a => {
    const l = loesung(c, a), ant = c.v.antworten[a.id], r = pruefeAufgabe(a, l, ant), k = h('section', 'card stack-s'), w = warumEl(a, l, c.probe);
    k.append(aufgabeKopf(a, c.probe), aufgabeInhalt(a, c), h('p', 'gp-marke ' + (r.punkte === a.punkte ? 'gp-gut' : 'gp-weniger'), `${r.punkte} von ${vonPunkten(a.punkte)}`), antwortEl(a, ant, c.probe, c.v.arbeitsweise === 'druck'), loesungEl(a, l, c.probe));
    const s = hoerstelle(c, a); if (s) k.append(s);
    if (w) k.append(fold(a.format === 'richtigfalsch' ? 'Warum?' : 'Warum die anderen nicht passen', w));
    k.append(zweifel(c, a));
    return k;
  }), ...(c.v.stand === 'fertig' ? hoertexte(c) : [])]);
}

// ---------- Ein Schritt ----------
// Aktive Zeit: zählt nur, solange der Schritt sichtbar ist. Der Zwischenstand übersteht auch das Schließen der App.
function stoppuhr(v, id) {
  const alt = merk('zeit'), z = alt && alt.v === v.id && alt.s === id ? alt : { v: v.id, s: id, sek: 0 };
  const t = setInterval(() => { if (document.hidden) return; z.sek++; if (z.sek % 5 === 0) merk('zeit', z); }, 1000);
  return { halt() { clearInterval(t); merk('zeit', z); }, minuten: () => z.sek / 60 };
}
function schrittSeite(c, s) {
  const { v } = c, uhr = s.fertig ? null : stoppuhr(v, s.id);
  const seite = vollbild(s.titel, { beimSchliessen: () => { if (uhr) uhr.halt(); notiz(c); if (v.stand === 'fertig') sichern(c); c.neu(); } });
  const fertig = knopf(s.fertig ? 'Fertig' : 'Schritt fertig', 'btn primary wide', async () => {
    fertig.disabled = true;
    if (!s.fertig) {
      const min = Math.min(10, uhr.minuten());
      v.schritte[s.id] = { fertig: Date.now(), minuten: Math.round(min * 10) / 10 };
      s.fertig = v.schritte[s.id].fertig;
      schrittGutschreiben(v, s.id, min);
      abschluss(c);
      await sichern(c);
      uhr.halt(); merk('zeit', null);
    }
    seite.zu();
  });
  const fehlt = h('p', 'muted small gp-fehlt-text'), kann = (ok, text = '') => { fertig.disabled = !ok; fehlt.textContent = ok ? '' : text; fehlt.hidden = ok; };
  const kopf = h('p', 'muted', `Etwa ${minuten(s.minuten)}`);
  const inhalt = { augenmass: augenmassSchritt, sprache1: spracheSchritt, sprache2: spracheSchritt, muster: musterSchritt }[s.art] || bewertenSchritt;
  seite.zeig([kopf, ...inhalt(c, s, kann)], [fehlt, fertig]);
}
// Alle Pflicht-Schritte erledigt: Stand „fertig“, Note merken, Themen für die Tagesrunde
function abschluss(c) {
  const { v, schritte, probe, L, P, hilfen } = c;
  if (v.stand !== 'korrektur' || schritte.some(s => PFLICHT(s) && !s.fertig)) return;
  v.stand = 'fertig';
  notiz(c);
  themenNachProbe(v, themenFuer(naechsteSchritte(v, probe, L, P, hilfen)));
}
// Aus gp-ergebnis.js: Es gab nichts selbst zu bewerten
export async function ohneSchritte(c) { if (c.v.stand === 'korrektur') { abschluss(c); await sichern(c); } }

// Texte und Materialien der Aufgaben in diesem Schritt
function nachschlagen(c, ids) {
  const mids = new Set();
  for (const t of teileFuer(c.v, c.probe, true)) for (const g of t.gruppen) for (const w of g.wahl || [g]) if (w.aufgaben.some(a => ids.includes(a.id))) (w.materialien || []).forEach(m => mids.add(m));
  return [...mids].map(m => { const x = c.probe.materialien[m]; return fold(x.reiter && x.reiter !== 'Text' ? `${x.reiter}: ${x.titel}` : x.titel, materialEl(x, c.eintrag, c.probe), 'Zum Nachlesen'); });
}

// Schreibt man mehrere einzelne Texte, zum Beispiel in Englisch 5.1 bis 5.3?
const mehrereTexte = c => istEn(c.probe) && alleAufgabenVon(c).filter(a => a.format === 'text').length > 1;
// Kreuz falsch oder gar nicht gesetzt: Dann hilft auch ein guter Beleg nicht. Auf Papier kann ein leeres Feld auch „nicht übertragen“ heißen.
function kreuzFehler(c, a, ant) {
  const w = ant && ant.w, papier = a.eingabe === 'papier' || c.v.arbeitsweise === 'druck', leer = w == null || w === '' || (typeof w === 'object' && !Object.values(w).some(x => x != null && String(x).trim() !== ''));
  if (a.format === 'kurz' || a.format === 'einsetzen') return papier || (ant && String(ant.t || '').trim()) || !leer ? '' : 'Du hast nichts geschrieben.';
  if (!a.beleg) return '';
  if (leer) return papier ? '' : 'Das Kreuz fehlt.';
  if (!papier && !String(ant.beleg || '').trim()) return 'Der Beleg fehlt.';
  return pruefeAufgabe(a, loesung(c, a), ant).richtig ? '' : 'Das Kreuz stimmt nicht.';
}
// Ein Kriterium mit großen Knöpfen je Punktwert. ort: { ich: … } im Versuch
function kriterium(c, k, wer, nach, { kompakt = false, vorschlag = null, nurNull = false } = {}) {
  const ort = c.v.punkte[wer], d = h('section', 'gp-kriterium'), jetzt = () => ort[k.id] || { p: null };
  const kopf = h('div', 'gp-krit-kopf'); kopf.append(h('h3', null, k.titel), h('span', 'gp-punkte', `bis ${punkte(k.punkte)}`));
  d.append(kopf);
  if (!kompakt) {
    d.append(mitZeilen(k.frage, c.probe));
    if ((k.beispiele || []).length) { const b = h('div', 'gp-beispiele'); b.append(h('p', 'muted small', k.aufgabe ? 'Hilfe beim Bewerten. Andere passende Ideen zählen auch.' : 'Beispiele'), ...k.beispiele.map(x => mitZeilen(x, c.probe, 'small'))); d.append(b); }
  }
  const setz = neu => { const x = { ...jetzt(), ...neu }; if (x.p == null && !x.absatz) delete ort[k.id]; else ort[k.id] = x; sichern(c); zeig(); nach(); };
  const hinweis = h('p', 'small gp-hinweis');
  if (k.absatz) {
    if (wer === 'ich') d.append(h('p', 'muted small', 'Wo steht das in deinem Text? Ohne Absatz zählen hier 0 Punkte.' + (mehrereTexte(c) ? ' Zähl die Absätze in jeder Aufgabe neu.' : '')));
    const l = h('label', 'gp-absatz'), f = textfeld(jetzt().absatz ? String(jetzt().absatz) : '', 'Absatz in deinem Text', x => { const n = parseInt(x, 10); setz({ absatz: n >= 1 && n <= 200 ? n : undefined }); }, { einzeilig: true, max: 3, zahl: true });
    f.inputMode = 'numeric';
    l.append(h('span', null, wer === 'ich' ? 'Absatz in deinem Text' : 'Absatz im Text'), f); d.append(l);
  }
  const stufen = k.stufen, eng = kompakt || stufen.length > 4, reihe = h('div', eng ? 'gp-tasten' : 'gp-stufen');
  const kn = stufen.map(([p, text]) => {
    const b = knopf('', eng ? 'gp-taste' : 'gp-opt', () => setz({ p }));
    if (eng) { b.textContent = String(p); b.setAttribute('aria-label', `${punkte(p)}: ${text}`); } else { b.append(h('b', 'gp-stufe', String(p)), h('span', 'gp-opt-text', text)); b.setAttribute('aria-label', `${punkte(p)}: ${text}`); }
    return b;
  });
  if (nurNull) { kn.forEach((b, i) => { b.disabled = stufen[i][0] > 0; }); if (jetzt().p !== 0) { ort[k.id] = { p: 0 }; sichern(c); } }
  reihe.append(...kn); d.append(reihe);
  const legende = eng ? h('p', 'muted small') : null; if (legende) d.append(legende);
  if (vorschlag != null) d.append(h('p', 'muted small', vorschlag > 0 ? `Vorschlag der App nach deinem Ergebnis: ${punkte(vorschlag)}. Du kannst ihn ändern.` : 'Dein Ergebnis passt nicht zur Lösung. Hast du nur mit einem früheren Fehler richtig weitergerechnet? Dann zählen die Punkte trotzdem.'));
  d.append(hinweis);
  const zeig = () => {
    kn.forEach((b, i) => b.setAttribute('aria-pressed', String(jetzt().p === stufen[i][0])));
    if (legende) { const s = stufen.find(x => x[0] === jetzt().p); legende.textContent = s ? s[1] : ''; }
    const ohne = k.absatz && wer === 'ich' && jetzt().p > 0 && !jetzt().absatz;
    hinweis.textContent = ohne ? 'Trag noch den Absatz ein. Ohne eine Stelle in deinem Text zählt das hier 0 Punkte.' : ''; hinweis.hidden = !ohne;
  };
  zeig();
  return d;
}
// Eine selbst bewertete Aufgabe mit Antwort, Lösung und Kriterien
function selbstAufgabe(c, a, ks, wer, nach, opt = {}) {
  const l = loesung(c, a), ant = c.v.antworten[a.id], k = h('section', 'card stack'), eigen = ks.some(x => x.kuenstlich), spaet = h('div', 'stack-s'), fehler = kreuzFehler(c, a, ant);
  k.append(aufgabeKopf(a, c.probe));
  if (a.format !== 'text' && !opt.kompakt) {
    k.append(aufgabeInhalt(a, c));
    const ihre = antwortEl(a, ant, c.probe, c.v.arbeitsweise === 'druck'); if (wer !== 'ich') ihre.querySelector('.eyebrow').textContent = 'Antwort'; k.append(ihre);
  }
  if (!opt.kompakt && (eigen || a.format === 'rechnung' || a.format === 'kurz')) {
    // Kurze Antworten und Rechenwege stehen neben der Lösung
    k.append(loesungEl(a, l, c.probe));
    const stelle = hoerstelle(c, a); if (stelle) k.append(stelle);
    if (fehler) k.append(h('p', 'small', fehler + ' Dann gibt es 0 Punkte.'));
    if (a.beleg) {
      if (!fehler && ant && ant.w != null && ant.w !== '') k.append(h('p', 'small', 'Das Kreuz stimmt. Prüf jetzt noch den Beleg.'));
      k.append(h('p', 'muted small', 'Der Beleg ist ein Zitat, auch gekürzt. Eine Zeilenangabe allein gibt 0 Punkte.'));
    }
    if (a.format === 'rechnung') k.append(h('p', 'muted small', 'Andere richtige Wege zählen voll. Rechnest du mit einem falschen Zwischenwert richtig weiter, zählen die weiteren Schritte.'));
    const w = warumEl(a, l, c.probe); if (w) k.append(fold(a.format === 'richtigfalsch' ? 'Warum?' : 'Warum die anderen nicht passen', w));
  }
  if (ks.some(x => x.aspekt)) k.append(h('p', 'muted small', 'Volle Punkte gibt es nur, wenn kein verlangter Teil fehlt.'));
  const pruef = () => { const alle = ks.every(x => wertVon(x, c.v, wer).p != null); spaet.hidden = !alle; nach(); };
  for (const x of ks) {
    let vorschlag = null;
    if (x.art === 'ergebnis' && wer === 'ich') { vorschlag = ergebnisVorschlag(a, l, ant); if (vorschlag > 0 && !c.v.punkte.ich[x.id]) { c.v.punkte.ich[x.id] = { p: vorschlag }; sichern(c); } }
    k.append(kriterium(c, x, wer, pruef, { ...opt, vorschlag, nurNull: !!fehler }));
  }
  // Die Erklärung zu einem Text kommt erst nach der eigenen Bewertung
  if (!eigen && !['rechnung', 'kurz'].includes(a.format) && l.erklaerung && wer === 'ich') { spaet.append(h('p', 'eyebrow', 'Gut zu wissen'), mitZeilen(l.erklaerung, c.probe)); k.append(spaet); }
  if (wer === 'ich') k.append(zweifel(c, a));
  spaet.hidden = !ks.every(x => wertVon(x, c.v, wer).p != null);
  return k;
}
function aufgabeInhalt(a, c) {
  const e = aufgabeEl(a, c.probe, c.eintrag, null, { hinweis: false });
  e.querySelector('.gp-kopf').remove();
  const leer = !e.children.length;
  e.hidden = leer;
  return e;
}
function bewertenSchritt(c, s, kann) {
  const ks = kriterienVon(c.probe, c.L, c.v), out = [], meine = [];
  // Punkte ohne Fundstelle zählen 0. Deshalb ist der Schritt erst fertig, wenn überall ein Absatz steht
  const nach = () => {
    const n = meine.filter(k => (c.v.punkte.ich[k.id] || {}).p == null).length, ohne = meine.filter(k => k.absatz && (c.v.punkte.ich[k.id] || {}).p > 0 && !c.v.punkte.ich[k.id].absatz).length;
    const text = [n && (n === 1 ? 'Ein Kriterium fehlt noch.' : `${n} Kriterien fehlen noch.`), ohne && `Bei ${ohne === 1 ? 'einem Kriterium' : `${ohne} Kriterien`} fehlt der Absatz. Trag ihn ein oder gib dort 0 Punkte.`];
    kann(!n && !ohne, text.filter(Boolean).join(' '));
  };
  out.push(...nachschlagen(c, s.aufgaben.length ? s.aufgaben : alleAufgabenVon(c).filter(a => a.format === 'text').map(a => a.id)));
  for (const a of alleAufgabenVon(c).filter(x => s.aufgaben.includes(x.id))) { const k = ks.filter(x => x.aufgabe === a.id); meine.push(...k); out.push(selbstAufgabe(c, a, k, 'ich', nach)); }
  const gesamt = ks.filter(k => !k.aufgabe && s.kriterien.includes(k.id));
  if (gesamt.length) {
    meine.push(...gesamt);
    const k = h('section', 'card stack');
    k.append(h('h2', null, 'Für die ganze Arbeit'), h('p', 'muted small', istEn(c.probe) ? 'Das ist ein Übungsraster. Lies deinen ganzen Text und entscheide dann.' : c.probe.fach === 'mathe' ? 'Schau alle deine Rechnungen durch und entscheide dann.' : 'Lies deinen ganzen Text und entscheide dann. Dafür brauchst du keinen Absatz.'));
    for (const x of gesamt) k.append(x.art === 'sprachrichtigkeit' ? kriterium(c, x, 'ich', nach, {}) : kriterium(c, x, 'ich', nach));
    out.push(k);
  }
  nach();
  return out;
}

// ---------- Augenmaß üben ----------
function augenmassSchritt(c, s, kann) {
  const m = textZur(c.L.mittel, c.v, c.probe), ks = kriterienVon(c.probe, c.L, c.v).filter(k => m && m.kriterien[k.id]);
  if (!m || !ks.length) { kann(true); return [h('p', null, 'Für diese Aufgabe gibt es kein Beispiel.')]; }
  const meine = { v: { punkte: { ich: {} } }, probe: c.probe }, out = [], aufloesung = h('div', 'stack'), text = h('section', 'card stack-s'), felder = h('section', 'card stack');
  text.append(h('h2', null, 'Ein mittlerer Beispieltext'), mitZeilen(m.text, c.probe, 'gp-lang'));
  if (istEn(c.probe)) text.lang = 'en';
  const zeig = knopf('Auflösen', 'btn wide', () => {
    const wert = Object.fromEntries(ks.map(k => [k.id, meine.v.punkte.ich[k.id].p])), r = augenmass(m, wert), k2 = h('section', 'card stack-s');
    k2.append(h('h2', null, 'So wäre es richtig'), h('p', 'strong', r.text));
    for (const k of ks) { const z = h('div', 'gp-vergleich'); z.append(h('p', 'strong', k.titel), h('p', null, `Du: ${wert[k.id]}. Richtig: ${r.richtig[k.id]}.`), mitZeilen(m.kriterien[k.id].grund || '', c.probe, 'small')); k2.append(z); }
    aufloesung.replaceChildren(k2); zeig.hidden = true; felder.inert = true;
    kann(true); k2.scrollIntoView({ block: 'nearest' });
  });
  zeig.disabled = true;
  for (const k of ks) felder.append(kriteriumLose(meine, { ...k, absatz: false }, () => { zeig.disabled = ks.some(x => !meine.v.punkte.ich[x.id]); }));
  kann(false, 'Bewerte den Beispieltext und tippe auf „Auflösen“.');
  out.push(h('p', null, 'Bewerte zuerst diesen fremden Text. So merkst du, ob du eher zu streng oder zu großzügig bist.'), text, felder, zeig, aufloesung);
  return out;
}
// Kriterium ohne Speichern (nur zum Üben)
export function kriteriumLose(meine, k, nach) {
  const d = h('section', 'gp-kriterium'), reihe = h('div', 'gp-stufen'), o = meine.v.punkte.ich;
  d.append(h('h3', null, k.titel), mitZeilen(k.frage, meine.probe));
  const kn = k.stufen.map(([p, t]) => { const b = knopf('', 'gp-opt', () => { o[k.id] = { p }; kn.forEach((x, i) => x.setAttribute('aria-pressed', String(k.stufen[i][0] === p))); nach(); }); b.append(h('b', 'gp-stufe', String(p)), h('span', 'gp-opt-text', t)); b.setAttribute('aria-label', `${punkte(p)}: ${t}`); b.setAttribute('aria-pressed', 'false'); return b; });
  reihe.append(...kn); d.append(reihe);
  return d;
}

// ---------- Sprachrichtigkeit in zwei Schritten ----------
const DURCHGANG = { sprache1: [['gross'], ['dass', 'komma']], sprache2: [['endung'], ['wort']] };
const NAMEN = { sprache1: ['Durchgang 1: Groß- und Kleinschreibung', 'Durchgang 2: das, dass und Kommas'], sprache2: ['Durchgang 3: Endungen, Fälle und Zeitformen', 'Durchgang 4: unsichere Wörter im Wörterbuch'] };
function zaehler(name, wert, aendern) {
  const d = h('div', 'gp-zaehler'), n = h('output', 'gp-zahlwert'), weniger = knopf('−', 'icon-btn', () => setz(wert - 1)), mehr = knopf('+', 'icon-btn', () => setz(wert + 1));
  weniger.setAttribute('aria-label', `${name}: ein Fehler weniger`); mehr.setAttribute('aria-label', `${name}: ein Fehler mehr`);
  const setz = x => { wert = Math.max(0, Math.min(200, x)); n.textContent = String(wert); weniger.disabled = !wert; aendern(wert); };
  n.textContent = String(wert); weniger.disabled = !wert;
  d.append(h('span', null, name), weniger, n, mehr);
  return d;
}
function spracheSchritt(c, s, kann) {
  const sp = c.v.sprache, out = [], zwei = s.art === 'sprache2';
  if (!zwei) out.push(h('p', null, 'Das geht am besten morgen, mit frischem Blick. Geh deinen Text zweimal durch und achte jedes Mal nur auf das, was im Durchgang steht.'));
  else out.push(h('p', null, 'Noch zwei Durchgänge. Achte wieder jedes Mal nur auf eine Sache.'));
  DURCHGANG[s.art].forEach((arten, i) => {
    const k = h('section', 'card stack-s'); k.append(h('h2', null, NAMEN[s.art][i]));
    for (const a of arten) k.append(h('p', 'small', FEHLERARTEN[a].korrektur || FEHLERARTEN[a].erklaerung));
    for (const a of arten) k.append(zaehler(a === 'gross' || a === 'endung' || a === 'wort' ? 'Fehler' : FEHLERARTEN[a].titel, sp.arten[a], x => { sp.arten[a] = x; sichern(c); rechne(); }));
    out.push(k);
  });
  const hinweis = h('p', 'muted small', 'Allein findest du nicht alle Fehler. Der Wert ist eher zu gut.');
  let rechne = () => {};
  if (!zwei) { kann(true); return [...out, hinweis]; }

  // Wortzahl hochrechnen und Punkte vorschlagen
  const krit = kriterienVon(c.probe, c.L, c.v).find(k => s.kriterien.includes(k.id)) || null, ort = c.v.punkte.ich;
  const w = h('section', 'card stack-s'), text = h('p'), tasten = h('div', 'gp-tasten'), k2 = h('section', 'card stack-s');
  w.append(h('h2', null, 'Wie lang ist dein Text?'), h('p', 'small', 'Zähl die Wörter in 5 vollen Zeilen und dazu alle Zeilen. Die App rechnet hoch.'));
  const feld = (name, key) => zahlOhneTasten(name, sp[key], x => { sp[key] = x; sichern(c); rechne(); });
  w.append(feld('Wörter in 5 vollen Zeilen', 'woerter5'), feld('Zeilen insgesamt', 'zeilen'));
  const vorschlag = () => { const n = woerter(sp.woerter5, sp.zeilen); return n > 0 ? Math.min(krit ? krit.punkte : 8, sprachPunkte(fehlerSumme(sp.arten), n)) : null; };
  let eigen = !!(krit && ort[krit.id] && ort[krit.id].p != null && ort[krit.id].p !== vorschlag());
  const setz = p => { if (!krit) return; if (p == null) delete ort[krit.id]; else ort[krit.id] = { p }; sichern(c); };
  const kn = krit ? krit.stufen.map(([p]) => { const b = knopf(String(p), 'gp-taste', () => { eigen = p !== vorschlag(); setz(p); zeig(); }); b.setAttribute('aria-label', punkte(p)); return b; }) : [];
  tasten.append(...kn);
  const zeig = () => {
    const n = woerter(sp.woerter5, sp.zeilen), f = fehlerSumme(sp.arten), p = krit && ort[krit.id] ? ort[krit.id].p : null;
    text.textContent = n > 0 ? `Etwa ${n} Wörter und ${f} Fehler, also ${(f / n * 100).toFixed(1).replace('.', ',')} Fehler auf 100 Wörter. Vorschlag: ${punkte(vorschlag())}.` : 'Trag erst die Wörter und Zeilen ein. Hast du keinen Text geschrieben, wähle 0 Punkte.';
    kn.forEach((b, i) => b.setAttribute('aria-pressed', String(krit.stufen[i][0] === p)));
    kann(!krit || p != null, 'Die Punkte fehlen noch.');
  };
  rechne = () => { if (!eigen) setz(vorschlag()); zeig(); };
  if (!eigen && krit && vorschlag() != null && !ort[krit.id]) setz(vorschlag());
  k2.append(h('h2', null, 'Deine Punkte für Sprachrichtigkeit'), text, tasten, hinweis);
  zeig();
  return [...out, w, k2];
}
function zahlOhneTasten(name, wert, aendern) {
  const l = h('label', 'gp-absatz'), f = textfeld(wert ? String(wert) : '', name, x => { const n = parseInt(x, 10); aendern(n > 0 ? Math.min(2000, n) : 0); }, { einzeilig: true, max: 4, zahl: true });
  f.inputMode = 'numeric';
  l.append(h('span', null, name), f);
  return l;
}

// ---------- Musterlösung ----------
function musterSchritt(c, s, kann) {
  const m = textZur(c.L.muster, c.v, c.probe), k = h('section', 'card stack-s');
  k.append(h('h2', null, 'Eine sehr gute Lösung'), mitZeilen(m ? m.text : '', c.probe, 'gp-lang'));
  kann(true);
  return [h('p', null, 'Such dir eine Sache heraus, die du beim nächsten Mal auch so machst.'), k];
}

// ---------- Zweite Person ----------
export function zweitePerson(c) {
  const { v, probe, L } = c, ks = kriterienVon(probe, L, v), offen = wer => ks.filter(k => wertVon(k, v, wer).p == null);
  let verdeckt = false; // Solange die zweite Person bewertet, führt Zurück nur zur Rückgabe
  const seite = vollbild('Zweite Person', { beimSchliessen: () => { notiz(c); if (v.stand === 'fertig') sichern(c); c.neu(); }, frage: () => { if (!verdeckt) return true; zurueckgeben(); return false; } });
  function uebergabe() {
    const angefangen = Object.keys(v.punkte.zweite).length;
    seite.zeig([h('h2', null, 'Gib das Handy jetzt weiter'), h('p', null, 'Eine Lehrkraft, deine Eltern oder ein Freund bewertet deine Arbeit mit denselben Kriterien. Deine eigenen Punkte sind dabei nicht zu sehen.'), h('p', null, 'Leg deine beschriebenen Blätter dazu.'),
      angefangen && !offen('zweite').length ? h('p', 'strong', 'Die zweite Person ist schon fertig.') : angefangen ? h('p', 'strong', `${offen('zweite').length} von ${ks.length} Kriterien fehlen noch.`) : null],
    [angefangen && !offen('zweite').length ? knopf('Unterschiede ansehen', 'btn primary wide', unterschiede) : knopf('Ich bin die zweite Person', 'btn primary wide', () => bewerten(false)), knopf(angefangen && !offen('zweite').length ? 'Bewertung ändern' : 'Punkte vom Papierbogen eintragen', 'btn wide', () => bewerten(!(angefangen && !offen('zweite').length)))], 'Zweite Person');
  }
  function bewerten(kompakt) {
    verdeckt = true;
    const stand = h('p', 'muted small gp-fehlt-text'), fertig = knopf('Bewertung fertig', 'btn primary wide', zurueckgeben);
    const nach = () => { const n = offen('zweite').length; stand.textContent = n ? `${ks.length - n} von ${ks.length} bewertet` : ''; stand.hidden = !n; fertig.disabled = n > 0; };
    const out = [h('p', null, kompakt ? 'Trag die Punkte vom Korrekturbogen ein.' : 'Bitte nur ganze Punkte geben und nur nach diesen Kriterien. Andere passende Lösungen zählen genauso.')];
    if (!kompakt) out.push(...nachschlagen(c, alleAufgabenVon(c).map(a => a.id)));
    for (const a of alleAufgabenVon(c)) { const k = ks.filter(x => x.aufgabe === a.id); if (k.length) out.push(selbstAufgabe(c, a, k, 'zweite', nach, { kompakt })); }
    const gesamt = ks.filter(k => !k.aufgabe);
    if (gesamt.length) { const k = h('section', 'card stack'); k.append(h('h2', null, 'Für die ganze Arbeit'), ...gesamt.map(x => kriterium(c, x, 'zweite', nach, { kompakt }))); out.push(k); }
    seite.zeig(out, [stand, fertig], kompakt ? 'Punkte vom Papierbogen' : 'Bewertung der zweiten Person');
    nach();
  }
  function zurueckgeben() {
    verdeckt = false;
    seite.zeig([h('h2', null, 'Gib das Handy jetzt zurück'), h('p', null, offen('zweite').length ? 'Die Bewertung ist gespeichert. Ihr könnt später weitermachen.' : 'Vielen Dank. Alles ist gespeichert.')], [knopf('Ich habe es wieder', 'btn primary wide', () => (offen('zweite').length ? seite.zu() : unterschiede()))], 'Zweite Person');
  }
  function unterschiede() {
    if (offen('ich').length) { seite.zeig([h('h2', null, 'Bewerte zuerst selbst zu Ende'), h('p', null, 'Die Unterschiede siehst du, sobald deine eigene Korrektur fertig ist.')], [knopf('Zur Korrektur', 'btn primary wide', () => seite.zu())]); return; }
    const w = (k, wer) => wertVon(k, v, wer).p, anders = ks.filter(k => w(k, 'ich') !== w(k, 'zweite')), gleich = ks.length - anders.length;
    const fertig = knopf('Einigung speichern', 'btn primary wide', async () => {
      for (const k of ks) if (!v.punkte.vereinbart[k.id]) v.punkte.vereinbart[k.id] = { p: w(k, 'ich') };
      await sichern(c); seite.zu();
    });
    const nach = () => { fertig.disabled = anders.some(k => !v.punkte.vereinbart[k.id]); };
    // Eine alte Einigung gilt nur, solange sich beide Werte nicht geändert haben
    for (const k of ks) { const x = v.punkte.vereinbart[k.id]; if (x && !anders.includes(k) && x.p !== w(k, 'ich')) delete v.punkte.vereinbart[k.id]; }
    const titel = k => { const a = k.aufgabe && alleAufgabenVon(c).find(x => x.id === k.aufgabe); return a && !k.kuenstlich ? `Aufgabe ${a.nr}: ${k.titel}` : k.titel; };
    const out = [h('p', null, anders.length ? `Bei ${gleich} von ${ks.length} Kriterien seid ihr euch einig. Sprecht über die anderen und einigt euch auf einen Wert.` : 'Ihr seid euch bei allen Kriterien einig.')];
    for (const k of anders) {
      const d = h('section', 'card stack-s'), reihe = h('div', 'gp-tasten');
      const kn = k.stufen.map(([p, t]) => { const b = knopf(String(p), 'gp-taste', () => { v.punkte.vereinbart[k.id] = { p }; sichern(c); zeig(); nach(); }); b.setAttribute('aria-label', `${punkte(p)}: ${t}`); return b; }), text = h('p', 'muted small');
      const zeig = () => { const x = v.punkte.vereinbart[k.id]; kn.forEach((b, i) => b.setAttribute('aria-pressed', String(!!x && x.p === k.stufen[i][0]))); const s = x && k.stufen.find(y => y[0] === x.p); text.textContent = s ? s[1] : 'Noch nicht entschieden'; };
      reihe.append(...kn); zeig();
      d.append(h('h3', null, titel(k)), mitZeilen(k.frage, probe), h('p', 'strong', `Du: ${w(k, 'ich')} · Zweite Person: ${w(k, 'zweite')}`), reihe, text);
      out.push(d);
    }
    seite.zeig(out, [fertig], 'Unterschiede');
    nach();
  }
  uebergabe();
}
