// Einrichtung beim ersten Start (eine Frage pro Bildschirm) und Profil-Seite.
import { NS } from './ns.js';
import { store, dayNum, sanitizeProfile } from './store.js';
import { content } from './content.js';
import { runSession } from './session.js';
import { h, pageHead, row, group, fold, toast } from './ui.js';
import { navigate } from './nav.js';
import { LEVEL_D, topicRec, topicRelevant, matchesSubject, inPlan, fitsLevel, resetUnstartedRound, refreshUnlocks } from './learn.js';

export const LANDS = ['Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern', 'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen'];
export const SCHOOLS = ['Grundschule', 'Hauptschule', 'Realschule', 'Gesamtschule', 'Sekundarschule', 'Gymnasium', 'Berufskolleg', 'Sonstige'];
export const FAECHER = [
  ['de', 'Deutsch'], ['ma', 'Mathe'], ['en', 'Englisch'], ['bio', 'Biologie'], ['ch', 'Chemie'], ['ph', 'Physik'],
  ['gesch', 'Geschichte'], ['pol', 'Politik'], ['erd', 'Erdkunde'], ['wi', 'Wirtschaft'],
];
// Training: frei wählbar wie ein Fach
export const TRAINING = [['lo', 'Logik'], ['ge', 'Gedächtnis'], ['aw', 'Allgemeinwissen']];
export const STAGES = [['grundschule', 'Grundschule'], ['sek1', 'Klasse 5 bis 10'], ['oberstufe', 'Oberstufe'], ['studium', 'Studium'], ['beruf', 'Ausbildung oder Beruf']];
export const STUDY_FIELDS = ['Informatik', 'Wirtschaftswissenschaften', 'Maschinenbau', 'Elektrotechnik', 'Mathematik', 'Physik', 'Chemie', 'Biologie', 'Medizin', 'Psychologie', 'Lehramt', 'Sozialwissenschaften', 'Jura', 'Sprachen und Kultur'];
export const stageName = id => (STAGES.find(s => s[0] === id) || [id, id])[1];
export const EXAM_TYPES = ['ZP10', 'Abschluss Klasse 9/10', 'Abitur', 'Klassenarbeiten', 'Sonstige'];
export const DIFFICULTIES = {
  de: [['gross', 'Groß- und Kleinschreibung'], ['komma', 'Kommas'], ['dassdas', 'das/dass'], ['schreiben', 'Texte schreiben'], ['lesen', 'Leseverstehen'], ['grammatik', 'Grammatik']],
  ma: [['brueche', 'Bruchrechnen'], ['prozent', 'Prozent'], ['gleichungen', 'Gleichungen'], ['geometrie', 'Geometrie'], ['funktionen', 'Funktionen'], ['text', 'Textaufgaben']],
  en: [['vokabeln', 'Vokabeln'], ['zeiten', 'Zeiten'], ['grammatik', 'Grammatik'], ['hoeren', 'Hörverstehen'], ['schreiben', 'Schreiben'], ['lesen', 'Leseverstehen']],
  bio: [['begriffe', 'Fachbegriffe'], ['zusammenhaenge', 'Zusammenhänge erklären']],
  ch: [['begriffe', 'Fachbegriffe'], ['formeln', 'Formeln und Reaktionen'], ['rechnen', 'Rechnen']],
  ph: [['begriffe', 'Fachbegriffe'], ['formeln', 'Formeln umstellen'], ['rechnen', 'Rechnen mit Einheiten']],
  gesch: [['daten', 'Daten und Ereignisse'], ['quellen', 'Quellen auswerten'], ['zusammenhaenge', 'Zusammenhänge erklären']],
  pol: [['begriffe', 'Fachbegriffe'], ['system', 'Politisches System'], ['meinung', 'Meinung begründen']],
  erd: [['karten', 'Karten und Orte'], ['klima', 'Klima und Umwelt'], ['begriffe', 'Fachbegriffe']],
  wi: [['rechnen', 'Rechnen mit Geld'], ['begriffe', 'Fachbegriffe'], ['zusammenhaenge', 'Zusammenhänge erklären']],
};
// Berufskolleg: statt Klasse der Bildungsgang
export const BK_TRACKS = [['berufsschule', 'Berufsschule (Ausbildung)'], ['berufsfachschule', 'Berufsfachschule'], ['hhs', 'Höhere Handelsschule'], ['fos', 'Fachoberschule'], ['bg', 'Berufliches Gymnasium'], ['sonstiger', 'Sonstiger Bildungsgang']];
export const trackName = id => (BK_TRACKS.find(t => t[0] === id) || [id, ''])[1];
const BK_GRADE = { berufsschule: 11, berufsfachschule: 11, hhs: 11, fos: 12, sonstiger: 11 };
const SCHOOL_MAX = { Hauptschule: 10, Realschule: 10, Sekundarschule: 10, Gesamtschule: 13, Sonstige: 13 };
// Ab welcher Klasse beginnt die Oberstufe? G8: Klasse 10 ist die Einführungsphase.
const upperStart = d => (d.school === 'Gymnasium' && d.g8 ? 10 : 11);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
// Klassen, die zur Schulform passen
export function gradeOptions(d) {
  if (d.stage === 'grundschule' || d.school === 'Grundschule') return [1, 2, 3, 4];
  if (d.school === 'Berufskolleg') return [11, 12, 13];
  const max = d.school === 'Gymnasium' ? (d.g8 ? 12 : 13) : (SCHOOL_MAX[d.school] || 13);
  const all = range(5, max);
  if (d.stage === 'sek1') return all.filter(g => g <= 10);
  if (d.stage === 'oberstufe') return all.filter(g => g >= upperStart(d));
  return all;
}
// Kurzbeschreibung: „Gymnasium (G9), Klasse 8“, „Berufskolleg, Fachoberschule“
export function schoolLine(p) {
  if (p.school === 'Berufskolleg') return `Berufskolleg, ${trackName(p.track) || 'Bildungsgang offen'}${p.track === 'bg' ? `, Jahrgang ${p.grade}` : ''}`;
  if (p.school === 'Gymnasium') return `Gymnasium (${p.g8 ? 'G8' : 'G9'}), Klasse ${p.grade}`;
  return `${p.school}, Klasse ${p.grade}`;
}
export const fachName = id => ([...FAECHER, ...TRAINING].find(f => f[0] === id) || [id, id])[1];

