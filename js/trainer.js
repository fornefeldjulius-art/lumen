// Prüfungstrainer: Module aus data/modules/*.json (ZP10, Abitur …). Neue Module brauchen keinen neuen Code.
import { store } from './store.js';
import { content, loadLand } from './content.js';
import { h, pageHead, row, group, fold, empty, closeSheet, toast, openSheet } from './ui.js';
import { navigate, currentPath } from './nav.js';
import { topicStats, isUnlocked, refreshSet } from './learn.js';
import { runSession } from './session.js';
import { openWriting, writingStatus } from './write.js';
import { profile, suggestModules } from './profile.js';
import { examList, daysLeft, askCard } from './exams.js';
import { workDue, workCard } from './focus.js';
import { datesCard, planRow } from './fahrplan.js';
import { probeRows, runningRow } from './probe.js';
import { probenBereich } from './gp-start.js';
import { spickReady } from './spick.js';

const modById = id => content.modules.find(m => m.id === id);
export function myModules() {
  const p = profile();
  const ids = p.onboarded || (p.modules || []).length ? p.modules || [] : suggestModules(p);
  return ids.map(modById).filter(Boolean);
}

export function practiceTopic(topicId, n) {
  const list = refreshSet(topicId, n);
  if (!list.length) { toast('Für dieses Thema gibt es noch keine Aufgaben.'); return; }
  const back = currentPath() || '/pruefen';
  closeSheet(() => runSession({ items: list, pause: { label: content.byTopic[topicId].name }, onEnd: () => navigate(back, { replace: true }) }));
}

// ---------- Seite „Prüfungen“ ----------
// Haupt-Knopf: der nächste Sprint oder Abschluss-Test von heute, sonst die ZP10-Termine, sonst „Prüfung eintragen“.
export function renderTrainer(view) {
  const box = h('div', 'stack fade-in');
  box.append(pageHead('Prüfungen'));
  const again = () => navigate('/pruefen', { replace: true });
  const add = () => navigate('/pruefung/neu');
  const main = store.state.exams.filter(e => e.date && daysLeft(e) >= 0).sort((a, b) => a.date.localeCompare(b.date)).find(workDue) || null;
  const addBtn = primary => { const b = h('button', 'btn wide' + (primary ? ' primary' : ''), 'Prüfung eintragen'); b.onclick = add; return b; };
  const dates = datesCard('/pruefen', { primary: !main }), plan = planRow();
  if (main) box.append(workCard(main, again));
  // Am Abend davor (nach dem Abschluss-Test) und am Tag selbst: Spickzettel
  const soon = store.state.exams.filter(e => spickReady(e) && daysLeft(e) <= 1 && !workDue(e));
  if (soon.length) box.append(group('', soon.map(e => row({ title: 'Spickzettel ' + e.name, sub: `${daysLeft(e) ? 'Morgen' : 'Heute'} ist es so weit. Das Wichtigste auf einer Seite`, onClick: () => navigate('/spickzettel/' + e.id) }))));
  box.append(...[runningRow(), askCard('/pruefen'), dates, plan, probenBereich()].filter(Boolean));
  if (!store.state.exams.length) box.append(empty('Noch keine Prüfungen.', 'Prüfung eintragen', add, !dates));
  else if (main) box.append(...examList(main), addBtn(false));
  else box.append(addBtn(!dates), ...examList());

  const mine = myModules();
  if (mine.length) box.append(group('Prüfungstrainer', mine.map(moduleRow)));
  if (content.modules.length) box.append(moduleFold(mine));
  const land = landFold(); if (land) box.append(land);
  view.append(box);
}

const moduleRow = m => row({ title: m.name, sub: m.long || '', onClick: () => navigate('/modul/' + m.id) });

// Alle Module: antippen öffnet sie, der Knopf legt sie in „Prüfungstrainer“ oder nimmt sie heraus
let modulesOpen = false;
function moduleFold(mine) {
  const list = h('div', 'list');
  for (const m of [...mine, ...content.modules.filter(x => !mine.includes(x))]) {
    const active = mine.includes(m);
    const it = h('div', 'list-item');
    const open = h('button', 'pick row-text');
    open.append(h('span', 'row-title', m.name), h('span', 'row-sub', m.long || ''));
    open.onclick = () => navigate('/modul/' + m.id);
    const tog = h('button', 'btn small-btn', active ? 'Entfernen' : 'Hinzufügen');
    tog.setAttribute('aria-label', `${m.name} ${active ? 'entfernen' : 'hinzufügen'}`);
    tog.onclick = () => {
      const p = profile();
      const ids = mine.map(x => x.id), y = window.scrollY;
      p.modules = active ? ids.filter(x => x !== m.id) : [...ids, m.id];
      store.save();
      navigate('/pruefen', { replace: true });
      window.scrollTo(0, y); // Stelle und offene Liste behalten
    };
    it.append(open, tog);
    list.append(it);
  }
  const others = content.modules.length - mine.length;
  const f = fold('Weitere Module', list, others ? `${others} zum Hinzufügen` : 'Module entfernen');
  f.open = modulesOpen;
  f.addEventListener('toggle', () => { if (f.isConnected) modulesOpen = f.open; });
  return f;
}

