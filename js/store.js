// Speicherung in IndexedDB (lokal auf dem Gerät) plus Export/Import als Datei.
// Alte Daten aus localStorage werden beim ersten Start automatisch übernommen.
const DB_NAME = 'lumen';
const DB_STORE = 'kv';
const OLD_KEY = 'lumen.state.v1';

export function fresh() {
  return {
    v: 2,
    created: Date.now(),
    tasks: {},     // id -> { i: Stufe 0..4, due: Tag, last: Tag, n, c, r: letztes Ergebnis 1/0, g: Album 0..4 }
    topics: {},    // id -> { R: Wert wie beim Schach, last: Tag, n }
    unlocked: [],  // freigeschaltete Unterpunkte
    days: {},      // "JJJJ-MM-TT" -> Tagesbilanz
    round: null,   // heutige Tagesrunde
    desk: [],      // Papier-Aufgaben „Für den Schreibtisch“
    settings: { examDate: '', name: '' },
    writing: {},   // Schreibaufgaben: id -> { text, checks, done, updated }
    duels: {},     // Duelle: id -> { ids, a, b, role }
    profile: null, // Einrichtung: Name, Bundesland, Schulform, Klasse, Fächer, Schwierigkeiten …
    exams: [],     // Meine Prüfungen: { id, name, subject, date, topics }
    own: { subjects: [], topics: [] }, // Eigener Stoff
    bonus: null,   // { date } freiwillige Bonusrunde
    paused: null,  // pausierte Übung: { label, items, idx, day }
    reports: [],   // gemeldete Fehler in Aufgaben
    review: [],    // Themen aus früheren Klassen, die ich zum Wiederholen auf die Karte geholt habe
    flame: { best: 0, party: '', note: '' }, // Flamme: längste Serie, Tag der letzten Meilenstein-Animation, Tag des letzten Hinweises „erloschen“
    snap: null,    // Album-Stand zu Wochenbeginn (Wochenrückblick)
  };
}