export function defaultProfile() {
  return { v: 2, stage: 'sek1', studyField: '', semester: 1, name: '', land: 'Nordrhein-Westfalen', school: 'Gesamtschule', grade: 10, subjects: ['de', 'ma', 'en', 'lo', 'ge', 'aw'], custom: [], examTypes: ['ZP10'], difficulties: { de: [] }, g8: false, track: '', minutes: 20, modules: [], focus: [], onboarded: false, placed: false };
}
export function profile() { return store.state.profile || (store.state.profile = defaultProfile()); }
export function needsSetup() { return !store.state.profile || !store.state.profile.onboarded; }

// Vorschlag für Prüfungsmodule aus Prüfungen, Klasse, Schulform und Bundesland
export function suggestModules(p = profile()) {
  const mods = content.modules || [];
  return mods.filter(m => {
    const s = m.suggest || {};
    if (s.examTypes && !s.examTypes.some(t => p.examTypes.includes(t))) return false;
    if (s.grades && (p.grade < s.grades[0] || p.grade > s.grades[1])) return false;
    if (s.lands && !s.lands.includes(p.land)) return false;
    if (s.stages && !s.stages.includes(p.stage)) return false;
    return true;
  }).map(m => m.id);
}

// ---------- Einrichtung ----------
const STAGE_STEPS = {
  grundschule: ['stage', 'name', 'land', 'grade', 'minutes', 'test', 'done'],
  sek1: ['stage', 'name', 'land', 'school', 'g8', 'track', 'grade', 'subjects', 'exams', 'difficulties', 'minutes', 'test', 'done'],
  oberstufe: ['stage', 'name', 'land', 'school', 'g8', 'track', 'grade', 'subjects', 'exams', 'difficulties', 'minutes', 'test', 'done'],
  studium: ['stage', 'name', 'field', 'semester', 'minutes', 'test', 'done'],
  beruf: ['stage', 'name', 'land', 'subjects', 'minutes', 'test', 'done'],
};
// Schneller Start: nur drei Dinge (Wo stehst du, Schulform/Klasse, Fächer), danach sofort die erste Aufgabe.
const QUICK_STEPS = {
  grundschule: ['stage', 'grade'],
  sek1: ['stage', 'school', 'g8', 'track', 'grade', 'subjects'],
  oberstufe: ['stage', 'school', 'g8', 'track', 'grade', 'subjects'],
  studium: ['stage', 'field', 'semester'],
  beruf: ['stage', 'subjects'],
};
// Die restlichen Fragen stellt die App später einzeln (eine am Tag, nach der Runde)
const LATER = {
  grundschule: ['minutes', 'name'],
  sek1: ['minutes', 'exams', 'difficulties', 'name', 'land'],
  oberstufe: ['minutes', 'exams', 'difficulties', 'name', 'land'],
  studium: ['minutes', 'name'],
  beruf: ['minutes', 'name', 'land'],
};
export const LATER_TITLES = { minutes: 'Wie lange willst du täglich lernen?', exams: 'Was ist dein Abschluss-Ziel?', difficulties: 'Was fällt dir schwer?', name: 'Wie heißt du?', land: 'In welchem Bundesland gehst du zur Schule?' };
const ALL_STEPS = [...new Set(Object.values(STAGE_STEPS).flat())];
let STEPS = STAGE_STEPS.sek1;
const stepTable = () => (editMode ? STAGE_STEPS : QUICK_STEPS);
// Schritte, die zur Auswahl passen: G8/G9 nur am Gymnasium, Bildungsgang nur am Berufskolleg,
// Klasse am Berufskolleg nur im Beruflichen Gymnasium.
function stepsFor(d) {
  return (stepTable()[d.stage] || stepTable().sek1).filter(s =>
    s === 'g8' ? d.school === 'Gymnasium'
      : s === 'track' ? d.school === 'Berufskolleg'
        : s === 'grade' ? d.school !== 'Berufskolleg' || d.track === 'bg' : true);
}
// Stufe aus Schulform und Klasse ableiten (z. B. Gesamtschule Klasse 11 → Oberstufe)
function stageFromGrade(d) {
  if (d.stage !== 'sek1' && d.stage !== 'oberstufe') return;
  const st = d.school === 'Berufskolleg' || d.grade >= upperStart(d) ? 'oberstufe' : 'sek1';
  if (st === 'oberstufe' && d.stage === 'sek1' && d.examTypes.includes('ZP10') && !d.examTypes.includes('Abitur')) d.examTypes = d.examTypes.filter(e => e !== 'ZP10').concat('Abitur');
  d.stage = st;
}

