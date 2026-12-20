// Fehlerheft, Suche, Wochenrückblick und kurze Hilfe beim ersten Öffnen.
import { store, dayNum, dayKey, keyToNum, weekday } from './store.js';
import { content } from './content.js';
import { h, backBar, toast } from './ui.js';
import { navigate } from './nav.js';
import { mistakes, mixTopics, topicStats, refreshSet, visibleTopic, topicChosen, isUnlocked, buildCheck, topicRelevant } from './learn.js';
import { runSession, examSecs } from './session.js';
import { albumCounts, questionText } from './album.js';

const qText = t => questionText(t).replace(/\s+/g, ' ').trim();

// ---------- Fehlerheft ----------
export function practiseMistakes(back = '/fehler') {
  const list = mistakes().slice(0, 15).map(m => ({ id: m.id, kind: 'fehler' }));
  if (!list.length) return;
  runSession({ items: mixTopics(list), pause: { label: 'Fehler wiederholen' }, onEnd: () => navigate(back) });
}

export function mistakesCard() {
  const m = mistakes();
  if (!m.length) return null;
  const c = h('div', 'card stack-s');
  const top = h('div', 'spread'); top.append(h('h3', null, 'Fehlerheft'), h('span', 'pill', String(m.length)));
  c.append(top, h('p', 'muted small', m.length === 1 ? 'Eine Aufgabe war zuletzt falsch.' : `${m.length} Aufgaben waren zuletzt falsch. Richtig beantwortet verschwinden sie hier.`));
  const row = h('div', 'row');
  const b = h('button', 'btn primary', 'Fehler wiederholen'); b.style.flex = '1';
  b.onclick = () => practiseMistakes('/heute');
  const all = h('button', 'btn', 'Ansehen'); all.onclick = () => navigate('/fehler');
  row.append(b, all); c.append(row);
  return c;
}

export function renderMistakes(view) {
  const box = h('div', 'stack fade-in');
  box.append(backBar('/heute', 'Start'), h('h1', null, 'Fehlerheft'));
  const m = mistakes();
  box.append(h('p', 'muted', 'Alle Aufgaben, die du zuletzt falsch beantwortet hast, an einem Ort. Sobald du eine richtig beantwortest, verschwindet sie hier.'));
  if (!m.length) { box.append(h('div', 'card center muted', 'Keine offenen Fehler. Stark!')); view.append(box); return; }
  const b = h('button', 'btn primary wide', `Fehler wiederholen · ${Math.min(15, m.length)} Aufgaben`);
  b.onclick = () => practiseMistakes('/fehler');
  box.append(b);
  const list = h('div', 'card list');
  for (const x of m.slice(0, 100)) {
    const it = h('button', 'list-item plain mistake');
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    const topic = content.byTopic[x.task.topic];
    left.append(h('span', 'muted small', `${topic.name} · ${x.wrong}× falsch · ${rel(x.last)}`), h('span', 'small', qText(x.task).slice(0, 140)));
    it.append(left, h('span', 'pct', '›'));
    it.onclick = () => runSession({ items: [{ id: x.id, kind: 'fehler' }], onEnd: () => navigate('/fehler') });
    list.append(it);
  }
  box.append(list);
  if (m.length > 100) box.append(h('p', 'muted small center', `und ${m.length - 100} weitere`));
  view.append(box);
}

// ---------- Suche ----------
const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
let index = null;
function buildIndex() {
  const topics = content.topics.filter(t => !t.special && visibleTopic(t) && (content.taskList[t.id] || []).length);
  const ok = new Set(topics.map(t => t.id));
  index = {
    topics: topics.map(t => ({ t, key: fold(t.name + ' ' + (content.bySubject[t.subject] || {}).name) })),
    tasks: Object.values(content.tasks).filter(t => ok.has(t.topic) && !t.text && !t.listen && t.type !== 'write').map(t => ({ t, key: fold(qText(t) + ' ' + (t.options ? t.options.join(' ') : '')) })),
  };
}

