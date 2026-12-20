// Lernlogik: verteiltes Wiederholen, Wert pro Thema (wie Elo beim Schach), Helligkeit, Tagesrunde.
import { store, dayNum, dayKey, weekday, keyToNum } from './store.js';
import { content } from './content.js';
import { classify } from './modus.js';
import { F, Rating, State } from './fsrs.js';

export const INTERVALS = [1, 3, 7, 14, 30];      // alte feste Abstände (nur noch für die Übernahme alter Stände)
export const LEVEL_D = { 1: 900, 2: 1100, 3: 1300 }; // Schwierigkeit der Stufen als Wert
const START_R = 850;
const UNLOCK_AT = 0.4;   // so hell müssen die Grundlagen leuchten

const S = () => store.state;

export function topicRec(id) {
  return S().topics[id] || (S().topics[id] = { R: START_R, last: null, n: 0 });
}
export function taskRec(id) { return S().tasks[id]; }

// ---------- FSRS: Wann kommt eine Aufgabe wieder? ----------
// ts-fsrs plant jede Aufgabe einzeln nach Stabilität und Schwierigkeit (Ziel: 90 % Abrufwahrscheinlichkeit).
const scheduler = F.fsrs(F.generatorParameters({ request_retention: 0.9, maximum_interval: 365, enable_fuzz: true, enable_short_term: false }));
export const GRADE = { gewusst: Rating.Good, muehe: Rating.Hard, nicht: Rating.Again };
const DAY = 86400000;
// Mittag des Tages n in Ortszeit (dayNum zählt Ortstage)
const dayToDate = n => new Date(n * DAY + new Date().getTimezoneOffset() * 60000 + 12 * 3600000);
const r4 = x => Math.round(x * 10000) / 10000;
function toCard(f) {
  return { due: new Date(f.du), stability: f.s, difficulty: f.d, scheduled_days: f.sd, learning_steps: 0, reps: f.rp, lapses: f.lp, state: f.st, last_review: f.lr ? new Date(f.lr) : undefined, elapsed_days: 0 };
}
function fromCard(c) {
  return { s: r4(c.stability), d: r4(c.difficulty), st: c.state, rp: c.reps, lp: c.lapses, sd: c.scheduled_days, lr: c.last_review ? +new Date(c.last_review) : null, du: +new Date(c.due) };
}
// Übernahme alter Stände (feste Abstände 1–30 Tage): so gut wie möglich in eine FSRS-Karte übersetzen
export function legacyCard(rec) {
  const last = rec.last == null ? dayNum() : rec.last;
  const ok = rec.r === 1 && rec.c > 0;
  const interval = ok ? INTERVALS[Math.max(0, rec.i)] : 1;
  const errRate = rec.n ? 1 - rec.c / rec.n : 0.5;
  return {
    due: dayToDate(rec.due != null ? rec.due : last + interval), stability: interval, difficulty: Math.min(10, Math.max(1, 3 + 6 * errRate)),
    scheduled_days: Math.max(1, (rec.due != null ? rec.due : last + interval) - last), learning_steps: 0, reps: rec.n, lapses: Math.max(0, rec.n - rec.c),
    state: rec.c === 0 ? Stt.Learning : ok ? Stt.Review : Stt.Relearning, last_review: dayToDate(last), elapsed_days: 0,
  };
}
const Stt = State;
function cardOf(rec, now) {
  if (rec && rec.f) return toCard(rec.f);
  if (rec && rec.n) return legacyCard(rec);
  return F.createEmptyCard(now);
}
// alle alten Einträge einmal umstellen (beim Start)
export function migrateToFsrs() {
  let n = 0;
  for (const rec of Object.values(S().tasks)) {
    if (rec.f || !rec.n) continue;
    rec.f = fromCard(legacyCard(rec));
    if (rec.L == null) rec.L = rec.c > 0 ? (rec.g >= 4 ? 2 : 1) : 0;
    n++;
  }
  if (n) store.save();
  return n;
}
function applyGrade(rec, before, now, grade) {
  const c = scheduler.next(before, now, grade).card;
  // „Nicht gewusst“: morgen wieder (ein Wiederholungsschritt), FSRS rechnet danach mit der neuen Stabilität weiter
  if (grade === GRADE.nicht) { c.due = dayToDate(dayNum(now) + 1); c.scheduled_days = 1; }
  rec.f = fromCard(c);
  rec.due = Math.max(dayNum(now) + 1, dayNum(new Date(c.due)));
  // für alte Stellen, die noch einen Abstandsindex erwarten
  rec.i = INTERVALS.reduce((k, d, j) => (c.scheduled_days >= d ? j : k), 0);
}
// Abrufwahrscheinlichkeit einer Aufgabe zum Zeitpunkt „when“ (0 … 1)
export function recall(rec, when = new Date()) {
  if (!rec || !rec.n) return 0;
  try { return Math.max(0, Math.min(1, scheduler.retrievability(cardOf(rec, when), when, false))); } catch { return 0; }
}

