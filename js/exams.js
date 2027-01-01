// Meine Prüfungen: Liste, Seite einer Prüfung und Formular. Die nächste steht mit Countdown auf der Startseite.
// In den letzten 14 Tagen vor einer Prüfung bekommt die Tagesrunde mehr Aufgaben aus ihren Themen (learn.js).
import { store, dayNum, dayKey, keyToNum } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, fold, empty, toast } from './ui.js';
import { navigate } from './nav.js';
import { FAECHER, TRAINING, fachName, profile } from './profile.js';
import { pickerTopics, examTopics, readiness, resetUnstartedRound, refreshUnlocks, buildSprint, HARD_DAYS } from './learn.js';
import { runSession } from './session.js';
import { workDue, workCard } from './focus.js';
import { startExam } from './review.js';
import { auswahlZu, terminVon, zielModul } from './plan.js';
import { probeRows } from './probe.js';
import { spickReady } from './spick.js';
export const KINDS = [['klassenarbeit', 'Klassenarbeit'], ['test', 'Test'], ['pruefung', 'Prüfung']];

export const newExamId = () => newId();
const exams = () => store.state.exams;
const newId = () => 'p' + Math.random().toString(36).slice(2, 9);
export const daysLeft = e => (e.date ? keyToNum(e.date) - dayNum() : null);
export function dayText(e) {
  const d = daysLeft(e);
  return d == null ? 'ohne Datum' : d < 0 ? 'vorbei' : d === 0 ? 'heute' : d === 1 ? 'morgen' : `in\u00a0${d}\u00a0Tagen`;
}

export function migrateExamDate() {
  // alter ZAP-Countdown wird zur ersten Prüfung in der Liste
  const d = store.state.settings.examDate;
  if (d && !exams().some(e => e.date === d)) {
    exams().push({ id: newId(), name: 'ZP10', subject: '', date: d, topics: [] });
    store.state.settings.examDate = '';
    store.save();
  }
}

// Nächste Prüfung. Mehrere am selben Tag: zuerst die, für die heute noch etwas offen ist, dann eine mit Spickzettel
export function nextExam() {
  const rang = e => { const due = workDue(e); return due && due.kurz ? 0 : spickReady(e) ? 1 : 2; };
  return exams().filter(e => e.date && daysLeft(e) >= 0).sort((a, b) => a.date.localeCompare(b.date) || rang(a) - rang(b))[0] || null;
}

