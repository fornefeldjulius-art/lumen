// Speicherung in IndexedDB (lokal auf dem Gerät) plus Export/Import als Datei.
// Alte Daten aus localStorage werden beim ersten Start automatisch übernommen.
import { NS } from './ns.js';
const DB_NAME = NS;
const DB_STORE = 'kv';
const OLD_KEY = NS + '.state.v1';

export function fresh() {
  return {
    v: 2,
    created: Date.now(),
    tasks: {},     // id -> { i: Stufe 0..4, due: Tag, last: Tag, n, c, r: letztes Ergebnis 1/0, g: Album 0..4 }
    topics: {},    // id -> { R: Wert wie beim Schach, last: Tag, n }
    koennen: {},   // Fach -> { R: Wert, n: Antworten, s: sofort gewusst hintereinander }, damit neue Themen passend starten (learn.js)
    unlocked: [],  // freigeschaltete Unterpunkte
    days: {},      // "JJJJ-MM-TT" -> Tagesbilanz, extra: Minuten aus Generalproben und Korrekturen (gp-daten.js), konto: Lernzeit je Fach zu viel oder zu wenig (learn.js), stufen: Ergebnis der Kennenlern-Runde je Fach, 1 leicht bis 3 schwer
    round: null,   // heutige Tagesrunde. hoer: angefangener Hörblock { id, n: wie oft gehört, a: Antworten }
    hoerNein: 0,   // Tag, an dem zuletzt „Heute nicht“ zum Hörtext angetippt wurde
    desk: [],      // Papier-Aufgaben „Für den Schreibtisch“
    tempo: { n: 0, f: 1, art: {} }, // gemessene Zeit je Art von Aufgabe (tempo.js)
    settings: { examDate: '', name: '', termineAus: [] },
    writing: {},   // Schreibaufgaben: id -> { text, checks, done, updated }
    notizen: {},   // „Darauf achte ich beim nächsten Mal“: Fach-Art der Schreibaufgabe -> bis zu drei Sätze (rueckmeldung.js)
    duels: {},     // Duelle: id -> { ids, a, b, role }
    profile: null, // Einrichtung: Name, Bundesland, Schulform, Klasse, Fächer, Schwierigkeiten …
    exams: [],     // Meine Prüfungen: { id, name, subject, date, topics }
    ablage: [],    // Termine zentraler Prüfungen, die gerade nicht zum Profil passen (andere Klasse, anderes Bundesland), kommen von selbst zurück (plan.js)
    own: { subjects: [], topics: [] }, // Eigener Stoff
    gang: {},      // „Alle durchgehen“ je eigenem Thema: id -> { ri, ok, offen, rest, teil, zeit, fertig } (durchgang.js)
    bonus: null,   // freiwillige Bonusrunde von heute, aufgebaut wie round
    merk: {},      // die letzten Listen und Rechenketten im Gedächtnis-Training, damit sie nicht gleich wiederkommen (merkstoff.js)
    paused: [],    // pausierte Übungen, neueste zuerst: { id, label, items, idx, day }
    reports: [],   // gemeldete Fehler in Aufgaben
    review: [],    // Themen aus früheren Klassen, die ich zum Wiederholen auf die Karte geholt habe
    flame: { best: 0, party: '', note: '' }, // Flamme: längste Serie, Tag der letzten Meilenstein-Animation, Tag des letzten Hinweises „erloschen“
    snap: null,    // Album-Stand zu Wochenbeginn (Wochenrückblick)
    why: [],       // „Woran lag’s?“ nach falschen Antworten: { id, t: Aufgabe, d: Tag, w: 1 nicht gewusst, 2 verrechnet, 3 falsch gelesen }
    probe: null,   // laufende Übungsprobe (probe.js). Echte Generalproben liegen in eigenen Datensätzen (gp-versuch.js)
    probes: [],    // fertige Übungsproben, neueste zuerst
    nach: [],      // Themen nach einer Generalprobe: { v: Versuch, topics, bis: Tag }, eine Woche lang etwa 30 % der Tagesrunde
    plan: null,    // Fahrplan bis zur ZP10: { modul, jahr, since, start, items: [{ w: Montag, f: Fach, t: Thema oder Schreibaufgabe }], log } (fahrplan.js)
  };
}

// ---------- IndexedDB mit Ersatz, falls sie fehlt ----------
let dbPromise = null;
function db() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('keine IndexedDB'));
  if (!dbPromise) {
    const mine = dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
      req.onsuccess = () => {
        const d = req.result, drop = () => { if (dbPromise === mine) dbPromise = null; };
        d.onclose = drop; // das iPhone trennt die Verbindung manchmal im Hintergrund
        d.onversionchange = () => { d.close(); drop(); };
        resolve(d);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB blockiert'));
    });
  }
  return dbPromise;
}
// Ein Vorgang in der Datenbank. work(speicher, ergebnis) stellt die Anfragen. Klappt es nicht, wird die Verbindung
// verworfen, neu geöffnet und genau einmal wiederholt. Erst wenn auch das scheitert, gibt es einen Fehler.
async function idb(mode, work) {
  for (let again = false; ; again = true) {
    let used = null;
    try {
      used = db();
      const d = await used;
      return await new Promise((res, rej) => {
        const tx = d.transaction(DB_STORE, mode); let out;
        tx.oncomplete = () => res(out);
        tx.onerror = tx.onabort = () => rej(tx.error || new Error('Vorgang abgebrochen'));
        work(tx.objectStore(DB_STORE), v => { out = v; });
      });
    } catch (e) {
      if (dbPromise === used) dbPromise = null;
      if (again) throw e;
    }
  }
}
const idbGet = key => idb('readonly', (os, out) => { const r = os.get(key); r.onsuccess = () => out(r.result); });

