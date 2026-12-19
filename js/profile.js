// Einrichtung beim ersten Start (eine Frage pro Bildschirm) und Profil-Seite.
import { store } from './store.js';
import { content } from './content.js';
import { runSession } from './session.js';
import { h, backBar, toast } from './ui.js';
import { navigate } from './nav.js';
import { LEVEL_D, topicRec, topicRelevant } from './learn.js';

export const LANDS = ['Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern', 'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen'];
export const SCHOOLS = ['Grundschule', 'Hauptschule', 'Realschule', 'Gesamtschule', 'Sekundarschule', 'Gymnasium', 'Berufskolleg', 'Sonstige'];
export const FAECHER = [
  ['de', 'Deutsch'], ['ma', 'Mathe'], ['en', 'Englisch'], ['bio', 'Biologie'], ['ch', 'Chemie'], ['ph', 'Physik'],
  ['gesch', 'Geschichte'], ['pol', 'Politik'], ['erd', 'Erdkunde'], ['wi', 'Wirtschaft'],
];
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
export const fachName = id => (FAECHER.find(f => f[0] === id) || [id, id])[1];

export function defaultProfile() {
  return { stage: 'sek1', studyField: '', semester: 1, name: '', land: 'Nordrhein-Westfalen', school: 'Gesamtschule', grade: 10, subjects: ['de', 'ma', 'en'], custom: [], examTypes: ['ZP10'], difficulties: { de: [] }, minutes: 20, modules: [], focus: [], onboarded: false, placed: false };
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
  sek1: ['stage', 'name', 'land', 'school', 'grade', 'subjects', 'exams', 'difficulties', 'minutes', 'test', 'done'],
  oberstufe: ['stage', 'name', 'land', 'school', 'grade', 'subjects', 'exams', 'difficulties', 'minutes', 'test', 'done'],
  studium: ['stage', 'name', 'field', 'semester', 'minutes', 'test', 'done'],
  beruf: ['stage', 'name', 'land', 'subjects', 'minutes', 'test', 'done'],
};
let STEPS = STAGE_STEPS.sek1;

// Werte, die aus „Wo stehst du?“ folgen
function applyStage(d, st) {
  d.stage = st;
  if (st === 'grundschule') { d.school = 'Grundschule'; d.subjects = ['de', 'ma']; d.examTypes = []; d.difficulties = {}; if (d.grade > 4) d.grade = 2; if (d.minutes > 10) d.minutes = 10; }
  else {
    if (d.minutes < 10) d.minutes = 20;
    if (st === 'sek1') { if (d.school === 'Grundschule') d.school = 'Gesamtschule'; d.grade = Math.min(10, Math.max(5, d.grade)); }
    if (st === 'oberstufe') { if (!['Gymnasium', 'Gesamtschule', 'Berufskolleg', 'Sonstige'].includes(d.school)) d.school = 'Gymnasium'; d.grade = Math.min(13, Math.max(11, d.grade)); if (!d.examTypes.includes('Abitur')) d.examTypes = ['Abitur']; }
    if (st === 'studium') { d.school = 'Sonstige'; d.grade = 13; d.subjects = ['ma']; d.examTypes = []; d.difficulties = {}; }
    if (st === 'beruf') { d.school = 'Sonstige'; d.grade = 10; d.examTypes = []; }
  }
}
let draft = null;
let editMode = false; // aus dem Profil: nur eine Frage ändern, dann zurück