export function subjectLabel(s) {
  if (!s) return '';
  return [...FAECHER, ...TRAINING].some(f => f[0] === s) ? fachName(s) : s;
}
const kindName = e => (KINDS.find(k => k[0] === e.kind) || KINDS[2])[1];
function formatDate(d) { return new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' }); }

// ---------- Liste ----------
// oben: Prüfungen, die schon oben auf der Seite stehen. Sie kommen hier nicht noch einmal vor.
export function examList(oben = []) {
  const sorted = exams().filter(e => !oben.includes(e)).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const line = e => row({
    title: e.name, value: dayText(e), onClick: () => navigate('/pruefung/' + e.id),
    sub: [kindName(e), e.date && daysLeft(e) >= 0 && examTopics(e).length ? `Bereit: ${Math.round(readiness(e) * 100)} %` : '', workDue(e) ? (daysLeft(e) === 1 ? 'Abschluss-Test offen' : 'Sprint offen') : '', e.rev && e.rev.note && daysLeft(e) < 0 ? `Note ${e.rev.note}` : ''].filter(Boolean).join(' · '),
  });
  const past = sorted.filter(e => daysLeft(e) != null && daysLeft(e) < 0);
  const open = sorted.filter(e => !past.includes(e));
  const out = [];
  if (open.length) out.push(group(oben.length ? 'Weitere Prüfungen' : 'Meine Prüfungen', open.map(line)));
  if (past.length) { const c = h('div', 'rows'); c.append(...past.reverse().map(line)); out.push(fold('Vergangene Prüfungen', c, past.length === 1 ? 'Eine Prüfung' : `${past.length} Prüfungen`)); }
  return out;
}

// ---------- „Was kam dran?“ nach der Prüfung ----------
const ASK_DAYS = 21; // so lange fragt die Seite „Prüfungen“ danach
// Zuletzt geschriebene Prüfung, zu der noch nichts eingetragen ist
export function askExam() {
  return exams().filter(e => e.date && !e.rev && daysLeft(e) < 0 && daysLeft(e) >= -ASK_DAYS).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
export function askCard(back) {
  const e = askExam();
  if (!e) return null;
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, `Wie lief „${e.name}“?`), h('p', 'muted small', 'Sag kurz, was schwierig war. Lumen übt es dann öfter. Das bleibt auf deinem Gerät.'));
  const b = h('button', 'btn wide', 'Kurz eintragen'); b.onclick = () => navigate('/pruefung/' + e.id);
  const no = h('button', 'link', 'Nicht eintragen'); no.setAttribute('aria-label', `Zu ${e.name} nichts eintragen`);
  no.onclick = () => { e.rev = { day: dayNum(), note: 0, hard: [] }; store.save(); navigate(back, { replace: true }); };
  const w = h('div', 'center'); w.append(no);
  c.append(b, w);
  return c;
}
// Formular auf der Seite einer vergangenen Prüfung
const SHOW = 12;
function lookBack(e, here) {
  const r = e.rev || { note: 0, hard: [] }, hard = [...r.hard];
  let note = r.note;
  const out = [];
  const nb = h('div', 'choices note-pick');
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const b = h('button', 'choice' + (n === note ? ' sel' : ''), String(n));
    b.setAttribute('aria-label', 'Note ' + n); b.setAttribute('aria-pressed', String(n === note));
    b.onclick = () => { note = note === n ? 0 : n; [...nb.children].forEach((x, i) => { x.classList.toggle('sel', i + 1 === note); x.setAttribute('aria-pressed', String(i + 1 === note)); }); };
    nb.append(b);
  }
  const g1 = h('section', 'group'); g1.append(h('h2', 'group-title', 'Note'), h('p', 'muted small', 'Freiwillig. Du kannst sie auch später nachtragen.'), nb);
  out.push(g1);
  const topics = examTopics(e);
  if (topics.length) {
    const tb = h('div', 'choices');
    const chip = t => {
      const b = h('button', 'choice small-choice' + (hard.includes(t.id) ? ' sel' : ''), t.name);
      b.setAttribute('aria-pressed', String(hard.includes(t.id)));
      b.onclick = () => { const i = hard.indexOf(t.id); if (i >= 0) hard.splice(i, 1); else hard.push(t.id); b.classList.toggle('sel', i < 0); b.setAttribute('aria-pressed', String(i < 0)); };
      return b;
    };
    const list = [...topics].sort((a, b) => hard.includes(b.id) - hard.includes(a.id)), first = Math.max(SHOW, hard.length);
    tb.append(...list.slice(0, first).map(chip));
    if (list.length > first) { const more = h('button', 'link', `Alle ${list.length} Themen zeigen`); more.onclick = () => { more.remove(); tb.append(...list.slice(first).map(chip)); }; tb.append(more); }
    const g2 = h('section', 'group'); g2.append(h('h2', 'group-title', 'Was war schwierig?'), h('p', 'muted small', 'Diese Themen kommen vier Wochen lang öfter in deine Tagesrunden.'), tb);
    out.push(g2);
  }
  const save = h('button', 'btn wide' + (e.rev ? '' : ' primary'), 'Note und Themen sichern');
  save.onclick = () => {
    e.rev = { day: dayNum(), note, hard };
    changed();
    toast(!hard.length ? 'Gespeichert.' : hard.length === 1 ? 'Gespeichert. Das Thema kommt jetzt öfter dran.' : `Gespeichert. ${hard.length} Themen kommen jetzt öfter dran.`);
    navigate(here, { replace: true });
  };
  out.push(save);
  return out;
}
function lookBackDone(e, here) {
  const c = h('div', 'card stack-s'), hard = e.rev.hard.map(id => content.byTopic[id]).filter(Boolean);
  const left = HARD_DAYS - (dayNum() - e.rev.day);
  c.append(h('h2', null, e.rev.note ? `Note ${e.rev.note}` : hard.length ? 'Das war schwierig' : 'Geschafft'));
  if (hard.length) {
    c.append(h('p', null, hard.map(t => t.name).join(' · ')), h('p', 'muted small', left > 0 ? `Kommt noch ${left === 1 ? 'einen Tag' : `${left} Tage`} lang öfter in deine Tagesrunden.` : 'Die vier Wochen mit mehr Übung sind vorbei.'));
    const b = h('button', 'btn primary wide', hard.length === 1 ? 'Dieses Thema üben' : 'Diese Themen üben');
    b.onclick = () => { const items = buildSprint(hard); if (items.length) runSession({ items, pause: { label: e.name }, onEnd: () => navigate(here, { replace: true }) }); else toast('Für diese Themen gibt es noch keine Aufgaben.'); };
    c.append(b);
  } else c.append(h('p', 'muted small', 'Du kannst Note und schwierige Themen jederzeit nachtragen.'));
  return c;
}