// Ersatz in localStorage: { base, value }. base = Stand der Datenbank, auf dem er aufbaut (null: sie war nicht lesbar).
// Er wird erst gelöscht, wenn der Inhalt sicher in der Datenbank steht. Gibt es ihn, fehlt sein Inhalt dort also noch.
const parse = raw => { try { return raw == null ? undefined : JSON.parse(raw); } catch { return undefined; } };
const lsGet = key => { try { return parse(localStorage.getItem(key)); } catch { return undefined; } };
const lsDrop = key => { try { localStorage.removeItem(key); } catch { /* egal */ } };
const ERSATZ = NS + '.ersatz.';
const ersatzGet = key => { const e = lsGet(ERSATZ + key); return e && 'value' in e ? e : undefined; };
const ersatzSet = (key, value, base) => localStorage.setItem(ERSATZ + key, JSON.stringify({ base, value }));
const ersatzDrop = key => lsDrop(ERSATZ + key);
const OLD_KV = NS + '.kv.'; // Ersatz bis Update 3, ohne Hinweis, ob er neuer ist

const readable = new Set(); // Schlüssel, die in dieser Sitzung schon in der Datenbank gelesen oder geschrieben wurden
export async function kvGet(key) {
  let v;
  try { v = await idbGet(key); readable.add(key); } catch (e) {
    console.warn('Lumen: IndexedDB nicht verfügbar, nutze Ersatz', e);
    const x = ersatzGet(key);
    return x ? x.value : lsGet(OLD_KV + key);
  }
  const x = ersatzGet(key), old = v === undefined && !x ? lsGet(OLD_KV + key) : undefined;
  if (x) v = x.base === null && key === META && v ? joinMeta(v, x.value) : x.value;
  else if (old !== undefined) v = old;
  else return v;
  try { await kvSet(key, v); lsDrop(OLD_KV + key); } catch { /* bleibt im Ersatz */ }
  return v;
}
export async function kvSet(key, value) {
  try {
    await idb('readwrite', os => os.put(value, key));
    readable.add(key); ersatzDrop(key);
  } catch (e) {
    console.warn('Lumen: IndexedDB nicht verfügbar, nutze Ersatz', e);
    ersatzSet(key, value, readable.has(key) ? 0 : null);
  }
}

// Lesen und Schreiben in einem Vorgang: fn(alter Wert) → neuer Wert (undefined = nichts schreiben)
export async function kvChange(key, fn) {
  let neu;
  if (!ersatzGet(key)) {
    try {
      await idb('readwrite', os => { const r = os.get(key); r.onsuccess = () => { neu = fn(r.result); if (neu !== undefined) os.put(neu, key); }; });
      return neu;
    } catch (e) { console.warn('Lumen: IndexedDB nicht verfügbar, nutze Ersatz', e); }
  }
  neu = fn(await kvGet(key));
  if (neu !== undefined) await kvSet(key, neu);
  return neu;
}

// ---------- Mehrere Profile ----------
// Jedes Profil hat einen eigenen Speicher. Das erste Profil („p0“) nutzt die alten Schlüssel weiter.
const META = 'profiles';
const keyOf = (base, pid) => (pid === 'p0' ? base : base + ':' + pid);
export async function kvDel(key) {
  ersatzDrop(key); lsDrop(OLD_KV + key);
  try { await idb('readwrite', os => os.delete(key)); } catch (e) { console.warn('Lumen: Löschen fehlgeschlagen', e); }
}
// Profil-Liste aus der Datenbank um Profile aus dem Ersatz ergänzen
function joinMeta(m, x) {
  const list = cleanMeta(m).list;
  for (const p of cleanMeta(x).list) if (!list.some(y => y.id === p.id)) list.push(p);
  return { active: cleanMeta(x).active, list };
}
function cleanMeta(m) {
  const list = (isObj(m) && Array.isArray(m.list) ? m.list : []).filter(x => isObj(x) && /^p[a-z0-9]{1,12}$/.test(x.id)).slice(0, 12).map(x => ({ id: x.id, name: str(x.name, 30) }));
  if (!list.some(x => x.id === 'p0')) list.unshift({ id: 'p0', name: '' });
  const active = isObj(m) && list.some(x => x.id === m.active) ? m.active : 'p0';
  return { active, list };
}

