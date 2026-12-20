// Fokus wählen, Gesamt-Test und Arbeits-Modus (Update 2, Teil 4).
// Die App fragt nie von sich aus nach einem Fokus und startet keinen Test automatisch.
import { store, dayNum, dayKey, keyToNum } from './store.js';
import { content } from './content.js';
import { h, backBar, toast, openSheet, closeSheet } from './ui.js';
import { navigate } from './nav.js';
import { runSession } from './session.js';
import { FAECHER, TRAINING, fachName, profile } from './profile.js';
import { focusState, subjectTopics, isUnlocked, examTopics, readiness, buildSprint, buildCheck, buildOverallCheck } from './learn.js';
import { daysLeft } from './exams.js';

const S = () => store.state;
const subjName = s => (FAECHER.some(f => f[0] === s) || TRAINING.some(f => f[0] === s) ? fachName(s) : s);
const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
function untilText(f) {
  if (f.until === 'today') return 'heute';
  if (f.until === 'exam') { const e = S().exams.find(x => x.id === f.examId); return e ? 'bis ' + e.name : ''; }
  const d = keyToNum(f.date) - dayNum();
  if (d === 0) return 'heute';
  if (d === 1) return 'bis morgen';
  return d < 7 ? 'bis ' + WD[new Date(f.date + 'T12:00:00').getDay()] : 'bis ' + new Date(f.date + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
}

// ---------- Startseite: kleine Fokus-Zeile unter „Weiter lernen“ ----------
export function focusLine(onChange) {
  const f = focusState();
  const row = h('div', 'focus-line');
  if (!f) {
    const b = h('button', 'link', 'Fokus wählen'); b.onclick = () => navigate('/fokus');
    row.append(b);
    return row;
  }
  const t = h('button', 'link focus-on', `Fokus: ${subjName(f.subject)}${f.topics.length ? ` (${f.topics.length} Themen)` : ''} ${untilText(f)}${f.only ? ' · nur Fokus' : ''}`);
  t.onclick = () => navigate('/fokus');
  const x = h('button', 'focus-x', '✕'); x.setAttribute('aria-label', 'Fokus beenden');
  x.onclick = () => { S().settings.focus = null; resetUnstartedRound(); store.save(); toast('Fokus beendet. Die Tagesrunde ist wieder gemischt.'); onChange(); };
  row.append(t, x);
  return row;
}
// eine heute noch nicht begonnene Runde neu bauen lassen, damit der Fokus sofort wirkt
function resetUnstartedRound() {
  const r = S().round;
  if (r && r.date === dayKey() && !r.results.length) S().round = null;
}

// ---------- Seite „Fokus wählen“ ----------
export function renderFocus(view) {
  const cur = S().settings.focus;
  const p = profile();
  const draft = cur ? JSON.parse(JSON.stringify(cur)) : { subject: '', topics: [], until: 'today', date: '', examId: '', only: false };
  const box = h('div', 'stack fade-in');
  box.append(backBar('/heute', 'Start'), h('h1', null, 'Fokus wählen'), h('p', 'muted', 'Solange der Fokus gilt, kommen etwa 80 % der Tagesrunde aus deinem Fokus. Die restlichen 20 % sind fällige Wiederholungen aus anderen Fächern, damit nichts verblasst.'));

  // Fach
  const subjects = [...p.subjects.filter(s => subjectTopics(s).length), ...S().own.subjects.map(s => s.name)];
  const sBox = h('div', 'choices');
  const tBox = h('div', 'stack-s');
  const drawTopics = () => {
    tBox.replaceChildren();
    if (!draft.subject) return;
    const ts = subjectTopics(draft.subject).filter(t => isUnlocked(t.id) || draft.topics.includes(t.id));
    tBox.append(h('p', 'eyebrow', 'Themen (optional)'), h('p', 'muted small', 'Ohne Auswahl zählt das ganze Fach.'));
    const w = h('div', 'choices');
    for (const t of ts.slice(0, 80)) {
      const b = h('button', 'choice small-choice' + (draft.topics.includes(t.id) ? ' sel' : ''), t.name);
      b.onclick = () => { const i = draft.topics.indexOf(t.id); if (i >= 0) draft.topics.splice(i, 1); else draft.topics.push(t.id); b.classList.toggle('sel'); };
      w.append(b);
    }
    tBox.append(w);
  };
  for (const s of subjects) {
    const b = h('button', 'choice' + (draft.subject === s ? ' sel' : ''), subjName(s));
    b.onclick = () => { draft.subject = s; draft.topics = []; sBox.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); drawTopics(); };
    sBox.append(b);
  }
  if (!subjects.length) sBox.append(h('p', 'muted small', 'Wähle zuerst Fächer im Profil.'));
  box.append(h('p', 'eyebrow', 'Fach'), sBox, tBox);
  drawTopics();

  // Dauer
  const exams = S().exams.filter(e => e.date && daysLeft(e) >= 0);
  const dBox = h('div', 'choices');
  const dateIn = h('input', 'date-input'); dateIn.type = 'date'; dateIn.value = draft.date || dayKey(dayNum() + 4); dateIn.min = dayKey();
  const exSel = h('select', 'date-input');
  for (const e of exams) exSel.append(new Option(`${e.name} (${new Date(e.date + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })})`, e.id));
  if (draft.examId) exSel.value = draft.examId;
  const extra = h('div');
  const drawExtra = () => extra.replaceChildren(...(draft.until === 'date' ? [dateIn] : draft.until === 'exam' ? [exams.length ? exSel : h('p', 'muted small', 'Noch keine Prüfung eingetragen.')] : []));
  for (const [v, l] of [['today', 'Nur heute'], ['date', 'Bis zu einem Datum'], ['exam', 'Bis zu einer Prüfung']]) {
    const b = h('button', 'choice' + (draft.until === v ? ' sel' : ''), l);
    b.onclick = () => { draft.until = v; dBox.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); drawExtra(); };
    dBox.append(b);
  }
  drawExtra();
  box.append(h('p', 'eyebrow', 'Wie lange?'), dBox, extra);

  // Nur Fokus
  const only = h('label', 'toggle-row');
  const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!draft.only;
  only.append(cb, h('span', null, 'Nur Fokus (100 %, keine Wiederholungen aus anderen Fächern)'));
  box.append(only);

  const go = h('button', 'btn primary wide', cur ? 'Fokus ändern' : 'Fokus starten');
  go.onclick = () => {
    if (!draft.subject) { toast('Wähle ein Fach.'); return; }
    if (draft.until === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(dateIn.value)) { toast('Wähle ein Datum.'); return; }
    if (draft.until === 'exam' && !exams.length) { toast('Trag zuerst eine Prüfung ein.'); return; }
    S().settings.focus = { subject: draft.subject, topics: draft.topics, until: draft.until, date: draft.until === 'date' ? dateIn.value : '', examId: draft.until === 'exam' ? exSel.value : '', only: cb.checked, set: dayNum() };
    resetUnstartedRound();
    store.save();
    toast('Fokus gesetzt. Die Tagesrunde richtet sich danach.');
    navigate('/heute', { replace: true });
  };
  box.append(go);
  if (cur) {
    const end = h('button', 'link danger', 'Fokus beenden');
    end.onclick = () => { S().settings.focus = null; resetUnstartedRound(); store.save(); navigate('/heute', { replace: true }); };
    const w = h('div', 'center'); w.append(end); box.append(w);
  }

  // Gesamt-Test
  const gt = h('div', 'card stack-s');
  gt.append(h('h3', null, 'Gesamt-Test'), h('p', 'muted small', 'Eine einmalige Runde quer durch alle deine Fächer und Themen. Zeigt dir, wo du gerade stehst.'));
  const gb = h('button', 'btn wide', 'Gesamt-Test starten');
  gb.onclick = () => runCheck(buildOverallCheck(), 'Gesamt-Test', () => navigate('/fokus', { replace: true }));
  gt.append(gb);
  box.append(gt);
  view.append(box);
}

