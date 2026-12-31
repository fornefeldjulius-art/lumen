// Amtliche Angaben zu den zentralen Prüfungen, die zum Profil passen: Gruppe „Deine Prüfung“, der Satz, wo es keine gibt, und der Ablauf
// für den Spickzettel. Alles steht mit Quelle in content/laender/*.json. Was ein Land nicht veröffentlicht hat, fehlt dort, und das steht hier.
import { dayKey } from './store.js';
import { content } from './content.js';
import { h, row, fold } from './ui.js';
import { navigate } from './nav.js';
import { profile, editStep } from './profile.js';
import { eigenePruefungen, zielPruefung, keinePruefung, fragtZiel, satzAnfang } from './schule.js';
import { fachIn, fachDaten, faecher, termine, frueh } from './pruefung.js';

const satz = (klasse, text) => h('p', klasse, text);
const liste = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1] : l.join(''));
export const datum = (key, jahr = false) => new Date(key + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', ...(jahr ? { year: 'numeric' } : {}) });
const tag = key => new Date(key + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const kurzTag = key => key.split('-').reverse().join('.');
// „13. April bis 5. Mai“, im selben Monat „10. bis 14. Mai“
export const spanne = ({ von, bis }) => (bis === von ? tag(von) : `${von.slice(0, 7) === bis.slice(0, 7) ? Number(von.slice(8)) + '.' : tag(von)} bis ${tag(bis)}`);

// Quelle als Link, mit Stand des Dokuments und dem Tag, an dem sie zuletzt geprüft wurde
export function quellenZeile(q, vorne = 'Quelle: ') {
  const p = h('p', 'muted small quelle', vorne), a = h('a', null, q.titel);
  a.href = q.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  p.append(a, `, ${/^Seite ohne/.test(q.stand) ? '' : 'Stand: '}${q.stand}, geprüft am ${kurzTag(q.geprueft)}`);
  return p;
}

// ---------- Ein Fach ----------
// „Erlaubt: Taschenrechner“, „Kein Wörterbuch“ oder „Hilfsmittel: nicht veröffentlicht“, „… stehen hier noch nicht“, „… sagt dir deine Schule“
export const erlaubt = hilfen => (hilfen === 'keine' ? 'Keine Hilfsmittel' : /^(kein|nichts)/i.test(hilfen) ? satzAnfang(hilfen) : (/^(nicht veröffentlicht|stehen|sagt)/.test(hilfen) ? 'Hilfsmittel: ' : 'Erlaubt: ') + hilfen);
const ueberall = hilfen => erlaubt(hilfen).replace(/^Erlaubt/, 'In allen Teilen erlaubt').replace(/^(Kein|Nichts)/, x => 'In allen Teilen: ' + x.toLowerCase());
function teilZeile(t, einziger, gleich) {
  const zeit = einziger ? '' : t.min ? `${t.ca ? 'etwa ' : ''}${t.min} Minuten` : t.max ? `höchstens ${t.max} Minuten` : '';
  const a = h('p', 'small'), dazu = [gleich ? '' : erlaubt(t.hilfen), t.pause ? `Danach ${t.pause} Minuten Pause.` : ''].filter(Boolean).join('. ');
  a.append(h('b', null, t.name), zeit ? ' · ' + zeit : '');
  return dazu ? [a, h('p', 'muted small', dazu)] : [a];
}
const summe = d => d.gesamt || (d.teile || []).reduce((n, t) => n + (t.min || 0), 0);
// Teile, Minuten und Hilfsmittel eines Fachs. niveau leer: beide Niveaus mit den Namen des Landes
export function teilZeilen(x, f, niveau = '') {
  const d = x.faecher[f], out = [];
  const block = n => {
    const l = n.teile || [], gleich = l.length > 1 && l.every(t => t.hilfen === l[0].hilfen); // überall dieselben Hilfsmittel: nur einmal nennen
    if (n.satz) out.push(satz('small', n.satz));
    for (const t of l) out.push(...teilZeile(t, l.length === 1, gleich));
    if (gleich) out.push(satz('muted small', ueberall(l[0].hilfen)));
    if (n.hinweis) out.push(satz('muted small', n.hinweis));
  };
  if (!d) return out;
  if (d.niveaus && !niveau) {
    const je = new Map(), was = n => JSON.stringify([n.gesamt, n.satz, n.hinweis, (n.teile || []).map(t => ({ ...t, fehlt: '' }))]); // zweimal dasselbe: nur einmal zeigen
    for (const n of Object.keys(x.niveaus).filter(n => d.niveaus[n])) je.set(was(d.niveaus[n]), [...(je.get(was(d.niveaus[n])) || []), n]);
    for (const ns of je.values()) {
      const n = d.niveaus[ns[0]], m = summe(n);
      out.push(satz('eyebrow', satzAnfang(liste(ns.map(n => x.niveaus[n]))) + (m ? ` · ${m} Minuten` : ''))); block(n);
    }
  } else block({ ...fachDaten(x, f, niveau), hinweis: '' });
  const hinweis = niveau ? fachDaten(x, f, niveau).hinweis : d.hinweis;
  if (hinweis) out.push(satz('muted small', hinweis));
  return out;
}
// Quellen eines Fachs als Zeilen. Teile und Zeiten stehen manchmal in verschiedenen Dokumenten.
const quellenZeilen = (quellen, k, vorne) => [...new Set(k.flat().filter(Boolean))].map(k => quellenZeile(quellen[k], vorne));
export const fachQuellen = (quellen, d, vorne) => quellenZeilen(quellen, [d.quelle], vorne);
// Für welches Jahr die Angaben gelten, wenn es nicht das eigene ist
export const jahrSatz = (d, jahr) => (!d.gilt || d.gilt.includes(jahr) ? '' : `Das sind die Angaben für ${Math.max(...d.gilt)}. Für ${jahr} gibt es noch keine.`);
function fachInfo(l, x, f, jahr) {
  const d = x.faecher[f], det = h('details', 'exam-info'), b = h('div', 'stack-s'), min = d.niveaus ? 0 : summe(d);
  b.append(...teilZeilen(x, f));
  const lekt = (d.lektuere || {})[jahr], alt = jahrSatz(d, jahr);
  if (lekt) b.append(satz('small', 'Pflichtlektüre: ' + lekt));
  if (alt) b.append(satz('small', alt));
  b.append(...fachQuellen(l.quellen, d));
  det.append(h('summary', null, fachIn(x, f) + (min ? ` · ${min} Minuten` : '')), b);
  return det;
}

// ---------- Eine Prüfung ----------
const kommt = key => !!key && key >= dayKey();
function terminListe(x, jahr) {
  const l = h('div', 'list');
  for (const t of termine(x, jahr).filter(t => t.datum && (kommt(t.datum) || kommt(t.nach))).sort((a, b) => a.datum.localeCompare(b.datum))) {
    const it = h('div', 'list-item'), links = h('span', 'row-text');
    const dazu = [t.einzeln && !x.wahl && 'zur Wahl', t.nach && 'Nachtermin: ' + datum(t.nach)].filter(Boolean).join(' · ');
    links.append(h('span', 'row-title', t.titel), ...(dazu ? [h('span', 'row-sub', dazu)] : []));
    it.append(links, h('span', 'pct', datum(t.datum)));
    l.append(it);
  }
  return l;
}
export const zeitraeume = j => (j && j.dazu ? j.dazu : []).filter(d => kommt(d.bis)).map(d => `${d.name}: ${spanne(d)}`);
// Fächer, zu denen das Land nur den Zeitraum nennt: ein Satz je Zeitraum
function offeneTage(x, jahr) {
  const alle = termine(x, jahr).filter(t => !t.datum), je = new Map();
  for (const t of alle.filter(t => kommt(t.bis))) je.set(spanne(t), [...(je.get(spanne(t)) || []), t]);
  return [...je].map(([s, ts]) => satz('small', `${ts.length === alle.length ? 'Schriftliche Prüfungen' : liste(ts.map(t => t.titel))}: ${s}. Das Land nennt nur diesen Zeitraum. Den Tag für dein Fach sagt dir deine Schule.`));
}
// Beginn: eine Uhrzeit für alle Fächer oder je Fach eine, „*“ steht für die übrigen: { de: '8:00', '*': '8:30' }
export function beginn(x, uhr) {
  if (!uhr) return 'Um wie viel Uhr es losgeht, steht nicht in den amtlichen Terminen. Das sagt dir deine Schule.';
  if (typeof uhr === 'string') return `Beginn: ${uhr} Uhr.`;
  const je = {};
  for (const [f, z] of Object.entries(uhr)) if (f !== '*') (je[z] = je[z] || []).push(fachIn(x, f));
  const einzeln = Object.entries(je).map(([z, fs]) => `${liste(fs)} ${z} Uhr`).join(', ');
  return uhr['*'] ? `Beginn: ${uhr['*']} Uhr, ${einzeln}.` : `Beginn: ${einzeln}. Die anderen Uhrzeiten sagt dir deine Schule.`;
}
const beginnFuer = (uhr, f) => (typeof uhr === 'string' ? uhr : uhr[f] || uhr['*'] || '');
// Sätze zu Terminen, Beginn und Zeiträumen, dazu die Liste. dran: Die Prüfung ist in diesem Schuljahr.
function terminTeil(l, { x, jahr }, dran) {
  const j = x.jahre[jahr], out = [];
  if (!j) return [satz('small', dran ? `Die Termine für ${jahr} stehen hier noch nicht. Frag in deiner Schule nach und trag sie selbst ein.` : `Die Termine für ${jahr} ${Object.keys(x.jahre).length ? 'sind noch nicht veröffentlicht' : 'stehen hier noch nicht'}.`)];
  const list = terminListe(x, jahr), offen = offeneTage(x, jahr);
  if (list.children.length) out.push(list);
  if (offen.length) out.push(...offen);
  else if (!list.children.length) out.push(satz('small', j.termine.length ? `Die Termine für ${jahr} sind vorbei.` : `Die Tage der einzelnen Fächer sind für ${jahr} noch nicht veröffentlicht.`));
  out.push(...zeitraeume(j).map(t => satz('small', t + '.')));
  out.push(satz('small', beginn(x, j.uhr)));
  if (x.wahl && j.termine.some(t => t.datum)) out.push(satz('muted small', 'Weitere Fächer stehen im amtlichen Terminplan.'));
  out.push(...quellenZeilen(l.quellen, [j.quelle], 'Termine: '));
  return out;
}
function pruefFold(e, p) {
  const { x, jahr, klasse } = e, l = content.modules.find(m => m.pruefung && m.pruefung.id === x.id).pruefung;
  const mit = faecher(x, jahr).filter(f => x.faecher[f]), nurMuendlich = Object.keys(x.faecher).filter(f => x.faecher[f].satz), ohne = faecher(x, jahr).filter(f => !x.faecher[f]);
  const body = [x.hinweis && satz('small', x.hinweis), ...nurMuendlich.map(f => satz('small', x.faecher[f].satz))];
  body.push(...quellenZeilen(l.quellen, [x.quelle, ...nurMuendlich.map(f => x.faecher[f].quelle)]), ...terminTeil(l, e, klasse === p.grade));
  if (mit.length) body.push(satz('eyebrow', 'Teile, Zeiten und Hilfsmittel'), ...mit.map(f => fachInfo(l, x, f, jahr)));
  if (ohne.length) body.push(satz('muted small', mit.length ? `Nur die Termine gibt es hier für: ${liste(ohne.map(f => fachIn(x, f)))}.` : 'Prüfungsteile, Zeiten und Hilfsmittel stehen hier noch nicht. Die sagt dir deine Schule.'));
  if (klasse > p.grade) body.push(satz('small', `Du schreibst sie in Klasse ${klasse}. Dann gibt es hier auch einen Fahrplan${mit.length ? ' und eine Übungsprobe' : ''}.`));
  return fold(`${x.amtlich || x.lang || x.name} ${jahr}`, body, mit.length ? 'Termine, Teile, Zeiten und Hilfsmittel' : 'Termine');
}
// Gruppe auf der Seite „Prüfungen“. Mit Ziel steht hier genau diese Prüfung, ohne Ziel jede, die in Frage kommt.
export function pruefGroup(p = profile()) {
  const ziel = zielPruefung(p), l = (ziel ? [ziel] : eigenePruefungen(p)).filter(e => e.x.id);
  if (!l.length) return null;
  const g = h('section', 'group'), body = l.map(e => pruefFold(e, p));
  g.append(h('h2', 'group-title', l.length > 1 ? 'Mögliche Prüfungen' : 'Deine Prüfung'), ...body);
  // Selbst eingetragene Schwerpunktthemen, das Ziel und der Hinweis, wer am Ende recht hat
  const r = [row({ title: p.focus.length ? 'Schwerpunktthemen bearbeiten' : 'Schwerpunktthemen eintragen', sub: p.focus.join(', '), onClick: () => navigate('/angaben') })];
  if (fragtZiel(p) || ziel?.kann) r.unshift(row({ title: ziel ? 'Anderes Ziel wählen' : 'Ziel wählen', sub: ziel ? (ziel.kann ? 'Oder „Gerade keins“, wenn du sie doch nicht schreibst' : 'An deiner Schule gibt es mehrere Abschlüsse') : 'Danach richten sich Termine, Fahrplan und Prüfungstrainer', onClick: () => editStep('exams', '/pruefen') }));
  const w = h('div', 'rows'); w.append(...r);
  body[0].querySelector('.fold-body').append(w, satz('muted small', content.laenderHinweis));
  return g;
}
// Karte, wenn es für dieses Profil keine zentrale Prüfung gibt
export function keineCard(p = profile()) {
  const k = keinePruefung(p);
  if (!k) return null;
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, 'Keine zentrale Prüfung'), h('p', null, k.satz), ...k.quellen.map(q => quellenZeile(q)));
  if (k.doch) { const b = h('button', 'btn wide', 'Ich schreibe sie trotzdem'); b.onclick = () => editStep('exams', '/pruefen'); c.append(b); }
  return c;
}

// ---------- Spickzettel ----------
// Beginn, Teile und Hilfsmittel zu einem eingetragenen Termin. m: Modul mit dem Jahrgang (fuerJahr), niveau leer: noch nicht gewählt
export function ablauf(m, f, niveau) {
  const { x } = m.pruefung, d = x.faecher[f], out = [], uhr = beginnFuer(m.termine.uhr, f);
  if (uhr) out.push(h('p', null, `Beginn: ${uhr} Uhr. Sei rechtzeitig da.`));
  if (d) { out.push(...teilZeilen(x, f, niveau)); const alt = jahrSatz(d, m.jahr); if (alt) out.push(satz('small', alt)); }
  return out;
}