export function renderSearch(view, q0 = '') {
  if (!index || index.n !== content.topics.length) { buildIndex(); index.n = content.topics.length; }
  const box = h('div', 'stack fade-in');
  box.append(backBar('/heute', 'Start'), h('h1', null, 'Suche'));
  const inp = h('input', 'answer-input search-input');
  inp.type = 'search'; inp.placeholder = 'Thema oder Aufgabe, z. B. Brüche'; inp.value = q0; inp.maxLength = 60;
  inp.setAttribute('aria-label', 'Suchen'); inp.autocomplete = 'off'; inp.spellcheck = false;
  const res = h('div', 'stack');
  box.append(inp, res);
  view.append(box);
  const back = () => '/suche/' + encodeURIComponent(inp.value.trim());
  const draw = () => {
    res.replaceChildren();
    const words = fold(inp.value).split(/\s+/).filter(w => w.length >= 2);
    history.replaceState(null, '', '#' + back());
    if (!words.length) { res.append(h('p', 'muted small', 'Tippe mindestens zwei Buchstaben. Gesucht wird in allen Themen und Aufgaben deiner Stufe.')); return; }
    const hit = k => words.every(w => k.includes(w));
    const ts = index.topics.filter(x => hit(x.key)).map(x => x.t)
      .sort((a, b) => (topicChosen(b) - topicChosen(a)) || a.name.localeCompare(b.name)).slice(0, 12);
    const ks = index.tasks.filter(x => hit(x.key)).map(x => x.t);
    if (!ts.length && !ks.length) { res.append(h('p', 'muted', 'Nichts gefunden. Versuch ein anderes Wort.')); return; }
    if (ts.length) {
      const c = h('div', 'card stack-s');
      c.append(h('p', 'eyebrow', `Themen · ${ts.length}`));
      for (const t of ts) {
        const row = h('div', 'search-topic');
        const left = h('div', 'stack-s'); left.style.gap = '2px';
        const st = topicStats(t.id);
        left.append(h('span', null, t.name), h('span', 'muted small', `${content.bySubject[t.subject].name} · ${Math.round(st.brightness * 100)} %${isUnlocked(t.id) ? '' : ' · noch nicht auf der Karte'}`));
        const acts = h('div', 'row');
        const learn = h('button', 'btn small-btn', 'Üben');
        learn.onclick = () => { const items = refreshSet(t.id, 5); if (items.length) runSession({ items, pause: { label: t.name }, onEnd: () => navigate(back()) }); };
        const ex = h('button', 'btn small-btn', 'Prüfung');
        ex.setAttribute('aria-label', 'Prüfungsmodus: ' + t.name);
        ex.onclick = () => startExam([t], t.name, back());
        acts.append(learn, ex);
        row.append(left, acts);
        c.append(row);
      }
      res.append(c);
    }
    if (ks.length) {
      const c = h('div', 'card stack-s');
      const head = h('div', 'spread'); head.append(h('p', 'eyebrow', `Aufgaben · ${ks.length > 300 ? 'über 300' : ks.length}`));
      const all = h('button', 'btn small-btn', `Alle üben (${Math.min(10, ks.length)})`);
      all.onclick = () => runSession({ items: mixTopics(ks.slice(0, 10).map(t => ({ id: t.id, kind: 'suche' }))), pause: { label: 'Suche: ' + inp.value.trim() }, onEnd: () => navigate(back()) });
      head.append(all); c.append(head);
      const list = h('div', 'list');
      for (const t of ks.slice(0, 30)) {
        const it = h('button', 'list-item plain');
        const left = h('div', 'stack-s'); left.style.gap = '2px';
        left.append(h('span', 'muted small', content.byTopic[t.topic].name), h('span', 'small', qText(t).slice(0, 140)));
        it.append(left, h('span', 'pct', '›'));
        // direkt üben: die gefundene Aufgabe und vier passende aus demselben Thema
        it.onclick = () => {
          const more = refreshSet(t.topic, 6).filter(x => x.id !== t.id).slice(0, 4);
          runSession({ items: [{ id: t.id, kind: 'suche' }, ...more], pause: { label: content.byTopic[t.topic].name }, onEnd: () => navigate(back()) });
        };
        list.append(it);
      }
      c.append(list);
      if (ks.length > 30) c.append(h('p', 'muted small', 'Die ersten 30 Treffer. Mit mehr Wörtern wird die Suche genauer.'));
      res.append(c);
    }
  };
  let tm = null;
  inp.oninput = () => { clearTimeout(tm); tm = setTimeout(draw, 160); };
  draw();
  setTimeout(() => inp.focus({ preventScroll: true }), 60);
}

// ---------- Prüfungsmodus ----------
// Mit Timer, ohne Tipps und Erklärungen, Auswertung am Ende.
export function startExam(topics, title, back, n = 10) {
  const items = buildCheck(topics, n, 'exam');
  if (!items.length) { toast('Für diese Auswahl gibt es noch keine Aufgaben.'); return; }
  runSession({ items, exam: { secs: examSecs(items), title: 'Prüfungsmodus · ' + title }, rate: false, onEnd: () => navigate(back) });
}

