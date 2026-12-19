// Lernlogik: verteiltes Wiederholen, Wert pro Thema (wie Elo beim Schach), Helligkeit, Tagesrunde.
import { store, dayNum, dayKey, weekday } from './store.js';
import { content } from './content.js';

export const INTERVALS = [1, 3, 7, 14, 30];      // Tage
export const LEVEL_D = { 1: 900, 2: 1100, 3: 1300 }; // Schwierigkeit der Stufen als Wert
const START_R = 850;
const UNLOCK_AT = 0.4;   // so hell müssen die Grundlagen leuchten

const S = () => store.state;

export function topicRec(id) {
  return S().topics[id] || (S().topics[id] = { R: START_R, last: null, n: 0 });
}
export function taskRec(id) { return S().tasks[id]; }

// ---------- Antwort verbuchen ----------
export function recordAnswer(task, ok, extra = {}) {
  const today = dayNum();
  const st = S();
  const prev = st.tasks[task.id];
  const rec = prev ? { ...prev } : { i: -1, due: today, last: null, n: 0, c: 0, r: 0, g: 0 };
  const gap = rec.last == null ? 0 : today - rec.last;
  const wasTop = rec.i >= 4;
  if (ok) {
    rec.i = rec.i < 0 ? 0 : Math.min(rec.i + 1, INTERVALS.length - 1);
    rec.c++;
    // Wissensalbum (Anzeige kommt in Phase 2): Grau, Silber, Dunkelblau, Gold
    let g = Math.max(rec.g, 1);
    if (rec.i >= 2) g = Math.max(g, 2);
    if (rec.i >= 4) g = Math.max(g, 3);
    if (wasTop && gap >= 28) g = 4;
    rec.g = g;
  } else {
    rec.i = 0; // zurück auf 1 Tag
  }
  rec.due = today + INTERVALS[rec.i];
  rec.last = today;
  rec.n++;
  rec.r = ok ? 1 : 0;
  st.tasks[task.id] = rec;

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

// ---------- Helligkeit eines Themas ----------
export function topicStats(id, today = dayNum()) {
  const list = content.taskList[id] || [];
  const t = S().topics[id];
  let cover = 0, seen = 0, due = 0, sumI = 0;
  for (const task of list) {
    const r = S().tasks[task.id];
    if (!r) continue;
    seen++;
    sumI += Math.max(0, r.i);
    if (r.due <= today) due++;
    cover += r.r ? [0.4, 0.6, 0.8, 1, 1][Math.max(0, r.i)] : 0.1;
  }
  const R = t ? t.R : START_R;
  if (!t || t.last == null || seen === 0) {
    return { R, skill: 0, retention: 0, brightness: 0, due, seen, total: list.length, last: null, faded: false, fresh: true };
  }
  const ratingPart = clamp((R - 850) / 350);
  const coverPart = clamp(cover / 6);
  const skill = 0.5 * ratingPart + 0.5 * coverPart;
  const avgI = sumI / seen;
  const half = 6 * Math.pow(1.8, avgI);           // Halbwertszeit in Tagen (Vergessenskurve)
  const days = Math.max(0, today - t.last);
  const retention = Math.pow(0.5, days / half);
  const brightness = clamp(skill * retention);
  return { R, skill, retention, brightness, due, seen, total: list.length, last: t.last, faded: retention < 0.45, fresh: false };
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

export function pickTask(topicId, used, opts = {}) {
  const today = dayNum();
  const lvT = targetLevel(topicId);
  let best = null, bs = -Infinity;
  for (const task of content.taskList[topicId] || []) {
    if (used.has(task.id)) continue;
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
export function topicFach(t) { return t.fach || (['de', 'ma', 'en'].includes(t.subject) ? t.subject : null); }
export function topicRelevant(id) {
  const t = content.byTopic[id];
  if (!t || !visibleTopic(t)) return 0;
  const p = S().profile;
  if (!p || t.own) return t.own ? 1.2 : 1;
  let w = 1;
  const fach = topicFach(t);
  if (fach && !p.subjects.includes(fach)) w *= 0.15;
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
export function buildRound({ bonus = false } = {}) {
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

  // Tiefen-Aufgabe (nicht in der Bonusrunde)
  let deep = null;
  if (!bonus && !kidMode()) {
    deep = deepItems(today, used, Math.min(420, budget * 0.4));
    if (deep) spent += deep.secs;
  }
  // Gedächtnisspiel (misst die Gedächtnisspanne)
  const mem = content.topics.find(t => t.special === 'memory-digits' && isUnlocked(t.id));
  if (mem && !bonus && !kidMode()) add(pickTask(mem.id, used), 'memory');

  const rest = budget - spent;
  let kind = 'day';
  let guard = 0;
  if (!bonus && weekday(today) === 0) {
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
  while (spent < budget - 25 && guard++ < 80 && pool.length) {
    const t = weighted(pool, c => weight(c.id));
    add(pickTask(t.id, used), 'fill');
  }

  // Reihenfolge: gemischt, Tiefen-Aufgabe nach etwa einem Drittel als Block
  const mixed = interleave(items);
  if (deep) mixed.splice(Math.min(mixed.length, Math.round(mixed.length / 3)), 0, ...deep.tasks.map(t => ({ id: t.id, kind: 'deep' })));
  const riddle = bonus || kidMode() ? null : riddleOfDay(today);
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

function interleave(items) {
  // mischen, aber nicht zweimal dasselbe Fach direkt hintereinander, wenn es sich vermeiden lässt
  const a = items.slice().sort(() => Math.random() - 0.5);
  const subj = it => content.byTopic[content.tasks[it.id].topic].subject;
  for (let k = 1; k < a.length; k++) {
    if (subj(a[k]) === subj(a[k - 1])) {
      const j = a.findIndex((x, m) => m > k && subj(x) !== subj(a[k - 1]));
      if (j > 0) [a[k], a[j]] = [a[j], a[k]];
    }
  }
  return a;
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
    minutes: Math.max(1, Math.round((Date.now() - round.started) / 60000)),
    done: true,
  };
  S().days[round.date] = day;
  store.save();
  return day;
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