// ---------- Album „Eingebrannt“: Stufen pro Aufgabe ----------
// 0 Neu · 1 Gelernt (einmal richtig) · 2 Gefestigt (richtig nach ≥ 30 Tagen Abstand)
// 3 Sicher (≥ 90 Tage) · 4 Eingebrannt (≥ 180 Tage, als freie Antwort eingetippt)
export const LEVELS = ['Neu', 'Gelernt', 'Gefestigt', 'Sicher', 'Eingebrannt'];
function levelAfter(L, gap, free) {
  let l = Math.max(L, 1);
  if (gap >= 30) l = Math.max(l, 2);
  if (gap >= 90) l = Math.max(l, 3);
  if (gap >= 180 && free) l = 4;
  return l;
}

// Freie Antwort: Aufgaben, die man eintippen kann (Zahl, Kurzantwort, Auswahl mit kurzer Antwort)
const MEMORY_TYPES = ['digits', 'pattern', 'sequence', 'pairs', 'chain', 'memo'];
export function freeVersion(task) {
  if (!task || MEMORY_TYPES.includes(task.type)) return null;
  if (task.type === 'number' || task.type === 'short') return task;
  if (task.type === 'gap' && !task.options) return task;
  if ((task.type === 'mc' || (task.type === 'gap' && task.options)) && !task.code) {
    const right = task.options[task.answer];
    if (typeof right !== 'string' || right.length > 32 || /…|\n/.test(right)) return null;
    return { ...task, type: 'gap', options: undefined, fills: undefined, accept: [right], placeholder: 'Antwort eintippen', free: true };
  }
  return null;
}
// Für die höheren Stufen fragt die App bewusst frei ab: schon gelernt und ≥ 30 Tage nicht gesehen
export function wantsFree(task, today = dayNum()) {
  const r = S().tasks[task.id];
  if (!r || (r.L || 0) < 1 || r.last == null || today - r.last < 30) return false;
  return !!freeVersion(task);
}

// ---------- Antwort verbuchen ----------
let pending = null; // letzte Antwort, damit die Selbstbewertung sie noch ändern kann
export function recordAnswer(task, ok, extra = {}) {
  const now = new Date();
  const today = dayNum(now);
  const st = S();
  const prev = st.tasks[task.id];
  const undo = { rec: prev ? JSON.parse(JSON.stringify(prev)) : null, topic: { ...topicRec(task.topic) } };
  const rec = prev ? { ...prev } : { i: -1, due: today, last: null, n: 0, c: 0, r: 0, g: 0, L: 0 };
  const gap = rec.last == null ? 0 : today - rec.last;
  const before = cardOf(rec, now);
  const L0 = rec.L || 0;
  if (ok) { rec.c++; rec.L = levelAfter(L0, gap, !!extra.free); }
  applyGrade(rec, before, now, ok ? GRADE.gewusst : GRADE.nicht);
  rec.last = today;
  rec.n++;
  rec.r = ok ? 1 : 0;
  st.tasks[task.id] = rec;
  pending = { id: task.id, before, now, ok, L0, undo, task, extra };

  // Wert des Themas anpassen
  const t = topicRec(task.topic);
  const D = LEVEL_D[task.lv] || 1000;
  const E = 1 / (1 + Math.pow(10, (D - t.R) / 400));
  const K = t.n < 20 ? 40 : 24;
  t.R = Math.round(Math.max(600, Math.min(1800, t.R + K * ((ok ? 1 : 0) - E))));
  t.n++;
  t.last = today;
  store.save();
  return rec;
}
// Selbstbewertung nach einer richtigen Antwort: „Sofort gewusst“, „Mit Mühe“, „Nicht gewusst“
export function rateLast(taskId, grade) {
  if (!pending || pending.id !== taskId) return false;
  const rec = S().tasks[taskId];
  if (!rec) return false;
  applyGrade(rec, pending.before, pending.now, grade);
  if (grade === GRADE.nicht) { rec.r = 0; rec.L = pending.L0; } // geraten zählt nicht für das Album
  else rec.r = 1;
  store.save();
  return true;
}

// „Ich habe mich vertippt“: die falsche Antwort zurücknehmen und als „Mit Mühe“ werten
export function typoFix(taskId) {
  if (!pending || pending.id !== taskId || pending.ok) return false;
  const { undo, task, extra } = pending;
  const st = S();
  if (undo.rec) st.tasks[taskId] = undo.rec; else delete st.tasks[taskId];
  st.topics[task.topic] = undo.topic;
  recordAnswer(task, true, extra);
  rateLast(taskId, GRADE.muehe);
  return true;
}