// Ergebnis nach Gesamt- oder Abschluss-Test: pro Fach richtig/gesamt
function runCheck(items, title, back, onResult) {
  if (!items.length) { toast('Noch zu wenig freigeschaltete Themen für einen Test.'); return; }
  runSession({
    items, onEnd: ({ results, aborted } = {}) => {
      back();
      if (aborted || !results || !results.length) return;
      const per = {};
      for (const r of results) { const t = content.tasks[r.id]; const s = content.bySubject[content.byTopic[t.topic].subject].name; (per[s] = per[s] || [0, 0])[1]++; if (r.ok) per[s][0]++; }
      const ok = results.filter(r => r.ok).length;
      if (onResult) onResult(Math.round(ok / results.length * 100));
      setTimeout(() => {
        const el = h('div', 'stack');
        el.append(h('h2', null, `${title}: ${ok} von ${results.length} richtig`));
        const list = h('div', 'list');
        for (const [s, [a, b]] of Object.entries(per)) { const it = h('div', 'list-item'); it.append(h('span', null, s), h('span', 'pct', `${a} / ${b}`)); list.append(it); }
        el.append(list, h('p', 'muted small', 'Was noch wackelt, kommt in den nächsten Tagesrunden öfter.'));
        const c = h('button', 'btn primary wide', 'Gut'); c.onclick = () => closeSheet(); el.append(c);
        openSheet(el);
      }, 350);
    },
  });
}