// ---------- Wochenrückblick (Sonntag) ----------
// Album-Stand zu Wochenbeginn merken, damit der Rückblick zeigen kann, was dazugekommen ist.
export function updateSnap(today = dayNum()) {
  const st = store.state;
  const monday = today - ((weekday(today) + 6) % 7);
  if (!st.snap || (st.snap.day < monday && weekday(today) !== 0)) { st.snap = { day: monday, c: albumCounts() }; store.save(); }
}

export function weekReview(today = dayNum()) {
  const st = store.state;
  const from = today - 6;
  const days = Object.entries(st.days).filter(([k, d]) => d.done && keyToNum(k) >= from);
  const minutes = days.reduce((a, [, d]) => a + (d.minutes || 0), 0);
  const tasks = Object.values(st.tasks).filter(r => r.last != null && r.last >= from).length;
  const now = albumCounts();
  const was = (st.snap && st.snap.c) || now;
  const weak = content.topics.filter(t => !t.special && isUnlocked(t.id) && topicRelevant(t.id) > 0 && topicStats(t.id).seen >= 3)
    .map(t => ({ t, b: topicStats(t.id).brightness })).filter(x => x.b < 0.75).sort((a, b) => a.b - b.b).slice(0, 3);
  return { days: days.length, minutes, tasks, burned: now[4], burnedNew: Math.max(0, now[4] - was[4]), securedNew: Math.max(0, (now[3] + now[4]) - (was[3] + was[4])), weak };
}

export function weekReviewCard(today = dayNum()) {
  if (weekday(today) !== 0) return null;
  const w = weekReview(today);
  const c = h('div', 'card stack-s week-review');
  c.append(h('p', 'eyebrow', 'Wochenrückblick'), h('h3', null, w.days ? `${w.days} von 7 Tagen gelernt` : 'Diese Woche war ruhig'));
  const kv = h('div', 'kv');
  for (const [v, l] of [[String(w.tasks), 'Aufgaben geübt'], [`+${w.burnedNew}`, `eingebrannt (${w.burned})`], [`${w.minutes} Min.`, 'Lernzeit']]) { const d = h('div'); d.append(h('b', null, v), h('span', null, l)); kv.append(d); }
  c.append(kv);
  if (w.securedNew) c.append(h('p', 'muted small', `${w.securedNew} Aufgaben sind diese Woche „Sicher“ oder „Eingebrannt“ geworden.`));
  if (w.weak.length) {
    c.append(h('p', 'small', 'Schwachstellen: ' + w.weak.map(x => `${x.t.name} (${Math.round(x.b * 100)} %)`).join(', ')));
    const b = h('button', 'btn wide', 'Schwachstellen üben');
    b.onclick = () => { const items = buildCheck(w.weak.map(x => x.t), 9, 'weak'); if (items.length) runSession({ items, pause: { label: 'Schwachstellen' }, onEnd: () => navigate('/heute') }); };
    c.append(b);
  } else c.append(h('p', 'muted small', 'Keine echten Schwachstellen. Weiter so.'));
  return c;
}

// ---------- Kurze Hilfe beim ersten Öffnen ----------
const HELP = {
  karte: 'Jeder Punkt ist ein Thema. Je heller er leuchtet, desto sicherer weißt du es morgen noch. Tippe auf einen Punkt zum Üben, mit zwei Fingern zoomst du.',
  album: 'Hier siehst du, wie fest jede Aufgabe sitzt: Gelernt, Gefestigt (30 Tage), Sicher (90 Tage) und Eingebrannt (180 Tage, frei eingetippt).',
  pruefen: 'Trag deine Prüfungen mit Datum ein. Lumen zählt die Tage und übt die Themen in den letzten zwei Wochen verstärkt. Unten findest du die Prüfungstrainer.',
  arbeit: 'Arbeits-Modus: Für Klassenarbeiten und Tests übst du jeden Tag in kurzen 5-Minuten-Sprints. „Bereit“ zeigt, wie sicher du die Themen kannst. Am Tag davor kommt ein Abschluss-Test.',
};
export function helpOnce(key, floating = false) {
  const seen = store.state.settings.help || (store.state.settings.help = []);
  if (seen.includes(key) || !HELP[key]) return null;
  const c = h('div', 'help-tip' + (floating ? ' help-float' : ''));
  c.setAttribute('role', 'note');
  c.append(h('b', null, 'Kurz erklärt'), h('p', null, HELP[key]));
  const ok = h('button', 'btn small-btn', 'Verstanden');
  ok.onclick = () => { if (!seen.includes(key)) seen.push(key); store.save(); c.remove(); };
  c.append(ok);
  return c;
}

function rel(n) {
  if (n == null) return '';
  const d = dayNum() - n;
  return d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`;
}
export { rel as relDayText, dayKey };
