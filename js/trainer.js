// Seite „Prüfungen“ und der Prüfungstrainer: ein Modul je zentraler Prüfung (aus content/laender gebaut, pruefung.js), dazu die Module aus
// data/modules/*.json. Neue Prüfungen und Module brauchen keinen neuen Code.
import { store } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, fold, empty, closeSheet, toast, openSheet } from './ui.js';
import { navigate, currentPath } from './nav.js';
import { topicStats, refreshSet, buildCheck, probeItems } from './learn.js';
import { runSession } from './session.js';
import { openWriting, writingStatus, artName } from './write.js';
import { profile, ohneLand, editStep } from './profile.js';
import { inSchule, stoffKlasse, mitGeneralprobe, modulPasst, pruefungen } from './schule.js';
import { fachIn, niveauVon, niveauWahl, ohneProbe, stoff } from './pruefung.js';
import { modulZu, stoffVon, zielModul, terminStand, meinePruefung, zurWahl } from './plan.js';
import { examList, daysLeft, askCard } from './exams.js';
import { workDue, workCard } from './focus.js';
import { datesCard, planRow } from './fahrplan.js';
import { probeRows, runningRow, niveauCard } from './probe.js';
import { pruefGroup, keineCard, quellenZeile } from './pruefinfo.js';
import { probenBereich } from './gp-start.js';
import { spickReady } from './spick.js';

const modById = id => content.modules.find(m => m.id === id);
// Module im eigenen Prüfungstrainer. Was nicht mehr zu Klasse, Schulform oder Bundesland passt, ruht, bis es wieder passt.
export function myModules(p = profile()) { return content.modules.filter(m => p.modules.includes(m.id) && modulPasst(m, p)); }

// ohne: Aufgaben, die in der Prüfung nicht drankommen (Set)
export function practiceTopic(topicId, n, ohne = null) {
  const list = refreshSet(topicId, n, ohne);
  if (!list.length) { toast('Für dieses Thema gibt es noch keine Aufgaben.'); return; }
  const back = currentPath() || '/pruefen';
  closeSheet(() => runSession({ items: list, pause: { label: content.byTopic[topicId].name }, onEnd: () => navigate(back, { replace: true }) }));
}

// ---------- Seite „Prüfungen“ ----------
// Haupt-Knopf: der nächste Sprint oder Abschluss-Test von heute, sonst die amtlichen Termine, sonst „Prüfung eintragen“.
export function renderTrainer(view) {
  const box = h('div', 'stack fade-in');
  box.append(pageHead('Prüfungen'));
  const again = () => navigate('/pruefen', { replace: true });
  const add = () => navigate('/pruefung/neu');
  const main = store.state.exams.filter(e => e.date && daysLeft(e) >= 0).sort((a, b) => a.date.localeCompare(b.date)).find(workDue) || null;
  const addBtn = primary => { const b = h('button', 'btn wide' + (primary ? ' primary' : ''), 'Prüfung eintragen'); b.onclick = add; return b; };
  const dates = datesCard('/pruefen', { primary: !main }), plan = planRow(), weitere = dates && dates.matches('details') ? dates : null; // Abitur: Stehen schon Fächer im Kalender, kommt „Weitere Fächer“ erst unter ihnen
  // Am Tag selbst steht die heutige Prüfung mit ihrem Spickzettel ganz oben, erst danach die nächste
  const heute = store.state.exams.filter(e => daysLeft(e) === 0), spick = e => navigate('/spickzettel/' + e.id);
  if (heute.length) box.append(group('Heute', heute.flatMap(e => [
    row({ title: e.name, sub: 'Viel Erfolg!', onClick: () => navigate('/pruefung/' + e.id) }),
    spickReady(e) && row({ title: 'Spickzettel', sub: 'Das Wichtigste auf einer Seite', label: 'Spickzettel ' + e.name, onClick: () => spick(e) }),
  ])));
  if (main) box.append(workCard(main, again));
  // Am Abend davor, nach dem Abschluss-Test: Spickzettel
  const soon = store.state.exams.filter(e => spickReady(e) && daysLeft(e) === 1 && !workDue(e));
  if (soon.length) box.append(group('', soon.map(e => row({ title: 'Spickzettel ' + e.name, sub: 'Morgen ist es so weit. Das Wichtigste auf einer Seite', onClick: () => spick(e) }))));
  box.append(...[runningRow(), askCard('/pruefen'), landCard(), keineCard(), weitere ? null : dates, plan, probenBereich(), uebungsproben()].filter(Boolean));
  if (!store.state.exams.length) box.append(empty('Noch keine Prüfungen.', 'Prüfung eintragen', add, !dates));
  else if (main) box.append(...examList([main, ...heute]), addBtn(false));
  else box.append(addBtn(!dates || !!weitere), ...examList(heute));
  if (weitere) box.append(weitere);

  const p = profile(), mine = myModules(p), other = content.modules.filter(m => !mine.includes(m) && modulPasst(m, p)), info = pruefGroup(p);
  if (info) box.append(info);
  if (mine.length) box.append(group('Prüfungstrainer', mine.map(moduleRow)));
  if (mine.length || other.length) box.append(moduleFold(mine, other));
  else box.append(h('p', 'muted small', p.stage === 'grundschule' || (inSchule(p) && stoffKlasse(p) < 9) ? 'Einen Prüfungstrainer für den Abschluss gibt es ab Klasse 9.' : 'Für deinen Bildungsgang gibt es noch keinen Prüfungstrainer.'));
  view.append(box);
}
// Übungsproben zu den Prüfungen, die in diesem Schuljahr noch kommen. Wo man die Fächer wählt (Abitur), nur zu den eingetragenen.
function uebungsproben() {
  const m = zielModul();
  if (!m || m.pruefung.x.generalprobe || m.klasse !== profile().grade) return null;
  const rows = probeRows(m, terminStand(m).filter(y => y.e || !zurWahl(m, y.t)).map(y => y.t.fach));
  return rows.length ? group(rows.length > 1 ? 'Übungsproben' : 'Übungsprobe', rows) : null;
}