// ---------- Startseite: Arbeits-Modus ----------
export function workCards(onChange) {
  const today = dayNum(), key = dayKey();
  const list = S().exams.filter(e => e.sprints > 0 && e.date && daysLeft(e) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2);
  return list.map(e => {
    const d = daysLeft(e);
    const ready = Math.round(readiness(e, today) * 100);
    const c = h('div', 'card stack-s work-card');
    const top = h('div', 'spread');
    top.append(h('h3', null, e.name), h('span', 'pill', d === 0 ? 'heute' : d === 1 ? 'morgen' : `in ${d} Tagen`));
    const bar = h('div', 'bar'); const fill = h('i'); fill.style.width = ready + '%'; bar.append(fill);
    bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `Bereit für die Arbeit: ${ready} %`);
    c.append(top, h('p', 'muted small', `Bereit für ${{ klassenarbeit: 'die Arbeit', test: 'den Test' }[e.kind] || 'die Prüfung'}: ${ready} %`), bar);
    const topics = examTopics(e);
    if (d === 0) {
      c.append(h('p', 'small', 'Heute ist es so weit. Viel Erfolg! Danach laufen die Themen im normalen Lernplan weiter.'));
    } else if (d === 1) {
      if (e.final === key) c.append(h('p', 'small', `Abschluss-Test erledigt: ${e.finalScore} % richtig. Morgen schaffst du das.`));
      else {
        const b = h('button', 'btn primary wide', 'Abschluss-Test starten');
        b.onclick = () => runCheck(buildCheck(topics, 20, 'final'), 'Abschluss-Test', onChange, score => { e.final = key; e.finalScore = score; store.save(); });
        c.append(h('p', 'muted small', 'Morgen ist die Arbeit: ein Test mit allen Themen.'), b);
      }
    } else {
      const done = e.log[key] || 0;
      if (done >= e.sprints) c.append(h('p', 'small', `Heute alle ${e.sprints} ${e.sprints === 1 ? 'Sprint' : 'Sprints'} geschafft.`));
      else {
        const b = h('button', 'btn primary wide', `Sprint ${done + 1} von ${e.sprints} starten · 5 Min.`);
        b.onclick = () => {
          const items = buildSprint(topics);
          if (!items.length) { toast('Für diese Themen gibt es noch keine Aufgaben.'); return; }
          runSession({ items, onEnd: ({ results, aborted } = {}) => { if (!aborted && results && results.length) { e.log[key] = (e.log[key] || 0) + 1; store.save(); } onChange(); } });
        };
        c.append(b);
      }
    }
    return c;
  });
}