// Werte, die aus „Wo stehst du?“ folgen
// Angaben je Stufe merken: Wer sich vertippt oder zurückwechselt, bekommt seine alte Auswahl wieder
const stageMemo = {};
const STAGE_KEYS = ['school', 'track', 'g8', 'grade', 'subjects', 'examTypes', 'difficulties', 'minutes'];
function applyStage(d, st) {
  if (st === d.stage && d.onboarded) return;
  if (d.onboarded) stageMemo[d.stage] = JSON.parse(JSON.stringify(Object.fromEntries(STAGE_KEYS.map(k => [k, d[k]]))));
  if (stageMemo[st]) { Object.assign(d, JSON.parse(JSON.stringify(stageMemo[st])), { stage: st }); return; }
  if (d.stage === 'oberstufe' && st !== 'oberstufe') d.examTypes = d.examTypes.filter(x => x !== 'Abitur');
  if (d.stage === 'studium' && st !== 'studium' && !d.subjects.includes('de')) d.subjects = ['de', ...d.subjects];
  d.stage = st;
  if (st === 'grundschule') { d.school = 'Grundschule'; d.subjects = ['de', 'ma']; d.examTypes = []; d.difficulties = {}; if (d.grade > 4) d.grade = 2; if (d.minutes > 10) d.minutes = 10; }
  else {
    if (d.minutes < 10) d.minutes = 20;
    if (st === 'sek1') { if (['Grundschule', 'Berufskolleg'].includes(d.school)) { d.school = 'Gesamtschule'; d.track = ''; } }
    if (st === 'oberstufe') { if (!['Gymnasium', 'Gesamtschule', 'Berufskolleg', 'Sonstige'].includes(d.school)) d.school = 'Gymnasium'; if (!d.examTypes.includes('Abitur')) d.examTypes = ['Abitur']; }
    if (st === 'sek1' || st === 'oberstufe') { const g = gradeOptions(d); if (!g.includes(d.grade)) d.grade = st === 'sek1' ? Math.min(g[g.length - 1], Math.max(g[0], d.grade)) : g[0]; }
    if (st === 'studium') { d.school = 'Sonstige'; d.grade = 13; d.subjects = ['ma', 'lo', 'ge', 'aw']; d.examTypes = []; d.difficulties = {}; }
    if (st === 'beruf') { d.school = 'Sonstige'; d.grade = 10; d.examTypes = []; }
  }
}
let draft = null;
let editMode = false; // aus dem Profil: nur eine Frage ändern, dann zurück
let editReturn = '/angaben';
let laterKey = '';

// Entwurf der Einrichtung zwischenspeichern (je Profil), damit Neuladen die Antworten nicht verliert
const draftKey = () => NS + '.einrichtung.' + store.pid;
function keepDraft() {
  if (!draft || editMode) return;
  try { sessionStorage.setItem(draftKey(), JSON.stringify(draft)); } catch { /* dann eben ohne */ }
}
function dropDraft() { try { sessionStorage.removeItem(draftKey()); } catch { /* egal */ } }
function readDraft() {
  try {
    const d = sanitizeProfile(JSON.parse(sessionStorage.getItem(draftKey())));
    return d && SCHOOLS.includes(d.school) && LANDS.includes(d.land) ? { ...d, onboarded: false, placed: false } : null;
  } catch { return null; }
}

// Gerade angelegtes Profil abbrechen: zurück zum vorherigen Profil, das leere neue verschwindet.
// null, wenn es kein anderes Profil gibt (allererster Start).
function cancelNewProfile() {
  const others = store.meta.list.filter(x => x.id !== store.pid);
  if (!others.length) return null;
  const old = store.pid;
  let busy = false; // ein Doppeltipp darf nicht noch einmal wechseln und löschen
  return async () => {
    if (busy) return; busy = true;
    let last = null; try { last = sessionStorage.getItem(NS + '.vorherigesProfil'); } catch { /* egal */ }
    const to = (others.find(x => x.id === last) || others[0]).id;
    const unused = old !== 'p0' && !Object.keys(store.state.tasks).length && !Object.keys(store.state.days).length;
    dropDraft(); draft = null;
    await store.switchTo(to);
    // Erst das vorherige Profil laden, dann löschen: das aktive Profil lässt sich nicht löschen.
    store.noPersist = true; await store.load(); store.noPersist = false;
    if (unused) await store.deleteProfile(old);
    location.hash = '#/heute'; location.reload();
  };
}

