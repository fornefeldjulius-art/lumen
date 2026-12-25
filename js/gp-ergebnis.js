// Generalprobe: Ergebnis mit Übungsnote, Punkten je Bereich und genau drei nächsten Schritten.
import { h, group, fold, toast } from './ui.js';
import { ergebnis, mitZweifel, werZaehlt, wertVon, kriterienVon, pruefeAufgabe } from './gp-punkte.js';
import { naechsteSchritte } from './gp-auswertung.js';
import { speichern } from './gp-versuch.js';
import { extern, punkte, vonPunkten, knopf, mitZeilen, teileFuer, aufgabenIn, vollbild, liste } from './gp-bausteine.js';
import { kopfzeile, mehrZeilen, schritteNachher, ohneSchritte, kriteriumLose } from './gp-korrektur.js';

// Punkte je Bereich als einfache Balken. In Englisch rechnet eine Tabelle das Hören um, das steht darunter.
export function balken(bereiche, c, r) {
  const d = h('div', 'gp-balken-liste');
  for (const b of bereiche) {
    const z = h('div', 'gp-balken'), kopf = h('div', 'spread'), bar = h('div', 'bar'), i = h('i');
    const offen = b.offen && c.v.stand !== 'fertig';
    kopf.append(h('span', null, b.titel), h('span', 'gp-wert', offen ? (b.punkte ? `${b.punkte} von ${b.max}, Rest offen` : 'noch offen') : `${b.punkte} von ${b.max}`));
    i.style.width = `${Math.round(b.punkte / b.max * 100)}%`; bar.append(i); bar.setAttribute('aria-hidden', 'true');
    z.append(kopf, bar);
    if ((c.P.umrechnung || {})[b.id] && !offen) { const n = richtigeIn(c, b.id); z.append(h('p', 'muted small', `${n.da} von ${n.alle} richtig, das sind ${punkte(b.punkte)}.`)); }
    d.append(z);
  }
  if (r && r.offen.length && !aufgabenIn(teileFuer(c.v, c.probe, true), c.v).some(a => a.auswertung === 'automatisch') && !bereiche.some(b => !b.offen)) d.append(h('p', 'muted small', 'Hier bewertest du alles selbst.'));
  return d;
}
// Richtige Einheiten vor der Umrechnung
function richtigeIn(c, bereich) {
  const { v, probe, L } = c, wer = v.stand === 'fertig' ? werZaehlt(v, probe, L) : 'ich', ks = kriterienVon(probe, L, v);
  let da = 0, alle = 0;
  for (const t of teileFuer(v, probe, true)) for (const g of t.gruppen) for (const w of g.wahl || [g]) if (w.bereich === bereich) for (const a of w.aufgaben) {
    alle += a.punkte;
    da += a.auswertung === 'automatisch' ? pruefeAufgabe(a, L.loesungen[a.id], v.antworten[a.id]).punkte : ks.filter(k => k.aufgabe === a.id).reduce((s, k) => s + (wertVon(k, v, wer).p || 0), 0);
  }
  return { da, alle };
}

