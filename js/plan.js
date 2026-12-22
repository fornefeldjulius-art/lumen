// ZP10: amtliche Termine und der Fahrplan (nur Rechnen, gezeichnet wird in fahrplan.js).
// Termine stehen im Modul (data/modules/zp10-nrw.json, „termine“). Gibt es dort neue, braucht es keinen neuen Code.
import { store, dayNum, dayKey, keyToNum, weekday } from './store.js';
import { content } from './content.js';
import { topicStats, topicRelevant } from './learn.js';

export const GOAL = 10;      // so viele Aufgaben aus einem Thema müssen richtig sein
const REPEAT_WEEKS = 2;      // die letzten Wochen vor jeder Prüfung sind zum Wiederholen
export const LEAD_DAYS = 28; // ab dann tägliche Sprints
const S = () => store.state;
export const mondayOf = n => n - ((weekday(n) + 6) % 7);

// ---------- Termine ----------
// Modul mit Terminen, die zu Klasse und Bundesland passen und noch nicht alle vorbei sind
export function zpModule(today = dayNum()) {
  const p = S().profile;
  if (!p || p.stage !== 'sek1') return null;
  return content.modules.find(m => {
    const T = m.termine;
    return T && Array.isArray(T.liste) && p.grade === T.klasse && p.land === T.land
      && ((p.examTypes || []).some(x => ((m.suggest || {}).examTypes || []).includes(x)) || (p.modules || []).includes(m.id))
      && T.liste.some(t => keyToNum(examDate(t)) >= today);
  }) || null;
}
export const isZp = e => /\bZP\s?10\b|\bZAP\b|zentrale pr/i.test(e.name);
// Schon eingetragene Prüfung zu einem Termin: am richtigen Tag (auch Nachschreibtag) oder mit ZP10 im Namen
function examFor(t) {
  const own = S().exams.filter(e => e.date && e.subject === t.fach);
  return own.find(e => e.date === t.datum) || own.find(e => e.date === t.nach && isZp(e)) || own.find(e => isZp(e) && e.date.slice(0, 4) === t.datum.slice(0, 4)) || null;
}
function examDate(t) { const e = examFor(t); return e ? e.date : t.datum; }
// Alter Eintrag „ZP10“ ganz ohne Fach und Themen am selben Tag: wird ergänzt statt verdoppelt
const bareFor = t => S().exams.find(e => !e.subject && !e.topics.length && e.date === t.datum && isZp(e)) || null;

// Stand je Fach: 'da', 'anders' (anderes Datum eingetragen) oder 'fehlt'. Vergangene Termine fallen weg.
export function zpStatus(m, today = dayNum()) {
  return m.termine.liste.filter(t => keyToNum(t.datum) >= today).map(t => {
    const e = examFor(t);
    return { t, e, state: !e ? 'fehlt' : e.date === t.datum || e.date === t.nach ? 'da' : 'anders' };
  });
}
export function subjectItems(m, fach) {
  const topics = [], writing = [];
  for (const s of m.sections.filter(x => x.fach === fach)) {
    for (const id of s.topics || []) if (content.byTopic[id] && (content.taskList[id] || []).length && !topics.includes(id)) topics.push(id);
    for (const id of s.writing || []) if (content.writing.some(w => w.id === id) && !writing.includes(id)) writing.push(id);
  }
  return { topics, writing };
}
// Fehlende Termine eintragen und falsche Daten berichtigen. Rückgabe: Anzahl neuer und geänderter
export function enterDates(m, newId) {
  let neu = 0, geaendert = 0;
  for (const { t, e, state } of zpStatus(m)) {
    if (state === 'anders') { e.date = t.datum; geaendert++; }
    if (state !== 'fehlt') continue;
    const base = bareFor(t), topics = subjectItems(m, t.fach).topics;
    if (base) Object.assign(base, { name: t.name, subject: t.fach, topics, sprints: base.sprints || 1, lead: LEAD_DAYS });
    else S().exams.push({ id: newId(), name: t.name, subject: t.fach, date: t.datum, topics, kind: 'pruefung', sprints: 1, lead: LEAD_DAYS, log: {}, final: '', finalScore: null });
    neu++;
  }
  return { neu, geaendert };
}