export function renderSetup(view, stepArg) {
  if (!draft) draft = JSON.parse(JSON.stringify(store.state.profile || defaultProfile()));
  STEPS = STAGE_STEPS[draft.stage] || STAGE_STEPS.sek1;
  const step = Math.max(0, STEPS.indexOf(stepArg || 'stage'));
  const id = STEPS[step];
  view.className = 'view setup';
  const box = h('div', 'stack fade-in');
  const top = h('div', 'setup-top');
  const back = h('button', 'back', '‹ Zurück');
  back.onclick = () => (editMode ? leaveEdit(false) : step === 0 ? finishSetup(true) : navigate('/einrichtung/' + STEPS[step - 1]));
  const bar = h('div', 'bar'); const fill = h('i'); fill.style.width = ((step + 1) / STEPS.length * 100) + '%'; bar.append(fill);
  top.append(back, bar);
  box.append(top);
  const next = (to = STEPS[step + 1]) => (editMode ? leaveEdit(true) : navigate('/einrichtung/' + to));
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
  const toggle = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };

  if (id === 'stage') {
    box.append(h('p', 'eyebrow', 'Willkommen bei Lumen'), h('h1', null, 'Wo stehst du?'), h('p', 'muted', 'Danach passen sich die nächsten Fragen an.'));
    box.append(choice(STAGES, draft.stage, v => { applyStage(draft, v); setTimeout(() => next((STAGE_STEPS[v] || STEPS)[1]), 150); }));
    const skip = h('button', 'link', 'Einrichtung überspringen'); skip.onclick = () => finishSetup(true);
    box.append(skip);
  } else if (id === 'field') {
    box.append(h('h1', null, 'Was studierst du?'), h('p', 'muted', 'Wähle ein Fach oder schreib es selbst.'));
    box.append(choice(STUDY_FIELDS.map(f => [f, f]), draft.studyField, v => { draft.studyField = v; setTimeout(() => next(), 150); }));
    const inp = h('input', 'answer-input'); inp.placeholder = 'Anderes Studienfach'; inp.maxLength = 60;
    if (draft.studyField && !STUDY_FIELDS.includes(draft.studyField)) inp.value = draft.studyField;
    inp.oninput = () => { draft.studyField = inp.value.trim(); };
    box.append(inp, nextBtn());
  } else if (id === 'semester') {
    box.append(h('h1', null, 'In welchem Semester bist du?'));
    const c = choice([1, 2, 3, 4, 5, 6, 7, 8, 9].map(g => [g, g === 9 ? '9+' : String(g)]), draft.semester || 1, v => { draft.semester = v; setTimeout(() => next(), 150); });
    c.classList.add('grid5'); box.append(c);
    box.append(h('p', 'muted small', 'Vor dem ersten Semester? Wähle 1: Der Brückenkurs Mathe ist genau dafür gedacht.'));
  } else if (id === 'name') {
    box.append(h('h1', null, 'Wie heißt du?'), h('p', 'muted', 'Optional. Lumen nutzt den Namen nur für die Begrüßung.'));
    const inp = h('input', 'answer-input'); inp.value = draft.name; inp.maxLength = 30; inp.placeholder = 'Vorname'; inp.autocomplete = 'given-name';
    inp.oninput = () => { draft.name = inp.value.trim(); };
    box.append(inp, nextBtn());
  } else if (id === 'land') {
    box.append(h('h1', null, 'In welchem Bundesland gehst du zur Schule?'));
    box.append(choice(LANDS.map(l => [l, l]), draft.land, v => { draft.land = v; setTimeout(() => next(), 150); }));
  } else if (id === 'school') {
    box.append(h('h1', null, 'Welche Schulform?'));
    const schools = draft.stage === 'oberstufe' ? ['Gymnasium', 'Gesamtschule', 'Berufskolleg', 'Sonstige'] : SCHOOLS.filter(s => s !== 'Grundschule');
    box.append(choice(schools.map(l => [l, l]), draft.school, v => { draft.school = v; setTimeout(() => next(), 150); }));
  } else if (id === 'grade') {
    box.append(h('h1', null, 'Welche Klasse oder Jahrgangsstufe?'));
    const grades = draft.stage === 'grundschule' ? [1, 2, 3, 4] : draft.stage === 'oberstufe' ? [11, 12, 13] : [5, 6, 7, 8, 9, 10];
    const c = choice(grades.map(g => [g, String(g)]), draft.grade, v => { draft.grade = v; if (v <= 2) draft.readAloud = true; setTimeout(() => next(), 150); });
    c.classList.add('grid5'); box.append(c);
  } else if (id === 'subjects') {
    box.append(h('h1', null, 'Welche Fächer willst du lernen?'), h('p', 'muted', 'Logik, Gedächtnis und Allgemeinwissen sind immer dabei.'));
    box.append(choice(FAECHER, draft.subjects, v => toggle(draft.subjects, v), true));
    const own = h('div', 'stack-s');
    own.append(h('p', 'eyebrow', 'Eigene Fächer'));
    const list = h('div', 'choices');
    const drawOwn = () => { list.replaceChildren(...draft.custom.map(c => { const b = h('button', 'choice sel', c + '  ×'); b.onclick = () => { toggle(draft.custom, c); drawOwn(); }; return b; })); };
    drawOwn();
    const row = h('div', 'row');
    const inp = h('input', 'answer-input'); inp.placeholder = 'z. B. Latein'; inp.maxLength = 30; inp.style.flex = '1';
    const add = h('button', 'btn', 'Hinzufügen');
    add.onclick = () => { const v = inp.value.trim(); if (v && !draft.custom.includes(v) && draft.custom.length < 20) { draft.custom.push(v); inp.value = ''; drawOwn(); } };
    row.append(inp, add);
    own.append(list, row, h('p', 'muted small', 'Für eigene Fächer legst du später unter „Eigener Stoff“ Karten an, auch per Foto.'));
    box.append(own, nextBtn('Weiter', () => { if (!draft.subjects.length && !draft.custom.length) { toast('Wähle mindestens ein Fach.'); return; } next(); }));
  } else if (id === 'exams') {
    box.append(h('h1', null, 'Welche Prüfungen stehen an?'), h('p', 'muted', 'Mehrere möglich. Daten trägst du später unter „Prüfen“ ein.'));
    box.append(choice(EXAM_TYPES.map(e => [e, e]), draft.examTypes, v => toggle(draft.examTypes, v), true), nextBtn());
  } else if (id === 'difficulties') {
    box.append(h('h1', null, 'Was fällt dir schwer?'), h('p', 'muted', 'Kreuze an, was du üben willst. Diese Themen kommen öfter dran.'));
    const fs = draft.subjects.filter(f => DIFFICULTIES[f]);
    if (!fs.length) box.append(h('p', 'muted', 'Für deine Fächer gibt es hier nichts anzukreuzen.'));
    for (const f of fs) {
      const cur = draft.difficulties[f] || (draft.difficulties[f] = []);
      box.append(h('p', 'eyebrow', fachName(f)), choice(DIFFICULTIES[f], cur, v => toggle(cur, v), true));
    }
    box.append(nextBtn());
  } else if (id === 'minutes') {
    box.append(h('h1', null, 'Wie lange willst du täglich lernen?'), h('p', 'muted', 'Die Tagesrunde richtet sich danach. Danach ist Schluss, versprochen.'));
    const mins = draft.stage === 'grundschule' ? [[5, '5 Minuten'], [10, '10 Minuten · empfohlen']] : [[10, '10 Minuten'], [20, '20 Minuten · empfohlen'], [30, '30 Minuten']];
    box.append(choice(mins, draft.minutes, v => { draft.minutes = v; setTimeout(() => next(), 150); }));
  } else if (id === 'test') {
    box.append(h('h1', null, 'Kurzer Einstufungstest'), h('p', 'muted', '10 Aufgaben aus deinen Fächern. Damit startet Lumen auf deinem Niveau. Keine Sorge: Fehler sind hier ausdrücklich erwünscht.'));
    box.append(nextBtn('Test starten', () => { saveDraft(); placementTest(() => next('done')); }));
    const skip = h('button', 'link', 'Überspringen'); skip.onclick = () => next('done');
    box.append(skip);
  } else if (id === 'done') {
    saveDraft();
    const p = profile();
    box.append(h('h1', null, p.name ? `Alles bereit, ${p.name}.` : 'Alles bereit.'));
    const c = h('div', 'card stack-s');
    c.append(h('p', null, p.stage === 'studium' ? `Studium${p.studyField ? ': ' + p.studyField : ''}, ${p.semester}. Semester` : p.stage === 'beruf' ? 'Ausbildung oder Beruf' : `${p.school}, Klasse ${p.grade}, ${p.land}`));
    c.append(h('p', 'muted small', `Fächer: ${[...p.subjects.map(fachName), ...p.custom].join(', ') || '–'}`));
    c.append(h('p', 'muted small', `Tagesrunde: ${p.minutes} Minuten`));
    const mods = suggestModules(p).map(id => (content.modules.find(m => m.id === id) || {}).name).filter(Boolean);
    if (mods.length) c.append(h('p', 'muted small', 'Prüfungstrainer: ' + mods.join(', ')));
    box.append(c, h('p', 'muted small', 'Alles lässt sich später unter „Mehr → Profil“ ändern.'));
    box.append(nextBtn('Los geht’s', () => finishSetup(false)));
  }
  view.append(box);
}

