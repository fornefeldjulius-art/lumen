// Prüfungstrainer: Module aus data/modules/*.json (ZP10, Abitur …). Neue Module brauchen keinen neuen Code.
import { store } from './store.js';
import { content, loadLand } from './content.js';
import { h, backBar, closeSheet, toast, openSheet } from './ui.js';
import { navigate, currentPath } from './nav.js';
import { topicStats, isUnlocked, refreshSet } from './learn.js';
import { runSession } from './session.js';
import { openWriting, writingStatus } from './write.js';
import { profile, suggestModules } from './profile.js';
import { examList } from './exams.js';

const modById = id => content.modules.find(m => m.id === id);
export function myModules() {
  const p = profile();
  const ids = p.modules && p.modules.length ? p.modules : suggestModules(p);
  return ids.map(modById).filter(Boolean);
}

export function practiceTopic(topicId, n) {
  const list = refreshSet(topicId, n);
  if (!list.length) { toast('Für dieses Thema gibt es noch keine Aufgaben.'); return; }
  const back = currentPath() || '/pruefen';
  closeSheet(() => runSession({ items: list, onEnd: () => navigate(back, { replace: true }) }));
}

// ---------- Seite „Prüfen“ ----------
export function renderTrainer(view) {
  const box = h('div', 'stack fade-in');
  box.append(backBar('/heute', 'Start'), h('h1', null, 'Prüfen'));
  box.append(examList());
  box.append(landCard());
  box.append(h('p', 'eyebrow', 'Prüfungstrainer'));
  const mine = myModules();
  for (const m of mine) box.append(moduleCard(m, true));
  if (!mine.length) box.append(h('p', 'muted small', 'Noch kein Modul gewählt. Unten findest du alle Module.'));
  const others = content.modules.filter(m => !mine.includes(m));
  if (others.length) {
    box.append(h('p', 'eyebrow', 'Weitere Module'));
    for (const m of others) box.append(moduleCard(m, false));
  }
  view.append(box);
}

// Prüfungen des eigenen Bundeslands aus content/laender (nur sichere Angaben, sonst Hinweis)
function landCard() {
  const p = profile();
  if (p.stage === 'studium' || p.stage === 'beruf') return h('div');
  const c = h('div', 'card stack-s');
  c.append(h('p', 'eyebrow', 'Deine Prüfungen · ' + (p.land || 'Bundesland')));
  const body = h('div', 'stack-s'); c.append(body);
  body.append(h('p', 'muted small', 'Lädt …'));
  loadLand(p.land).then(l => {
    body.replaceChildren();
    if (!l) { body.append(h('p', 'muted small', 'Für dein Bundesland ist noch nichts hinterlegt.')); return; }
    const abi = p.grade >= 11 || (p.examTypes || []).includes('Abitur');
    const list = l.pruefungen.filter(x => abi ? x.abschluss === 'Abitur' : x.abschluss !== 'Abitur');
    for (const x of list.length ? list : l.pruefungen) body.append(examInfo(x));
    if (p.focus && p.focus.length) body.append(h('p', 'small', 'Meine Schwerpunkte: ' + p.focus.join(', ')));
    const more = h('button', 'btn wide', p.focus && p.focus.length ? 'Schwerpunkte bearbeiten' : 'Schwerpunktthemen eintragen');
    more.onclick = () => navigate('/profil');
    body.append(h('p', 'muted small', content.laenderHinweis), more);
  });
  return c;
}