// ---------- Fahrplan ----------
export function currentPlan(today = dayNum()) {
  const m = zpModule(today), p = S().plan;
  return m && p && p.modul === m.id && p.jahr === m.termine.jahr ? { m, p } : null;
}
const isWriting = id => !content.byTopic[id];
// Fortschritt eines Eintrags: richtige Aufgaben seit dem Start, egal ob im Fahrplan oder in der Tagesrunde geübt
export function itemState(id, since) {
  if (isWriting(id)) { const d = !!((S().writing || {})[id] || {}).done; return { n: d ? 1 : 0, goal: 1, done: d }; }
  const list = content.taskList[id] || [], goal = Math.min(GOAL, list.length);
  let n = 0;
  for (const t of list) { const r = S().tasks[t.id]; if (r && r.r === 1 && r.last != null && r.last >= since) n++; }
  return { n: Math.min(n, goal), goal, done: n >= goal };
}
// Prüfungen mit Tag und Montag ihrer Woche, die noch kommen
export function planExams(m, today = dayNum()) {
  return m.termine.liste.map(t => { const n = keyToNum(examDate(t)); return { t, day: n, week: mondayOf(n) }; }).filter(x => x.day >= today).sort((a, b) => a.day - b.day);
}
export function allItems(m) {
  return m.termine.liste.flatMap(t => { const { topics, writing } = subjectItems(m, t.fach); return [...topics, ...writing].map(id => ({ f: t.fach, t: id })); });
}

// Themen gleichmäßig auf die Wochen verteilen. Schwächere zuerst, sonst die Reihenfolge des Moduls. Schreibaufgaben dazwischen.
export function makePlan(m, { since = null, log = {} } = {}, today = dayNum()) {
  const from = since == null ? today : since;
  const weekend = [0, 6].includes(weekday(today)); // am Wochenende geht es erst am Montag los
  const items = [];
  let start = Infinity;
  for (const { t, week } of planExams(m, today)) {
    let w0 = mondayOf(today);
    if (weekend && week - w0 > 7) w0 += 7;
    start = Math.min(start, w0);
    const { topics, writing } = subjectItems(m, t.fach);
    const open = id => !itemState(id, from).done;
    const rank = id => (topicStats(id, today).fresh ? 0.3 : Math.round(topicStats(id, today).brightness * 5) / 5) - (topicRelevant(id) > 1 ? 1 : 0);
    const list = topics.filter(open).map((id, i) => [id, rank(id), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
    const ws = writing.filter(open), n = list.length;
    ws.forEach((id, i) => list.splice(Math.round((i + 1) * n / (ws.length + 1)) + i, 0, id));
    const weeks = Math.max(1, (week - w0) / 7 - REPEAT_WEEKS);
    list.forEach((id, i) => items.push({ w: w0 + 7 * Math.floor(i * weeks / list.length), f: t.fach, t: id }));
  }
  return { modul: m.id, jahr: m.termine.jahr, since: from, start: Number.isFinite(start) ? start : mondayOf(today), items, log };
}

// Alles für die Anzeige: Wochen von jetzt bis zur letzten Prüfung, dazu was aus früheren Wochen offen ist
export function planView({ m, p }, today = dayNum()) {
  const exams = planExams(m, today), left = new Set(exams.map(x => x.t.fach));
  const now = Math.max(mondayOf(today), p.start), last = exams.length ? exams[exams.length - 1].week : now;
  const topicsOf = w => p.items.filter(x => x.w === w && left.has(x.f)).map(x => ({ kind: isWriting(x.t) ? 'schreiben' : 'thema', f: x.f, id: x.t, ...itemState(x.t, p.since) }));
  const repeats = w => exams.filter(x => w >= p.start && x.week > w && x.week - w <= 7 * REPEAT_WEEKS)
    .flatMap(x => ['wdh', 'probe'].map(kind => { const key = `${kind}-${x.t.fach}-${w}`, done = !!(p.log || {})[key]; return { kind, f: x.t.fach, key, n: done ? 1 : 0, goal: 1, done }; }));
  const weeks = [];
  for (let w = now; w <= last; w += 7) weeks.push({ w, items: [...topicsOf(w), ...repeats(w)], exams: exams.filter(x => x.week === w) });
  const open = [];
  for (let w = p.start; w < now; w += 7) open.push(...topicsOf(w).filter(x => !x.done));
  // Prüfungen, die schon waren, zählen nicht mehr mit
  const all = allItems(m).filter(x => left.has(x.f));
  return { now, weeks, open, no: (now - p.start) / 7 + 1, count: (last - p.start) / 7 + 1, done: all.filter(x => itemState(x.t, p.since).done).length, total: all.length };
}

// Themen, die diese Woche dran und noch offen sind: Die Tagesrunde nimmt sie öfter
export function planTopicsNow(today = dayNum()) {
  const c = currentPlan(today);
  if (!c) return new Set();
  const now = mondayOf(today);
  return new Set(c.p.items.filter(x => x.w === now && !isWriting(x.t) && !itemState(x.t, c.p.since).done).map(x => x.t));
}
export const weekText = w => {
  const d = n => new Date(dayKey(n) + 'T12:00:00'), a = d(w), b = d(w + 6), mon = x => x.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  return `${a.getMonth() === b.getMonth() ? a.getDate() + '.' : mon(a)} bis ${mon(b)}`;
};