// ---------- Themen-Auswahl (Prüfung und Fokus) ----------
// chosen: Liste von Themen-IDs, wird direkt geändert. Zuerst der jetzige Stoff, darunter Themen aus früheren Klassen.
const FIRST = 10;
// leer: Zusatz, wenn es zum Fach nichts zu wählen gibt
export function topicPicker(subject, chosen, leer = '') {
  const { now, earlier } = pickerTopics(subject);
  const known = new Set([...now, ...earlier].map(t => t.id));
  // schon gewählte Themen, die in keiner Liste mehr stehen, bleiben sichtbar
  const rest = chosen.map(id => content.byTopic[id]).filter(t => t && !known.has(t.id));
  const chip = t => {
    const b = h('button', 'choice small-choice' + (chosen.includes(t.id) ? ' sel' : ''), t.name);
    b.setAttribute('aria-pressed', String(chosen.includes(t.id)));
    b.onclick = () => { const i = chosen.indexOf(t.id); if (i >= 0) chosen.splice(i, 1); else chosen.push(t.id); b.classList.toggle('sel', i < 0); b.setAttribute('aria-pressed', String(i < 0)); };
    return b;
  };
  const g = h('section', 'group');
  const wrap = h('div', 'choices');
  const sel = t => chosen.includes(t.id);
  const all = [...rest, ...now.filter(sel), ...now.filter(t => !sel(t))];
  g.append(h('h2', 'group-title', 'Themen'), h('p', 'muted small', !subject ? 'Wähle ein Fach oder einzelne Themen.' : all.length ? 'Ohne Auswahl zählt das ganze Fach.'
    : 'Für dieses Fach gibt es in deinem Stoff noch keine Aufgaben. ' + (earlier.length ? 'Du kannst Themen aus früheren Klassen wählen.' : leer)));
  const first = Math.max(FIRST, rest.length + now.filter(sel).length);
  wrap.append(...all.slice(0, first).map(chip));
  if (all.length > first) {
    const more = h('button', 'link', `Alle ${all.length} Themen zeigen`);
    more.onclick = () => { more.remove(); wrap.append(...all.slice(first).map(chip)); };
    wrap.append(more);
  }
  g.append(wrap);
  if (earlier.length) {
    const w = h('div', 'choices'); w.append(...earlier.map(chip));
    const f = fold('Themen aus früheren Klassen', w, earlier.length === 1 ? 'Ein Thema' : `${earlier.length} Themen`);
    f.open = earlier.some(sel);
    g.append(f);
  }
  return g;
}