function leaveEdit(save) {
  if (save) saveDraft();
  editMode = false; draft = null;
  navigate('/profil', { replace: true });
}

function saveDraft() {
  const p = profile();
  Object.assign(p, draft);
  if (!p.modules || !p.modules.length) p.modules = suggestModules(p);
  // eigene Fächer gleich als Fach unter „Eigener Stoff“ anlegen
  for (const name of p.custom) {
    if (!store.state.own.subjects.some(s => s.name === name)) store.state.own.subjects.push({ id: 'own-' + Math.random().toString(36).slice(2, 9), name });
  }
  store.save();
}

function finishSetup(skipped) {
  if (draft) saveDraft();
  const p = profile();
  p.onboarded = true;
  store.save();
  draft = null;
  if (skipped) toast('Du kannst die Einrichtung jederzeit unter „Mehr → Profil“ ändern.');
  navigate('/heute', { replace: true });
}

// ---------- Einstufungstest ----------
export function placementTest(onDone) {
  const p = profile();
  const subjects = ['de', 'ma', 'en'].filter(s => p.subjects.includes(s));
  const pools = subjects.length ? subjects : ['lo'];
  const per = [];
  for (let k = 0; k < 10; k++) per.push(pools[k % pools.length]);
  const used = new Set();
  const items = [];
  per.forEach((s, k) => {
    const lv = 1 + (k % 3);
    const cand = content.topics.filter(t => t.subject === s && !t.special && topicRelevant(t.id) > 0.5)
      .flatMap(t => content.taskList[t.id]).filter(t => t.lv === lv && !used.has(t.id) && !t.text && !t.listen && t.type !== 'short');
    if (!cand.length) return;
    const t = cand[Math.floor(Math.random() * cand.length)];
    used.add(t.id); items.push({ id: t.id, kind: 'test' });
  });
  runSession({
    items,
    onEnd: ({ results, aborted }) => {
      if (!aborted) {
        // Startwert je Fach: viele richtige schwerere Aufgaben → höherer Wert
        for (const s of pools) {
          const rs = results.filter(r => content.byTopic[content.tasks[r.id].topic].subject === s);
          if (!rs.length) continue;
          const pts = rs.reduce((a, r) => a + (r.ok ? LEVEL_D[content.tasks[r.id].lv] : 700), 0) / rs.length;
          const R = Math.round(Math.max(800, Math.min(1250, pts - 50)));
          for (const t of content.topics.filter(x => x.subject === s)) { const rec = topicRec(t.id); if (!rec.n) rec.R = R; }
        }
        p.placed = true;
        store.save();
      }
      onDone();
    },
  });
}