function examInfo(x) {
  const det = h('details', 'exam-info');
  det.append(h('summary', null, x.name + (x.verifiziert ? '' : ' · noch nicht geprüft')));
  const d = h('div', 'stack-s'); d.style.gap = '4px'; d.style.paddingTop = '6px';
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

function moduleCard(m, active) {
  const c = h('div', 'card stack-s');
  const top = h('div', 'spread');
  const left = h('div', 'stack-s'); left.style.gap = '2px';
  left.append(h('h2', null, m.name), h('span', 'muted small', m.long || ''));
  top.append(left);
  c.append(top);
  const row = h('div', 'row');
  const open = h('button', active ? 'btn primary' : 'btn', 'Öffnen'); open.style.flex = '1';
  open.onclick = () => navigate('/modul/' + m.id);
  row.append(open);
  const tog = h('button', 'btn', active ? 'Entfernen' : 'Hinzufügen');
  tog.onclick = () => {
    const p = profile();
    if (!p.modules || !p.modules.length) p.modules = myModules().map(x => x.id);
    if (active) p.modules = p.modules.filter(x => x !== m.id); else p.modules.push(m.id);
    store.save();
    navigate('/pruefen', { replace: true });
  };
  row.append(tog);
  c.append(row);
  return c;
}

// ---------- Modul-Seite ----------
export function renderModule(view, id) {
  const m = modById(id);
  const box = h('div', 'stack fade-in');
  box.append(backBar('/pruefen', 'Prüfen'));
  if (!m) { box.append(h('p', 'muted', 'Dieses Modul gibt es nicht.')); view.append(box); return; }
  box.append(h('p', 'eyebrow', m.region || ''), h('h1', null, m.name));
  if (m.long) box.append(h('p', 'muted', m.long));
  if (Array.isArray(m.modi) && m.modi.length) box.append(modeCard(m));
  for (const s of m.sections) box.append(section(s));
  view.append(box);
}

// Prüfungsteile getrennt üben (z. B. Teil A ohne, Teil B mit Hilfsmitteln): Aufgaben aus allen Bereichen des Moduls
function modeCard(m) {
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, m.modiTitel || 'Wie in der Prüfung'));
  for (const mo of m.modi) {
    const pool = modePool(m, mo);
    const b = h('button', 'btn primary wide', mo.label || 'Üben');
    b.disabled = !pool.flat().length;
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
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('span', null, r.s.title), h('span', 'pct', `${r.ok} von ${r.n} richtig${r.ok < r.n ? ' · Lücke' : ' · sicher'}`));
    it.append(left);
    if (r.ok < r.n) {
      // schwächstes Thema des Bereichs üben
      const tid = (r.s.topics || []).filter(t => content.byTopic[t]).sort((a, b) => topicStats(a).brightness - topicStats(b).brightness)[0];
      const b = h('button', 'btn', 'Üben'); b.style.minHeight = '44px';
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

function section(s) {
  const c = h('div', 'card stack');
  const head = h('div', 'stack-s');
  head.append(h('h2', null, s.title));
  if (s.note) head.append(h('p', 'muted small', s.note));
  c.append(head);
  if (s.special && content.byTopic[s.special.topic]) {
    const b = h('button', 'btn primary wide', s.special.label || 'Starten');
    b.onclick = () => practiceTopic(s.special.topic, s.special.n || 10);
    c.append(b);
  }
  const list = h('div', 'list');
  for (const tid of s.topics || []) {
    const t = content.byTopic[tid];
    if (!t) continue;
    const st = topicStats(tid);
    const it = h('div', 'list-item');
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('span', null, t.name), h('span', 'pct', `${Math.round(st.brightness * 100)} %${st.due ? ' · ' + st.due + ' fällig' : ''}${isUnlocked(tid) ? '' : ' · noch nicht auf der Karte'}`));
    const b = h('button', 'btn', 'Üben'); b.style.minHeight = '44px'; b.style.padding = '8px 16px';
    b.onclick = () => practiceTopic(tid, 8);
    it.append(left, b);
    list.append(it);
  }
  c.append(list);
  const ws = (s.writing || []).map(w => content.writing.find(p => p.id === w)).filter(Boolean);
  if (ws.length) {
    const wrap = h('div', 'stack-s');
    wrap.append(h('p', 'eyebrow', 'Schreiben · mit Musterlösung und Checkliste'));
    const wl = h('div', 'list');
    for (const p of ws) {
      const it = h('div', 'list-item');
      const left = h('div', 'stack-s'); left.style.gap = '2px';
      left.append(h('span', null, p.title), h('span', 'pct', `${p.label} · ${writingStatus(p.id)}`));
      const b = h('button', 'btn', 'Schreiben'); b.style.minHeight = '44px'; b.style.padding = '8px 14px';
      const back = currentPath();
      b.onclick = () => openWriting(p, () => navigate(back, { replace: true }));
      it.append(left, b);
      wl.append(it);
    }
    wrap.append(wl);
    c.append(wrap);
  }
  return c;
}