// ---------- Seite einer Prüfung ----------
export function renderExamEdit(view, id) {
  const isNew = id === 'neu';
  const e = isNew ? { id: newId(), name: '', subject: '', date: '', topics: [], kind: 'klassenarbeit', sprints: 2, log: {}, final: '', finalScore: null } : exams().find(x => x.id === id);
  const box = h('div', 'stack fade-in');
  const back = ['/pruefen', 'Prüfungen'];
  if (!e) { box.append(pageHead('Prüfung', { back }), empty('Diese Prüfung gibt es nicht mehr.', 'Zu den Prüfungen', () => navigate('/pruefen'))); view.append(box); return; }
  if (isNew) { box.append(pageHead('Prüfung eintragen', { back }), ...examForm(e, true)); view.append(box); return; }

  box.append(pageHead(e.name, { back, sub: [kindName(e), subjectLabel(e.subject), e.date ? formatDate(e.date) : '', dayText(e)].filter(Boolean).join(' · ') }));
  const here = '/pruefung/' + e.id;
  const topics = examTopics(e);
  const open = !(daysLeft(e) < 0);
  if (open && topics.length) {
    if (e.date) box.append(workCard(e, () => navigate(here, { replace: true }), { name: false }));
    const mock = h('button', 'btn wide', 'Prüfungsmodus · 12 Aufgaben mit Timer');
    mock.onclick = () => startExam(topics, e.name, here, 12, null, auswahlZu(e));
    box.append(mock);
    if (spickReady(e)) box.append(group('', [row({ title: 'Spickzettel', sub: 'Das Wichtigste auf einer Seite', onClick: () => navigate('/spickzettel/' + e.id) })]));
    // Zentrale Prüfung: auch die Übungsprobe mit allen Teilen, in NRW die echte Generalprobe
    const a = terminVon(e), z = a && zielModul(), rows = z && z.id === a.m.id && z.klasse === profile().grade ? probeRows(z, [a.fach]) : [];
    if (rows.length) box.append(group('', rows));
  }
  if (!open) {
    if (!e.rev) box.append(...lookBack(e, here));
    else box.append(lookBackDone(e, here), fold('Note und schwierige Themen', lookBack(e, here), 'Ändern oder nachtragen'));
  }
  // Ist heute nichts zu üben, ist „Speichern“ der Haupt-Knopf
  const f = fold('Angaben ändern', examForm(e, false, open && !workDue(e)), topics.length ? 'Name, Datum, Themen, Sprints' : e.subject ? 'Für dieses Fach gibt es in deinem Stoff noch keine Aufgaben' : 'Wähle ein Fach oder Themen, dann kannst du dafür üben');
  f.open = open && !topics.length;
  box.append(f);
  view.append(box);
}