// Ohne Bundesland weiß Lumen ab Klasse 9 nicht, welche Prüfung kommt
function landCard() {
  const p = profile();
  if (!ohneLand(p) || p.grade < 9) return null;
  const c = h('div', 'card stack-s'), b = h('button', 'btn wide', 'Bundesland wählen');
  b.onclick = () => editStep('land', '/pruefen');
  c.append(h('h2', null, 'In welchem Bundesland gehst du zur Schule?'), h('p', 'muted small', 'Davon hängt ab, welche Abschlussprüfungen es bei dir gibt.'), b);
  return c;
}

const moduleRow = m => row({ title: m.name, sub: m.long || '', onClick: () => navigate('/modul/' + m.id) });

// Alle Module, die zum Profil passen: antippen öffnet sie, der Knopf legt sie in „Prüfungstrainer“ oder nimmt sie heraus
let modulesOpen = false;
function moduleFold(mine, other) {
  const list = h('div', 'list');
  for (const m of [...mine, ...other]) {
    const active = mine.includes(m);
    const it = h('div', 'list-item modul');
    const open = h('button', 'pick row-text');
    open.append(h('span', 'row-title', m.name), h('span', 'row-sub', m.long || ''));
    open.onclick = () => navigate('/modul/' + m.id);
    const tog = h('button', 'btn small-btn', active ? 'Entfernen' : 'Hinzufügen');
    tog.setAttribute('aria-label', `${m.name} ${active ? 'entfernen' : 'hinzufügen'}`);
    tog.onclick = () => {
      const p = profile(), y = window.scrollY;
      p.modules = active ? p.modules.filter(x => x !== m.id) : [...p.modules, m.id];
      store.save();
      navigate('/pruefen', { replace: true });
      window.scrollTo(0, y); // Stelle und offene Liste behalten
    };
    const w = h('div', 'row tight'); w.append(tog);
    it.append(open, w);
    list.append(it);
  }
  const f = fold(mine.length ? 'Prüfungstrainer anpassen' : 'Prüfungstrainer hinzufügen', list, other.length ? `${other.length} zum Hinzufügen` : 'Alles Passende ist schon dabei');
  f.open = modulesOpen;
  f.addEventListener('toggle', () => { if (f.isConnected) modulesOpen = f.open; });
  return f;
}