// Prüfungen des eigenen Bundeslands aus content/laender (nur sichere Angaben, sonst Hinweis). Lädt erst beim Aufklappen.
function landFold() {
  const p = profile();
  if (p.stage === 'studium' || p.stage === 'beruf') return null;
  const body = h('div', 'stack-s');
  body.append(h('p', 'muted small', 'Lädt …'));
  const f = fold('Prüfungen in ' + (p.land || 'deinem Bundesland'), body, 'Teile, Zeiten und Hilfsmittel');
  f.addEventListener('toggle', () => loadLand(p.land).then(l => {
    body.replaceChildren();
    if (!l) { body.append(h('p', 'muted small', 'Für dein Bundesland ist noch nichts hinterlegt.')); return; }
    const abi = p.grade >= 11 || (p.examTypes || []).includes('Abitur');
    const list = l.pruefungen.filter(x => abi ? x.abschluss === 'Abitur' : x.abschluss !== 'Abitur');
    for (const x of list.length ? list : l.pruefungen) body.append(examInfo(x));
    if (p.focus && p.focus.length) body.append(h('p', 'small', 'Meine Schwerpunkte: ' + p.focus.join(', ')));
    const more = h('button', 'btn wide', p.focus && p.focus.length ? 'Schwerpunkte bearbeiten' : 'Schwerpunktthemen eintragen');
    more.onclick = () => navigate('/angaben');
    body.append(h('p', 'muted small', content.laenderHinweis), more);
  }), { once: true });
  return f;
}

function examInfo(x) {
  const det = h('details', 'exam-info');
  det.append(h('summary', null, x.name + (x.verifiziert ? '' : ' · noch nicht geprüft')));
  const d = h('div', 'stack-s');
  det.append(d);
  if (x.verifiziert && x.teile.length) {
    for (const t of x.teile) d.append(h('p', 'small', `${t.name}: ${t.ca ? 'ca. ' : ''}${t.minuten} Minuten · ${t.hilfsmittel || 'Hilfsmittel siehe Vorgaben'}`));
    const extra = [x.bonuszeit && `Bonuszeit ${x.bonuszeit.minuten} Minuten (${x.bonuszeit.teil})`, x.auswahlzeit && `Auswahlzeit ${x.auswahlzeit.minuten} Minuten (${x.auswahlzeit.teil})`].filter(Boolean);
    if (extra.length) d.append(h('p', 'muted small', extra.join(' · ')));
    if (x.hinweis) d.append(h('p', 'muted small', x.hinweis));
    d.append(h('p', 'muted small', 'Quelle: ' + x.quelle));
  } else {
    if (x.hinweis) d.append(h('p', 'muted small', x.hinweis));
    for (const r of x.regeln || []) d.append(h('p', 'small', '· ' + r));
    d.append(h('p', 'muted small', (x.regeln || []).length ? 'Noch nicht geprüft. ' + (x.quelle || '') : 'Teile, Zeiten und Hilfsmittel sind noch nicht geprüft und deshalb nicht hinterlegt.'));
  }
  return det;
}