function examForm(e, isNew, main = true) {
  const out = [];
  // Art: Klassenarbeit, Test oder Prüfung
  let kind = e.kind || 'pruefung';
  const kindBox = h('div', 'choices');
  for (const [k, l] of KINDS) { const b = h('button', 'choice' + (k === kind ? ' sel' : ''), l); b.onclick = () => { kind = k; kindBox.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); }; kindBox.append(b); }
  out.push(field('Art', kindBox, 'div'));
  const name = h('input', 'answer-input small-input'); name.placeholder = 'z. B. Mathearbeit Nr. 3'; name.maxLength = 80; name.value = e.name;
  name.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); name.blur(); } });
  const subj = h('select', 'date-input');
  // „Mehrere Fächer“ wird ohne Fach gespeichert, dann müssen Themen gewählt sein
  const MIX = '*', bare = !e.subject && !e.topics.length;
  subj.append(new Option('Fach wählen …', ''), new Option('Mehrere Fächer', MIX));
  const p = profile();
  for (const [fid, fname] of FAECHER) subj.append(new Option(fname + (p.subjects.includes(fid) ? '' : ' (nicht gewählt)'), fid));
  for (const s of store.state.own.subjects) subj.append(new Option(s.name, s.name));
  if (e.subject && ![...subj.options].some(o => o.value === e.subject)) subj.append(new Option(subjectLabel(e.subject), e.subject)); // z. B. gelöschtes eigenes Fach
  subj.value = e.subject || (e.topics.length ? MIX : '');
  const subjectId = () => (subj.value === MIX ? '' : subj.value);
  let shown = subjectId();
  const date = h('input', 'date-input'); date.type = 'date'; date.value = e.date;
  out.push(field('Name', name), field('Fach', subj), field('Datum', date));

  const topicsBox = h('div');
  const chosen = [...e.topics];
  const drawTopics = () => topicsBox.replaceChildren(topicPicker(subjectId(), chosen, 'Lumen zählt dann nur die Tage bis zum Termin.'));
  subj.onchange = () => { if (subjectId() === shown) return; shown = subjectId(); chosen.length = 0; drawTopics(); };
  drawTopics();
  out.push(topicsBox);
  // Arbeits-Modus: wie oft am Tag ein kurzer Sprint (5 Minuten) bis zum Termin
  let sprints = e.sprints || 0;
  const sp = h('div', 'choices');
  for (const [v, l] of [[0, 'Aus'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]) {
    const b = h('button', 'choice small-choice' + (v === sprints ? ' sel' : ''), l);
    b.onclick = () => { sprints = v; sp.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); };
    sp.append(b);
  }
  const spWrap = h('section', 'group');
  spWrap.append(h('h2', 'group-title', 'Sprints pro Tag'), h('p', 'muted small', 'Je 5 Minuten aus diesen Themen. Am Tag davor kommt ein Abschluss-Test.'), sp);
  // Bei weit entfernten Prüfungen beginnen die Sprints erst später (beim Eintragen amtlicher Termine gesetzt)
  let lead = e.lead || 0;
  if (lead) {
    const lc = h('div', 'choices');
    for (const [v, l] of [[lead, `${Math.round(lead / 7)} Wochen vorher`], [0, 'Ab heute']]) {
      const b = h('button', 'choice small-choice' + (v === lead ? ' sel' : ''), l);
      b.onclick = () => { lead = v; lc.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); };
      lc.append(b);
    }
    spWrap.append(h('p', 'muted small', 'Beginn der Sprints'), lc);
  }
  out.push(spWrap);

  const save = h('button', 'btn wide' + (main ? ' primary' : ''), 'Speichern');
  save.onclick = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { toast('Bitte ein Datum wählen.'); return; }
    if (date.value < dayKey() && date.value !== e.date) { toast('Das Datum liegt in der Vergangenheit.'); return; }
    const topics = chosen.filter(t => content.byTopic[t]);
    // Alte Einträge ohne Fach und Themen darf man weiter ändern, dort steht schon ein Hinweis
    if (!subjectId() && !topics.length && (isNew || !bare)) { toast('Wähle ein Fach oder Themen, sonst kann Lumen nicht dafür üben.'); return; }
    Object.assign(e, { name: name.value.trim().slice(0, 80) || 'Prüfung', subject: subjectId(), date: date.value, topics, kind, sprints, lead });
    if (e.rev && daysLeft(e) >= 0) e.rev = null; // Nachschreibtermin: danach wird neu gefragt
    e.log = e.log || {}; e.final = e.final || ''; e.finalScore = e.finalScore ?? null;
    if (isNew) exams().push(e);
    changed();
    toast('Gespeichert.');
    navigate('/pruefen', { replace: true });
  };
  out.push(save);
  if (!isNew) {
    const del = h('button', 'link danger', 'Prüfung löschen');
    del.onclick = () => { if (!confirm(`„${e.name}“ löschen?`)) return; store.state.exams = exams().filter(x => x !== e); changed(); navigate('/pruefen', { replace: true }); };
    const dw = h('div', 'center'); dw.append(del); out.push(dw);
  }
  return out;
}
// Karte und heutige Runde richten sich sofort nach den Prüfungen
export function changed() { resetUnstartedRound(); refreshUnlocks(); store.save(); }

export function field(text, el, tag = 'label') { const w = h(tag, 'field'); w.append(h('span', 'group-title', text), el); return w; }
