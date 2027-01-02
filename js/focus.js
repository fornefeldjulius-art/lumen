// Fokus wählen, Gesamt-Test und Arbeits-Modus (Update 2, Teil 4).
// Die App fragt nie von sich aus nach einem Fokus und startet keinen Test automatisch.
import { store, dayNum, dayKey, keyToNum } from './store.js';
import { content } from './content.js';
import { h, pageHead, fold, empty, toast, openSheet, closeSheet } from './ui.js';
import { navigate } from './nav.js';
import { runSession } from './session.js';
import { FAECHER, TRAINING, fachName, profile } from './profile.js';
import { focusState, subjectTopics, examTopics, readiness, resetUnstartedRound, refreshUnlocks, buildSprint, buildCheck, buildOverallCheck, activeMinutes } from './learn.js';
import { daysLeft, topicPicker, dayText } from './exams.js';
import { auswahlZu } from './plan.js';
import { tagPlus } from './gp-daten.js';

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
  const t = h('button', 'link focus-on', `Fokus: ${subjName(f.subject)}${f.topics.length ? ` (${f.topics.length} ${f.topics.length === 1 ? 'Thema' : 'Themen'})` : ''} ${untilText(f)}${f.only ? ' · nur Fokus' : ''}`);
  t.onclick = () => navigate('/fokus');
  const x = h('button', 'focus-x', '✕'); x.setAttribute('aria-label', 'Fokus beenden');
  x.onclick = () => { setFocus(null); toast('Fokus beendet. Die Tagesrunde ist wieder gemischt.'); onChange(); };
  row.append(t, x);
  return row;
}
// Fokus setzen (oder mit null beenden): Karte und eine noch nicht begonnene Runde richten sich sofort danach
function setFocus(f) { S().settings.focus = f; resetUnstartedRound(); refreshUnlocks(); store.save(); }