// Später-Frage: eine Frage aus der Einrichtung einzeln stellen, danach zurück zur Startseite
export function laterQuestion(today) {
  const p = store.state.profile;
  if (!p || !p.onboarded || !(p.later || []).length || p.laterDay === today) return null;
  if (!Object.values(store.state.days).some(d => d.done)) return null; // erst nach der ersten Runde
  return p.later[0];
}
export function askLater(key) {
  draft = JSON.parse(JSON.stringify(profile())); editMode = true; editReturn = '/heute'; laterKey = key;
  navigate('/einrichtung/' + key);
}
export function postponeLater(today) {
  const p = profile(); const k = p.later.shift(); if (k) p.later.push(k); p.laterDay = today; store.save();
}
export function editStep(step) {
  draft = JSON.parse(JSON.stringify(profile())); editMode = true; editReturn = '/angaben'; laterKey = '';
  navigate('/einrichtung/' + step);
}

export function renderSetup(view, stepArg) {
  // Einrichtung ist fertig (Zurück-Geste vom Start aus): nicht wieder öffnen
  if (!editMode && (store.state.profile || {}).onboarded) { setTimeout(() => navigate('/heute', { replace: true }), 0); return; }
  if (!draft) draft = JSON.parse(JSON.stringify((!editMode && readDraft()) || store.state.profile || defaultProfile()));
  STEPS = stepsFor(draft);
  const step = Math.max(0, STEPS.indexOf(stepArg || 'stage'));
  // Im Profil immer genau die gewünschte Frage zeigen, auch wenn sie bei der Einrichtung dieser Stufe nicht vorkommt
  const id = editMode && ALL_STEPS.includes(stepArg) ? stepArg : STEPS[step];
  keepDraft();
  view.className = 'view setup';
  const box = h('div', 'stack fade-in');
  for (const ev of ['click', 'input']) box.addEventListener(ev, keepDraft); // läuft nach dem Knopf selbst
  const top = h('div', 'setup-top');
  const back = h('button', 'back', '‹ Zurück');
  // Auf der ersten Frage geht es nur zurück, wenn es noch ein anderes Profil gibt
  const onBack = editMode ? () => leaveEdit(false) : step > 0 ? () => navigate('/einrichtung/' + STEPS[step - 1]) : cancelNewProfile();
  back.onclick = onBack;
  const bar = h('div', 'bar'); const fill = h('i'); fill.style.width = ((step + 1) / STEPS.length * 100) + '%'; bar.append(fill);
  if (onBack) top.append(back);
  top.append(bar);
  box.append(top);
  if (laterKey && editMode) box.append(h('p', 'eyebrow', 'Kurze Frage'));
  const following = () => { const all = stepTable()[draft.stage] || stepTable().sek1; const act = stepsFor(draft); return all.includes(id) ? all.slice(all.indexOf(id) + 1).find(x => act.includes(x)) : undefined; };
  const next = to => { if (editMode) return leaveEdit(true); const n = to || following(); if (n) navigate('/einrichtung/' + n); else finishSetup(false, true); };
  // im Profil: nach Schulform, G8/G9 oder Bildungsgang noch die abhängigen Fragen stellen
  const nextDep = () => { const f = following(); if (editMode && ['g8', 'track', 'grade'].includes(f)) navigate('/einrichtung/' + f, { replace: true }); else next(); };
  const nextBtn = (label = 'Weiter', fn = () => next()) => { const b = h('button', 'btn primary wide', label); b.onclick = fn; return b; };
  const choice = (opts, current, onPick, multi = false) => {
    const wrap = h('div', 'choices');
    for (const [val, label] of opts) {
      const b = h('button', 'choice', label);
      const sel = multi ? current.includes(val) : current === val;
      if (sel) b.classList.add('sel');
      b.onclick = () => { onPick(val); if (multi) b.classList.toggle('sel'); else { wrap.querySelectorAll('.choice').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); } };
      wrap.append(b);
    }
    return wrap;
  };
  const onEnter = (inp, fn) => inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(); } });
  const toggle = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };

  if (id === 'stage') {
    box.append(pageHead(editMode ? 'Wo stehst du?' : 'Willkommen. Wo stehst du?', { sub: 'Danach passen sich die nächsten Fragen an.' }));
    box.append(choice(STAGES, draft.stage, v => { applyStage(draft, v); setTimeout(() => next(editMode ? null : (QUICK_STEPS[v] || STEPS)[1]), 150); }));
    const skip = h('button', 'link', 'Einrichtung überspringen'); skip.onclick = () => finishSetup(true);
    if (!editMode) box.append(skip);
  } else if (id === 'field') {
    box.append(pageHead('Was studierst du?', { sub: 'Wähle ein Fach oder schreib es selbst.' }));
    box.append(choice(STUDY_FIELDS.map(f => [f, f]), draft.studyField, v => { draft.studyField = v; setTimeout(() => next(), 150); }));
    const inp = h('input', 'answer-input'); inp.placeholder = 'Anderes Studienfach'; inp.maxLength = 60;
    if (draft.studyField && !STUDY_FIELDS.includes(draft.studyField)) inp.value = draft.studyField;
    inp.oninput = () => { draft.studyField = inp.value.trim(); };
    onEnter(inp, () => next());
    box.append(inp, nextBtn());
  } else if (id === 'semester') {
    box.append(pageHead('In welchem Semester bist du?'));
    const c = choice([1, 2, 3, 4, 5, 6, 7, 8, 9].map(g => [g, g === 9 ? '9+' : String(g)]), draft.semester || 1, v => { draft.semester = v; setTimeout(() => next(), 150); });
    c.classList.add('grid5'); box.append(c);
    box.append(h('p', 'muted small', 'Vor dem ersten Semester? Wähle 1: Der Brückenkurs Mathe ist genau dafür gedacht.'));
  } else if (id === 'name') {
    box.append(pageHead('Wie heißt du?', { sub: 'Optional. Lumen nutzt den Namen nur für die Begrüßung.' }));
    const inp = h('input', 'answer-input'); inp.value = draft.name; inp.maxLength = 30; inp.placeholder = 'Vorname'; inp.autocomplete = 'given-name';
    inp.oninput = () => { draft.name = inp.value.trim(); };
    onEnter(inp, () => next());
    box.append(inp, nextBtn());
  } else if (id === 'land') {
    box.append(pageHead('In welchem Bundesland gehst du zur Schule?'));
    box.append(choice(LANDS.map(l => [l, l]), draft.land, v => { draft.land = v; setTimeout(() => next(), 150); }));
  } else if (id === 'school') {
    box.append(pageHead('Welche Schulform?'));
    const schools = draft.stage === 'oberstufe' ? ['Gymnasium', 'Gesamtschule', 'Berufskolleg', 'Sonstige'] : ['Hauptschule', 'Realschule', 'Sekundarschule', 'Gesamtschule', 'Gymnasium', 'Sonstige'];
    box.append(choice(schools.map(l => [l, l]), draft.school, v => {
      draft.school = v;
      if (v !== 'Berufskolleg') draft.track = '';
      if (!gradeOptions(draft).includes(draft.grade) && v !== 'Berufskolleg') draft.grade = gradeOptions(draft)[0];
      setTimeout(nextDep, 150);
    }));
  } else if (id === 'g8') {
    box.append(pageHead('G8 oder G9?', { sub: 'G9: Abitur nach Klasse 13. G8: Abitur nach Klasse 12. Wenn du unsicher bist, nimm G9.' }));
    box.append(choice([[false, 'G9 · Abitur nach 13 Jahren'], [true, 'G8 · Abitur nach 12 Jahren']], !!draft.g8, v => {
      draft.g8 = v; if (!gradeOptions(draft).includes(draft.grade)) draft.grade = gradeOptions(draft).slice(-1)[0];
      setTimeout(nextDep, 150);
    }));
  } else if (id === 'track') {
    box.append(pageHead('Welcher Bildungsgang?', { sub: 'Am Berufskolleg zählt der Bildungsgang statt der Klasse.' }));
    box.append(choice(BK_TRACKS, draft.track, v => {
      draft.track = v;
      if (v === 'bg') { if (!draft.examTypes.includes('Abitur')) draft.examTypes = ['Abitur']; if (draft.grade < 11) draft.grade = 11; }
      else { draft.grade = BK_GRADE[v]; draft.examTypes = draft.examTypes.filter(e => e !== 'Abitur' && e !== 'ZP10'); }
      stageFromGrade(draft);
      setTimeout(nextDep, 150);
    }));
  } else if (id === 'grade') {
    box.append(pageHead(draft.school === 'Berufskolleg' ? 'Welche Jahrgangsstufe?' : 'Welche Klasse oder Jahrgangsstufe?', { sub: draft.school !== 'Gymnasium' ? '' : draft.g8 ? 'G8: Klasse 10 ist die Einführungsphase der Oberstufe.' : 'G9: Die Oberstufe beginnt mit Klasse 11.' }));
    const grades = gradeOptions(draft);
    const c = choice(grades.map(g => [g, String(g)]), draft.grade, v => {
      // Neue Nutzer unter Klasse 9 haben noch kein Abschluss-Ziel. Kommen sie in Klasse 9, gilt wieder der übliche Vorschlag.
      if (draft.grade < 9 && v >= 9 && !draft.examTypes.length) draft.examTypes = ['ZP10'];
      draft.grade = v; if (v <= 2) draft.readAloud = true; stageFromGrade(draft); setTimeout(() => next(), 150);
    });
    c.classList.add('grid5'); box.append(c);
  } else if (id === 'subjects') {
    box.append(pageHead('Welche Fächer willst du lernen?', { sub: 'Nur diese Fächer kommen in deine Tagesrunde.' }));
    // Grundschule und Studium: nur Fächer zeigen, für die es dort Aufgaben gibt (oder die schon gewählt sind)
    const offered = list => (!['grundschule', 'studium'].includes(draft.stage) ? list
      : list.filter(([f]) => draft.subjects.includes(f) || content.topics.some(t => !t.special && !t.own && matchesSubject(t, f) && fitsLevel(t) && (content.taskList[t.id] || []).length)));
    const training = offered(TRAINING);
    box.append(choice(offered(FAECHER), draft.subjects, v => toggle(draft.subjects, v), true));
    if (training.length) box.append(h('p', 'eyebrow', 'Training'), choice(training, draft.subjects, v => toggle(draft.subjects, v), true));
    const own = h('div', 'stack-s');
    own.append(h('p', 'eyebrow', 'Eigene Fächer'));
    const list = h('div', 'choices');
    const drawOwn = () => { list.replaceChildren(...draft.custom.map(c => { const b = h('button', 'choice sel', c + '  ×'); b.onclick = () => { toggle(draft.custom, c); drawOwn(); }; return b; })); };
    drawOwn();
    const line = h('div', 'row');
    const inp = h('input', 'answer-input small-input'); inp.placeholder = 'z. B. Latein'; inp.maxLength = 30; inp.setAttribute('aria-label', 'Eigenes Fach');
    const add = h('button', 'btn small-btn', 'Hinzufügen');
    add.onclick = () => { const v = inp.value.trim(); if (v && !draft.custom.includes(v) && draft.custom.length < 20) { draft.custom.push(v); inp.value = ''; drawOwn(); } };
    onEnter(inp, add.onclick);
    line.append(inp, add);
    own.append(list, line, h('p', 'muted small', 'Für eigene Fächer legst du später unter „Eigener Stoff“ Karten an, auch per Foto.'));
    box.append(own, nextBtn('Weiter', () => { add.onclick(); /* getippter Text zählt mit */ if (!draft.subjects.length && !draft.custom.length) { toast('Wähle mindestens ein Fach.'); return; } next(); }));
  } else if (id === 'exams') {
    box.append(pageHead('Was ist dein Abschluss-Ziel?', { sub: 'Mehrere möglich. Danach richtet sich dein Prüfungstrainer. Termine trägst du unter „Prüfungen“ ein.' }));
    box.append(choice(EXAM_TYPES.map(e => [e, e]), draft.examTypes, v => toggle(draft.examTypes, v), true), nextBtn());
  } else if (id === 'difficulties') {
    box.append(pageHead('Was fällt dir schwer?', { sub: 'Kreuze an, was du üben willst. Diese Themen kommen öfter dran.' }));
    const fs = draft.subjects.filter(f => DIFFICULTIES[f]);
    if (!fs.length) box.append(h('p', 'muted', 'Für deine Fächer gibt es hier nichts anzukreuzen.'));
    for (const f of fs) {
      const cur = draft.difficulties[f] || (draft.difficulties[f] = []);
      box.append(h('p', 'eyebrow', fachName(f)), choice(DIFFICULTIES[f], cur, v => toggle(cur, v), true));
    }
    box.append(nextBtn());
  } else if (id === 'minutes') {
    box.append(pageHead('Wie lange willst du täglich lernen?', { sub: 'Die Tagesrunde richtet sich danach. Danach ist Schluss, versprochen.' }));
    const mins = draft.stage === 'grundschule' ? [[5, '5 Minuten'], [10, '10 Minuten · empfohlen']] : [[10, '10 Minuten'], [20, '20 Minuten · empfohlen'], [30, '30 Minuten']];
    box.append(choice(mins, draft.minutes, v => { draft.minutes = v; setTimeout(() => next(), 150); }));
  } else if (id === 'test') {
    box.append(pageHead('Kurzer Einstufungstest', { sub: '10 Aufgaben aus deinen Fächern. Damit startet Lumen auf deinem Niveau. Keine Sorge: Fehler sind hier ausdrücklich erwünscht.' }));
    box.append(nextBtn('Test starten', () => { saveDraft(); placementTest(() => next('done')); }));
    const skip = h('button', 'link', 'Überspringen'); skip.onclick = () => next('done');
    box.append(skip);
  } else if (id === 'done') {
    saveDraft();
    const p = profile();
    box.append(pageHead(p.name ? `Alles bereit, ${p.name}.` : 'Alles bereit.'));
    const c = h('div', 'card stack-s');
    c.append(h('p', null, p.stage === 'studium' ? `Studium${p.studyField ? ': ' + p.studyField : ''}, ${p.semester}. Semester` : p.stage === 'beruf' ? 'Ausbildung oder Beruf' : `${p.stage === 'grundschule' ? `Grundschule, Klasse ${p.grade}` : schoolLine(p)}, ${p.land}`));
    c.append(h('p', 'muted small', `Fächer: ${[...p.subjects.map(fachName), ...p.custom].join(', ') || '–'}`));
    c.append(h('p', 'muted small', `Tagesrunde: ${p.minutes} Minuten`));
    const mods = suggestModules(p).map(id => (content.modules.find(m => m.id === id) || {}).name).filter(Boolean);
    if (mods.length) c.append(h('p', 'muted small', 'Prüfungstrainer: ' + mods.join(', ')));
    box.append(c, h('p', 'muted small', 'Alles lässt sich später unter „Profil → Meine Angaben“ ändern.'));
    box.append(nextBtn('Los geht’s', () => finishSetup(false)));
  }
  view.append(box);
}