// ---------- Zwei Stände zusammenführen ----------
// Nötig, wenn ein anderes Fenster inzwischen gespeichert hat oder ein Ersatz-Stand neben der Datenbank liegt.
const TAB = Math.random().toString(36).slice(2, 10); // dieses Fenster
const MAPS = ['tasks', 'topics', 'koennen', 'days', 'writing', 'duels', 'gang'];
const fieldsOf = st => Object.fromEntries(Object.keys(fresh()).filter(k => k !== 'v' && k !== 'created').map(k => [k, JSON.stringify(st[k])]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// theirs übernehmen, gleiche Einträge aber als dasselbe Objekt behalten (eine offene Übung hält sie noch fest)
function adopt(mine, theirs, isMap) {
  if (Array.isArray(mine) && Array.isArray(theirs)) return theirs.map(x => (isObj(x) && x.id && mine.find(y => y.id === x.id && same(x, y))) || x);
  if (isMap) return Object.fromEntries(Object.entries(theirs).map(([k, v]) => [k, same(mine[k], v) ? mine[k] : v]));
  return theirs;
}
// Listen: was drüben neu dazukam. Was schon in base stand und hier fehlt, wurde hier gelöscht.
function addNew(mine, theirs, base) {
  const id = x => (isObj(x) ? x.id : x), has = new Set([...mine, ...(base || [])].map(id));
  mine.push(...theirs.filter(x => !has.has(id(x))));
}
// base: Felder beim letzten gemeinsamen Stand. Hat nur eine Seite ein Feld geändert, gilt diese. Haben beide geändert,
// bleibt pro Eintrag der weitere Fortschritt. Ergebnis steht in mine.
function mergeInto(mine, theirs, base = {}) {
  const now = fieldsOf(mine), other = fieldsOf(theirs);
  const better = {
    tasks: (m, t) => t.n > m.n, topics: (m, t) => t.n > m.n, koennen: (m, t) => t.n > m.n, writing: (m, t) => (t.updated || 0) > (m.updated || 0),
    days: (m, t) => (t.done === m.done ? t.total > m.total : t.done), duels: (m, t) => !m.b && !!t.b, gang: (m, t) => t.zeit > m.zeit,
  };
  // Minuten aus Proben gehen nie verloren, egal welche Tagesbilanz gewinnt
  const extra = {};
  for (const src of [theirs.days, mine.days]) for (const [d, x] of Object.entries(src)) if (x.extra) extra[d] = { ...extra[d], ...x.extra };
  const ziel = Object.keys(extra).filter(d => (mine.days[d] || {}).done || (theirs.days[d] || {}).done);
  for (const k of Object.keys(now)) {
    if (now[k] === other[k] || other[k] === base[k]) continue;
    if (now[k] === base[k]) { mine[k] = adopt(mine[k], theirs[k], MAPS.includes(k)); continue; }
    const was = parse(base[k]);
    if (MAPS.includes(k)) { for (const [id, t] of Object.entries(theirs[k])) if (!Object.hasOwn(mine[k], id) || better[k](mine[k][id], t)) mine[k][id] = t; }
    else if (Array.isArray(mine[k])) addNew(mine[k], theirs[k], was);
    else if (k === 'own') for (const l of ['subjects', 'topics']) addNew(mine.own[l], theirs.own[l], was && was[l]);
    else if (k === 'plan' && mine.plan && theirs.plan && mine.plan.since === theirs.plan.since) mine.plan.log = { ...theirs.plan.log, ...mine.plan.log };
    else if (k === 'flame') for (const f of ['best', 'party', 'note']) if (theirs.flame[f] > mine.flame[f]) mine.flame[f] = theirs.flame[f];
  }
  for (const [d, x] of Object.entries(extra)) if (mine.days[d]) { mine.days[d].extra = x; if (ziel.includes(d)) mine.days[d].done = true; }
  return mine;
}
const tell = (name, detail) => dispatchEvent(new CustomEvent('lumen-' + name, { detail }));

export const store = {
  state: fresh(),
  layout: {},        // Lage der Punkte auf der Karte (nur Optik)
  noPersist: false,  // für Tests: nichts dauerhaft speichern
  migrated: false,
  persisted: null,   // Hat der Browser dauerhaften Speicher zugesagt? (null = nicht gefragt)
  pid: 'p0',
  meta: { active: 'p0', list: [{ id: 'p0', name: '' }] },
  // rev: Nummer des Stands in der Datenbank, auf dem state aufbaut (null: Datenbank war beim Laden nicht lesbar)
  _loaded: false, _rev: 0, _base: {}, _force: false, _failed: false,
  async load() {
    this.meta = cleanMeta(await kvGet(META));
    this.pid = this.meta.active;
    const key = keyOf('state', this.pid);
    let stored = null, st;
    try { stored = await idbGet(key); this._rev = stored ? num(stored.rev) : 0; } catch (e) { console.warn('Lumen: IndexedDB nicht lesbar', e); this._rev = null; }
    st = stored;
    // Liegt ein Ersatz-Stand in localStorage? Baut er auf dem Stand der Datenbank auf, ist er neuer. Sonst zusammenführen.
    const x = ersatzGet(key), old = x ? null : lsGet(OLD_KV + key);
    const join = v => { try { return mergeInto(sanitizeState(stored), sanitizeState(v)); } catch { return stored; } };
    if (x && isObj(x.value)) {
      if (!stored) { st = x.value; if (this._rev === null) this._rev = x.base; }
      else st = x.base != null && x.base >= this._rev ? x.value : join(x.value);
    } else if (isObj(old)) {
      if (!stored) st = old; else if (old.created && old.created === stored.created) st = join(old);
    }
    const moved = !!st && st !== stored;
    if (!st && this.pid === 'p0') {
      // einmalige Übernahme aus localStorage (Version 1)
      try {
        const raw = localStorage.getItem(OLD_KEY);
        if (raw) { st = JSON.parse(raw); this.migrated = true; }
      } catch (e) { console.warn('Lumen: alter Speicher nicht lesbar', e); }
    }
    this.state = st ? upgrade(sanitizeState(st)) : fresh();
    this._base = st && st === stored ? fieldsOf(this.state) : {};
    this.layout = (await kvGet(keyOf('layout', this.pid))) || {};
    this._loaded = true;
    if (moved && await this.flush()) lsDrop(OLD_KV + key); // erst löschen, wenn er in der Datenbank steht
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
    this._timer = setTimeout(() => this.flushChanged(), 120);
  },
  // Hat sich seit dem letzten Speichern etwas geändert (auch ohne save())?
  changed() {
    if (!this._loaded) return false;
    const now = fieldsOf(this.state);
    return Object.keys(now).some(k => now[k] !== this._base[k]);
  },
  async flushChanged() { return this.noPersist || !this.changed() ? false : this.flush(); },
  // Hat ein anderes Fenster einen Stand gespeichert, den dieses noch nicht kennt?
  _foreign(rec) { return !!rec && (this._rev === null || (num(rec.rev) > this._rev && rec.by !== TAB)); },
  async outdated() {
    if (this.noPersist || !this._loaded) return false;
    try { return this._foreign(await idbGet(keyOf('state', this.pid))); } catch { return false; }
  },
  // Speichert den ganzen Stand. Ergebnis: true = steht in der Datenbank
  async flush() {
    clearTimeout(this._timer);
    if (this.noPersist) return false;
    const key = keyOf('state', this.pid);
    let rev, base, joined = '';
    try {
      // Lesen und Schreiben in einem Vorgang, damit kein anderes Fenster dazwischenkommt
      await idb('readwrite', os => {
        const r = os.get(key);
        r.onsuccess = () => {
          const rec = r.result;
          if (!this._force && this._foreign(rec)) joined = this._join(rec) || joined;
          base = fieldsOf(this.state);
          rev = Math.max(num(rec && rec.rev), num(this._rev)) + 1;
          os.put({ ...this.state, rev, by: TAB }, key);
        };
      });
    } catch (e) {
      console.warn('Lumen: IndexedDB nicht verfügbar, nutze Ersatz', e);
      try { ersatzSet(key, this.state, this._rev); this._failed = false; } catch (e2) {
        console.warn('Lumen: Speichern fehlgeschlagen', e2);
        if (!this._failed) { this._failed = true; tell('nicht-gespeichert'); }
      }
      return false;
    }
    this._rev = rev; this._base = base; this._force = false; this._failed = false;
    ersatzDrop(key);
    if (joined) tell('abgeglichen', joined);
    return true;
  },
  _join(rec) {
    try {
      const other = upgrade(sanitizeState(rec));
      // Datenbank war beim Laden nicht lesbar: ihr Stand ist der richtige, von hier kommt nur der Fortschritt dazu
      if (this._rev === null) { this.state = mergeInto(other, this.state); return 'ersetzt'; }
      mergeInto(this.state, other, this._base); return 'ergänzt';
    } catch (e) { console.warn('Lumen: anderer Stand nicht lesbar', e); return ''; }
  },
  saveLayout(layout) { this.layout = layout; if (!this.noPersist) kvSet(keyOf('layout', this.pid), layout).catch(() => {}); },
  // Profile: Liste, neues Profil, wechseln (lädt die App neu), löschen
  profiles() {
    const me = this.meta.list.find(x => x.id === this.pid);
    if (me && this.state.profile && this.state.profile.name) me.name = this.state.profile.name;
    return this.meta.list;
  },
  async saveMeta() { if (!this.noPersist) await kvSet(META, this.meta); },
  // Profil-Liste neu lesen: ein anderes Fenster kann Profile angelegt oder gelöscht haben
  async syncMeta() {
    const m = this.noPersist ? null : await kvGet(META).catch(() => null);
    if (isObj(m)) this.meta = cleanMeta(m);
  },
  async switchTo(pid) {
    await this.syncMeta();
    if (!this.meta.list.some(x => x.id === pid)) return;
    this.profiles();
    await this.flush();
    this.meta.active = pid;
    await this.saveMeta();
  },
  async createProfile(name) {
    await this.syncMeta();
    if (this.meta.list.length >= 12) throw new Error('Höchstens 12 Profile');
    const pid = 'p' + Math.random().toString(36).slice(2, 9);
    this.meta.list.push({ id: pid, name: str(name, 30) });
    await this.saveMeta();
    await this.switchTo(pid);
    return pid;
  },
  async deleteProfile(pid) {
    await this.syncMeta();
    if (pid === this.pid || !this.meta.list.some(x => x.id === pid)) return false;
    this.meta.list = this.meta.list.filter(x => x.id !== pid);
    await this.saveMeta();
    if (!this.noPersist) { 
      const vs = await kvGet('versuche:' + pid).catch(() => null); // Generalproben dieses Profils
      for (const v of Array.isArray(vs) ? vs : []) if (isObj(v) && idOk(v.id)) await kvDel(`versuch:${pid}:${v.id}`);
      await kvDel('versuche:' + pid);
      const a = await kvGet('probe-aktiv').catch(() => null);
      if (isObj(a) && a.pid === pid) await kvDel('probe-aktiv');
      await kvDel(keyOf('state', pid)); await kvDel(keyOf('layout', pid));
    }
    return true;
  },
  // versuche: Generalproben dieses Profils (gp-versuch.js), liegen neben dem Stand
  exportBlob(versuche = []) {
    const data = { app: 'lumen', kind: 'backup', version: 2, exported: new Date().toISOString(), state: this.state, versuche };
    return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  },
  // Prüft die Datei vollständig, bevor etwas übernommen wird. Wirft bei falschem Format.
  importText(text) {
    if (typeof text !== 'string' || text.length > 20e6) throw new Error('Datei zu groß');
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('Keine gültige Datei'); }
    if (!data || data.app !== 'lumen' || typeof data.state !== 'object' || !data.state) throw new Error('Keine Lumen-Sicherung');
    const st = sanitizeState(data.state, true);
    this.importVersuche = Array.isArray(data.versuche) ? data.versuche : []; // übernimmt der Aufrufer (gp-versuch.js prüft sie)
    this.state = upgrade(st);
    // die Datei selbst ist ein Backup vom Tag des Exports
    const day = str(data.exported, 40).slice(0, 10);
    if (dateOk(day) && day > this.state.settings.lastBackup) this.state.settings.lastBackup = day;
    this._force = true; // die Datei ersetzt den Stand, auch wenn ein anderes Fenster inzwischen gespeichert hat
    this.save();
    return this.state;
  },
};
// Beim Verlassen sofort speichern, aber nur, wenn sich hier etwas geändert hat
addEventListener('pagehide', () => store.flushChanged());
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flushChanged(); });