// Schwere Aufgabe: Stufe 3 oder voraussichtlich unter 40 % Erfolg (nach dem Wert des Themas)
export function isHard(task) {
  if (!task || !task.lv) return false;
  if (task.lv >= 3) return true;
  const t = S().topics[task.topic];
  const R = t ? t.R : START_R;
  return 1 / (1 + Math.pow(10, ((LEVEL_D[task.lv] || 1000) - R) / 400)) < 0.4;
}

// ---------- Fehlerheft ----------
// Alle Aufgaben, deren letzte Antwort falsch war. Wer sie später richtig beantwortet, ist sie los.
export function mistakes() {
  const out = [];
  for (const [id, r] of Object.entries(S().tasks)) {
    const t = content.tasks[id];
    if (!t || r.r || !r.n || MEMORY_TYPES.includes(t.type) || content.byTopic[t.topic].special) continue;
    out.push({ id, task: t, wrong: Math.max(1, r.n - r.c), last: r.last });
  }
  return out.sort((a, b) => (b.last || 0) - (a.last || 0) || b.wrong - a.wrong);
}

// ---------- Helligkeit eines Themas ----------
// Nach FSRS: mittlere Abrufwahrscheinlichkeit der geübten Aufgaben für morgen
// („Wie viel weißt du morgen noch?“), mal Abdeckung (ab 6 geübten Aufgaben voll).
export function topicStats(id, today = dayNum()) {
  const list = content.taskList[id] || [];
  const t = S().topics[id];
  const when = new Date(dayToDate(today).getTime() + DAY);
  let seen = 0, due = 0, sumR = 0;
  for (const task of list) {
    const r = S().tasks[task.id];
    if (!r || !r.n) continue;
    seen++;
    if (r.due <= today) due++;
    sumR += recall(r, when);
  }
  const R = t ? t.R : START_R;
  if (!t || t.last == null || seen === 0) {
    return { R, skill: 0, retention: 0, brightness: 0, due, seen, total: list.length, last: null, faded: false, fresh: true };
  }
  const retention = sumR / seen;
  const cover = clamp(seen / 6);
  const skill = 0.5 * clamp((R - 850) / 350) + 0.5 * cover;
  const brightness = clamp(retention * cover);
  return { R, skill, retention, brightness, due, seen, total: list.length, last: t.last, faded: retention < 0.8, fresh: false };
}

export function subjectStats(subjectId, today = dayNum()) {
  const ts = content.topics.filter(t => t.subject === subjectId && isUnlocked(t.id));
  if (!ts.length) return { brightness: 0, due: 0 };
  let b = 0, due = 0;
  for (const t of ts) { const s = topicStats(t.id, today); b += s.brightness; due += s.due; }
  return { brightness: b / ts.length, due };
}

// ---------- Wachsen der Karte ----------
export function isUnlocked(id) {
  const t = content.byTopic[id];
  if (!t) return false;
  if (!t.requires || t.requires.length === 0 || S().unlocked.includes(id)) return true;
  // Kindermodus: Themen der eigenen und früherer Klassen sind sofort offen
  const p = S().profile;
  return kidMode() && t.stufe === 'grundschule' && t.grades && p && t.grades[0] <= p.grade;
}
export function refreshUnlocks() {
  const fresh = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of content.topics) {
      if (isUnlocked(t.id)) continue;
      if (t.requires.every(r => isUnlocked(r) && topicStats(r).brightness >= UNLOCK_AT)) {
        S().unlocked.push(t.id);
        fresh.push(t.id);
        changed = true;
      }
    }
  }
  if (fresh.length) store.save();
  return fresh;
}
export function unlockHint(id) {
  const t = content.byTopic[id];
  return (t.requires || []).map(r => content.byTopic[r].name).join(', ');
}

// ---------- Aufgaben auswählen ----------
export function targetLevel(topicId) {
  const R = topicRec(topicId).R + 100; // ein Stück über dem eigenen Niveau
  let best = 1, bd = Infinity;
  for (const lv of [1, 2, 3]) { const d = Math.abs(LEVEL_D[lv] - R); if (d < bd) { bd = d; best = lv; } }
  return best;
}

// Unterwegs: nur Kopf-Aufgaben. Am Schreibtisch: Kopf und Papier (Standard).
export const onTheGo = () => (S().settings || {}).place === 'unterwegs';
export const isPaperTask = t => classify(t) === 'papier';
let headOnly = false; // gilt beim Bauen der Tagesrunde