function leaveEdit(save) {
  if (save) { saveDraft(); planChanged(); }
  if (laterKey && !save) postponeLater(dayNum()); // Zurück ohne Antwort: wie „Später“
  else if (laterKey) { const p = profile(); p.later = (p.later || []).filter(k => k !== laterKey); p.laterDay = dayNum(); store.save(); }
  const to = editReturn;
  editMode = false; draft = null; laterKey = ''; editReturn = '/angaben';
  navigate(to, { replace: true });
}

function saveDraft() {
  const p = profile();
  const old = p.onboarded ? suggestModules(p) : [];
  Object.assign(p, draft);
  // Prüfungstrainer: neue Vorschläge kommen dazu, alte fallen weg. Selbst Hinzugefügtes und Entferntes bleibt so.
  const now = suggestModules(p);
  p.modules = [...(p.modules || []).filter(m => !old.includes(m) || now.includes(m)), ...now.filter(m => !old.includes(m))].filter((m, k, a) => a.indexOf(m) === k);
  // eigene Fächer gleich als Fach unter „Eigener Stoff“ anlegen
  for (const name of p.custom) {
    if (!store.state.own.subjects.some(s => s.name === name)) store.state.own.subjects.push({ id: 'own-' + Math.random().toString(36).slice(2, 9), name });
  }
  store.save();
}

