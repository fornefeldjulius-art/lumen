// Prüfungstrainer: Module aus data/modules/*.json (ZP10, Abitur …). Neue Module brauchen keinen neuen Code.
import { store } from './store.js';
import { content } from './content.js';
import { h, backBar, closeSheet, toast } from './ui.js';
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
  for (const s of m.sections) box.append(section(s));
  view.append(box);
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