export function renderErgebnis(box, c) {
  const { v, probe, L, P, eintrag, hilfen } = c;
  if (v.stand !== 'fertig') ohneSchritte(c);
  const wer = werZaehlt(v, probe, L), r = ergebnis(v, probe, L, P, { wer, stand: 'fertig' }), prozent = Math.round(r.gesamt / (r.max || 1) * 100);
  box.append(kopfzeile(c, 'Dein Ergebnis'));

  const k = h('section', 'card gp-note');
  if (r.spanne) {
    k.append(h('p', 'eyebrow', 'Übungsnote'), h('p', 'gp-note-zahl', r.spanne.text), h('p', null, `${r.gesamt} von ${r.max} Punkten`));
    if (r.bisBesser) k.append(h('p', 'strong', `Bis zur Note ${r.bisBesser.note} ${r.bisBesser.punkte === 1 ? 'fehlt' : 'fehlen'} ${punkte(r.bisBesser.punkte)}.`));
  } else {
    k.append(h('p', 'eyebrow', 'Punkte'), h('p', 'gp-note-zahl', `${r.gesamt} von ${r.max}`), h('p', null, `${prozent} Prozent`), h('p', 'muted small', 'Eine Note gibt es nur für eine komplette Probe.'));
  }
  if (v.zweifel.length) {
    const z = mitZweifel(v, probe, L, P, { wer, stand: 'fertig' }), nr = aufgabenIn(teileFuer(v, probe, true), v).filter(a => v.zweifel.includes(a.id)).map(a => a.nr);
    if (nr.length) k.append(h('p', 'gp-kasten', z.gesamt === r.gesamt ? `Angezweifelt: ${liste(nr)}. Auch mit voller Punktzahl bleibt es bei ${vonPunkten(r.gesamt)}.` : `Mit voller Punktzahl für ${nr.length === 1 ? 'Aufgabe' : 'die Aufgaben'} ${liste(nr)}: ${z.spanne ? `Note ${z.spanne.text}, ` : ''}${z.gesamt} von ${z.max} Punkten.`));
  }
  box.append(k);

  const text = h('div', 'stack-s');
  if (r.spanne) {
    text.append(h('p', 'small', 'Das ist eine Schätzung, keine amtliche Note. Für die Zeugnisnote zählt auch deine Vornote.'));
    if (wer === 'vereinbart') text.append(h('p', 'muted small', 'Sie kommt aus den Punkten, auf die ihr euch geeinigt habt.'));
    else if (r.spanne.von !== r.spanne.bis) text.append(h('p', 'muted small', 'Der bessere Wert kommt aus deinen Punkten. Für den schlechteren sind 10 Prozent der selbst vergebenen Punkte abgezogen. Bewertet eine zweite Person mit, gibt es eine einzelne Note.'));
  }
  if (P.hinweisNoten) text.append(h('p', 'muted small', P.hinweisNoten + '.'));
  if (!eintrag.geprueft && eintrag.fach !== 'testlauf') text.append(h('p', 'muted small', 'Noch nicht von einem Menschen geprüft.'));
  if (eintrag.fach === 'testlauf') text.append(h('p', 'muted small', 'Der Testlauf zählt nicht für Flamme, Lernzeit und Auswertung.'));
  box.append(text);

  if (r.spanne) {
    const g = h('ul', 'gp-liste');
    for (let n = 1; n < 6; n++) { const li = h('li'); li.append(h('b', null, String(n)), h('span', null, `ab ${vonPunkten(P.notenAb[n])}`)); g.append(li); }
    box.append(fold('Notengrenzen', [g, r.spanne.von !== r.spanne.bis ? h('p', 'muted small', `Mit dem Abzug sind es ${punkte(r.spanne.mitAbzug)}.`) : null]));
  }

  const s = h('section', 'card stack-s'); s.append(h('h2', null, 'Punkte je Bereich'), balken(r.bereiche, c, r)); box.append(s);

  const drei = h('section', 'group'); drei.append(h('h2', 'group-title', 'Deine drei nächsten Schritte'));
  naechsteSchritte(v, probe, L, P, hilfen).forEach((x, i) => drei.append(schrittKarte(c, x, i)));
  box.append(drei);
  if (Object.keys(v.punkte.zweite).length) box.append(werteVergleich(c));
  box.append(group('Nachlesen', mehrZeilen(c, true)));
  const alt = schritteNachher(c); if (alt) box.append(alt);
  box.append(knopf('Noch einmal schreiben', 'btn wide', () => extern.navigate('/generalprobe/start/' + v.probe)));
}
// Meine Punkte, die der zweiten Person und die vereinbarten nebeneinander
function werteVergleich(c) {
  const { v, probe, L, P } = c, t = h('table', 'gp-tab'), kopf = h('tr'), wer = [['ich', 'Du'], ['zweite', 'Zweite Person'], ['vereinbart', 'Vereinbart']];
  kopf.append(h('th', null, 'Bereich'), ...wer.map(x => h('th', null, x[1])));
  const alle = wer.map(([w]) => ergebnis(v, probe, L, P, { wer: w, stand: 'fertig' })), k = h('thead'), b = h('tbody'); k.append(kopf);
  alle[0].bereiche.forEach((x, i) => { const z = h('tr'); z.append(h('td', null, x.titel), ...alle.map(e => h('td', null, e.bereiche[i].offen ? '–' : String(e.bereiche[i].punkte)))); b.append(z); });
  t.append(k, b);
  const rahmen = h('div', 'gp-tab-rahmen'); rahmen.append(t);
  return fold('Punkte im Vergleich', rahmen, 'Du, zweite Person und vereinbart');
}