// Klasse, Schulform oder Fächer geändert: Karte und eine noch nicht begonnene Runde neu ausrichten
function planChanged() { resetUnstartedRound(); refreshUnlocks(); store.save(); }

function finishSetup(skipped, startNow = false) {
  if (draft) saveDraft();
  const p = profile();
  if (!p.onboarded) {
    p.later = (LATER[p.stage] || LATER.sek1).slice(); p.laterDay = dayNum();
    if (p.grade < 9) p.examTypes = p.examTypes.filter(x => x !== 'ZP10'); // die ZP10 ist dann noch weit weg
  }
  p.onboarded = true;
  // Name, der beim Anlegen des Profils eingegeben wurde
  const named = (store.meta.list.find(x => x.id === store.pid) || {}).name;
  if (!p.name && named) { p.name = named.slice(0, 20); p.later = (p.later || []).filter(k => k !== 'name'); }
  planChanged();
  draft = null; dropDraft();
  if (skipped) toast(`Lumen startet mit ${['studium', 'beruf'].includes(p.stage) || p.school === 'Berufskolleg' ? `„${stageName(p.stage)}“` : `Klasse ${p.grade}`}. Ändern kannst du das unter Profil → Meine Angaben.`);
  navigate(startNow ? '/heute/los' : '/heute', { replace: true });
}