export function pickTask(topicId, used, opts = {}) {
  const today = dayNum();
  const lvT = targetLevel(topicId);
  let best = null, bs = -Infinity;
  for (const task of content.taskList[topicId] || []) {
    if (used.has(task.id)) continue;
    if ((opts.head || headOnly) && isPaperTask(task)) continue;
    const r = S().tasks[task.id];
    if (opts.unseen && r) continue;
    if (opts.dueOnly && !(r && r.due <= today)) continue;
    let s = -Math.abs(task.lv - lvT) * 10 + Math.random() * 4;
    if (r && r.due <= today) s += 8;           // fällig
    if (r && r.r === 0) s += 6;                // zuletzt falsch
    if (!r) s += 3;                            // neu
    if (r && r.due > today) s -= 12 + (r.due - today); // nicht fällig: nur wenn nötig
    if (s > bs) { bs = s; best = task; }
  }
  return best;
}

function weighted(items, weightFn) {
  const ws = items.map(weightFn);
  const sum = ws.reduce((a, b) => a + b, 0);
  if (sum <= 0) return items[Math.floor(Math.random() * items.length)];
  let x = Math.random() * sum;
  for (let k = 0; k < items.length; k++) { x -= ws[k]; if (x <= 0) return items[k]; }
  return items[items.length - 1];
}

function prio(topicId) {
  const t = content.byTopic[topicId];
  return (content.bySubject[t.subject] || {}).priority || 1;
}

// ---------- Profil: Relevanz eines Themas ----------
// 1 = normal, kleiner = außerhalb von Klasse/Schulform/Fächern, größer = angekreuzte Schwierigkeit.
// Kindermodus: Klasse 1–4 (abschaltbar im Eltern-Bereich). Dann gibt es nur Grundschul-Themen, sonst keine.
export function kidMode() { const p = S().profile; return !!p && p.grade <= 4 && p.kidMode !== false; }
export function visibleTopic(t) {
  if (!t) return false;
  if (t.own) return true;
  if (kidMode()) return t.stufe === 'grundschule';
  const st = (S().profile || {}).stage;
  // Studium: Studienpakete plus Logik, Gedächtnis, Allgemeinwissen. Schule: alles außer Grundschule und Studium.
  if (st === 'studium') return t.stufe === 'studium' || ['lo', 'ge', 'aw'].includes(t.subject);
  return t.stufe !== 'grundschule' && t.stufe !== 'studium';
}
export function topicFach(t) { return t.fach || (['de', 'ma', 'en', 'lo', 'ge', 'aw'].includes(t.subject) ? t.subject : null); }
// Gehört das Thema zu einem gewählten Fach? Eigener Stoff und Themen ohne Fach (z. B. Studienpakete) immer.
export function topicChosen(t) {
  if (!t || t.own) return true;
  const p = S().profile;
  if (!p) return true;
  const f = topicFach(t);
  return !f || p.subjects.includes(f) || (t.subject === 'aw' && p.subjects.includes('aw'));
}
export const fachChosen = f => { const p = S().profile; return !p || p.subjects.includes(f); };
export function topicRelevant(id) {
  const t = content.byTopic[id];
  if (!t || !visibleTopic(t)) return 0;
  const p = S().profile;
  if (!p || t.own) return t.own ? 1.2 : 1;
  // nur gewählte Fächer: andere kommen gar nicht in die Runde
  if (!topicChosen(t)) return 0;
  let w = 1;
  const fach = topicFach(t);
  if (t.grades) {
    if (p.grade < t.grades[0]) { if (kidMode()) return 0; w *= 0.25; } // Kinder bekommen nichts aus höheren Klassen
    else if (p.grade > t.grades[1]) w *= 0.6;
  }
  if (t.schools && !t.schools.includes('all') && !t.schools.includes(p.school)) w *= 0.4;
  const diffs = (p.difficulties || {})[fach] || [];
  if (t.skills && t.skills.some(k => diffs.includes(k))) w *= 2;
  return w;
}
export function inFocus(id) { return topicRelevant(id) >= 0.5; }

// Prüfungen in den nächsten 14 Tagen ziehen ihre Themen nach vorne
export function examBoost(id, today = dayNum()) {
  const t = content.byTopic[id];
  let b = 1;
  for (const e of S().exams || []) {
    if (!e.date) continue;
    const d = Math.floor(Date.parse(e.date + 'T00:00:00Z') / 86400000) - today;
    if (d < 0 || d > 14) continue;
    if (e.topics.length ? e.topics.includes(id) : (t && (topicFach(t) === e.subject || t.subject === e.subject))) b = Math.max(b, 4);
  }
  return b;
}

function normalPool() {
  return content.topics.filter(t => isUnlocked(t.id) && !t.special && (content.taskList[t.id] || []).length && topicRelevant(t.id) > 0.1);
}

// geschätzte Dauer einer Aufgabe in Sekunden
const DUR = { mc: 30, gap: 30, tf: 40, error: 30, number: 45, match: 60, order: 60, short: 90, digits: 45, pattern: 40, write: 360, sequence: 45, pairs: 90, chain: 40, memo: 60 };
export function estimate(task, firstOfText = false) {
  let s = DUR[task.type] || 40;
  if (task.text) s += firstOfText ? 150 : 15;
  if (task.listen) s += 40;
  return s;
}