// ---------- Drei nächste Schritte ----------
function schrittKarte(c, x, i) {
  const k = h('section', 'card stack-s'), stand = x.max ? `${x.titel}: ${x.punkte} von ${vonPunkten(x.max)}.` : `${x.titel}.`;
  k.append(h('h3', null, x.art === 'absatz' ? `${x.titel}.` : stand));
  if (x.art === 'absatz') {
    k.append(h('p', null, `${x.kriterium.titel}: ${x.punkte} von ${vonPunkten(x.max)}${x.absatz ? `, ${stelleVon(c, x)}` : ''}.`));
    k.append(knopf('Absatz neu schreiben', 'btn wide', () => absatzNeu(c, x)));
  } else if (x.art === 'karte') {
    const b = knopf('Üben, höchstens 15 Minuten', 'btn wide' + (i === 0 ? ' primary' : ''), () => ueben(c, x));
    k.append(...erklaerung(c, x), b);
  } else k.append(...erklaerung(c, x));
  return k;
}
function erklaerung(c, x) {
  const out = [];
  if (x.erklaerung) out.push(mitZeilen(x.erklaerung, c.probe));
  if (x.beispiel) { const b = h('div', 'gp-beispiele'); b.append(h('p', 'muted small', 'Beispiel'), mitZeilen(x.beispiel, c.probe)); out.push(b); }
  return out;
}
// Übung von der Karte. Gibt es zu den Themen keine Aufgaben, bleibt die Erklärung stehen.
async function ueben(c, x) {
  try {
    const [{ buildSprint }, { runSession }, { content }] = await Promise.all([import('./learn.js'), import('./session.js'), import('./content.js')]);
    const themen = x.themen.map(t => content.byTopic[t]).filter(Boolean), items = themen.length ? buildSprint(themen, 600) : [];
    if (!items.length) { toast('Dazu gibt es noch keine Aufgaben. Nimm die Erklärung und das Beispiel.'); return; }
    runSession({ items, pause: { label: x.titel }, onEnd: () => extern.neuZeichnen() });
  } catch (e) { console.warn('Lumen: Übung', e); toast('Die Übung lädt gerade nicht.'); }
}
// „Aufgabe 5.2, Absatz 1“, wenn es mehrere Texte gibt
function stelleVon(c, x) {
  const l = aufgabenIn(teileFuer(c.v, c.probe, true), c.v).filter(a => a.format === 'text'), a = l.find(y => y.id === x.kriterium.aufgabe);
  return (c.probe.fach === 'englisch' && l.length > 1 && a ? `Aufgabe ${a.nr}, ` : '') + `Absatz ${x.absatz}`;
}
// Alten und neuen Absatz mit demselben Kriterium bewerten. Die Probe selbst ändert sich dadurch nicht.
function absatzNeu(c, x) {
  const seite = vollbild('Einen Absatz neu schreiben'), k = x.kriterium, neu = { v: { punkte: { ich: {} } }, probe: c.probe };
  const kopf = h('section', 'card stack-s'), wertung = h('section', 'card stack'), vergleich = h('p', 'gp-kasten'); vergleich.hidden = true;
  kopf.append(h('h2', null, k.titel), mitZeilen(k.frage, c.probe), ...erklaerung(c, x));
  wertung.append(h('p', 'strong', `Alter Absatz: ${x.punkte} von ${vonPunkten(x.max)}`), kriteriumLose(neu, { ...k, titel: 'Dein neuer Absatz' }, () => {
    const p = neu.v.punkte.ich[k.id].p, d = p - x.punkte;
    vergleich.textContent = d > 0 ? `Vorher ${x.punkte}, jetzt ${p}. Das ist besser.` : d === 0 ? `Vorher ${x.punkte}, jetzt ${p}. Schau dir das Beispiel an und versuch es noch mal.` : `Vorher ${x.punkte}, jetzt ${p}. Vergleich beide Absätze Satz für Satz.`;
    vergleich.hidden = false; fertig.disabled = false;
  }), vergleich);
  const fertig = knopf('Fertig', 'btn primary wide', () => seite.zu()); fertig.disabled = true;
  seite.zeig([h('p', null, `${x.absatz ? `Lies ${stelleVon(c, x)} in deinem Text.` : 'Such in deinem Text die Stelle, zu der das passt.'} Schreib nur diesen Absatz mit der Hand neu. Danach bewertest du alt und neu.`), kopf, wertung], [fertig]);
}