// ---------- Modul-Seite ----------
// fach: Bei gebauten Modulen steht immer nur ein Fach auf der Seite
export function renderModule(view, id, fach = '') {
  const p = profile(), roh = modById(id), e = roh && roh.pruefung && pruefungen(p).find(e => e.x.id === roh.id), m = e ? modulZu(e) : roh;
  const box = h('div', 'stack fade-in');
  const back = ['/pruefen', 'Prüfungen'];
  const nein = !m ? 'Dieses Modul gibt es nicht.' : modulPasst(m, p) ? '' : 'Dieses Modul passt nicht zu deinen Angaben.';
  if (nein) { box.append(pageHead(m ? m.name : 'Prüfungstrainer', { back }), empty(nein, 'Zu den Prüfungen', () => navigate('/pruefen'))); view.append(box); return; }
  box.append(pageHead(m.name, { back, sub: m.long }));
  if (m.pruefung) box.append(...[datesCard('/modul/' + m.id, { hidden: true, id: m.id }), planRow(m.id)].filter(Boolean));
  if (m.pruefung && !m.pruefung.x.modul) { pruefungsModul(box, m, fach); view.append(box); return; }
  if (m.probe && mitGeneralprobe(p)) box.append(group('Generalprobe', probeRows(m)));
  // Haupt-Knopf ist nur der erste Übungs-Knopf der Seite
  let used = false;
  const btnClass = ok => { const c = 'btn wide' + (ok && !used ? ' primary' : ''); if (ok) used = true; return c; };
  if (Array.isArray(m.modi) && m.modi.length) box.append(modeCard(m, btnClass));
  const special = m.sections.map(s => s.special && content.byTopic[s.special.topic] && s.special).filter(Boolean);
  if (special.length) {
    const c = h('div', 'card stack-s');
    for (const sp of special) { const b = h('button', btnClass(true), sp.label || 'Starten'); b.onclick = () => practiceTopic(sp.topic, sp.n || 10); c.append(b); }
    box.append(c);
  }
  const g = h('section', 'group');
  g.append(h('h2', 'group-title', 'Bereiche'), ...m.sections.map(s => section(s, s.fach === 'de' ? m.wahlhilfe : null)).filter(Boolean));
  if (m.sections.length === 1) g.querySelector('.fold').open = true;
  box.append(g);
  fruehereTexte(box, m, m.sections.flatMap(s => s.topics || []).map(t => (content.byTopic[t] || {}).subject), '/modul/' + m.id);
  view.append(box);
}
// Texte zu Aufgaben, die in keinem meiner Module mehr stehen (andere Klasse, anderes Land), bleiben lesbar
function fruehereTexte(box, m, faecher, hier) {
  const da = new Set(content.modules.filter(x => modulPasst(x, profile())).flatMap(x => x.sections.flatMap(s => s.writing || [])));
  const alt = content.writing.filter(w => faecher.includes(w.subject) && !da.has(w.id) && writingStatus(w.id) !== 'neu');
  if (alt.length) box.append(group('Deine früheren Texte', alt.map(w => row({ title: w.title, sub: `${artName(w)} · ${writingStatus(w.id)}`, onClick: () => openWriting(w, () => navigate(hier, { replace: true })) }))));
}

// Prüfungsteile getrennt üben (z. B. Teil A ohne, Teil B mit Hilfsmitteln): Aufgaben aus allen Bereichen des Moduls
function modeCard(m, btnClass) {
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, m.modiTitel || 'Wie in der Prüfung'));
  for (const mo of m.modi) {
    const pool = modePool(m, mo);
    const some = !!pool.flat().length;
    const b = h('button', btnClass(some), mo.label || 'Üben');
    b.disabled = !some;
    b.onclick = () => startMode(pool, mo.n || 8, mo.einstieg ? res => showGaps(m, pool, res) : null);
    c.append(b);
    if (mo.note) c.append(h('p', 'muted small', mo.note));
  }
  return c;
}

const MODE_SKIP = new Set(['write', 'short', 'digits', 'pattern', 'sequence', 'pairs', 'chain', 'memo']);
function modePool(m, mo) {
  return m.sections.map(s => (s.topics || []).flatMap(tid => (content.taskList[tid] || [])
    .filter(t => t.aid && (!mo.hilfsmittel || t.aid === mo.hilfsmittel) && !MODE_SKIP.has(t.type))));
}