// Tiefen-Aufgabe des Tages: abwechselnd Lesetext mit Fragen oder kleine Schreibaufgabe
function deepItems(today, used, maxSecs) {
  const relevantTopics = content.topics.filter(t => isUnlocked(t.id) && topicRelevant(t.id) >= 0.5);
  const reading = () => {
    const byText = {};
    for (const t of relevantTopics) for (const task of content.taskList[t.id]) if (task.text) (byText[task.text] = byText[task.text] || []).push(task);
    const texts = Object.entries(byText);
    if (!texts.length) return null;
    // am längsten nicht gelesener Text, Deutsch bevorzugt
    texts.sort(([, a], [, b]) => score(a) - score(b));
    function score(tasks) {
      const last = Math.max(-1, ...tasks.map(x => (S().tasks[x.id] || {}).last ?? -1));
      const due = tasks.filter(x => (S().tasks[x.id] || { due: Infinity }).due <= today).length;
      return last - due * 5 - (prio(tasks[0].topic) > 1 ? 2 : 0) + Math.random();
    }
    const [, tasks] = texts[0];
    let secs = 0; const out = [];
    for (const task of tasks) { const e = estimate(task, !out.length); if (secs + e > maxSecs && out.length >= 2) break; out.push(task); secs += e; }
    return { tasks: out, secs, kind: 'read' };
  };
  const writing = () => {
    if (headOnly) return null; // Schreibaufgaben brauchen den Schreibtisch
    const cands = relevantTopics.flatMap(t => content.taskList[t.id].filter(x => x.type === 'write'));
    if (!cands.length) return null;
    cands.sort((a, b) => ((S().tasks[a.id] || {}).last ?? -1) - ((S().tasks[b.id] || {}).last ?? -1) + (Math.random() - 0.5));
    const lvT = targetLevel(cands[0].topic);
    const task = cands.slice(0, 6).sort((a, b) => Math.abs(a.lv - lvT) - Math.abs(b.lv - lvT))[0];
    return { tasks: [task], secs: estimate(task), kind: 'write' };
  };
  const first = today % 2 === 0 ? reading : writing, second = first === reading ? writing : reading;
  const d = first() || second();
  if (!d) return null;
  d.tasks.forEach(t => used.add(t.id));
  return d;
}

