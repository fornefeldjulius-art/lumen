// Meine Prüfungen: Liste mit Name, Fach, Datum und Themen. Die nächste steht mit Countdown auf „Heute“.
// In den letzten 14 Tagen vor einer Prüfung bekommt die Tagesrunde mehr Aufgaben aus ihren Themen (learn.js).
import { store, dayNum, keyToNum } from './store.js';
import { content } from './content.js';
import { h, backBar, toast } from './ui.js';
import { navigate } from './nav.js';
import { FAECHER, fachName, profile } from './profile.js';
import { topicFach } from './learn.js';

const exams = () => store.state.exams;
export const daysLeft = e => (e.date ? keyToNum(e.date) - dayNum() : null);

export function migrateExamDate() {
  // alter ZAP-Countdown wird zur ersten Prüfung in der Liste
  const d = store.state.settings.examDate;
  if (d && !exams().some(e => e.date === d)) {
    exams().push({ id: 'p' + Math.random().toString(36).slice(2, 9), name: 'ZP10', subject: '', date: d, topics: [] });
    store.state.settings.examDate = '';
    store.save();
  }
}

export function nextExam() {
  return exams().filter(e => e.date && daysLeft(e) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

export function examCard(onOpen) {
  const e = nextExam();
  const c = h('button', 'card navy exam-next');
  if (!e) {
    c.append(h('p', 'eyebrow', 'Meine Prüfungen'), h('p', null, 'Trag deine nächste Prüfung ein, dann zählt Lumen die Tage und übt gezielt.'));
  } else {
    const d = daysLeft(e);
    c.append(h('p', 'eyebrow', 'Nächste Prüfung'));
    const row = h('div', 'spread');
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('h3', null, e.name), h('span', 'small', [subjectLabel(e.subject), formatDate(e.date)].filter(Boolean).join(' · ')));
    row.append(left, h('div', 'countdown small-cd', d === 0 ? 'Heute' : String(d)));
    c.append(row);
    if (d > 0) c.append(h('p', 'small muted-on-dark', d <= 14 ? 'Die Tagesrunde übt jetzt verstärkt die Themen dieser Prüfung.' : (d === 1 ? 'Tag' : 'Tage') + ' bis zur Prüfung'));
  }
  c.onclick = onOpen;
  return c;
}

export function subjectLabel(s) {
  if (!s) return '';
  return FAECHER.some(f => f[0] === s) ? fachName(s) : s;
}
function formatDate(d) { return new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }); }

export function examList() {
  const c = h('div', 'card stack');
  const head = h('div', 'spread');
  head.append(h('h2', null, 'Meine Prüfungen'));
  const add = h('button', 'btn', '+ Neu'); add.style.minHeight = '40px'; add.onclick = () => navigate('/pruefung/neu');
  head.append(add);
  c.append(head);
  const list = h('div', 'list');
  const sorted = [...exams()].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  if (!sorted.length) c.append(h('p', 'muted small', 'Noch keine Prüfung eingetragen.'));
  for (const e of sorted) {
    const d = daysLeft(e);
    const it = h('button', 'list-item plain' + (d != null && d < 0 ? ' past' : ''));
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('span', null, e.name), h('span', 'pct', [subjectLabel(e.subject), e.date ? formatDate(e.date) : 'ohne Datum', e.topics.length ? e.topics.length + ' Themen' : ''].filter(Boolean).join(' · ')));
    it.append(left, h('span', 'pct', d == null ? '' : d < 0 ? 'vorbei' : d === 0 ? 'heute' : `in ${d} T.`));
    it.onclick = () => navigate('/pruefung/' + e.id);
    list.append(it);
  }
  c.append(list);
  return c;
}

export function renderExamEdit(view, id) {
  const isNew = id === 'neu';
  const e = isNew ? { id: 'p' + Math.random().toString(36).slice(2, 9), name: '', subject: '', date: '', topics: [] } : exams().find(x => x.id === id);
  const box = h('div', 'stack fade-in');
  box.append(backBar('/pruefen', 'Prüfen'));
  if (!e) { box.append(h('p', 'muted', 'Diese Prüfung gibt es nicht mehr.')); view.append(box); return; }
  box.append(h('h1', null, isNew ? 'Neue Prüfung' : 'Prüfung bearbeiten'));
  const name = h('input', 'answer-input'); name.placeholder = 'Name, z. B. Mathearbeit Nr. 3'; name.maxLength = 80; name.value = e.name;
  const subj = h('select', 'date-input');
  subj.append(new Option('Alle Fächer', ''));
  const p = profile();
  for (const [fid, fname] of FAECHER) subj.append(new Option(fname + (p.subjects.includes(fid) ? '' : ' (nicht gewählt)'), fid));
  for (const s of store.state.own.subjects) subj.append(new Option(s.name, s.name));
  subj.value = e.subject;
  const date = h('input', 'date-input'); date.type = 'date'; date.value = e.date;
  box.append(label('Name', name), label('Fach', subj), label('Datum', date));

  const topicsBox = h('div', 'stack-s');
  const chosen = new Set(e.topics);
  const drawTopics = () => {
    topicsBox.replaceChildren(h('p', 'eyebrow', 'Themen (optional)'), h('p', 'muted small', 'Ohne Auswahl zählen alle Themen des Fachs.'));
    const wrap = h('div', 'choices');
    const ts = content.topics.filter(t => !t.special && (!subj.value || topicFach(t) === subj.value || t.subject === subj.value || (t.own && t.fach === subj.value)));
    for (const t of ts.slice(0, 120)) {
      const b = h('button', 'choice small-choice' + (chosen.has(t.id) ? ' sel' : ''), t.name);
      b.onclick = () => { if (chosen.has(t.id)) chosen.delete(t.id); else chosen.add(t.id); b.classList.toggle('sel'); };
      wrap.append(b);
    }
    if (!ts.length) wrap.append(h('p', 'muted small', 'Für dieses Fach gibt es noch keine Themen auf der Karte.'));
    topicsBox.append(wrap);
  };
  subj.onchange = () => { chosen.clear(); drawTopics(); };
  drawTopics();
  box.append(topicsBox);

  const save = h('button', 'btn primary wide', 'Speichern');
  save.onclick = () => {
    e.name = name.value.trim().slice(0, 80) || 'Prüfung';
    e.subject = subj.value; e.date = /^\d{4}-\d{2}-\d{2}$/.test(date.value) ? date.value : '';
    e.topics = [...chosen].filter(t => content.byTopic[t]);
    if (!e.date) { toast('Bitte ein Datum wählen.'); return; }
    if (isNew) exams().push(e);
    store.save();
    toast('Gespeichert.');
    navigate('/pruefen', { replace: true });
  };
  box.append(save);
  if (!isNew) {
    const del = h('button', 'link danger', 'Prüfung löschen');
    del.onclick = () => { if (!confirm(`„${e.name}“ löschen?`)) return; store.state.exams = exams().filter(x => x !== e); store.save(); navigate('/pruefen', { replace: true }); };
    const dw = h('div', 'center'); dw.append(del); box.append(dw);
  }
  view.append(box);
}

function label(text, el) { const w = h('label', 'field'); w.append(h('span', 'eyebrow', text), el); el.style.width = '100%'; return w; }