// ---------- Seite „Fokus wählen“ ----------
export function renderFocus(view) {
  const cur = focusState() ? S().settings.focus : null;
  const p = profile();
  const draft = cur ? JSON.parse(JSON.stringify(cur)) : { subject: '', topics: [], until: 'today', date: '', examId: '', only: false };
  const box = h('div', 'stack fade-in');
  box.append(pageHead('Fokus wählen', { back: ['/heute', 'Start'], sub: 'Etwa 80 % der Tagesrunde kommen dann aus deinem Fokus. Der Rest sind fällige Wiederholungen.' }));

  const subjects = [...p.subjects.filter(s => subjectTopics(s).length), ...S().own.subjects.map(s => s.name)];
  if (!subjects.length) {
    box.append(empty('Du hast noch keine Fächer gewählt.', 'Fächer wählen', () => navigate('/angaben'), true));
    view.append(box); return;
  }
  const sBox = h('div', 'choices');
  const tBox = h('div', 'stack-s');
  const drawTopics = () => tBox.replaceChildren(...(draft.subject ? [topicPicker(draft.subject, draft.topics)] : []));
  for (const s of subjects) {
    const b = h('button', 'choice' + (draft.subject === s ? ' sel' : ''), subjName(s));
    b.onclick = () => { draft.subject = s; draft.topics = []; sBox.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); drawTopics(); };
    sBox.append(b);
  }
  box.append(block('Fach', sBox), tBox);
  drawTopics();

  // Dauer
  const exams = S().exams.filter(e => e.date && daysLeft(e) >= 0);
  const dBox = h('div', 'choices');
  const dateIn = h('input', 'date-input'); dateIn.type = 'date'; dateIn.value = draft.date || dayKey(dayNum() + 4); dateIn.min = dayKey();
  const exSel = h('select', 'date-input');
  for (const e of exams) exSel.append(new Option(`${e.name} (${new Date(e.date + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })})`, e.id));
  if (draft.examId) exSel.value = draft.examId;
  const extra = h('div', 'stack-s');
  const drawExtra = () => extra.replaceChildren(...(draft.until === 'date' ? [dateIn] : draft.until === 'exam' ? [exams.length ? exSel : h('p', 'muted small', 'Noch keine Prüfung eingetragen.')] : []));
  for (const [v, l] of [['today', 'Nur heute'], ['date', 'Bis zu einem Datum'], ['exam', 'Bis zu einer Prüfung']]) {
    const b = h('button', 'choice' + (draft.until === v ? ' sel' : ''), l);
    b.onclick = () => { draft.until = v; dBox.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); drawExtra(); };
    dBox.append(b);
  }
  drawExtra();
  box.append(block('Wie lange?', dBox, extra));

  // Nur Fokus
  const only = h('label', 'toggle-row');
  const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!draft.only;
  only.append(cb, h('span', null, 'Nur Fokus, keine anderen Wiederholungen'));
  box.append(only);

  const go = h('button', 'btn primary wide', cur ? 'Fokus ändern' : 'Fokus starten');
  go.onclick = () => {
    if (!draft.subject) { toast('Wähle ein Fach.'); return; }
    if (draft.until === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(dateIn.value)) { toast('Wähle ein Datum.'); return; }
    if (draft.until === 'date' && dateIn.value < dayKey()) { toast('Das Datum liegt in der Vergangenheit.'); return; }
    if (draft.until === 'exam' && !exams.length) { toast('Trag zuerst eine Prüfung ein.'); return; }
    setFocus({ subject: draft.subject, topics: draft.topics, until: draft.until, date: draft.until === 'date' ? dateIn.value : '', examId: draft.until === 'exam' ? exSel.value : '', only: cb.checked, set: dayNum() });
    toast('Fokus gesetzt. Die Tagesrunde richtet sich danach.');
    navigate('/heute', { replace: true });
  };
  box.append(go);
  if (cur) {
    const end = h('button', 'link danger', 'Fokus beenden');
    end.onclick = () => { setFocus(null); navigate('/heute', { replace: true }); };
    const w = h('div', 'center'); w.append(end); box.append(w);
  }

  // Gesamt-Test
  const gb = h('button', 'btn wide', 'Gesamt-Test starten');
  gb.onclick = () => runCheck(buildOverallCheck(), 'Gesamt-Test', () => navigate('/fokus', { replace: true }));
  box.append(fold('Gesamt-Test', [h('p', 'muted small', 'Eine einmalige Runde quer durch deine Fächer und Themen. Sie zeigt dir, wo du gerade stehst.'), gb], 'Einmal quer durch alle Fächer'));
  view.append(box);
}

// Abschnitt mit kleiner Überschrift
function block(title, ...els) { const g = h('section', 'group'); g.append(h('h2', 'group-title', title), ...els); return g; }