// ---------- Modul-Seite ----------
export function renderModule(view, id) {
  const m = modById(id);
  const box = h('div', 'stack fade-in');
  const back = ['/pruefen', 'Prüfungen'];
  if (!m) { box.append(pageHead('Modul', { back }), empty('Dieses Modul gibt es nicht.', 'Zu den Prüfungen', () => navigate('/pruefen'))); view.append(box); return; }
  box.append(pageHead(m.name, { back, sub: [m.region, m.long].filter(Boolean).join(' · ') }));
  if (m.termine) box.append(...[datesCard('/modul/' + m.id, { hidden: true }), planRow()].filter(Boolean));
  if (m.probe) box.append(group('Generalprobe', probeRows(m)));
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
  g.append(h('h2', 'group-title', 'Bereiche'), ...m.sections.map(s => section(s, s.fach === 'de' ? m.wahlhilfe : null)));
  if (m.sections.length === 1) g.querySelector('.fold').open = true;
  box.append(g);
  view.append(box);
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
    b.onclick = () => startMode(mo.gewichte ? weightedPool(m, mo) : pool, mo.n || 8, mo.gewichte, mo.einstieg ? res => showGaps(m, pool, res) : null);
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

// Gewichtung nach Leitideen: { "Funktionaler Zusammenhang": 31, … } → Aufgaben je Leitidee nach Anteil
export function weightedPool(m, mo) {
  const groups = Object.keys(mo.gewichte).map(() => []);
  const keys = Object.keys(mo.gewichte);
  for (const s of m.sections) for (const tid of s.topics || []) {
    const i = keys.indexOf((content.byTopic[tid] || {}).leitidee);
    if (i >= 0) groups[i].push(...(content.taskList[tid] || []).filter(t => t.aid && (!mo.hilfsmittel || t.aid === mo.hilfsmittel) && !MODE_SKIP.has(t.type)));
  }
  return groups;
}

export function quotas(weights, n) {
  const w = Object.values(weights), sum = w.reduce((a, b) => a + b, 0) || 1;
  const raw = w.map(x => x / sum * n), q = raw.map(Math.floor);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; q.reduce((a, b) => a + b, 0) < n; k++) q[order[k % order.length][1]]++;
  return q;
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

function startMode(pool, n, weights, onDone) {
  const seen = store.state.tasks || {};
  // pro Bereich mischen, noch nicht gemeisterte Aufgaben zuerst, dann reihum aus allen Bereichen ziehen
  const lists = pool.filter(l => l.length).map(l => l.map(t => [t, (seen[t.id] && seen[t.id].c >= 3 ? 1 : 0) + Math.random()]).sort((a, b) => a[1] - b[1]).map(x => x[0]));
  const out = [];
  if (weights) {
    // erst die Quoten je Leitidee füllen, Reste reihum auffüllen
    const all = pool.map(l => l.length ? lists.shift() : []);
    quotas(weights, n).forEach((q, i) => { for (let k = 0; k < q && all[i].length; k++) out.push({ id: all[i].shift().id, kind: 'refresh' }); });
    lists.splice(0, lists.length, ...all.filter(l => l.length));
  }
  for (let i = 0; out.length < n && lists.some(l => l.length); i++) {
    const l = lists[i % lists.length];
    if (l.length) out.push({ id: l.shift().id, kind: 'refresh' });
  }
  if (!out.length) { toast('Für diesen Teil gibt es noch keine Aufgaben.'); return; }
  const back = currentPath() || '/pruefen';
  runSession({ items: out, onEnd: ({ results, aborted } = {}) => { navigate(back, { replace: true }); if (onDone && !aborted && results && results.length) setTimeout(() => onDone(results), 350); } });
}

// Ein Bereich zum Aufklappen: Themen und Schreibaufgaben, antippen startet sie
function section(s, help = null) {
  const body = [];
  if (s.note) body.push(h('p', 'muted small', s.note));
  const topics = (s.topics || []).filter(tid => content.byTopic[tid]);
  const rows = topics.map(tid => {
    const t = content.byTopic[tid], st = topicStats(tid);
    return row({
      title: t.name, value: Math.round(st.brightness * 100) + ' %', label: `${t.name} üben`, onClick: () => practiceTopic(tid, 8),
      sub: [st.due ? st.due + ' fällig' : '', isUnlocked(tid) ? '' : 'noch nicht auf der Karte'].filter(Boolean).join(' · '),
    });
  });
  if (rows.length) { const l = h('div', 'rows'); l.append(...rows); body.push(l); }
  const ws = (s.writing || []).map(w => content.writing.find(p => p.id === w)).filter(Boolean);
  if (ws.length) {
    const back = currentPath();
    const l = h('div', 'rows');
    l.append(...ws.map(p => row({ title: p.title, sub: `${p.label} · ${writingStatus(p.id)}`, onClick: () => openWriting(p, () => navigate(back, { replace: true })) })));
    body.push(h('p', 'eyebrow', 'Schreiben mit Musterlösung und Checkliste'), l);
    if (help) body.push(fold(help.titel, help.punkte.map(x => h('p', 'small', x)), 'Typ 4a, 2 oder 4b'));
  }
  return fold(s.title, body, [rows.length ? (rows.length === 1 ? 'Ein Thema' : `${rows.length} Themen`) : '', ws.length ? (ws.length === 1 ? 'eine Schreibaufgabe' : `${ws.length} Schreibaufgaben`) : ''].filter(Boolean).join(' · '));
}