// Tagesrunde nach Zeit (Standard 20 Minuten): 40 % fällig, 40 % Schwachstellen, 20 % neu,
// dazu ein Gedächtnisspiel und jeden Tag eine Tiefen-Aufgabe. Sonntags Wochen-Check.
export function buildRound(opts = {}) {
  headOnly = onTheGo();
  try { return buildRoundInner(opts); } finally { headOnly = false; }
}
function buildRoundInner({ bonus = false } = {}) {
  const today = dayNum();
  const p = S().profile;
  const budget = (bonus ? 5 : (p && p.minutes) || 20) * 60;
  const used = new Set();
  const items = [];
  const perTopic = {};
  let spent = 0, heavy = 0;
  const add = (task, kind) => {
    if (!task || used.has(task.id)) return false;
    used.add(task.id);
    if (task.text) return false; // Lesetexte kommen nur als Block in der Tiefen-Aufgabe
    const isHeavy = !!task.listen;
    if (isHeavy && heavy >= 2) return false;
    if (task.type === 'write') return false; // Schreiben nur als Tiefen-Aufgabe
    const e = estimate(task, true);
    if (spent + e > budget + 20) return false;
    if (isHeavy) heavy++;
    items.push({ id: task.id, kind }); perTopic[task.topic] = (perTopic[task.topic] || 0) + 1; spent += e;
    return true;
  };
  const pool = normalPool();
  const poolIds = new Set(pool.map(t => t.id));
  const weight = id => prio(id) * topicRelevant(id) * examBoost(id, today);

  // Fokus (nie automatisch, nur wenn selbst gewählt)
  const focus = !bonus && !kidMode() ? focusState(today) : null;
  // Tiefen-Aufgabe (nicht in der Bonusrunde, nicht im Fokus)
  let deep = null;
  if (!bonus && !kidMode() && !focus) {
    deep = deepItems(today, used, Math.min(420, budget * 0.4));
    if (deep) spent += deep.secs;
  }
  // Gedächtnisspiel (misst die Gedächtnisspanne); nicht während eines Fokus
  const mem = content.topics.find(t => t.special === 'memory-digits' && isUnlocked(t.id));
  if (mem && !bonus && !kidMode() && fachChosen('ge') && !focus) add(pickTask(mem.id, used), 'memory');

  const rest = budget - spent;
  let kind = 'day';
  let guard = 0;
  let fillPool = pool;
  if (focus) {
    // Fokus: etwa 80 % aus den Fokus-Themen, der Rest fällige Wiederholungen aus anderen Fächern („Nur Fokus“: 100 %)
    kind = 'focus';
    const ft = focusTopics(focus).filter(t => (content.taskList[t.id] || []).length);
    const ftIds = new Set(ft.map(t => t.id));
    if (ft.length) {
      const goal = spent + rest * (focus.only ? 1 : 0.8);
      while (spent < goal - 20 && guard++ < 150) {
        const t = weighted(ft, c => 1.25 - topicStats(c.id, today).brightness);
        add(pickTask(t.id, used), 'focus');
      }
      guard = 0;
      fillPool = ft;
    }
    if (!focus.only) {
      const due = Object.entries(S().tasks).filter(([id, r]) => content.tasks[id] && !ftIds.has(content.tasks[id].topic) && poolIds.has(content.tasks[id].topic) && r.due <= today)
        .map(([id, r]) => ({ task: content.tasks[id], score: today - r.due + Math.random() })).sort((a, b) => b.score - a.score);
      for (const d of due) { if (spent >= budget - 25) break; add(d.task, 'due'); }
    }
  }
  if (!bonus && !focus && weekday(today) === 0) {
    // Sonntag: Wochen-Check
    const week = [];
    for (const [id, r] of Object.entries(S().tasks)) {
      const task = content.tasks[id];
      if (!task || !poolIds.has(task.topic) || r.last == null || r.last < today - 6) continue;
      week.push({ task, score: (r.r ? 0 : 5) + (4 - Math.max(0, r.i)) + Math.random() * 3 });
    }
    if (week.length >= 8) {
      kind = 'week';
      week.sort((a, b) => b.score - a.score);
      for (const w of week) { if (spent >= budget - 25) break; add(w.task, 'week'); }
    }
  }
  if (kind === 'day' && !bonus) {
    // 0) anstehende Prüfung in den nächsten 14 Tagen: etwa ein Drittel der Zeit für ihre Themen
    const examTopics = pool.filter(t => examBoost(t.id, today) > 1);
    if (examTopics.length) {
      const goal = spent + rest * 0.33;
      while (spent < goal && guard++ < 60) add(pickTask(weighted(examTopics, c => 1).id, used), 'exam');
      guard = 0;
    }
  }
  if (kind === 'day') {
    // 1) fällige Wiederholungen
    const due = [];
    for (const [id, r] of Object.entries(S().tasks)) {
      const task = content.tasks[id];
      if (!task || !poolIds.has(task.topic) || r.due > today) continue;
      due.push({ task, score: (today - r.due) + 3 * Math.log2(weight(task.topic) + 0.5) + Math.random() });
    }
    due.sort((a, b) => b.score - a.score);
    const dueGoal = spent + rest * 0.4;
    for (const d of due) { if (spent >= dueGoal) break; add(d.task, 'due'); }
    // 2) Schwachstellen
    const stats = Object.fromEntries(pool.map(t => [t.id, topicStats(t.id, today)]));
    const weakGoal = spent + rest * 0.4;
    while (spent < weakGoal && guard++ < 80) {
      const cands = pool.filter(t => (perTopic[t.id] || 0) < (examBoost(t.id, today) > 1 ? 7 : 3));
      if (!cands.length) break;
      const t = weighted(cands, c => (1.1 - stats[c.id].brightness) * weight(c.id) * (stats[c.id].seen ? 1.4 : 1));
      add(pickTask(t.id, used), 'weak');
    }
    // 3) Neues
    guard = 0;
    while (spent < budget - 25 && guard++ < 60) {
      const cands = pool.filter(t => (content.taskList[t.id] || []).some(x => !S().tasks[x.id] && !used.has(x.id) && x.type !== 'write'));
      if (!cands.length) break;
      const t = weighted(cands, c => weight(c.id) * ((perTopic[c.id] || 0) ? 0.6 : 1));
      add(pickTask(t.id, used, { unseen: true }), 'new');
    }
  }
  // Auffüllen
  guard = 0;
  while (spent < budget - 25 && guard++ < 80 && fillPool.length) {
    const t = weighted(fillPool, c => weight(c.id));
    add(pickTask(t.id, used), 'fill');
  }

  // Reihenfolge: gemischt, Tiefen-Aufgabe nach etwa einem Drittel als Block
  const mixed = interleave(items);
  if (deep) mixed.splice(Math.min(mixed.length, Math.round(mixed.length / 3)), 0, ...deep.tasks.map(t => ({ id: t.id, kind: 'deep' })));
  const riddle = bonus || kidMode() || !fachChosen('lo') ? null : riddleOfDay(today);
  const round = {
    date: dayKey(today),
    kind: bonus ? 'bonus' : kind,
    minutes: Math.round((spent + (riddle ? 60 : 0)) / 60),
    items: mixed,
    idx: 0,
    results: [],
    riddle: riddle ? { id: riddle.id, done: false, ok: null } : null,
    before: snapshotBrightness(),
    started: Date.now(),
  };
  if (bonus) { S().bonus = { date: round.date }; store.save(); return round; }
  S().round = round;
  store.save();
  return round;
}