// ---------- IndexedDB mit Ersatz, falls sie fehlt ----------
let dbPromise = null;
function db() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('keine IndexedDB'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB blockiert'));
    });
  }
  return dbPromise;
}
let useFallback = false;
export async function kvGet(key) {
  if (!useFallback) {
    try {
      const d = await db();
      return await new Promise((res, rej) => { const r = d.transaction(DB_STORE).objectStore(DB_STORE).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    } catch (e) { console.warn('Lumen: IndexedDB nicht verfügbar, nutze Ersatz', e); useFallback = true; }
  }
  const raw = localStorage.getItem('lumen.kv.' + key);
  return raw == null ? undefined : JSON.parse(raw);
}
export async function kvSet(key, value) {
  if (!useFallback) {
    try {
      const d = await db();
      await new Promise((res, rej) => { const tx = d.transaction(DB_STORE, 'readwrite'); tx.objectStore(DB_STORE).put(value, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
      return;
    } catch (e) { console.warn('Lumen: IndexedDB nicht verfügbar, nutze Ersatz', e); useFallback = true; }
  }
  localStorage.setItem('lumen.kv.' + key, JSON.stringify(value));
}

// ---------- Mehrere Profile ----------
// Jedes Profil hat einen eigenen Speicher. Das erste Profil („p0“) nutzt die alten Schlüssel weiter.
const META = 'profiles';
const keyOf = (base, pid) => (pid === 'p0' ? base : base + ':' + pid);
async function kvDel(key) {
  if (!useFallback) {
    try {
      const d = await db();
      await new Promise((res, rej) => { const tx = d.transaction(DB_STORE, 'readwrite'); tx.objectStore(DB_STORE).delete(key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      return;
    } catch (e) { useFallback = true; }
  }
  localStorage.removeItem('lumen.kv.' + key);
}
function cleanMeta(m) {
  const list = (isObj(m) && Array.isArray(m.list) ? m.list : []).filter(x => isObj(x) && /^p[a-z0-9]{1,12}$/.test(x.id)).slice(0, 12).map(x => ({ id: x.id, name: str(x.name, 30) }));
  if (!list.some(x => x.id === 'p0')) list.unshift({ id: 'p0', name: '' });
  const active = isObj(m) && list.some(x => x.id === m.active) ? m.active : 'p0';
  return { active, list };
}

export const store = {
  state: fresh(),
  layout: {},        // Lage der Punkte auf der Karte (nur Optik)
  noPersist: false,  // für Tests: nichts dauerhaft speichern
  migrated: false,
  pid: 'p0',
  meta: { active: 'p0', list: [{ id: 'p0', name: '' }] },
  async load() {
    this.meta = cleanMeta(await kvGet(META));
    this.pid = this.meta.active;
    let st = await kvGet(keyOf('state', this.pid));
    if (!st && this.pid === 'p0') {
      // einmalige Übernahme aus localStorage (Version 1)
      try {
        const raw = localStorage.getItem(OLD_KEY);
        if (raw) { st = JSON.parse(raw); this.migrated = true; }
      } catch (e) { console.warn('Lumen: alter Speicher nicht lesbar', e); }
    }
    this.state = st ? upgrade(sanitizeState(st)) : fresh();
    this.layout = (await kvGet(keyOf('layout', this.pid))) || {};
    if (this.migrated) {
      await kvSet('state', this.state);
      const check = await kvGet('state');
      if (check && check.created === this.state.created) localStorage.removeItem(OLD_KEY);
    }
    return this.state;
  },
  _timer: null,
  save() {
    if (this.noPersist) return;
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), 120);
  },
  async flush() {
    clearTimeout(this._timer);
    if (this.noPersist) return;
    try { await kvSet(keyOf('state', this.pid), this.state); } catch (e) { console.warn('Lumen: Speichern fehlgeschlagen', e); }
  },
  saveLayout(layout) { this.layout = layout; if (!this.noPersist) kvSet(keyOf('layout', this.pid), layout).catch(() => {}); },
  // Profile: Liste, neues Profil, wechseln (lädt die App neu), löschen
  profiles() {
    const me = this.meta.list.find(x => x.id === this.pid);
    if (me && this.state.profile && this.state.profile.name) me.name = this.state.profile.name;
    return this.meta.list;
  },
  async saveMeta() { if (!this.noPersist) await kvSet(META, this.meta); },
  async switchTo(pid) {
    if (!this.meta.list.some(x => x.id === pid)) return;
    this.profiles();
    await this.flush();
    this.meta.active = pid;
    await this.saveMeta();
  },
  async createProfile(name) {
    if (this.meta.list.length >= 12) throw new Error('Höchstens 12 Profile');
    const pid = 'p' + Math.random().toString(36).slice(2, 9);
    this.meta.list.push({ id: pid, name: str(name, 30) });
    await this.switchTo(pid);
    return pid;
  },
  async deleteProfile(pid) {
    if (pid === this.pid || !this.meta.list.some(x => x.id === pid)) return false;
    this.meta.list = this.meta.list.filter(x => x.id !== pid);
    await this.saveMeta();
    if (!this.noPersist) { await kvDel(keyOf('state', pid)); await kvDel(keyOf('layout', pid)); }
    return true;
  },
  exportBlob() {
    const data = { app: 'lumen', kind: 'backup', version: 2, exported: new Date().toISOString(), state: this.state };
    return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  },
  // Prüft die Datei vollständig, bevor etwas übernommen wird. Wirft bei falschem Format.
  importText(text) {
    if (typeof text !== 'string' || text.length > 20e6) throw new Error('Datei zu groß');
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('Keine gültige Datei'); }
    if (!data || data.app !== 'lumen' || typeof data.state !== 'object' || !data.state) throw new Error('Keine Lumen-Sicherung');
    const st = sanitizeState(data.state, true);
    this.state = upgrade(st);
    // die Datei selbst ist ein Backup vom Tag des Exports
    const day = str(data.exported, 40).slice(0, 10);
    if (dateOk(day) && day > this.state.settings.lastBackup) this.state.settings.lastBackup = day;
    this.save();
    return this.state;
  },
};
// Beim Verlassen sofort speichern
addEventListener('pagehide', () => store.flush());
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); });

// ---------- Prüfen und Bereinigen ----------
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const str = (x, max = 200) => (typeof x === 'string' ? x.slice(0, max) : '');
const num = (x, lo = -1e9, hi = 1e9) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : 0);
// Zeitstempel in Millisekunden (etwa 1,8e12) brauchen eine eigene Grenze, num() würde sie bei 1e9 kappen
const stamp = x => num(x, 0, 1e14);
export const REAL_STAMP = 1e12; // alles darunter (1970 bis 2001) ist ein gekappter Zeitstempel aus Update 2
const idOk = k => typeof k === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(k);
const dateOk = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

// Alte Fehlwerte reparieren: früher zählte die Zeit von Rundenstart bis -ende, auch über Nacht.
// Mehr als 3 Minuten pro Aufgabe ist unmöglich; dann aus der mittleren Zeit pro Aufgabe neu schätzen.
function fixMinutes(d) {
  const total = num(d.total, 0, 500), secs = num(d.secs, 0, 180), m = num(d.minutes, 0, 1e4);
  if (m <= Math.max(1, total * 3)) return m;
  return total ? Math.max(1, Math.round(secs * total / 60)) : 0;
}

export function sanitizeState(st, strict = false) {
  if (!isObj(st)) throw new Error('Falsches Format');
  if (strict && (!isObj(st.tasks) || !isObj(st.topics))) throw new Error('Keine Lumen-Sicherung');
  const out = fresh();
  out.created = stamp(st.created);
  if (out.created < REAL_STAMP) { // gekappt oder fehlt: erster Lerntag, sonst jetzt
    const first = Object.keys(isObj(st.days) ? st.days : {}).filter(dateOk).sort()[0];
    out.created = first ? Math.min(Date.now(), Date.parse(first + 'T12:00:00Z')) : Date.now();
  }
  for (const [k, r] of Object.entries(isObj(st.tasks) ? st.tasks : {})) {
    if (!idOk(k) || !isObj(r)) continue;
    out.tasks[k] = { i: num(r.i, -1, 4), due: num(r.due), last: r.last == null ? null : num(r.last), n: num(r.n, 0, 1e6), c: num(r.c, 0, 1e6), r: r.r ? 1 : 0, g: num(r.g, 0, 4) };
    // FSRS-Karte (Stabilität, Schwierigkeit, Zustand, Wiederholungen, Fehler, Abstand, letzte Wiederholung, fällig) und Album-Stufe
    if (isObj(r.f)) out.tasks[k].f = { s: num(r.f.s, 0, 1e5), d: num(r.f.d, 1, 10), st: num(r.f.st, 0, 3), rp: num(r.f.rp, 0, 1e6), lp: num(r.f.lp, 0, 1e6), sd: num(r.f.sd, 0, 1e5), lr: r.f.lr == null ? null : stamp(r.f.lr), du: stamp(r.f.du) };
    if (r.L != null) out.tasks[k].L = num(r.L, 0, 4);
  }
  for (const [k, t] of Object.entries(isObj(st.topics) ? st.topics : {})) {
    if (!idOk(k) || !isObj(t)) continue;
    out.topics[k] = { R: num(t.R, 400, 2400) || 850, last: t.last == null ? null : num(t.last), n: num(t.n, 0, 1e6) };
  }
  out.unlocked = Array.isArray(st.unlocked) ? st.unlocked.filter(idOk).slice(0, 2000) : [];
  for (const [k, d] of Object.entries(isObj(st.days) ? st.days : {})) {
    if (!dateOk(k) || !isObj(d)) continue;
    const pct = o => (isObj(o) ? Object.fromEntries(Object.entries(o).filter(([a]) => idOk(a)).map(([a, v]) => [a, num(v, 0, 100)])) : {});
    out.days[k] = { done: !!d.done, total: num(d.total, 0, 500), correct: num(d.correct, 0, 500), secs: num(d.secs, 0, 180), span: num(d.span, 0, 30), minutes: fixMinutes(d), riddle: d.riddle == null ? null : !!d.riddle, kind: str(d.kind, 10), before: pct(d.before), after: pct(d.after), bonus: !!d.bonus };
  }
  if (isObj(st.round) && dateOk(st.round.date) && Array.isArray(st.round.items)) {
    const r = st.round;
    out.round = {
      date: r.date, kind: str(r.kind, 10) || 'day', idx: num(r.idx, 0, 500), started: stamp(r.started), minutes: num(r.minutes, 0, 120),
      items: r.items.filter(x => isObj(x) && idOk(x.id)).slice(0, 200).map(x => ({ id: x.id, kind: str(x.kind, 12) })),
      results: (Array.isArray(r.results) ? r.results : []).filter(x => isObj(x) && idOk(x.id)).slice(0, 200).map(x => ({ id: x.id, ok: !!x.ok, secs: num(x.secs, 0, 180), memory: !!x.memory, span: num(x.span, 0, 30) })),
      riddle: isObj(r.riddle) && idOk(r.riddle.id) ? { id: r.riddle.id, done: !!r.riddle.done, ok: r.riddle.ok == null ? null : !!r.riddle.ok } : null,
      before: isObj(r.before) ? Object.fromEntries(Object.entries(r.before).filter(([a]) => idOk(a)).map(([a, v]) => [a, num(v, 0, 100)])) : {},
    };
  }
  const s = isObj(st.settings) ? st.settings : {};
  out.desk = Array.isArray(st.desk) ? [...new Set(st.desk.filter(idOk))].slice(0, 300) : [];
  out.settings = { examDate: dateOk(s.examDate) ? s.examDate : '', name: str(s.name, 20), place: s.place === 'unterwegs' ? 'unterwegs' : 'schreibtisch' };
  // Lesbarkeit, Hilfe-Hinweise, Backup, Kalender
  out.settings.fontSize = ['s', 'm', 'l'].includes(s.fontSize) ? s.fontSize : 'm';
  out.settings.theme = ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto';
  out.settings.help = Array.isArray(s.help) ? s.help.filter(idOk).slice(0, 30) : [];
  out.settings.lastBackup = dateOk(s.lastBackup) ? s.lastBackup : '';
  out.settings.backupSnooze = dateOk(s.backupSnooze) ? s.backupSnooze : '';
  out.settings.calTime = typeof s.calTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.calTime) ? s.calTime : '17:00';
  out.settings.calDays = Array.isArray(s.calDays) ? [...new Set(s.calDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [1, 2, 3, 4, 5, 6];
  // Fokus für die Tagesrunde (nur selbst gewählt)
  const f = isObj(s.focus) ? s.focus : null;
  out.settings.focus = f && str(f.subject, 40) ? {
    subject: str(f.subject, 40), topics: Array.isArray(f.topics) ? f.topics.filter(idOk).slice(0, 60) : [],
    until: ['today', 'date', 'exam'].includes(f.until) ? f.until : 'today', date: dateOk(f.date) ? f.date : '',
    examId: idOk(f.examId) ? f.examId : '', only: !!f.only, set: num(f.set),
  } : null;
  for (const [k, w] of Object.entries(isObj(st.writing) ? st.writing : {})) {
    if (!idOk(k) || !isObj(w)) continue;
    out.writing[k] = { text: str(w.text, 20000), checks: Array.isArray(w.checks) ? w.checks.slice(0, 30).map(Boolean) : [], done: !!w.done, updated: stamp(w.updated) || null };
  }
  for (const [k, d] of Object.entries(isObj(st.duels) ? st.duels : {})) {
    if (!idOk(k) || !isObj(d) || !Array.isArray(d.ids)) continue;
    const pl = p => (isObj(p) ? { n: str(p.n, 20), r: str(p.r, 12).replace(/[^01]/g, ''), t: num(p.t, 0, 36000) } : null);
    out.duels[k] = { id: k, ids: d.ids.filter(idOk).slice(0, 12), a: pl(d.a), b: pl(d.b), role: ['a', 'b', 'x'].includes(d.role) ? d.role : 'x', created: stamp(d.created) };
  }
  out.profile = sanitizeProfile(st.profile);
  out.exams = (Array.isArray(st.exams) ? st.exams : []).filter(isObj).slice(0, 100).map(e => ({
    id: idOk(e.id) ? e.id : 'p' + Math.random().toString(36).slice(2, 9), name: str(e.name, 80) || 'Prüfung', subject: str(e.subject, 40),
    date: dateOk(e.date) ? e.date : '', topics: Array.isArray(e.topics) ? e.topics.filter(idOk).slice(0, 100) : [],
    // Arbeits-Modus: Art, Sprints pro Tag (0 = aus), erledigte Sprints je Tag, Abschluss-Test erledigt am
    kind: ['pruefung', 'klassenarbeit', 'test'].includes(e.kind) ? e.kind : 'pruefung', sprints: num(e.sprints, 0, 5),
    log: isObj(e.log) ? Object.fromEntries(Object.entries(e.log).filter(([k]) => dateOk(k)).slice(-120).map(([k, v]) => [k, num(v, 0, 10)])) : {},
    final: dateOk(e.final) ? e.final : '', finalScore: e.finalScore == null ? null : num(e.finalScore, 0, 100),
  }));
  out.own = sanitizeOwn(st.own);
  out.bonus = isObj(st.bonus) && dateOk(st.bonus.date) ? { date: st.bonus.date } : null;
  const pz = st.paused;
  out.paused = isObj(pz) && Array.isArray(pz.items) && pz.items.length ? {
    label: str(pz.label, 60) || 'Übung', idx: num(pz.idx, 0, 200), day: num(pz.day),
    items: pz.items.filter(x => isObj(x) && idOk(x.id)).slice(0, 200).map(x => ({ id: x.id, kind: str(x.kind, 12) })),
  } : null;
  if (out.paused && out.paused.idx >= out.paused.items.length) out.paused = null;
  out.reports = (Array.isArray(st.reports) ? st.reports : []).filter(r => isObj(r) && idOk(r.id)).slice(-200).map(r => ({
    id: r.id, topic: str(r.topic, 80), q: str(r.q, 200), kind: str(r.kind, 30), note: str(r.note, 300), day: num(r.day),
  }));
  out.review = Array.isArray(st.review) ? [...new Set(st.review.filter(idOk))].slice(0, 300) : [];
  const fl = isObj(st.flame) ? st.flame : {};
  out.flame = { best: Math.round(num(fl.best, 0, 1e5)), party: dateOk(fl.party) ? fl.party : '', note: dateOk(fl.note) ? fl.note : '' };
  out.snap = isObj(st.snap) && Array.isArray(st.snap.c) ? { day: num(st.snap.day), c: st.snap.c.slice(0, 5).map(x => num(x, 0, 1e6)) } : null;
  return out;
}

export function sanitizeProfile(p) {
  if (!isObj(p)) return null;
  const list = (x, max = 40, len = 40) => (Array.isArray(x) ? x.map(v => str(v, len)).filter(Boolean).slice(0, max) : []);
  const diff = {};
  for (const [k, v] of Object.entries(isObj(p.difficulties) ? p.difficulties : {})) if (idOk(k)) diff[k] = list(v, 20);
  return {
    name: str(p.name, 30), land: str(p.land, 40), school: str(p.school, 30), grade: num(p.grade, 1, 13) || 9,
    subjects: p.v >= 2 || !p.onboarded ? list(p.subjects) : [...new Set([...list(p.subjects), 'lo', 'ge', 'aw'])], custom: list(p.custom, 20), examTypes: list(p.examTypes, 10), difficulties: diff,
    minutes: [5, 10, 20, 30].includes(p.minutes) ? p.minutes : 20, modules: list(p.modules, 20), focus: list(p.focus, 20, 80), kidMode: p.kidMode !== false, readAloud: !!p.readAloud,
    stage: ['grundschule', 'sek1', 'oberstufe', 'studium', 'beruf'].includes(p.stage) ? p.stage : (num(p.grade, 1, 13) <= 4 ? 'grundschule' : num(p.grade, 1, 13) >= 11 ? 'oberstufe' : 'sek1'),
    studyField: str(p.studyField, 60), semester: num(p.semester, 1, 20) || 1,
    // Version 2: Logik, Gedächtnis, Allgemeinwissen sind wählbar. Wer schon eingerichtet war, behält sie.
    v: 2, g8: !!p.g8, track: ['berufsschule', 'berufsfachschule', 'hhs', 'fos', 'bg', 'sonstiger'].includes(p.track) ? p.track : '',
    onboarded: !!p.onboarded, placed: !!p.placed,
    // Fragen, die nach dem schnellen Start später einzeln kommen
    later: list(p.later, 10, 20).filter(k => ['minutes', 'exams', 'difficulties', 'name', 'land'].includes(k)), laterDay: num(p.laterDay),
  };
}

export function sanitizeOwn(o) {
  const out = { subjects: [], topics: [] };
  if (!isObj(o)) return out;
  out.subjects = (Array.isArray(o.subjects) ? o.subjects : []).filter(s => isObj(s) && idOk(s.id)).slice(0, 50)
    .map(s => ({ id: s.id, name: str(s.name, 40) || 'Eigenes Fach' }));
  out.topics = (Array.isArray(o.topics) ? o.topics : []).filter(t => isObj(t) && idOk(t.id)).slice(0, 300).map(t => ({
    id: t.id, subject: idOk(t.subject) ? t.subject : '', name: str(t.name, 60) || 'Eigenes Thema',
    kind: ['qa', 'term'].includes(t.kind) ? t.kind : 'vocab', langA: str(t.langA, 20), langB: str(t.langB, 20), created: stamp(t.created),
    cards: (Array.isArray(t.cards) ? t.cards : []).filter(c => isObj(c) && idOk(c.id)).slice(0, 2000)
      .map(c => ({ id: c.id, a: str(c.a, 300), b: str(c.b, 300), ex: str(c.ex, 300) })).filter(c => c.a && c.b),
  }));
  return out;
}

function upgrade(st) { st.v = 2; return st; }

// Kalender: lokale Tage als Zahl, damit Abstände einfach zu rechnen sind.
export function dayNum(d = new Date()) {
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
}
export function dayKey(n = dayNum()) {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}
export function keyToNum(key) {
  return Math.floor(Date.parse(key + 'T00:00:00Z') / 86400000);
}
export function weekday(n = dayNum()) {
  return new Date(n * 86400000).getUTCDay(); // 0 = Sonntag
}