// Einstiegstest: Ergebnis je Bereich, Lücken mit „Üben“-Knopf
function showGaps(m, pool, results) {
  const sheet = h('div', 'stack');
  sheet.append(h('h2', null, 'Dein Ergebnis'), h('p', 'muted small', 'Wo du unter 100 % liegst, lohnt sich Üben. Die Bereiche mit Lücken stehen oben.'));
  const rows = m.sections.map((s, i) => {
    const ids = new Set(pool[i].map(t => t.id));
    const rs = results.filter(r => ids.has(r.id));
    return { s, n: rs.length, ok: rs.filter(r => r.ok).length };
  }).filter(r => r.n).sort((a, b) => a.ok / a.n - b.ok / b.n);
  const list = h('div', 'list');
  for (const r of rows) {
    const it = h('div', 'list-item');
    const left = h('div', 'row-text');
    left.append(h('span', null, r.s.title), h('span', 'pct', `${r.ok} von ${r.n} richtig${r.ok < r.n ? ' · Lücke' : ' · sicher'}`));
    it.append(left);
    if (r.ok < r.n) {
      // schwächstes Thema des Bereichs üben
      const tid = (r.s.topics || []).filter(t => content.byTopic[t]).sort((a, b) => topicStats(a).brightness - topicStats(b).brightness)[0];
      const b = h('button', 'btn small-btn', 'Üben');
      b.onclick = () => practiceTopic(tid, 8);
      it.append(b);
    }
    list.append(it);
  }
  sheet.append(list);
  openSheet(sheet);
}

function startMode(pool, n, onDone) {
  const seen = store.state.tasks || {};
  // pro Bereich mischen, noch nicht gemeisterte Aufgaben zuerst, dann reihum aus allen Bereichen ziehen
  const lists = pool.filter(l => l.length).map(l => l.map(t => [t, (seen[t.id] && seen[t.id].c >= 3 ? 1 : 0) + Math.random()]).sort((a, b) => a[1] - b[1]).map(x => x[0]));
  const out = [];
  for (let i = 0; out.length < n && lists.some(l => l.length); i++) {
    const l = lists[i % lists.length];
    if (l.length) out.push({ id: l.shift().id, kind: 'refresh' });
  }
  uebe(out, onDone);
}
// Übungen „Wie in der Prüfung“ und Einstiegstest: ohne Merkregel
function uebe(items, onDone = null) {
  if (!items.length) { toast('Für diesen Teil gibt es noch keine Aufgaben.'); return; }
  const back = currentPath() || '/pruefen';
  runSession({ items, regeln: false, onEnd: ({ results, aborted } = {}) => { navigate(back, { replace: true }); if (onDone && !aborted && results && results.length) setTimeout(() => onDone(results), 350); } });
}