// Ergebnis nach Gesamt- oder Abschluss-Test: pro Fach richtig/gesamt
function runCheck(items, title, back, onResult) {
  if (!items.length) { toast('Noch zu wenig freigeschaltete Themen für einen Test.'); return; }
  runSession({
    items, regeln: false, onEnd: ({ results, aborted } = {}) => {
      back();
      if (aborted || !results || !results.length) return;
      const per = {};
      for (const r of results) { const t = content.tasks[r.id]; const s = content.bySubject[content.byTopic[t.topic].subject].name; (per[s] = per[s] || [0, 0])[1]++; if (r.ok) per[s][0]++; }
      const ok = results.filter(r => r.ok).length;
      if (onResult) onResult(Math.round(ok / results.length * 100), results);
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

// ---------- Arbeits-Modus: Sprints und Abschluss-Test ----------
// Was steht heute für diese Prüfung an? { label, kurz, start(danach) } oder null. kurz steht auf dem Start, leer: Zu den Themen gibt es keine Aufgaben.
// Die Minuten zählen beim Tag mit. Ein ganz gemachter Abschluss-Test schafft das Tagesziel.
export function workDue(e) {
  const d = daysLeft(e), key = dayKey();
  if (!e.sprints || d == null || d < 1 || (e.lead && d > e.lead)) return null;
  const topics = examTopics(e);
  if (!topics.length) return null;
  if (d === 1) {
    if (e.final === key) return null;
    let items = null;
    const test = () => items || (items = buildCheck(topics, 20, 'final', auswahlZu(e)));
    return {
      label: 'Abschluss-Test starten',
      get kurz() { const n = test().length; return n ? `Abschluss-Test · ${n} ${n === 1 ? 'Aufgabe' : 'Aufgaben'}` : ''; },
      start: after => runCheck(test(), 'Abschluss-Test', after, (score, results) => { e.final = key; e.finalScore = score; tagPlus(key, `arbeit:${e.id}:test`, activeMinutes(results), true); after(); }),
    };
  }
  const done = (e.log || {})[key] || 0;
  if (done >= e.sprints) return null;
  return {
    label: `Sprint ${done + 1} von ${e.sprints} starten · 5 Min.`,
    kurz: topics.some(t => (content.taskList[t.id] || []).length) ? `Sprint ${done + 1} von ${e.sprints} · 5 Min.` : '',
    start: after => {
      const items = buildSprint(topics, 300, 'sprint', auswahlZu(e));
      if (!items.length) { toast('Für diese Themen gibt es noch keine Aufgaben.'); return; }
      runSession({ items, regeln: false, onEnd: ({ results, aborted } = {}) => { if (!aborted && results && results.length) { e.log = e.log || {}; e.log[key] = (e.log[key] || 0) + 1; tagPlus(key, `arbeit:${e.id}:${e.log[key]}`, activeMinutes(results), false); } after(); } });
    },
  };
}
const keyToDate = key => new Date(key + 'T12:00:00').getTime();
// Kurzer Satz zum heutigen Stand im Arbeits-Modus
function workNote(e) {
  const d = daysLeft(e), key = dayKey();
  if (d === 0) return 'Heute ist es so weit. Viel Erfolg.';
  if (d === 1 && e.final === key) return `Abschluss-Test erledigt: ${e.finalScore} % richtig. ${e.finalScore < 60 ? 'Schau dir heute noch kurz die Fehler im Fehlerheft an.' : 'Morgen schaffst du das.'}`;
  if (e.sprints && e.lead && d > e.lead) return `Die täglichen Sprints beginnen am ${new Date(keyToDate(e.date) - e.lead * 86400000).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}.`;
  if (d === 1) return e.sprints ? 'Morgen ist es so weit. Mach heute den Abschluss-Test mit allen Themen.' : '';
  if (e.sprints && ((e.log || {})[key] || 0) >= e.sprints) return e.sprints === 1 ? 'Der Sprint für heute ist geschafft.' : e.sprints === 2 ? 'Beide Sprints für heute sind geschafft.' : `Alle ${e.sprints} Sprints für heute sind geschafft.`;
  return '';
}
// Karte mit „Bereit“-Balken und dem Knopf für heute. name: Name der Prüfung mit anzeigen, antippen öffnet ihre Seite
export function workCard(e, after, { name = true } = {}) {
  const ready = Math.round(readiness(e) * 100);
  const c = h('div', 'card work-card');
  if (name) {
    const top = h('button', 'pick spread work-name');
    top.append(h('span', 'row-title grow', e.name), h('span', 'pill', dayText(e)), h('span', 'row-arrow', '›'));
    top.onclick = () => navigate('/pruefung/' + e.id);
    c.append(top);
  }
  const bar = h('div', 'bar'); const fill = h('i'); fill.style.width = ready + '%'; bar.append(fill);
  bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `Bereit: ${ready} %`);
  c.append(h('p', 'muted small', `Bereit: ${ready} %`), bar);
  const note = workNote(e); if (note) c.append(h('p', 'small', note));
  const due = workDue(e);
  if (due) { const b = h('button', 'btn primary wide', due.label); b.onclick = () => due.start(after); c.append(b); }
  return c;
}