// ---------- Profil-Seite ----------
// „Meine Schwerpunktthemen“: Pflichtlektüren und Jahresschwerpunkte trägt jeder selbst ein (wechseln jedes Jahr)
function focusCard(p) {
  if (!Array.isArray(p.focus)) p.focus = [];
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, 'Meine Schwerpunktthemen'),
    h('p', 'muted small', 'Pflichtlektüren und Schwerpunkte für deine Prüfung. ' + (content.laenderHinweis || 'Prüfe die aktuellen Vorgaben deines Landes auf der Seite deines Kultusministeriums.')));
  const list = h('div', 'list');
  const draw = () => {
    list.replaceChildren();
    for (const [i, f] of p.focus.entries()) {
      const it = h('div', 'list-item');
      const x = h('button', 'btn', '×'); x.setAttribute('aria-label', 'Entfernen'); x.style.minHeight = '40px'; x.style.padding = '6px 14px';
      x.onclick = () => { p.focus.splice(i, 1); store.save(); draw(); };
      it.append(h('span', null, f), x); list.append(it);
    }
    if (!p.focus.length) list.append(h('p', 'muted small', 'Noch nichts eingetragen.'));
  };
  draw();
  const row = h('div', 'row');
  const inp = h('input', 'answer-input'); inp.placeholder = 'z. B. „Der Trafikant“'; inp.maxLength = 80; inp.style.flex = '1';
  const add = h('button', 'btn', 'Hinzufügen');
  add.onclick = () => {
    const v = inp.value.trim().slice(0, 80);
    if (!v || p.focus.includes(v) || p.focus.length >= 20) return;
    p.focus.push(v); store.save(); inp.value = ''; draw();
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') add.onclick(); });
  row.append(inp, add);
  c.append(list, row);
  return c;
}