// ---------- Modul einer zentralen Prüfung ----------
// Oben wählt man das Fach (die eigenen zuerst), darunter steht alles dazu: Niveau, Üben wie in der Prüfung, Übungsprobe, Bereiche.
function pruefungsModul(box, m, gewaehlt) {
  const { x } = m.pruefung, alle = [...new Set(m.sections.map(s => s.fach))], eigene = profile().subjects;
  if (!alle.length) { box.append(empty('Zu dieser Prüfung hat Lumen noch keine Themen.', 'Zu den Prüfungen', () => navigate('/pruefen'))); return; }
  // Zuerst die Fächer der nächsten eingetragenen Termine, dann die gewählten, dann der Rest
  const e = meinePruefung(), da = e && e.x.id === m.id && zielModul() ? terminStand(zielModul()).filter(y => y.e).map(y => y.t.fach) : [];
  const faecher = [...new Set([...da, ...eigene, ...alle])].filter(f => alle.includes(f)), f = faecher.includes(gewaehlt) ? gewaehlt : faecher[0];
  const hier = '/modul/' + m.id + '/' + f, neu = () => navigate(hier, { replace: true });
  if (faecher.length > 1) {
    const c = h('div', 'choices fach-wahl');
    for (const k of faecher) {
      const b = h('button', 'choice small-choice' + (k === f ? ' sel' : ''), fachIn(x, k));
      b.setAttribute('aria-pressed', String(k === f));
      b.onclick = () => { const y = window.scrollY; navigate('/modul/' + m.id + '/' + k, { replace: true }); window.scrollTo(0, y); };
      c.append(b);
    }
    box.append(c);
  }
  const wahl = niveauWahl(x, f), n = niveauVon(x, f, profile()), a = stoffVon(m, f);
  if (wahl.length > 1) box.append(niveauCard(m, [f], neu));

  const c = h('div', 'card stack-s');
  c.append(h('h2', null, 'Wie in der Prüfung'));
  m.modi.filter(mo => mo.fach === f).forEach((mo, i) => { const b = h('button', 'btn wide' + (i ? '' : ' primary'), mo.label); b.onclick = () => uebe(uebung(m, mo, a)); c.append(b); });
  box.append(c);
  if (m.klasse === profile().grade) {
    const rows = probeRows(m, [f]);
    if (rows.length) box.append(group('', rows));
    else if (ohneProbe(content, m, f, n, m.jahr)) box.append(h('p', 'muted small', 'Eine Übungsprobe gibt es hier noch nicht: Dafür fehlen in Lumen passende Aufgaben.'));
  }
  const g = h('section', 'group');
  g.append(h('h2', 'group-title', 'Bereiche'), ...m.sections.filter(s => s.fach === f).map(s => section({ ...s, topics: s.topics.filter(t => a.topics.includes(t)) }, null, a.ohne)).filter(Boolean));
  box.append(g);
  const weg = stoff(content, x, f, n, m.jahr);
  if (weg.namen.length) {
    const quellen = [...weg.quellen, ...[].concat(weg.quelle).map(k => m.pruefung.quellen[k])].filter(Boolean);
    box.append(fold('Kommt hier nicht dran', [h('p', 'small', weg.namen.join(' · ')), h('p', 'muted small', 'Diese Themen fehlen nur in der Prüfungsvorbereitung. Auf der Karte und in der Tagesrunde bleiben sie.'), ...quellen.map(q => quellenZeile(q))], weg.namen.length === 1 ? 'Ein Thema' : `${weg.namen.length} Themen`));
  }
  fruehereTexte(box, m, [f], hier);
}
// Aufgaben zu einem Übungs-Knopf: ohne oder mit Hilfsmitteln wie im passenden Prüfungsteil, sonst gemischt aus allen Themen
function uebung(m, mo, a) {
  const themen = a.topics.map(id => content.byTopic[id]);
  if (!mo.hilfsmittel) return buildCheck(themen, mo.n, 'refresh', a);
  const kontext = mo.hilfsmittel === 'mit' ? (((m.arten || {})[mo.fach] || {}).kontext || []).filter(id => a.topics.includes(id)) : [], einzeln = a.topics.filter(id => !kontext.includes(id));
  return probeItems([...(kontext.length ? [{ themen: kontext, bloecke: 1, max: 6 }] : []), { themen: einzeln, hilfe: mo.hilfsmittel, aufgaben: mo.n }], a).map(id => ({ id, kind: 'refresh' }));
}

// Ein Bereich zum Aufklappen: Themen und Schreibaufgaben, antippen startet sie. Leer: null
function section(s, help = null, ohne = null) {
  const body = [];
  if (s.note) body.push(h('p', 'muted small', s.note));
  const topics = (s.topics || []).filter(tid => content.byTopic[tid]);
  const rows = topics.map(tid => {
    const t = content.byTopic[tid], st = topicStats(tid);
    return row({
      title: t.name, value: Math.round(st.brightness * 100) + ' %', label: `${t.name} üben`, onClick: () => practiceTopic(tid, 8, ohne),
      sub: st.due ? st.due + ' fällig' : '',
    });
  });
  if (rows.length) { const l = h('div', 'rows'); l.append(...rows); body.push(l); }
  const ws = (s.writing || []).map(w => content.writing.find(p => p.id === w)).filter(Boolean);
  if (ws.length) {
    const back = currentPath();
    const l = h('div', 'rows');
    l.append(...ws.map(p => row({ title: p.title, sub: `${artName(p)} · ${writingStatus(p.id)}`, onClick: () => openWriting(p, () => navigate(back, { replace: true })) })));
    body.push(h('p', 'eyebrow', 'Schreiben mit Musterlösung und Checkliste'), l);
    if (help) body.push(fold(help.titel, help.punkte.map(x => h('p', 'small', x)), 'Typ 4a, 2 oder 4b'));
  }
  return !body.length ? null : fold(s.title, body, [rows.length ? (rows.length === 1 ? 'Ein Thema' : `${rows.length} Themen`) : '', ws.length ? (ws.length === 1 ? 'eine Schreibaufgabe' : `${ws.length} Schreibaufgaben`) : ''].filter(Boolean).join(' · '));
}
