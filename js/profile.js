// Einrichtung beim ersten Start (eine Frage pro Bildschirm) und „Meine Angaben“.
// Welche Schulformen, Klassen und Ziele es gibt, steht in schule.js.
import { NS } from './ns.js';
import { store, dayNum, sanitizeProfile } from './store.js';
import { content } from './content.js';
import { runSession } from './session.js';
import { begruesst, willkommen } from './homescreen.js';
import { h, pageHead, row, group, fold, toast } from './ui.js';
import { navigate } from './nav.js';
import { topicRec, setzeKoennen, startStufe, isPaperTask, topicRelevant, topicFach, matchesSubject, inPlan, passtZu, resetUnstartedRound, refreshUnlocks, gelernteThemen, wiederholeWeiter } from './learn.js';
import { ordneTermine, erkenneTermine, frueherBelegt } from './plan.js';
import * as R from './schule.js';

export const FAECHER = R.FAECHER;
// Training: frei wählbar wie ein Fach
export const TRAINING = [['lo', 'Logik'], ['ge', 'Gedächtnis'], ['aw', 'Allgemeinwissen']];
const STUDY_FIELDS = ['Informatik', 'Wirtschaftswissenschaften', 'Maschinenbau', 'Elektrotechnik', 'Mathematik', 'Physik', 'Chemie', 'Biologie', 'Medizin', 'Psychologie', 'Lehramt', 'Sozialwissenschaften', 'Jura', 'Sprachen und Kultur'];
const DIFFICULTIES = {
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
// Kein Schulfach, deshalb ein Satz dazu, was es ist
const TRAINING_SATZ = 'Das ist kein Schulstoff: Logik sind Rätsel, Gedächtnis sind Merkspiele, Allgemeinwissen sind Fragen aus aller Welt.';
export const fachName = id => ([...FAECHER, ...TRAINING].find(f => f[0] === id) || [id, id])[1];
export const schoolLine = R.schulZeile;
const kopie = x => JSON.parse(JSON.stringify(x));

// land und school leer: noch nicht gefragt. NRW wird nie einfach angenommen.
const FACH_START = ['de', 'ma', 'en'];
export function defaultProfile() {
  return { v: 3, stage: 'sek1', studyField: '', semester: 1, name: '', land: '', school: '', grade: 10, subjects: [...FACH_START], custom: [], examTypes: [], difficulties: {}, g8: false, track: '', minutes: 20, modules: [], focus: [], onboarded: false, placed: false, kennen: false, niveau: {}, gesehen: null, sj: 0, sjNein: 0, sjAb: 0 };
}
export function profile() { return store.state.profile || (store.state.profile = defaultProfile()); }
export function needsSetup() { return !store.state.profile || !store.state.profile.onboarded; }

// ---------- Was gibt es in dieser Klasse? ----------
const themenZahl = (p, wahl) => content.topics.filter(t => !t.special && !t.own && wahl(t) && passtZu(t, p) && (content.taskList[t.id] || []).length).length;
const hatThema = (p, wahl) => themenZahl(p, wahl) > 0;
const hatStoff = (p, f) => hatThema(p, t => matchesSubject(t, f));
// „Mathe · 1 Thema“, damit man sieht, wie viel es für die eigene Klasse gibt. Ohne Themen nur der Name.
const fachMitZahl = (p, f) => { const n = themenZahl(p, t => matchesSubject(t, f)); return fachName(f) + (n ? ` · ${n} ${n === 1 ? 'Thema' : 'Themen'}` : ''); };
// Punkte zum Ankreuzen, zu denen es in dieser Klasse Themen gibt
const punkte = (p, f) => (DIFFICULTIES[f] || []).filter(([k]) => hatThema(p, t => topicFach(t) === f && (t.skills || []).includes(k)));
const aufzaehlen = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} und ${l[l.length - 1]}` : l[0] || '');

// ---------- Einrichtung ----------
// Schneller Start: nur, was für die richtigen Aufgaben nötig ist, danach die Kennenlern-Runde (kennen.js).
function schritte(d) {
  if (d.stage === 'grundschule') return ['stage', 'grade'];
  if (!R.inSchule(d)) return ['stage', 'subjects'];
  return ['stage', 'land', 'school', d.school === 'Berufskolleg' && 'track', R.fragtG8(d) && 'g8', R.klassen(d).length && 'grade', 'subjects'].filter(Boolean);
}
const EINZELN = ['stage', 'field', 'land', 'school', 'track', 'g8', 'grade', 'subjects', 'exams', 'difficulties', 'minutes', 'name'];
// Die restlichen Fragen stellt die App später einzeln (eine am Tag, nach der Runde), solange sie zum Profil passen
export const LATER_TITLES = { minutes: 'Wie lange willst du täglich lernen?', exams: 'Was ist dein Abschluss-Ziel?', difficulties: 'Was fällt dir schwer?', name: 'Wie heißt du?', land: 'In welchem Bundesland gehst du zur Schule?' };
export const ohneLand = p => R.inSchule(p) && !R.LANDS.includes(p.land);
const fragtSchwer = p => !['grundschule', 'studium'].includes(p.stage) && p.subjects.some(f => punkte(p, f).length);
const passtSpaeter = (k, p) => (k === 'land' ? ohneLand(p) : k === 'exams' ? R.fragtZiel(p) : k === 'difficulties' ? fragtSchwer(p) : true);
const spaetereFragen = p => ['land', 'minutes', 'exams', 'difficulties', 'name'].filter(k => passtSpaeter(k, p));

let draft = null;
// Aus dem Profil: nur eine Frage ändern (und was dadurch nötig wird), dann zurück.
// { erste, wunsch: gewünschte Frage, zurueck: Adresse, spaeter: kurze Frage nach der Runde, vorher: Angaben vorher, verlauf, gefragt, faecher, gemerkt,
//   jahr: Antwort auf „Neues Schuljahr!“, nach „Ja“ mit der neuen Klasse und den möglichen Stufen }
let edit = null;

// Entwurf der Einrichtung zwischenspeichern (je Profil), damit Neuladen die Antworten nicht verliert
const draftKey = () => NS + '.einrichtung.' + store.pid;
function keepDraft() {
  if (!draft || edit) return;
  try { sessionStorage.setItem(draftKey(), JSON.stringify(draft)); } catch { /* dann eben ohne */ }
}
function dropDraft() { try { sessionStorage.removeItem(draftKey()); } catch { /* egal */ } }
function readDraft() {
  try {
    const roh = JSON.parse(sessionStorage.getItem(draftKey())), d = sanitizeProfile(roh);
    // Noch nicht beantwortet bleibt unbeantwortet (Klasse 0, G8 null)
    return d && d.v >= 3 ? { ...d, grade: roh.grade ? d.grade : 0, g8: roh.g8 === null ? null : d.g8, onboarded: false, placed: false } : null;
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
  if (!p || !p.onboarded || p.laterDay === today) return null;
  if (!Object.values(store.state.days).some(d => d.done)) return null; // erst nach der ersten Runde
  return (p.later || []).find(k => passtSpaeter(k, p)) || null;
}
// Eine Frage aus dem Profil. Die Schulformen hängen vom Bundesland ab: Fehlt es, kommt es zuerst.
function beginne(step, zurueck, spaeter = '', jahr = null) {
  const p = profile();
  draft = kopie(p);
  edit = { erste: step === 'school' && ohneLand(p) ? 'land' : step, wunsch: step, zurueck, spaeter, vorher: kopie(p), verlauf: [], gefragt: new Set(), faecher: false, gemerkt: false, jahr };
}
function frage(...a) { beginne(...a); navigate('/einrichtung/' + edit.erste); }
export const askLater = key => frage(key, '/heute', key);
export const editStep = (step, zurueck = '/angaben') => frage(step, zurueck);
export function postponeLater(today, key = '') {
  const p = profile(), i = Math.max(0, p.later.indexOf(key)), k = p.later.splice(i, 1)[0];
  if (k) p.later.push(k);
  p.laterDay = today; store.save();
}

// ---------- Neues Schuljahr ----------
// Antworten auf die Frage auf dem Start (gezeichnet in schuljahr.js). naechste: Ergebnis von naechsteKlasse() in schule.js
const NEIN_MAX = 3, NEIN_PAUSE = 14; // „Noch nicht“: nach zwei Wochen wieder, nach dem dritten Mal bleibt die Klasse für dieses Schuljahr
let jahrMeldung = []; // was sich durch die Antwort geändert hat, bis „Alles klar“
export const schuljahrMeldung = (weg = false) => { const m = jahrMeldung; if (weg) jahrMeldung = []; return m; };
export function neueKlasse(naechste) {
  const { klasse, stufen } = naechste;
  beginne('stage', '/heute', '', naechste);
  if (!stufen.length) { klasseGewaehlt(draft, klasse); edit.gefragt.add('grade'); leaveEdit(true); return; }
  if (stufen.length > 1) { navigate('/einrichtung/stage'); return; }
  // Die Stufe steht schon fest (5 nach der Grundschule, 7 in Berlin und Brandenburg): gleich weiter mit Bundesland oder Schulform
  stufeMitKlasse(stufen[0]);
  edit.gefragt.add('stage');
  edit.wunsch = edit.erste = R.folgeFragen(draft, 'stage')[0];
  navigate('/einrichtung/' + edit.erste);
}
// Ab Klasse 9 hören manche mit der Schule auf oder wechseln sie, darum kommt dort zuerst die Stufe
export const andereKlasse = () => { const p = profile(); beginne(R.inSchule(p) && p.grade >= 9 ? 'stage' : 'grade', '/heute', '', {}); edit.wunsch = 'grade'; navigate('/einrichtung/' + edit.erste); };
export function nochNicht(today) {
  const p = profile();
  p.sjNein++; p.sjAb = today + NEIN_PAUSE;
  if (p.sjNein >= NEIN_MAX) Object.assign(p, { sj: R.schuljahr(), sjNein: 0, sjAb: 0 });
  store.save();
}
function stufeMitKlasse(st) {
  waehleStufe(draft, st);
  if (R.inSchule(draft)) Object.assign(draft, { grade: edit.jahr.klasse, school: '', track: '' });
}
const klasseGewaehlt = (d, v) => { R.antworte(d, 'grade', v); if (v <= 2) d.readAloud = true; };
// Ab jetzt stimmt die Klasse für dieses Schuljahr. Wer sie im Juli hochsetzt, meint schon das nächste.
function klasseStimmt(p, vorher) {
  const sj = R.schuljahr(), gleich = p.grade === vorher.grade && p.stage === vorher.stage;
  Object.assign(p, { sj: gleich ? Math.max(sj, vorher.sj) : sj + (new Date().getMonth() === 6 && R.rang(p) > R.rang(vorher) ? 1 : 0), sjNein: 0, sjAb: 0 });
}
// „Du wiederholst 34 Themen aus Klasse 10 weiter.“ ids: gelernteThemen() vor dem Wechsel
function weiterSatz(ids, vorher) {
  const n = wiederholeWeiter(ids, vorher), woher = vorher.school === 'Berufskolleg' && vorher.track !== 'bg' ? 'aus der Schule' : `aus Klasse ${vorher.grade}`, was = `${n === 1 ? 'ein Thema' : n + ' Themen'} ${woher} weiter.`;
  return !n ? [] : [profile().stage === 'grundschule' ? `Ihr Kind wiederholt ${was} Ändern können Sie das auf der Karte.` : `Du wiederholst ${was} Ändern kannst du das auf der Karte.`];
}
// Klasse im Eltern-Bereich
export function setzeKlasse(v) {
  const p = profile(), vorher = kopie(p), ids = gelernteThemen();
  p.grade = v; klasseStimmt(p, vorher);
  return weiterSatz(ids, vorher).join('');
}

// Stufe gewählt. Angaben je Stufe merken: Wer sich vertippt oder zurückwechselt, bekommt seine alte Auswahl wieder.
const stageMemo = {};
const STAGE_KEYS = ['school', 'track', 'g8', 'grade', 'subjects', 'examTypes', 'difficulties', 'minutes'];
function waehleStufe(d, st) {
  const alt = d.stage;
  if (edit) {
    edit.faecher = edit.gemerkt = false;
    if (st === alt) return;
    stageMemo[alt] = kopie(Object.fromEntries(STAGE_KEYS.map(k => [k, d[k]])));
    if (stageMemo[st]) { Object.assign(d, kopie(stageMemo[st]), { stage: st }); edit.gemerkt = true; return; }
  }
  R.antworte(d, 'stage', st);
  // Klasse 1 bis 4 und das Studium haben eigene Fächer. Danach wird neu gefragt.
  const eigene = { grundschule: ['de', 'ma'], studium: ['ma'] };
  if (eigene[st] && st !== alt) { d.subjects = eigene[st]; d.difficulties = {}; }
  else if (eigene[alt] && st !== alt) d.subjects = [...FACH_START];
  if (edit) edit.faecher = st !== 'grundschule' && (!!eigene[st] || !!eigene[alt]);
}

export function renderSetup(view, stepArg) {
  // Einrichtung ist fertig (Zurück-Geste vom Start aus): nicht wieder öffnen
  if (!edit && (store.state.profile || {}).onboarded) { setTimeout(() => navigate('/heute', { replace: true }), 0); return; }
  if (edit && !EINZELN.includes(stepArg)) { setTimeout(() => navigate('/angaben', { replace: true }), 0); return; }
  if (!draft) draft = readDraft() || { ...defaultProfile(), grade: 0 }; // 0: noch keine Klasse gewählt
  const steps = schritte(draft), step = Math.max(0, steps.indexOf(stepArg || 'stage'));
  const id = edit ? stepArg : steps[step];
  const basis = kopie(draft); // Stand vor der Antwort auf diese Frage
  if (edit && (edit.verlauf[edit.verlauf.length - 1] || {}).id !== id) edit.verlauf.push({ id, draft: basis });
  keepDraft();
  view.className = 'view setup';
  const box = h('div', 'stack fade-in');
  for (const ev of ['click', 'input']) box.addEventListener(ev, keepDraft); // läuft nach dem Knopf selbst
  const top = h('div', 'setup-top');
  const back = h('button', 'back', '‹ Zurück');
  // Auf der ersten Frage geht es nur zurück, wenn es noch ein anderes Profil gibt
  const onBack = edit ? zurueckImProfil : step > 0 ? () => navigate('/einrichtung/' + steps[step - 1]) : cancelNewProfile();
  back.onclick = onBack;
  if (onBack) top.append(back);
  if (!edit) { const bar = h('div', 'bar'), fill = h('i'); fill.style.width = ((step + 1) / steps.length * 100) + '%'; bar.append(fill); top.append(bar); }
  box.append(top);
  if (edit && edit.spaeter && id === edit.erste) box.append(h('p', 'eyebrow', 'Kurze Frage'));

  // Weiter zur nächsten nötigen Frage. Ein zweiter Tipp zählt nicht noch einmal.
  let weg = false;
  const next = () => {
    if (weg || !box.isConnected) return;
    weg = true;
    if (edit) { weiterImProfil(id); return; }
    const alle = schritte(draft), n = alle[alle.indexOf(id) + 1];
    if (n) navigate('/einrichtung/' + n); else finishSetup();
  };
  const nextBtn = (label = 'Weiter', fn = next) => { const b = h('button', 'btn primary wide', label); b.onclick = fn; return b; };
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
  // Eine Antwort antippen und weiter. Wer sich umentscheidet, bevor die Seite wechselt, bekommt die letzte Antwort.
  const einzeln = (opts, current, set) => choice(opts, current, v => { draft = kopie(basis); set(v); keepDraft(); setTimeout(next, 150); });
  const onEnter = (inp, fn) => inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(); } });
  const toggle = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };
  // Kommt eine Frage im Profil nur dazu, steht dort, warum. Bei der Klasse sagt das schon der Hinweis zur Schulform.
  const grund = edit && id !== edit.erste ? R.warumNeu(id, draft, edit.vorher) : '';
  const kopf = (titel, sub = '') => box.append(pageHead(titel, { sub: id === 'grade' ? sub || grund : grund || sub }));

  if (id === 'stage') {
    // Was Lumen ist, steht genau einmal da: hier oder schon über dem Hinweis zum Home-Bildschirm
    const neu = !edit && !begruesst();
    if (neu) box.append(willkommen());
    kopf('Wo stehst du?', edit ? 'Lumen fragt danach nur, was sich dadurch ändert.' : 'Danach passen sich die nächsten Fragen an.');
    const stufen = (edit && edit.jahr && edit.jahr.stufen) || [], ja = stufen.length > 0;
    box.append(einzeln(R.STAGES.filter(([v]) => !ja || stufen.includes(v)).map(([v, l]) => [v, v === 'oberstufe' ? l + ', auch berufliche Schule' : l]), edit && !ja ? draft.stage : null, v => (ja ? stufeMitKlasse(v) : waehleStufe(draft, v))));
    const skip = h('button', 'link', 'Einrichtung überspringen'); skip.onclick = () => finishSetup(true);
    if (!edit) box.append(skip);
  } else if (id === 'field') {
    kopf('Was studierst du?', 'Das steht nur in deinem Profil. Der Stoff ist für alle Studienfächer gleich.');
    box.append(einzeln(STUDY_FIELDS.map(f => [f, f]), draft.studyField, v => { draft.studyField = v; }));
    const inp = h('input', 'answer-input'); inp.placeholder = 'Anderes Studienfach'; inp.maxLength = 60; inp.setAttribute('aria-label', 'Anderes Studienfach');
    if (draft.studyField && !STUDY_FIELDS.includes(draft.studyField)) inp.value = draft.studyField;
    inp.oninput = () => { draft.studyField = inp.value.trim(); };
    onEnter(inp, next);
    box.append(inp, nextBtn());
  } else if (id === 'name') {
    kopf('Wie heißt du?', 'Optional. Lumen nutzt den Namen nur für die Begrüßung.');
    const inp = h('input', 'answer-input'); inp.value = draft.name; inp.maxLength = 30; inp.placeholder = 'Vorname'; inp.autocomplete = 'given-name'; inp.setAttribute('aria-label', 'Vorname');
    inp.oninput = () => { draft.name = inp.value.trim(); };
    onEnter(inp, next);
    box.append(inp, nextBtn());
  } else if (id === 'land') {
    kopf('In welchem Bundesland gehst du zur Schule?', 'Danach richten sich deine Schulformen, deine Abschlussprüfung mit Terminen und der Stoff im Prüfungstrainer.');
    box.append(einzeln(R.LANDS.map(l => [l, l]), draft.land, v => R.antworte(draft, 'land', v)));
  } else if (id === 'school') {
    kopf('Welche Schulform?', draft.stage === 'sek1' ? 'Der Stoff in Lumen ist bis Klasse 10 überall gleich. Die Schulform bestimmt, welche Klassen und Prüfungen zu dir passen.' : 'Sie bestimmt, welche Klassen, welcher Stoff und welcher Abschluss zu dir passen.');
    const klasse = edit && edit.jahr && edit.jahr.klasse; // nach „Ja“ nur Schulen, an denen es die neue Klasse gibt
    box.append(einzeln(R.schulen(draft.land, alleKlassen() ? '' : draft.stage).filter(s => !klasse || (s.von <= klasse && s.bis >= klasse)).map(s => [s.name, R.schulName(s.name, draft.land)]), draft.school, v => R.antworte(draft, 'school', v)),
      h('p', 'muted small', 'Deine ist nicht dabei? Dann nimm „Andere Schule“, zum Beispiel für Waldorf- und Förderschulen.'));
  } else if (id === 'g8') {
    kopf('G8 oder G9?', R.g8Hinweis(draft));
    box.append(einzeln([[false, 'G9 · Abitur nach Klasse 13'], [true, 'G8 · Abitur nach Klasse 12']], draft.g8, v => R.antworte(draft, 'g8', v)));
  } else if (id === 'track') {
    kopf('Welcher Bildungsgang?', 'Er zählt hier statt der Klasse und bestimmt, ob du Stoff bis Klasse 10 oder aus Klasse 11 bis 13 bekommst.');
    box.append(einzeln(R.bildungsgaenge(draft.land).map(g => [g.id, R.trackName(g.id, draft.land)]), draft.track, v => R.antworte(draft, 'track', v)));
  } else if (id === 'grade') {
    kopf('Welche Klasse?', R.klassenHinweis(draft, { alle: alleKlassen() }));
    const c = einzeln(R.klassen(draft, { alle: alleKlassen() }).map(g => [g, String(g)]), draft.grade, v => klasseGewaehlt(draft, v));
    c.classList.add('grid5'); box.append(c);
  } else if (id === 'subjects') {
    const p = R.angleichen(kopie(draft)), klasse = R.inSchule(p) || p.stage === 'grundschule' ? `in Klasse ${R.stoffKlasse(p)}` : 'hier';
    kopf('Welche Fächer willst du lernen?', p.stage === 'studium' ? 'Nur diese Fächer kommen in deine Tagesrunde. Dazu kommen immer die Grundlagen fürs Studium, zum Beispiel Statistik und wissenschaftliches Arbeiten.' : 'Nur diese Fächer kommen in deine Tagesrunde.');
    // Nur Fächer zeigen, für die es Aufgaben gibt (oder die schon gewählt sind)
    const leer = FAECHER.filter(([f]) => !hatStoff(p, f)), offered = list => list.filter(([f]) => draft.subjects.includes(f) || hatStoff(p, f)).map(([f]) => [f, fachMitZahl(p, f)]);
    const training = offered(TRAINING);
    box.append(choice(offered(FAECHER), draft.subjects, v => toggle(draft.subjects, v), true));
    if (leer.length && leer.length < 6) box.append(h('p', 'muted small', `Für ${aufzaehlen(leer.map(f => f[1]))} gibt es ${klasse} noch keine Aufgaben.`));
    if (training.length) box.append(h('p', 'eyebrow', 'Training'), h('p', 'muted small', TRAINING_SATZ), choice(training, draft.subjects, v => toggle(draft.subjects, v), true));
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
    kopf('Was ist dein Abschluss-Ziel?', 'Danach richten sich Termine, Fahrplan und Prüfungstrainer unter „Prüfungen“.');
    box.append(einzeln([...R.ziele(draft).map(z => [z, R.zielName(z, draft)]), ['', 'Gerade keins']], draft.examTypes[0] || '', v => { draft.examTypes = v ? [v] : []; }));
  } else if (id === 'difficulties') {
    kopf('Was fällt dir schwer?', 'Kreuze an, was du üben willst. Diese Themen kommen öfter dran.');
    const fs = draft.subjects.filter(f => punkte(draft, f).length);
    if (!fs.length) box.append(h('p', 'muted', 'Für deine Fächer gibt es hier nichts anzukreuzen.'));
    for (const f of fs) {
      const cur = draft.difficulties[f] || (draft.difficulties[f] = []);
      box.append(h('p', 'eyebrow', fachName(f)), choice(punkte(draft, f), cur, v => toggle(cur, v), true));
    }
    box.append(nextBtn());
  } else if (id === 'minutes') {
    kopf('Wie lange willst du täglich lernen?', 'Die Tagesrunde richtet sich danach. Danach ist Schluss, versprochen.');
    const mins = draft.stage === 'grundschule' ? [[5, '5 Minuten'], [10, '10 Minuten · empfohlen']] : [[10, '10 Minuten'], [20, '20 Minuten · empfohlen'], [30, '30 Minuten']];
    box.append(einzeln(mins, draft.minutes, v => { draft.minutes = v; }));
  }
  view.append(box);
}

// ---------- Eine Angabe im Profil ändern ----------
// Wer Schulform oder Klasse direkt ändert, darf zwischen „Klasse 5 bis 10“ und „Klasse 11 bis 13“ wechseln, die Stufe zieht mit
const alleKlassen = () => !!edit && !['stage', 'land'].includes(edit.erste);
function weiterImProfil(id) {
  edit.gefragt.add(id);
  const offen = id => !edit.gefragt.has(id) && (id !== 'grade' || R.klassen(draft, { alle: alleKlassen() }).length > 0);
  const n = R.folgeFragen(draft, id, { alle: alleKlassen() })[0] || (offen(edit.wunsch) && edit.wunsch) || (edit.faecher && offen('subjects') && 'subjects');
  if (n) navigate('/einrichtung/' + n, { replace: true }); else leaveEdit(true);
}
// Zurück: zur vorigen Frage, von der ersten aus zurück ohne Änderung
function zurueckImProfil() {
  edit.verlauf.pop();
  const v = edit.verlauf[edit.verlauf.length - 1];
  if (!v) { leaveEdit(false); return; }
  draft = kopie(v.draft); edit.gefragt.delete(v.id);
  navigate('/einrichtung/' + v.id, { replace: true });
}
function leaveEdit(save) {
  const e = edit;
  let text = '';
  if (save) {
    const saetze = saveDraft(e);
    if (e.jahr) jahrMeldung = [`${R.inSchule(draft) || draft.stage === 'grundschule' ? (draft.school === 'Berufskolleg' && draft.track !== 'bg' ? 'Berufliche Schule' : `Klasse ${draft.grade}`) : R.stageName(draft.stage)} ist eingestellt.`, ...saetze];
    else text = saetze.join(' ');
    const p = profile();
    p.later = (p.later || []).filter(k => !e.gefragt.has(k));
    if (e.spaeter) p.laterDay = dayNum();
    planChanged();
  } else if (e.spaeter) postponeLater(dayNum(), e.spaeter); // Zurück ohne Antwort: wie „Später“
  edit = null; draft = null;
  navigate(e.zurueck, { replace: true });
  if (text) toast(text);
}

// Entwurf übernehmen. e: Änderung im Profil (sonst Einrichtung). Ergebnis: Sätze zu allem, was sich dadurch von selbst geändert hat.
function saveDraft(e = null) {
  const p = profile(), alt = e && e.vorher, sagt = [];
  const stoffAlt = alt ? new Set(content.topics.filter(inPlan).map(t => t.id)) : new Set(), gelernt = alt ? gelernteThemen() : [];
  R.angleichen(draft, e && !e.gemerkt ? alt : null);
  if (!alt) draft.examTypes = R.standardZiel(draft);
  const lernzeit = draft.stage === 'grundschule' ? Math.min(draft.minutes, 10) : draft.minutes < 10 ? 20 : draft.minutes;
  if (alt && lernzeit !== draft.minutes) sagt.push(`Deine Lernzeit steht jetzt auf ${lernzeit} Minuten.`);
  draft.minutes = lernzeit;
  Object.assign(p, draft);
  p.modules = R.moduleDanach(content.modules, p, alt);
  merkeVorschlaege(p);
  // eigene Fächer gleich als Fach unter „Eigener Stoff“ anlegen
  for (const name of p.custom) {
    if (!store.state.own.subjects.some(s => s.name === name)) store.state.own.subjects.push({ id: 'own-' + Math.random().toString(36).slice(2, 9), name });
  }
  if (!alt) return sagt;
  if (e.jahr || e.gefragt.has('grade') || e.gefragt.has('stage') || p.grade !== alt.grade || p.stage !== alt.stage) klasseStimmt(p, alt);
  sagt.unshift(...weiterSatz(gelernt, alt));

  if (R.inSchule(p) && alt.examTypes.join() !== p.examTypes.join() && !e.gefragt.has('exams')) {
    sagt.push(p.examTypes.length ? `Dein Abschluss-Ziel ist jetzt „${p.examTypes.map(z => R.zielName(z, p)).join(', ')}“.` : R.ziele(p).length ? 'Dein Abschluss-Ziel steht jetzt auf „Gerade keins“.'
      : p.grade < 9 ? 'Ein Abschluss-Ziel gibt es erst ab Klasse 9.' : 'Eine zentrale Prüfung gibt es dort nicht, deshalb auch kein Abschluss-Ziel.');
  }
  const { weg, da } = ordneTermine();
  if (weg) sagt.push(`Deine ${weg} sind ausgeblendet. Wechselst du zurück, sind sie wieder da.`);
  if (da) sagt.push(`Deine ${da} sind wieder da.`);
  // Fokus auf Themen, die nur zur alten Klasse gehörten
  const f = store.state.settings.focus;
  if (f && f.topics.length) {
    f.topics = f.topics.filter(id => !stoffAlt.has(id) || inPlan(content.byTopic[id]));
    if (!f.topics.length) store.state.settings.focus = null;
  }
  return sagt;
}

// Klasse, Schulform oder Fächer geändert: Karte und eine noch nicht begonnene Runde neu ausrichten
function planChanged() { resetUnstartedRound(); refreshUnlocks(); store.save(); }

function finishSetup(skipped = false) {
  if (skipped) { // ohne Antworten: Klasse 10 (oder die gewählte Stufe), alles andere fragt Lumen später
    if (!R.klassen(draft).includes(draft.grade)) draft.grade = { grundschule: 2, sek1: 10, oberstufe: 11 }[draft.stage] || draft.grade;
  } else {
    const offen = R.offeneAngaben(draft)[0];
    if (offen) { navigate('/einrichtung/' + offen, { replace: true }); return; }
  }
  saveDraft();
  const p = profile();
  p.later = spaetereFragen(p); p.laterDay = dayNum();
  p.onboarded = true; p.sj = R.schuljahr();
  // Name, der beim Anlegen des Profils eingegeben wurde
  const named = (store.meta.list.find(x => x.id === store.pid) || {}).name;
  if (!p.name && named) p.name = named.slice(0, 20);
  if (p.name) p.later = p.later.filter(k => k !== 'name');
  p.kennen = testAufgaben().length > 0; // nur mit eigenen Fächern gibt es nichts zum Kennenlernen
  planChanged();
  draft = null; dropDraft();
  if (skipped) toast(`Lumen startet mit ${p.stage === 'studium' || p.stage === 'beruf' ? `„${R.stageName(p.stage)}“` : `Klasse ${p.grade}`}. Ändern kannst du das unter Profil → Meine Angaben.`);
  navigate(skipped ? '/heute' : p.kennen ? '/kennenlernen' : '/heute/los', { replace: true });
}

// Module, die Lumen schon einmal vorgeschlagen hat. Wer eines entfernt, bekommt es nicht noch einmal.
function merkeVorschlaege(p) { p.gesehen = [...new Set([...(p.gesehen || bekannte()), ...R.modulVorschlag(content.modules, p)])]; }
// Bis v31 gab es nur die Module aus data/modules, noch keine je Prüfung
const bekannte = () => content.modules.filter(m => !m.pruefung || m.pruefung.x.modul).map(m => m.id);

// Einmal beim Start: Profile aus älteren Fassungen auf den neuen Stand bringen, neue Prüfungen in den Prüfungstrainer legen und Termine
// ordnen, die nicht mehr passen. Lernfortschritt bleibt, wie er ist. probenBelegt: Es gibt schon eine Generalprobe, NRW stimmt also.
export function migrateProfile(probenBelegt = false) {
  const p = store.state.profile;
  if (!p) return;
  if (!p.onboarded) { if (p.v < 3) store.state.profile = null; return; } // Einrichtung nie beendet: beginnt von vorn
  const vorher = JSON.stringify([p, store.state.exams, store.state.ablage]);
  if (p.v < 3) {
    const alt = bekannte(), frueher = content.modules.filter(({ id, suggest: s = {} }) => alt.includes(id) && !(s.examTypes && !s.examTypes.some(t => p.examTypes.includes(t)))
      && !(s.grades && (p.grade < s.grades[0] || p.grade > s.grades[1])) && !(s.stages && !s.stages.includes(p.stage))).map(m => m.id);
    R.ausAlterFassung(p, probenBelegt || frueherBelegt());
    p.modules.push(...R.modulVorschlag(content.modules, p).filter(m => alt.includes(m) && !frueher.includes(m) && !p.modules.includes(m)));
  }
  // Bis v46 stand nicht im Profil, für welches Schuljahr die Klasse gilt. Dann zählt der letzte Lerntag, sonst der Tag, an dem es angelegt wurde.
  if (!p.sj) p.sj = R.schuljahr(new Date(Math.min(Date.now(), Math.max(store.state.created || 0, ...Object.keys(store.state.days).map(k => Date.parse(k + 'T12:00:00'))))));
  R.zielNachziehen(p);
  p.modules.push(...R.modulVorschlag(content.modules, p).filter(m => !(p.gesehen || bekannte()).includes(m) && !p.modules.includes(m)));
  merkeVorschlaege(p);
  erkenneTermine();
  ordneTermine();
  if (JSON.stringify([p, store.state.exams, store.state.ablage]) !== vorher) store.save();
}

// ---------- Einstufungstest ----------
// Zehn Aufgaben aus den gewählten Schulfächern, Deutsch, Mathe und Englisch zuerst. Höchstens drei Fächer, damit aus jedem eine leichte, eine mittlere
// und eine schwere dabei ist. Logik, Gedächtnis und Allgemeinwissen kommen nur dran, wenn es sonst nichts gibt.
const TEST_STUFEN = [1, 2, 3, 2]; // reihum je Fach: Es geht leicht los und wird schwerer
export function testAufgaben() {
  const p = profile();
  const aufgaben = s => content.topics.filter(t => matchesSubject(t, s) && !t.special && !t.own && inPlan(t) && topicRelevant(t.id) > 0.5)
    .flatMap(t => content.taskList[t.id] || []).filter(k => !k.text && !k.listen && k.type !== 'short' && k.type !== 'write');
  const wahl = [...new Set([...['de', 'ma', 'en'].filter(s => p.subjects.includes(s)), ...p.subjects])].map(s => [s, aufgaben(s)]).filter(x => x[1].length);
  const schule = wahl.filter(([s]) => !TRAINING.some(t => t[0] === s)), faecher = (schule.length ? schule : wahl).slice(0, 3);
  const used = new Set(), items = [];
  for (let k = 0; faecher.length && k < 10; k++) {
    const lv = TEST_STUFEN[Math.floor(k / faecher.length) % TEST_STUFEN.length];
    const all = faecher[k % faecher.length][1].filter(t => !used.has(t.id)), exact = all.filter(t => t.lv === lv), kopf = exact.filter(t => !isPaperTask(t));
    const cand = kopf.length ? kopf : exact.length ? exact : all; // möglichst ohne Stift und Papier
    if (!cand.length) continue;
    const t = cand[Math.floor(Math.random() * cand.length)];
    used.add(t.id); items.push({ id: t.id, kind: 'test' });
  }
  return items;
}
// Aus den Antworten den Startwert je Fach setzen. Ergebnis: mit welcher Stufe es in jedem Fach losgeht, { Fach: 1 … 3 }
export function testWerten(results) {
  const p = profile(), stufen = {};
  for (const s of new Set(p.subjects)) {
    const rs = results.filter(r => content.tasks[r.id] && matchesSubject(content.byTopic[content.tasks[r.id].topic], s));
    if (!rs.length) continue;
    // Schwere Aufgaben zählen mehr: alles richtig = 1150 (es geht schwer los), nur die schwere falsch = 950 (mittel), nur die leichte richtig = leicht
    const punkte = l => l.reduce((a, r) => a + (content.tasks[r.id].lv || 1), 0), alle = rs.every(r => r.ok);
    const wert = Math.round(Math.max(800, 750 + 400 * punkte(rs.filter(r => r.ok)) / punkte(rs)));
    const themen = content.topics.filter(x => matchesSubject(x, s));
    setzeKoennen(themen, wert, alle, rs.length);
    for (const t of themen) {
      const rec = topicRec(t.id);
      if (!rec.n) { rec.R = wert; continue; }
      // schon geübt: nur die Hälfte des Wegs zum Testergebnis. Wer alles richtig hat, rutscht nie ab.
      const mid = Math.round((rec.R + wert) / 2);
      rec.R = alle ? Math.max(rec.R, mid) : mid;
    }
    stufen[s] = startStufe(s);
  }
  p.placed = true; p.kennen = false;
  store.save();
  return stufen;
}
export function placementTest(onDone) {
  const items = testAufgaben();
  if (!items.length) { toast('Für deine Fächer gibt es noch keinen Einstufungstest.'); onDone(false); return; }
  runSession({
    items,
    rate: false, // Einstufung: keine Selbstbewertung
    onEnd: ({ results, aborted }) => { if (!aborted) testWerten(results); onDone(!aborted); },
  });
}

// ---------- Meine Angaben ----------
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
  const line = h('div', 'row focus-add');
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
  const p = profile(), schule = R.inSchule(p), kind = p.stage === 'grundschule';
  const box = h('div', 'stack fade-in');
  const line = (title, value, step, leer = 'Noch offen') => row({ title, sub: value || leer, onClick: () => editStep(step) });
  box.append(pageHead('Meine Angaben', { back: ['/profil', 'Profil'], sub: 'Änderungen wirken sofort auf Karte und Tagesrunde. Dein Fortschritt bleibt erhalten.' }));
  box.append(group(schule || kind ? 'Schule' : p.stage === 'studium' ? 'Studium' : 'Ausbildung', [
    line(schule || kind ? 'Stufe' : 'Wo stehst du?', R.stageName(p.stage), 'stage'),
    p.stage === 'studium' ? line('Studienfach', p.studyField, 'field') : null,
    schule ? line('Bundesland', ohneLand(p) ? '' : p.land, 'land') : null,
    schule ? line('Schulform', R.schulName(p.school, p.land), 'school') : null,
    schule && R.fragtG8(p) ? line('G8 oder G9', p.g8 ? 'G8' : 'G9', 'g8') : null,
    schule && p.school === 'Berufskolleg' ? line('Bildungsgang', R.trackName(p.track, p.land), 'track') : null,
    kind || (schule && R.klassen(p).length) ? line('Klasse', String(p.grade), 'grade') : null,
  ]));
  // Abschluss-Ziel und Schwierigkeiten gibt es nur, wo es auch etwas zu wählen gibt
  const schwer = p.subjects.flatMap(f => punkte(p, f).filter(([k]) => (p.difficulties[f] || []).includes(k)).map(x => x[1]));
  box.append(group('Lernen', [
    line('Fächer', [...p.subjects.map(f => fachMitZahl(p, f)), ...p.custom].join(', '), 'subjects'),
    R.ziele(p).length ? line('Abschluss-Ziel', p.examTypes.map(z => R.zielName(z, p)).join(', '), 'exams', 'Gerade keins') : null,
    fragtSchwer(p) ? line('Schwierigkeiten', [...new Set(schwer)].join(', '), 'difficulties', 'Nichts angekreuzt') : null,
    line('Tägliche Lernzeit', p.minutes + ' Minuten', 'minutes'),
    line('Vorname', p.name, 'name'),
  ]));
  if (p.examTypes.length || (p.focus || []).length) box.append(focusFold(p));
  view.append(box);
}