// ---------- Prüfen und Bereinigen ----------
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const str = (x, max = 200) => (typeof x === 'string' ? x.slice(0, max) : '');
const num = (x, lo = -1e9, hi = 1e9) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : 0);
// Zeitstempel in Millisekunden (etwa 1,8e12) brauchen eine eigene Grenze, num() würde sie bei 1e9 kappen
const stamp = x => num(x, 0, 1e14);
export const REAL_STAMP = 1e12; // alles darunter (1970 bis 2001) ist ein gekappter Zeitstempel aus Update 2
const idOk = k => typeof k === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(k);
// echter Kalendertag zwischen 2020 und 2100 (unsinnige Jahre würden die Flamme über Jahrhunderte rechnen lassen)
const dateOk = d => {
  if (typeof d !== 'string' || !/^(20[2-9]\d|2100)-\d{2}-\d{2}$/.test(d)) return false;
  const t = Date.parse(d + 'T00:00:00Z');
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
};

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
  for (const [k, f] of Object.entries(isObj(st.koennen) ? st.koennen : {})) {
    if (idOk(k) && isObj(f) && num(f.R)) out.koennen[k] = { R: num(f.R, 600, 1800), n: num(f.n, 0, 1e6), s: num(f.s, 0, 1e6) };
  }
  out.unlocked = Array.isArray(st.unlocked) ? st.unlocked.filter(idOk).slice(0, 2000) : [];
  for (const [k, d] of Object.entries(isObj(st.days) ? st.days : {})) {
    if (!dateOk(k) || !isObj(d)) continue;
    const pct = o => (isObj(o) ? Object.fromEntries(Object.entries(o).filter(([a]) => idOk(a)).map(([a, v]) => [a, num(v, 0, 100)])) : {});
    out.days[k] = { done: !!d.done, total: num(d.total, 0, 500), correct: num(d.correct, 0, 500), secs: num(d.secs, 0, 180), span: num(d.span, 0, 30), minutes: fixMinutes(d), riddle: d.riddle == null ? null : !!d.riddle, kind: str(d.kind, 10), before: pct(d.before), after: pct(d.after), bonus: !!d.bonus };
    if (d.knapp) out.days[k].knapp = true;
    if (isObj(d.stufen)) out.days[k].stufen = Object.fromEntries(Object.entries(d.stufen).filter(([a, v]) => idOk(a) && [1, 2, 3].includes(v)).slice(0, 10));
    if (isObj(d.extra)) { const x = Object.entries(d.extra).filter(([a]) => idOk(a)).slice(0, 60).map(([a, v]) => [a, num(v, 0, 200)]); if (x.length) out.days[k].extra = Object.fromEntries(x); }
    if (isObj(d.konto)) out.days[k].konto = Object.fromEntries(Object.entries(d.konto).filter(([a]) => idOk(a)).slice(0, 60).map(([a, v]) => [a, num(v, -3600, 3600)]));
  }
  const runde = r => (isObj(r) && dateOk(r.date) && Array.isArray(r.items) ? {
    date: r.date, kind: str(r.kind, 10) || 'day', idx: num(r.idx, 0, 500), started: stamp(r.started), minutes: num(r.minutes, 0, 120),
    items: r.items.filter(x => isObj(x) && idOk(x.id)).slice(0, 200).map(x => ({ id: x.id, kind: str(x.kind, 12) })),
    results: (Array.isArray(r.results) ? r.results : []).filter(x => isObj(x) && idOk(x.id)).slice(0, 200).map(x => ({ id: x.id, ok: !!x.ok, secs: num(x.secs, 0, 1000), nach: num(x.nach, 0, 180), memory: !!x.memory, span: num(x.span, 0, 30) })),
    riddle: isObj(r.riddle) && idOk(r.riddle.id) ? { id: r.riddle.id, done: !!r.riddle.done, ok: r.riddle.ok == null ? null : !!r.riddle.ok, secs: num(r.riddle.secs, 0, 1000) } : null,
    ...(r.knapp ? { knapp: true } : {}),
    before: isObj(r.before) ? Object.fromEntries(Object.entries(r.before).filter(([a]) => idOk(a)).map(([a, v]) => [a, num(v, 0, 100)])) : {},
    ...(isObj(r.hoer) && idOk(r.hoer.id) && isObj(r.hoer.a) ? { hoer: { id: r.hoer.id, n: num(r.hoer.n, 0, 99), a: Object.fromEntries(Object.entries(r.hoer.a).filter(([a]) => idOk(a)).slice(0, 10).map(([a, v]) => [a, Array.isArray(v) ? [!!v[0], v[1] == null ? null : num(v[1], 0, 20)] : typeof v === 'string' ? str(v, 20) : num(v, 0, 20)])) } } : {}),
  } : null);
  if (isObj(st.tempo)) out.tempo = {
    n: Math.round(num(st.tempo.n, 0, 1e6)), f: num(st.tempo.f, 0, 10) || 1,
    art: Object.fromEntries(Object.entries(isObj(st.tempo.art) ? st.tempo.art : {}).filter(([k, a]) => idOk(k) && isObj(a) && num(a.n) > 0 && num(a.s) > 0).slice(0, 40).map(([k, a]) => [k, { n: Math.round(num(a.n, 0, 1e6)), s: num(a.s, 0, 1000) }])),
  };
  out.round = runde(st.round);
  if (num(st.hoerNein) > 0) out.hoerNein = num(st.hoerNein);
  out.bonus = runde(st.bonus);
  const s = isObj(st.settings) ? st.settings : {};
  const merk = isObj(st.merk) ? st.merk : {};
  for (const a of ['woerter', 'einkauf', 'namen', 'kette']) if (Array.isArray(merk[a])) out.merk[a] = merk[a].filter(Array.isArray).slice(-60).map(l => l.filter(x => typeof x === 'string').slice(0, 20).map(x => str(x, 80)));
  out.desk = Array.isArray(st.desk) ? [...new Set(st.desk.filter(idOk))].slice(0, 300) : [];
  out.settings = { examDate: dateOk(s.examDate) ? s.examDate : '', name: str(s.name, 20), place: s.place === 'unterwegs' ? 'unterwegs' : 'schreibtisch' };
  // Lesbarkeit, Hilfe-Hinweise, Backup, Kalender
  out.settings.fontSize = ['s', 'm', 'l'].includes(s.fontSize) ? s.fontSize : 'm';
  out.settings.theme = ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto';
  out.settings.design = ['leopink', 'pink', 'leo', 'blau'].includes(s.design) ? s.design : ''; // leer: noch nicht gewählt
  out.settings.help = Array.isArray(s.help) ? s.help.filter(idOk).slice(0, 30) : [];
  // „Nicht mehr zeigen“ bei den amtlichen Terminen: Prüfung und Jahr, z. B. „bw-rsa:2027“. Bis v31 stand unter zpOff nur das Jahr der ZP10.
  out.settings.termineAus = (Array.isArray(s.termineAus) ? s.termineAus : num(s.zpOff, 0, 2100) ? ['zp10-nrw:' + num(s.zpOff, 0, 2100)] : []).filter(x => typeof x === 'string' && /^[\w-]{1,40}:\d{4}$/.test(x)).slice(-20);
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
    // dreiteilige Aufgabe: ein Text je Teil und die gewählte Wahlaufgabe (−1 = noch keine)
    if (Array.isArray(w.parts)) Object.assign(out.writing[k], { parts: w.parts.slice(0, 6).map(x => str(x, 10000)), pick: Number.isInteger(w.pick) && w.pick >= 0 && w.pick < 6 ? w.pick : -1 });
  }
  for (const [k, l] of Object.entries(isObj(st.notizen) ? st.notizen : {}).slice(0, 40)) {
    const x = idOk(k) && Array.isArray(l) ? l.map(s => str(s, 100).trim()).filter(Boolean).slice(0, 3) : [];
    if (x.length) out.notizen[k] = x;
  }
  for (const [k, d] of Object.entries(isObj(st.duels) ? st.duels : {})) {
    if (!idOk(k) || !isObj(d) || !Array.isArray(d.ids)) continue;
    const pl = p => (isObj(p) ? { n: str(p.n, 20), r: str(p.r, 12).replace(/[^01]/g, ''), t: num(p.t, 0, 36000) } : null);
    if (!isObj(d.a) || !d.ids.some(idOk)) continue; // ohne Ergebnis von A nicht spielbar
    out.duels[k] = { id: k, ids: d.ids.filter(idOk).slice(0, 12), a: pl(d.a), b: pl(d.b), role: ['a', 'b', 'x'].includes(d.role) ? d.role : 'x', created: stamp(d.created) };
  }
  out.profile = sanitizeProfile(st.profile);
  const pruefungen = list => (Array.isArray(list) ? list : []).filter(isObj).slice(0, 100).map(e => ({
    id: idOk(e.id) ? e.id : 'p' + Math.random().toString(36).slice(2, 9), name: str(e.name, 80) || 'Prüfung', subject: str(e.subject, 40),
    date: dateOk(e.date) ? e.date : '', topics: Array.isArray(e.topics) ? e.topics.filter(idOk).slice(0, 100) : [],
    // Amtlicher Termin, den Lumen eingetragen hat: Prüfung/Fach, z. B. „nw-abitur/gesch@eA“ (plan.js). Selbst eingetragene haben keinen.
    ...(typeof e.amt === 'string' && /^[\w-]{1,40}\/[\w-]{1,12}(@\w{1,4})?$/.test(e.amt) ? { amt: e.amt } : {}),
    // Arbeits-Modus: Art, Sprints pro Tag (0 = aus), erledigte Sprints je Tag, Abschluss-Test erledigt am
    kind: ['pruefung', 'klassenarbeit', 'test'].includes(e.kind) ? e.kind : 'pruefung', sprints: num(e.sprints, 0, 5),
    lead: Math.round(num(e.lead, 0, 365)), // Sprints beginnen erst so viele Tage vorher (0 = sofort)
    log: isObj(e.log) ? Object.fromEntries(Object.entries(e.log).filter(([k]) => dateOk(k)).slice(-120).map(([k, v]) => [k, num(v, 0, 10)])) : {},
    final: dateOk(e.final) ? e.final : '', finalScore: e.finalScore == null ? null : num(e.finalScore, 0, 100),
    // „Was kam dran?“ nach der Prüfung: Tag der Antwort, Note (0 = keine Angabe), schwierige Themen
    rev: isObj(e.rev) ? { day: num(e.rev.day), note: Math.round(num(e.rev.note, 0, 6)), hard: Array.isArray(e.rev.hard) ? e.rev.hard.filter(idOk).slice(0, 60) : [] } : null,
  }));
  out.exams = pruefungen(st.exams);
  out.ablage = pruefungen(st.ablage);
  out.why = (Array.isArray(st.why) ? st.why : []).filter(x => isObj(x) && idOk(x.id) && idOk(x.t) && [1, 2, 3].includes(x.w)).slice(-400).map(x => ({ id: x.id, t: x.t, d: num(x.d), w: x.w }));
  // Übungsprobe: laufende (höchstens eine) und fertige. Je Prüfungsteil: Aufgaben (q1 …), Antworten (log1 …) und gebrauchte Zeit (used1 …)
  const plog = l => (Array.isArray(l) ? l : []).filter(x => isObj(x) && idOk(x.id)).slice(0, 80).map(x => ({ id: x.id, ok: !!x.ok, solution: str(x.solution, 600) }));
  const pids = l => (Array.isArray(l) ? l : []).filter(idOk).slice(0, 80);
  const pw = w => (isObj(w) && idOk(w.id) && idOk(w.draft) ? { id: w.id, draft: w.draft, ok: num(w.ok, 0, 40), n: num(w.n, 0, 40), words: num(w.words, 0, 1e5) } : null);
  const teile = x => Object.assign({}, ...[1, 2, 3, 4, 5, 6].filter(n => n < 3 || Array.isArray(x['q' + n])).map(n => ({ ['q' + n]: pids(x['q' + n]), ['log' + n]: plog(x['log' + n]), ['used' + n]: num(x['used' + n], 0, 36000) })));
  // Bis v31 gab es sie nur für die ZP10, ohne Angabe von Modul (fertige) und Teil (laufende)
  const kopf = x => ({ id: x.id, modul: idOk(x.modul) ? x.modul : 'zp10-nrw', fach: x.fach, niveau: str(x.niveau, 4), jahr: num(x.jahr, 0, 2100), day: num(x.day) });
  const pb = isObj(st.probe) && idOk(st.probe.id) && idOk(st.probe.modul) && idOk(st.probe.fach) ? st.probe : null;
  if (pb) {
    const stage = /^(q[1-6]|pause|wahl|text)$/.test(pb.stage) ? pb.stage : 'q1', teil = num(pb.teil, 0, 6);
    out.probe = { ...kopf(pb), stage, teil: teil || (stage === 'q1' ? 1 : 2), ...teile(pb), idx: num(pb.idx, 0, 80), left: num(pb.left, 0, 36000), bis: num(pb.bis, 0, 1e14), total: teil || stage !== 'q1' ? num(pb.total, 0, 36000) : 0, wahl: pids(pb.wahl), w: pw(pb.w) };
  } else out.probe = null;
  out.probes = (Array.isArray(st.probes) ? st.probes : []).filter(x => isObj(x) && idOk(x.id) && idOk(x.fach)).slice(0, 12).map(x => ({ ...kopf(x), ...teile(x), w: pw(x.w) }));
  out.nach = (Array.isArray(st.nach) ? st.nach : []).filter(x => isObj(x) && idOk(x.v) && Array.isArray(x.topics)).slice(0, 6).map(x => ({ v: x.v, topics: x.topics.filter(idOk).slice(0, 12), bis: num(x.bis) }));
  out.own = sanitizeOwn(st.own);
  const gids = l => (Array.isArray(l) ? l : []).filter(idOk).slice(0, 2100), themen = new Set(out.own.topics.map(t => t.id));
  for (const [k, g] of Object.entries(isObj(st.gang) ? st.gang : {})) {
    if (themen.has(k) && isObj(g)) out.gang[k] = { ri: ['ab', 'ba', 'mix'].includes(g.ri) ? g.ri : 'ab', ok: [...new Set(gids(g.ok))], offen: gids(g.offen), rest: gids(g.rest), teil: num(g.teil, 0, 200), zeit: stamp(g.zeit), fertig: num(g.fertig) };
  }
  // bis Update 3 gab es nur eine pausierte Übung (Objekt statt Liste, ohne id)
  out.paused = (Array.isArray(st.paused) ? st.paused : [st.paused]).filter(pz => isObj(pz) && Array.isArray(pz.items)).slice(0, 8).map((pz, i) => ({
    id: idOk(pz.id) ? pz.id : 'z' + num(pz.day) + i,
    label: str(pz.label, 60) || 'Übung', idx: num(pz.idx, 0, 200), day: num(pz.day),
    items: pz.items.filter(x => isObj(x) && idOk(x.id)).slice(0, 200).map(x => ({ id: x.id, kind: str(x.kind, 12) })),
  })).filter(pz => pz.idx < pz.items.length);
  out.reports = (Array.isArray(st.reports) ? st.reports : []).filter(r => isObj(r) && idOk(r.id)).slice(-200).map(r => ({
    id: r.id, topic: str(r.topic, 80), q: str(r.q, 200), kind: str(r.kind, 30), note: str(r.note, 300), day: num(r.day), v: Math.round(num(r.v, 0, 1e5)), ...(r.sent === true ? { sent: true } : {}),
  }));
  out.review = Array.isArray(st.review) ? [...new Set(st.review.filter(idOk))].slice(0, 300) : [];
  const fl = isObj(st.flame) ? st.flame : {};
  out.flame = { best: Math.round(num(fl.best, 0, 1e5)), party: dateOk(fl.party) ? fl.party : '', note: dateOk(fl.note) ? fl.note : '' };
  out.snap = isObj(st.snap) && Array.isArray(st.snap.c) ? { day: num(st.snap.day), c: st.snap.c.slice(0, 5).map(x => num(x, 0, 1e6)) } : null;
  const pl = isObj(st.plan) && idOk(st.plan.modul) && Array.isArray(st.plan.items) ? st.plan : null;
  out.plan = pl ? {
    modul: pl.modul, jahr: num(pl.jahr, 0, 2100), since: num(pl.since), start: num(pl.start),
    items: pl.items.filter(x => isObj(x) && idOk(x.t) && idOk(x.f)).slice(0, 300).map(x => ({ w: num(x.w), f: x.f, t: x.t })),
    log: Object.fromEntries(Object.entries(isObj(pl.log) ? pl.log : {}).filter(([k]) => idOk(k)).slice(-60).map(([k, v]) => [k, num(v)])),
  } : null;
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
    minutes: [5, 10, 20, 30].includes(p.minutes) ? p.minutes : 20, modules: list(p.modules, 40), focus: list(p.focus, 20, 80), kidMode: p.kidMode !== false, readAloud: !!p.readAloud,
    stage: ['grundschule', 'sek1', 'oberstufe', 'studium', 'beruf'].includes(p.stage) ? p.stage : (num(p.grade, 1, 13) <= 4 ? 'grundschule' : num(p.grade, 1, 13) >= 11 ? 'oberstufe' : 'sek1'),
    studyField: str(p.studyField, 60), semester: num(p.semester, 1, 20) || 1,
    // Version 2: Logik, Gedächtnis, Allgemeinwissen sind wählbar. Wer schon eingerichtet war, behält sie.
    // Version 3: Das Bundesland ist wirklich gewählt oder leer, Ziele und Module richten sich danach (migrateProfile in profile.js).
    v: p.v >= 3 ? 3 : 2, g8: !!p.g8, track: ['berufsschule', 'berufsfachschule', 'hhs', 'fos', 'bg', 'sonstiger'].includes(p.track) ? p.track : '',
    onboarded: !!p.onboarded, placed: !!p.placed, kennen: p.kennen === true, // kennen: Die Kennenlern-Runde steht noch aus (kennen.js)
    // Niveau je Fach (eA: Leistungskurs oder erweitert, gA: Grundkurs oder grundlegend, siehe niveauKey) und Module, die Lumen schon einmal vorgeschlagen hat (null: noch nie gemerkt)
    niveau: Object.fromEntries(Object.entries(isObj(p.niveau) ? p.niveau : {}).filter(([k, v]) => idOk(k) && ['eA', 'gA'].includes(v)).slice(0, 24)),
    gesehen: Array.isArray(p.gesehen) ? list(p.gesehen, 80) : null,
    // Fragen, die nach dem schnellen Start später einzeln kommen
    // Schuljahr, für das die Klasse stimmt (Jahr, in dem es begonnen hat, 0 = noch nie gemerkt), wie oft „Noch nicht“ und ab welchem Tag wieder gefragt wird
    sj: Math.round(num(p.sj, 0, 2100)), sjNein: Math.round(num(p.sjNein, 0, 9)), sjAb: num(p.sjAb),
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

// Lernminuten eines Tages: Tagesrunde plus Generalproben, Korrekturen, Sprints und Abschluss-Test
export const extraMinutes = d => Object.values((d && d.extra) || {}).reduce((a, b) => a + b, 0);
export const dayMinutes = d => ((d && d.minutes) || 0) + extraMinutes(d);