// ---------- Einstufungstest ----------
export function placementTest(onDone) {
  const p = profile();
  // Deutsch, Mathe, Englisch zuerst, sonst die übrigen gewählten Fächer mit passenden Aufgaben
  const topicsOf = s => content.topics.filter(t => matchesSubject(t, s) && !t.special && !t.own && inPlan(t) && topicRelevant(t.id) > 0.5);
  const has = s => topicsOf(s).some(t => (content.taskList[t.id] || []).some(k => !k.text && !k.listen && k.type !== 'short' && k.type !== 'write'));
  const main = ['de', 'ma', 'en'].filter(s => p.subjects.includes(s) && has(s));
  const pools = main.length ? main : p.subjects.filter(has).slice(0, 4);
  if (!pools.length) { toast('Für deine Fächer gibt es noch keinen Einstufungstest.'); onDone(false); return; }
  const per = [];
  for (let k = 0; k < 10; k++) per.push(pools[k % pools.length]);
  const used = new Set();
  const items = [];
  per.forEach((s, k) => {
    const lv = 1 + (k % 3);
    const all = topicsOf(s).flatMap(t => content.taskList[t.id]).filter(t => !used.has(t.id) && !t.text && !t.listen && t.type !== 'short' && t.type !== 'write');
    const exact = all.filter(t => t.lv === lv), cand = exact.length ? exact : all;
    if (!cand.length) return;
    const t = cand[Math.floor(Math.random() * cand.length)];
    used.add(t.id); items.push({ id: t.id, kind: 'test' });
  });
  runSession({
    items,
    rate: false, // Einstufung: keine Selbstbewertung
    onEnd: ({ results, aborted }) => {
      if (!aborted) {
        // Startwert je Fach: viele richtige schwerere Aufgaben → höherer Wert
        for (const s of pools) {
          const rs = results.filter(r => matchesSubject(content.byTopic[content.tasks[r.id].topic], s));
          if (!rs.length) continue;
          const pts = rs.reduce((a, r) => a + (r.ok ? LEVEL_D[content.tasks[r.id].lv] : 700), 0) / rs.length;
          const R = Math.round(Math.max(800, Math.min(1250, pts - 50)));
          for (const t of content.topics.filter(x => matchesSubject(x, s))) {
            const rec = topicRec(t.id);
            if (!rec.n) { rec.R = R; continue; }
            // schon geübt: nur die Hälfte des Wegs zum Testergebnis. Wer alles richtig hat, rutscht nie ab.
            const mid = Math.round((rec.R + R) / 2);
            rec.R = rs.every(r => r.ok) ? Math.max(rec.R, mid) : mid;
          }
        }
        p.placed = true;
        store.save();
      }
      onDone(!aborted);
    },
  });
}