function interleave(items) { return mixTopics(items); }

// Themen mischen: nie dasselbe Thema direkt hintereinander und möglichst auch nicht dasselbe Fach,
// solange es sich vermeiden lässt (verschachteltes Üben statt Blöcke).
export function mixTopics(items) {
  const rest = items.slice().sort(() => Math.random() - 0.5);
  const info = it => { const t = content.tasks[it.id]; const top = t && content.byTopic[t.topic]; return { topic: t ? t.topic : '', subject: top ? top.subject : '' }; };
  const out = [];
  while (rest.length) {
    const prev = out.length ? info(out[out.length - 1]) : null;
    // das Thema mit den meisten übrigen Aufgaben zuerst, damit am Ende keine Blöcke übrig bleiben
    const left = {};
    for (const it of rest) { const k = info(it).topic; left[k] = (left[k] || 0) + 1; }
    const score = it => { const x = info(it); return (prev && x.topic === prev.topic ? -100 : 0) + (prev && x.subject === prev.subject ? -10 : 0) + left[x.topic]; };
    let best = 0;
    for (let k = 1; k < rest.length; k++) if (score(rest[k]) > score(rest[best])) best = k;
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
}

// Runde nachträglich an „Unterwegs“ anpassen: offene Papier-Aufgaben durch Kopf-Aufgaben desselben Themas ersetzen
export function adaptRound(round) {
  if (!onTheGo() || !round) return false;
  const used = new Set(round.items.map(i => i.id));
  const out = round.items.slice(0, round.idx);
  let changed = false;
  for (const it of round.items.slice(round.idx)) {
    const task = content.tasks[it.id];
    if (!task || !isPaperTask(task)) { out.push(it); continue; }
    changed = true;
    if (it.kind === 'deep') continue;
    const alt = pickTask(task.topic, used, { head: true });
    if (alt) { used.add(alt.id); out.push({ ...it, id: alt.id }); }
  }
  if (changed) { round.items = out; store.save(); }
  return changed;
}

// ---------- Fokus für die Tagesrunde ----------
// settings.focus = { subject, topics, until: 'today' | 'date' | 'exam', date, examId, only, set }
export function focusEnd(f) {
  if (!f) return -1;
  if (f.until === 'today') return f.set;
  if (f.until === 'date') return f.date ? keyToNum(f.date) : -1;
  const e = (S().exams || []).find(x => x.id === f.examId);
  return e && e.date ? keyToNum(e.date) : -1;
}
export function focusState(today = dayNum()) {
  const f = (S().settings || {}).focus;
  if (!f || !f.subject) return null;
  const end = focusEnd(f);
  return today >= f.set && today <= end ? { ...f, end } : null;
}
// Themen eines Fachs (oder eines eigenen Fachs) bzw. die gewählten Themen
export function subjectTopics(subject) {
  return content.topics.filter(t => !t.special && visibleTopic(t) && (topicFach(t) === subject || t.subject === subject) && (content.taskList[t.id] || []).length);
}
export function focusTopics(f) {
  if (f.topics && f.topics.length) return f.topics.map(id => content.byTopic[id]).filter(Boolean);
  return subjectTopics(f.subject).filter(t => isUnlocked(t.id));
}

// ---------- Arbeits-Modus: Sprints bis zur Klassenarbeit ----------
export function examTopics(e) {
  if (e.topics && e.topics.length) return e.topics.map(id => content.byTopic[id]).filter(Boolean);
  return e.subject ? subjectTopics(e.subject).filter(t => isUnlocked(t.id)) : [];
}
// „Bereit für die Arbeit“: mittlere Helligkeit der Themen, berechnet für den Tag der Arbeit
export function readiness(e, today = dayNum()) {
  const ts = examTopics(e);
  if (!ts.length || !e.date) return 0;
  const day = Math.max(today, keyToNum(e.date) - 1);
  return ts.reduce((a, t) => a + topicStats(t.id, day).brightness, 0) / ts.length;
}
// Ein Sprint: etwa 5 Minuten aus den Themen, schwache Themen und fällige Aufgaben zuerst
export function buildSprint(topics, secs = 300, kind = 'sprint') {
  const used = new Set(); const items = []; let spent = 0, guard = 0;
  const ts = topics.filter(t => (content.taskList[t.id] || []).length);
  while (ts.length && spent < secs - 20 && guard++ < 60) {
    const t = weighted(ts, c => 1.25 - topicStats(c.id).brightness);
    const task = pickTask(t.id, used);
    if (!task || task.type === 'write' || task.text) { if (task) used.add(task.id); continue; }
    used.add(task.id); items.push({ id: task.id, kind }); spent += estimate(task);
  }
  return mixTopics(items);
}
// Abschluss-Test am Tag vor der Arbeit und Gesamt-Test: reihum aus allen Themen
export function buildCheck(topics, n = 20, kind = 'check') {
  const used = new Set(); const items = [];
  const ts = topics.filter(t => (content.taskList[t.id] || []).length).sort(() => Math.random() - 0.5);
  for (let round = 0; items.length < n && round < 12; round++) {
    for (const t of ts) {
      if (items.length >= n) break;
      const task = pickTask(t.id, used);
      if (!task) continue;
      used.add(task.id);
      if (task.type === 'write' || task.text || task.listen) continue;
      items.push({ id: task.id, kind });
    }
  }
  return interleave(items);
}
// Gesamt-Test: quer durch alle gewählten Fächer und freigeschalteten Themen
export function buildOverallCheck(n = 24) {
  return buildCheck(content.topics.filter(t => !t.special && isUnlocked(t.id) && topicRelevant(t.id) > 0), n, 'check');
}

export function refreshSet(topicId, n = 5) {
  const used = new Set();
  const out = [];
  for (let k = 0; k < n; k++) {
    const t = pickTask(topicId, used);
    if (!t) break;
    used.add(t.id);
    out.push({ id: t.id, kind: 'refresh' });
  }
  return out;
}

export function riddleOfDay(today = dayNum()) {
  const t = content.topics.find(x => x.special === 'riddle');
  if (!t) return null;
  const list = content.taskList[t.id];
  if (!list.length) return null;
  // zuerst noch nie gezeigte Rätsel, Reihenfolge fest pro Tag
  const unseen = list.filter(x => !S().tasks[x.id]);
  const src = unseen.length ? unseen : list;
  return src[hash(dayKey(today)) % src.length];
}

function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export function snapshotBrightness() {
  const out = {};
  for (const t of content.topics) if (isUnlocked(t.id)) out[t.id] = Math.round(topicStats(t.id).brightness * 100);
  return out;
}

// Aufgaben, die in den letzten 7 Tagen geübt wurden (für den Wochen-Check am Sonntag)
export function weekTaskCount(today = dayNum()) {
  let n = 0;
  for (const [id, r] of Object.entries(S().tasks)) {
    const t = content.tasks[id];
    if (t && !content.byTopic[t.topic].special && r.last != null && r.last >= today - 6) n++;
  }
  return n;
}

// ---------- Tagesbilanz, Serie ----------
export function finishDay(round) {
  const res = round.results;
  const normal = res.filter(r => !r.memory);
  const day = {
    total: res.length,
    correct: res.filter(r => r.ok).length,
    secs: normal.length ? Math.round(normal.reduce((a, r) => a + r.secs, 0) / normal.length) : 0,
    span: Math.max(0, ...res.map(r => r.span || 0)),
    riddle: round.riddle ? round.riddle.ok : null,
    kind: round.kind || 'day',
    bonus: false,
    before: round.before,
    after: snapshotBrightness(),
    // nur aktive Lernzeit: Summe der Aufgabenzeiten (je höchstens 3 Minuten), nicht die Uhrzeit-Spanne
    minutes: activeMinutes(res),
    done: true,
  };
  S().days[round.date] = day;
  store.save();
  return day;
}

export function activeMinutes(results) {
  const secs = results.reduce((a, r) => a + Math.min(180, r.secs || 0), 0);
  return results.length ? Math.max(1, Math.round(secs / 60)) : 0;
}

export function previousDay(key) {
  const keys = Object.keys(S().days).filter(k => k < key && S().days[k].done).sort();
  return keys.length ? { key: keys[keys.length - 1], ...S().days[keys[keys.length - 1]] } : null;
}

// Serie mit einem Ruhetag pro Woche (Montag bis Sonntag)
export function streak(today = dayNum()) {
  const done = k => S().days[dayKey(k)] && S().days[dayKey(k)].done;
  let n = 0;
  let d = done(today) ? today : today - 1;
  const restUsed = new Set();
  const weekOf = x => x - ((weekday(x) + 6) % 7); // Montag der Woche
  let restThisWeek = false;
  for (let guard = 0; guard < 400; guard++) {
    if (done(d)) { n++; d--; continue; }
    const w = weekOf(d);
    if (!restUsed.has(w) && done(d - 1)) { restUsed.add(w); if (w === weekOf(today)) restThisWeek = true; d--; continue; }
    break;
  }
  return { days: n, restThisWeek };
}

function clamp(x, a = 0, b = 1) { return Math.max(a, Math.min(b, x)); }