export function renderProfile(view) {
  const p = profile();
  const box = h('div', 'stack fade-in');
  box.append(backBar('/mehr', 'Mehr'), h('h1', null, 'Profil'));
  const row = (label, value, step) => {
    const it = h('button', 'list-item plain');
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('span', 'muted small', label), h('span', null, value || '–'));
    it.append(left, h('span', 'pct', '›'));
    it.onclick = () => { draft = JSON.parse(JSON.stringify(p)); editMode = true; navigate('/einrichtung/' + step); };
    return it;
  };
  const c = h('div', 'card list');
  c.append(row('Wo stehst du?', stageName(p.stage), 'stage'), row('Vorname', p.name, 'name'));
  if (p.stage === 'studium') c.append(row('Studienfach', p.studyField, 'field'), row('Semester', String(p.semester), 'semester'));
  else c.append(row('Bundesland', p.land, 'land'));
  if (['sek1', 'oberstufe'].includes(p.stage)) c.append(row('Schulform', p.school, 'school'));
  if (['grundschule', 'sek1', 'oberstufe'].includes(p.stage)) c.append(row('Klasse', String(p.grade), 'grade'));
  c.append(
    row('Fächer', [...p.subjects.map(fachName), ...p.custom].join(', '), 'subjects'), row('Prüfungen', p.examTypes.join(', '), 'exams'),
    row('Schwierigkeiten', Object.entries(p.difficulties).flatMap(([f, ks]) => ks.map(k => ((DIFFICULTIES[f] || []).find(d => d[0] === k) || [k, k])[1])).join(', '), 'difficulties'),
    row('Tägliche Lernzeit', p.minutes + ' Minuten', 'minutes'));
  box.append(c);
  box.append(focusCard(p));
  const t = h('button', 'btn wide', 'Einstufungstest wiederholen');
  t.onclick = () => placementTest(() => { toast('Startniveau aktualisiert.'); navigate('/profil'); });
  box.append(t, h('p', 'muted small', 'Änderungen wirken sofort auf Karte und Tagesrunde. Dein Fortschritt bleibt erhalten.'));
  view.append(box);
}