// ---------- Profil-Seite ----------
// „Meine Schwerpunktthemen“: Pflichtlektüren und Jahresschwerpunkte trägt jeder selbst ein (wechseln jedes Jahr)
function focusFold(p) {
  if (!Array.isArray(p.focus)) p.focus = [];
  const c = h('div', 'stack-s');
  c.append(h('p', 'muted small', 'Pflichtlektüren und Schwerpunkte für deine Prüfung. ' + (content.laenderHinweis || 'Prüfe die aktuellen Vorgaben deines Landes auf der Seite deines Kultusministeriums.')));
  const list = h('div', 'list');
  const draw = () => {
    list.replaceChildren();
    for (const [i, f] of p.focus.entries()) {
      const it = h('div', 'list-item');
      const x = h('button', 'icon-btn', '×'); x.setAttribute('aria-label', f + ' entfernen');
      x.onclick = () => { p.focus.splice(i, 1); store.save(); draw(); };
      it.append(h('span', null, f), x); list.append(it);
    }
    if (!p.focus.length) list.append(h('p', 'muted small', 'Noch nichts eingetragen.'));
  };
  draw();
  const line = h('div', 'row');
  const inp = h('input', 'answer-input small-input'); inp.placeholder = 'z. B. „Der Trafikant“'; inp.maxLength = 80; inp.setAttribute('aria-label', 'Schwerpunktthema');
  const add = h('button', 'btn small-btn', 'Hinzufügen');
  add.onclick = () => {
    const v = inp.value.trim().slice(0, 80);
    if (!v || p.focus.includes(v) || p.focus.length >= 20) return;
    p.focus.push(v); store.save(); inp.value = ''; draw();
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') add.onclick(); });
  line.append(inp, add);
  c.append(list, line);
  return fold('Meine Schwerpunktthemen', c, p.focus.length ? p.focus.join(', ') : 'Pflichtlektüren und Jahresthemen');
}

export function renderProfile(view) {
  const p = profile();
  const box = h('div', 'stack fade-in');
  const line = (title, value, step) => row({ title, sub: value || 'Noch offen', onClick: () => editStep(step) });
  const school = ['sek1', 'oberstufe'].includes(p.stage), bk = p.school === 'Berufskolleg';
  box.append(pageHead('Meine Angaben', { back: ['/profil', 'Profil'], sub: 'Änderungen wirken sofort auf Karte und Tagesrunde. Dein Fortschritt bleibt erhalten.' }));
  box.append(group(school || p.stage === 'grundschule' ? 'Schule' : 'Ausbildung', [
    line(p.stage === 'grundschule' || school ? 'Stufe' : 'Wo stehst du?', stageName(p.stage), 'stage'),
    p.stage === 'studium' ? line('Studienfach', p.studyField, 'field') : null,
    p.stage === 'studium' ? line('Semester', String(p.semester), 'semester') : line('Bundesland', p.land, 'land'),
    school ? line('Schulform', p.school, 'school') : null,
    school && p.school === 'Gymnasium' ? line('G8 oder G9', p.g8 ? 'G8' : 'G9', 'g8') : null,
    school && bk ? line('Bildungsgang', trackName(p.track), 'track') : null,
    p.stage === 'grundschule' || (school && (!bk || p.track === 'bg')) ? line(bk ? 'Jahrgangsstufe' : 'Klasse', String(p.grade), 'grade') : null,
  ]));
  // Abschluss-Ziel und Schwierigkeiten gibt es nur bei Stufen, die danach fragen
  const asks = step => (STAGE_STEPS[p.stage] || STAGE_STEPS.sek1).includes(step);
  box.append(group('Lernen', [
    line('Fächer', [...p.subjects.map(fachName), ...p.custom].join(', '), 'subjects'),
    asks('exams') ? line('Abschluss-Ziel', p.examTypes.join(', '), 'exams') : null,
    asks('difficulties') ? line('Schwierigkeiten', Object.entries(p.difficulties).flatMap(([f, ks]) => ks.map(k => ((DIFFICULTIES[f] || []).find(d => d[0] === k) || [k, k])[1])).join(', '), 'difficulties') : null,
    line('Tägliche Lernzeit', p.minutes + ' Minuten', 'minutes'),
    line('Vorname', p.name, 'name'),
  ]));
  box.append(focusFold(p));
  view.append(box);
}
