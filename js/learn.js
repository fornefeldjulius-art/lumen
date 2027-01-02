// Lernlogik: verteiltes Wiederholen, Wert pro Thema (wie Elo beim Schach), Helligkeit, Tagesrunde.
import { store, dayNum, dayKey, weekday, keyToNum, REAL_STAMP } from './store.js';
import { content, themaId } from './content.js';
import { classify } from './modus.js';
import { F, Rating, State } from './fsrs.js';
import { planTopicsNow, planThemen, planRunde, zaehlt, GOAL } from './plan.js';
import { stoffKlasse, stoffSchule, schreibtZP10, rang } from './schule.js';
import { estimate, festeZeit, hoechstens, LESEN_MAX } from './tempo.js';
import { hoerbar, HOER_ARTEN } from './hoeren.js';
export { estimate };

export const INTERVALS = [1, 3, 7, 14, 30];      // alte feste Abstände (nur noch für die Übernahme alter Stände)
export const LEVEL_D = { 1: 900, 2: 1100, 3: 1300 }; // Schwierigkeit der Stufen als Wert
const START_R = 850;
const UNLOCK_AT = 0.4;   // so hell müssen die Grundlagen leuchten

const S = () => store.state;

export function topicRec(id) {
  return S().topics[id] || (S().topics[id] = { R: START_R, last: null, n: 0 });
}

// ---------- Niveau: Wie schwer darf die nächste Aufgabe sein? ----------
// Neben dem Wert je Thema gibt es einen Wert je Fach (state.koennen): Was jemand in einem Thema zeigt, hilft so auch dem nächsten. Ein neues Thema
// startet etwas unter dem Wert des Fachs. Je mehr Antworten ein Thema hat, desto mehr zählt sein eigener Wert.
// Ab 900 kommen mittlere, ab 1100 schwere Aufgaben (targetLevel). ERWARTET legt fest, wer dort ankommt: mittlere, wer gut 70 % der leichten schafft,
// schwere, wer knapp 90 % der mittleren schafft. Nachgemessen in tools/niveau.test.mjs.
const ERWARTET = { 1: 805, 2: 880, 3: 975 }, BREITE = 260;
const SCHRITT = { neu: 32, normal: 20, bis: 20 };      // so weit bewegt eine Antwort den Wert höchstens: bei den ersten 20 Antworten mehr
const LAUF = { ab: 4, mal: 1.5 };                      // ab der vierten sofort gewussten Aufgabe hintereinander geht es schneller nach oben
const MUEHE = 0.4, VORSICHT = 30, EIGEN = 8;           // „Mit Mühe“ hebt weniger. EIGEN: Ab so vielen Antworten zählt das Thema mehr als das Fach
const START_FACH = { R: START_R, n: 0, s: 0 };
const besonders = id => !content.byTopic[id] || !!content.byTopic[id].special; // Gedächtnisspanne und Tagesrätsel rechnen wie bisher, jedes für sich
// Wert des Fachs: { R, n: Antworten, s: sofort gewusst hintereinander }. Lernstände von früher haben noch keinen, dann gilt der Schnitt ihrer Themen.
function koennen(topicId) {
  const fach = fachVon(content.byTopic[topicId]), da = S().koennen[fach];
  if (da) return da;
  let sum = 0, gewicht = 0, n = 0;
  for (const [id, t] of Object.entries(S().topics)) {
    if (besonders(id) || (!t.n && t.R === START_R) || fachVon(content.byTopic[id]) !== fach) continue;
    sum += t.R * Math.max(1, t.n); gewicht += Math.max(1, t.n); n += t.n;
  }
  return gewicht ? { R: Math.round(sum / gewicht), n, s: 0 } : START_FACH;
}
function niveau(topicId) {
  const t = S().topics[topicId];
  if (besonders(topicId)) return t ? t.R : START_R;
  const start = koennen(topicId).R - VORSICHT, n = t ? t.n : 0;
  return n ? (n * t.R + EIGEN * start) / (n + EIGEN) : start;
}
// Voraussichtlicher Erfolg (0 … 1) bei einer Aufgabe der Stufe lv. alt: Rechnung für Gedächtnisspanne und Rätsel
const erfolg = (R, lv, alt = false) => 1 / (1 + Math.pow(10, ((alt ? LEVEL_D[lv] || 1000 : ERWARTET[lv] || ERWARTET[2]) - R) / (alt ? 400 : BREITE)));
// Startwert eines Fachs aus dem Einstufungstest. Schon geübt: nur die Hälfte des Wegs, mit nieTiefer nur nach oben.
// imTest: so viele Antworten stammen aus dem Test selbst, die zählen nicht als „schon geübt“.
export function setzeKoennen(themen, wert, nieTiefer = false, imTest = 0) {
  for (const t of new Map(themen.filter(x => !besonders(x.id)).map(x => [fachVon(x), x])).values()) {
    const f = koennen(t.id), mitte = Math.round((f.R + wert) / 2);
    S().koennen[fachVon(t)] = { R: f.n <= imTest ? wert : nieTiefer ? Math.max(f.R, mitte) : mitte, n: f.n, s: 0 };
  }
}
// Neuer Wert nach einer Antwort. grade: GRADE.gewusst, GRADE.muehe oder GRADE.nicht, s: wie viele davor hintereinander sofort gewusst waren
function neuerWert(R, n, lv, grade, s) {
  const E = erfolg(R, lv), K = n < SCHRITT.bis ? SCHRITT.neu : SCHRITT.normal;
  const d = grade === GRADE.nicht ? -K * E : K * (1 - E) * (grade === GRADE.muehe ? MUEHE : s + 1 >= LAUF.ab ? LAUF.mal : 1);
  return Math.round(Math.max(600, Math.min(1800, R + d)));
}
// Werte von Thema und Fach nach einer Antwort setzen. vor: die Werte davor, damit die Selbsteinschätzung die Antwort neu bewerten kann
function bewerte(task, vor, grade) {
  const t = topicRec(task.topic);
  if (besonders(task.topic)) {
    const ok = grade !== GRADE.nicht, E = erfolg(vor.topic.R, task.lv, true), K = vor.topic.n < 20 ? 40 : 24;
    t.R = Math.round(Math.max(600, Math.min(1800, vor.topic.R + K * ((ok ? 1 : 0) - E))));
  } else {
    const f = vor.koennen;
    t.R = neuerWert(vor.topic.n ? vor.topic.R : f.R - VORSICHT, vor.topic.n, task.lv, grade, f.s);
    S().koennen[fachVon(content.byTopic[task.topic])] = { R: neuerWert(f.R, f.n, task.lv, grade, f.s), n: f.n + 1, s: grade === GRADE.gewusst ? f.s + 1 : 0 };
  }
}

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
  n += repairCards();
  if (n) store.save();
  return n;
}
// Reparatur (Update 3): Seit Update 2 wurden Zeitstempel beim Laden auf 1970 gekappt. FSRS hielt jede Aufgabe für
// uralt, setzte die Stabilität viel zu hoch und plante sie Monate zu spät ein. Tagesnummern (last, due, n) stimmen.
// Darum: Zeitstempel daraus neu setzen und die Stabilität auf das begrenzen, was in der Zeit seit dem ersten Lerntag
// höchstens möglich war. Lieber einmal zu früh wiederholen als vergessen.
function repairCards() {
  const recs = Object.values(S().tasks).filter(r => r.f);
  if (!recs.some(r => r.f.lr != null && r.f.lr < REAL_STAMP)) return 0;
  const firstDay = Object.keys(S().days || {}).sort()[0];
  const start = firstDay ? keyToNum(firstDay) : Math.min(...recs.map(r => (r.last == null ? dayNum() : r.last)));
  const memo = new Map();
  // beste mögliche Stabilität: n richtige Antworten, gleichmäßig über span Tage verteilt
  const bound = (n, span) => {
    n = Math.min(n, span + 1);
    const key = n + '/' + span;
    if (!memo.has(key)) {
      let c = F.createEmptyCard(dayToDate(0));
      for (let i = 0; i < n; i++) { const at = dayToDate(n > 1 ? Math.round(i * span / (n - 1)) : 0); c = scheduler.next(c, at, GRADE.gewusst).card; }
      memo.set(key, c.stability);
    }
    return memo.get(key);
  };
  let n = 0;
  for (const r of recs) {
    if (r.last == null) continue;
    const f = r.f;
    if (r.n > 1) {
      const max = r4(bound(Math.min(r.n, 60), Math.max(0, r.last - start)));
      if (f.s > max) {
        f.s = max;
        const days = Math.max(1, Math.round(max));
        if (f.sd > days) f.sd = days;
        r.due = Math.min(r.due, r.last + f.sd);
        r.i = INTERVALS.reduce((k, d, j) => (f.sd >= d ? j : k), 0);
      }
    }
    f.lr = +dayToDate(r.last); f.du = +dayToDate(r.due);
    n++;
  }
  return n;
}
function applyGrade(rec, before, now, grade) {
  // Kalendertage statt Uhrzeiten: abends gelernt und morgens wiederholt ist ein Tag Abstand
  const prev = before.last_review ? { ...before, last_review: dayToDate(dayNum(new Date(before.last_review))) } : before;
  const c = scheduler.next(prev, dayToDate(dayNum(now)), grade).card;
  // „Nicht gewusst“: morgen wieder (ein Wiederholungsschritt), FSRS rechnet danach mit der neuen Stabilität weiter
  if (grade === GRADE.nicht) { c.due = dayToDate(dayNum(now) + 1); c.scheduled_days = 1; }
  rec.f = fromCard(c);
  rec.due = Math.max(dayNum(now) + 1, dayNum(new Date(c.due)));
  // für alte Stellen, die noch einen Abstandsindex erwarten
  rec.i = INTERVALS.reduce((k, d, j) => (c.scheduled_days >= d ? j : k), 0);
}
// Abrufwahrscheinlichkeit einer Aufgabe zum Zeitpunkt „when“ (0 … 1)
// Gerechnet wird in ganzen Kalendertagen, damit die Uhrzeit des Lernens nichts ändert.
export function recall(rec, when = new Date()) {
  if (!rec || !rec.n) return 0;
  const c = cardOf(rec, when);
  if (rec.last != null) c.last_review = dayToDate(rec.last);
  try { return Math.max(0, Math.min(1, scheduler.retrievability(c, dayToDate(dayNum(when)), false))); } catch { return 0; }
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
    if (typeof right !== 'string' || right.length > 32 || /…|\n/.test(right) || !typeable(task, right)) return null;
    return { ...task, type: 'gap', options: undefined, fills: undefined, accept: spellings(right, task.q), andere: task.options.filter((_, i) => i !== task.answer).flatMap(o => spellings(o, task.q)), placeholder: 'Antwort eintippen', free: true };
  }
  return null;
}
// Ergibt die Frage auch ohne Auswahl einen Sinn, und lässt sich die Antwort eindeutig eintippen? Im Zweifel nein.
// „Welche/Which …“ fragt meist nach einer der Optionen. Erlaubt sind nur Oberbegriffe mit einer festen Antwort.
const NAMED = /\b(?:welche[rsnmn]?|which)\s+(?:\S+\s+)?(?:stilmittel|sprachliche|stylistic|device|zeitform|wortart|satzglied|satzart|fall|buchstaben?|wochentag|tag|monat|epoche|metrum|reimschema|skalenniveau|argumenttyp|fehlschluss|bindung|marktform|konjunkturphase|organisationsform|begriff|einheit|fluss|stadt|land|bundesland|kontinent|ozean|planet|gebirge|gewässer|provinz|währung|sprache|organ|sinnesorgan|hormon|enzym|nährstoff|gas|instrument|komponist|krieg|krankheit|bundeskanzler|jahr|year|city|country)\b/i;
const NEEDS_OPTIONS = /\b(?:welche[rsnm]?|which|folgenden?|following|davon|dieser|these|am besten|am ehesten|best|richtig|falsch|correct|wrong|stimmt|trifft|gilt|gehört|gehören|belongs?|passt|passen|fits?|beispiel|example|typisch\w*|eignet|warum|weshalb|wieso|why|wozu|wofür brauch\w*|woran|passiert|happens|beschreibt|describes|zeigt|shows?|sagt|aussage|statement|synonym|kind of|(?:wer|was) (?:ist ein|tust|tut|spart|wiegt|hilft|brauch\w*) )/i;
// „Wie …“ nur, wenn nach einem Namen oder einer Zahl gefragt ist („Wie heißt“, „Wie viele“), nicht „Wie bewegt sich …“
const HOW_OPEN = /(?:^|[.!?“”"] )(?:wie (?!hei(?:ß|ss)|hieß|nenn|viel|groß|hoch|lang|alt|spät|oft|weit|schnell|teuer|lautet|liest|schreibt)|how (?!many|much|old|long|far|do you say))/i;
const NUMBER_WORD = /^(?:zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen)\b/i;
const TRANSLATION = /heißt|bedeutet|mean|englisch|deutsch|german|capital/i;
const squeeze = s => s.replace(/\s+/g, ' ').trim();
const bare = s => squeeze(s.replace(/\s\(.*?\)/g, ' ').replace(/(\p{L}{3})\((?:in|r|n|s)\)/gu, '$1')); // Zusatz in Klammern weg, cos(x) bleibt
const LEAD_ARTICLE = /^(?:[Dd](?:er|ie|as|em|en|es)|[Ee]in(?:e[nmrs]?)?|[Tt]he|an?|to) (?=\S)/;
const LEAD_PREP = /^(?:etwa|ca\.|rund|ungefähr|about|um|am|im|in|an|auf|bei|beim|mit|aus|nach|vom|von|zum|zur|ab|at|on|from) (?=(?:der|die|das|dem|den|einem|einer|the|an?) |[\p{Lu}\d])/u;
const core = s => s.replace(LEAD_PREP, '').replace(LEAD_ARTICLE, ''); // „in der Schweiz“ → „Schweiz“
function typeable(task, right) {
  const q = task.q, main = bare(right);
  if (/[²³⁰¹⁴-⁹⁺⁻₀-₉√∫Σπμσλαβγ·×÷≤≥≠≈∞→⇒⟨|=~<>^+()"ˣⁿ⅓⅔½¼¾\p{Extended_Pictographic}]/u.test(main.replace(/\d/g, '')) || !/[\p{L}\d]/u.test(main)) return false; // auf dem Handy nicht eindeutig zu tippen
  if (/−/.test(main) && !/^−[\d.,/]+$/.test(main)) return false; // Terme lassen sich verschieden schreiben
  if (/^(?:ja|nein|yes|no|true|false|richtig|falsch|beide|both|keine?s?|none|alle|all|nichts|immer|nie|sind|ist|hat|kann)\b/i.test(main) || NUMBER_WORD.test(core(main))) return false;
  if (/\d\. \p{Lu}\p{L}+ \d{4}/u.test(main) || /\p{Ll}[.!?]$/u.test(main)) return false; // Datum mit Tag, ganze Sätze
  const named = NAMED.test(q), n = Math.max(...main.split(/ \/ /).map(p => core(p).split(' ').length));
  if (n > 2 || (n > 1 && !named && (task.text || task.listen || /bedeutet|was ist (?:der|die|das|eine?) /i.test(q)) && !/^\d/.test(core(main)))) return false; // Umschreibungen trifft niemand Wort für Wort
  // Lücke mit Auswahl: fast immer passen mehrere Wörter, nur „das/dass“ ist eindeutig
  if (task.type === 'gap') return /^dass$/i.test(right) || (/^das$/i.test(right) && task.options.some(o => /^dass$/i.test(o)));
  if (named) return !/\b(?:folgenden?|davon|dieser|am besten|nicht|not)\b/i.test(q);
  return !NEEDS_OPTIONS.test(q) && !HOW_OPEN.test(q);
}
// Alle Schreibweisen, die als richtig zählen: ohne Klammer, Artikel und Verhältniswort, dazu echte Alternativen
function spellings(right, q) {
  const out = new Set([right]);
  const add = x => {
    for (const t of [x, x.replace(LEAD_PREP, ''), core(x)]) {
      out.add(t);
      out.add(t.replace(/^−/, '-').replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1')); // „−1“ und „50.000“
      out.add(t.normalize('NFD').replace(/[\u0300-\u0307\u0309-\u036f]/g, '').normalize('NFC')); // „Québec“ ohne Akzent, ä ö ü bleiben
      const num = /^(−?[\d.,:]+) (?:€|%|Uhr|(\p{L}+))$/u.exec(t);
      if (num && (!num[2] || /wie viele/i.test(q))) { out.add(num[1]); out.add(num[1].replace(/\.(?=\d{3}(?!\d))/g, '')); } // Zahl ohne Einheit
    }
  };
  const main = bare(right);
  add(main);
  // „Tube / Underground“ sind Alternativen, „3/4“ nicht. Kommas trennen nur bei Übersetzungen, sonst sind es Aufzählungen.
  for (const p of main.split(/ \/ /)) {
    const list = p.split(/, /);
    (TRANSLATION.test(q) && list.every(x => x.length > 3) ? list : [p]).forEach(add);
  }
  if (/^wer /i.test(q) && /^\p{Lu}\p{L}+ \p{Lu}\p{L}+$/u.test(main)) add(main.split(' ')[1]); // Nachname reicht
  // „Gegensatz (Antithese)“: auch das Wort in der Klammer allein
  for (const [, x] of right.matchAll(/\s\(([^)]*)\)/g)) if (/^[\p{L}-]{4,}$/u.test(x)) add(x);
  return [...out];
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
  const undo = { rec: prev ? JSON.parse(JSON.stringify(prev)) : null, topic: { ...topicRec(task.topic) }, koennen: besonders(task.topic) ? null : { ...koennen(task.topic) } };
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

  // Wert von Thema und Fach anpassen
  const t = topicRec(task.topic);
  bewerte(task, undo, ok ? GRADE.gewusst : GRADE.nicht);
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
  bewerte(pending.task, pending.undo, grade);
  store.save();
  return true;
}

// „Meine Antwort war auch richtig“ (vertippt oder ein Wort, das dasselbe bedeutet): die falsche Antwort zurücknehmen und als „Mit Mühe“ werten
export function typoFix(taskId) {
  if (!pending || pending.id !== taskId || pending.ok) return false;
  const { undo, task, extra } = pending;
  const st = S();
  if (undo.rec) st.tasks[taskId] = undo.rec; else delete st.tasks[taskId];
  st.topics[task.topic] = undo.topic;
  if (undo.koennen) st.koennen[fachVon(content.byTopic[task.topic])] = undo.koennen;
  recordAnswer(task, true, extra);
  rateLast(taskId, GRADE.muehe);
  return true;
}

// ---------- „Woran lag’s?“ ----------
// Freiwillige Angabe nach einer falschen Antwort: 1 nicht gewusst, 2 verrechnet (Flüchtigkeit), 3 Frage falsch gelesen
export const WHY = { 1: 'nicht gewusst', 2: 'Flüchtigkeit', 3: 'falsch gelesen' };
// entry: schon gemachte Angabe zu dieser Antwort. Zweimal dasselbe tippen nimmt sie zurück. Rückgabe: Eintrag oder null
export function setWhy(taskId, w, entry = null) {
  const st = S();
  if (entry && (entry.w === w || !w)) { st.why = st.why.filter(x => x !== entry && x.id !== entry.id); store.save(); return null; }
  if (entry) entry.w = w;
  else { entry = { id: 'w' + Math.random().toString(36).slice(2, 10), t: taskId, d: dayNum(), w }; st.why.push(entry); if (st.why.length > 400) st.why.splice(0, st.why.length - 400); }
  store.save();
  return entry;
}
// Muster der letzten Tage: { n, 1: …, 2: …, 3: … }
export function whyStats(days, today = dayNum()) {
  const out = { n: 0, 1: 0, 2: 0, 3: 0 };
  for (const x of S().why || []) if (x.d > today - days) { out.n++; out[x.w]++; }
  return out;
}
export function whyOf(taskId) { const l = (S().why || []).filter(x => x.t === taskId); return l.length ? l[l.length - 1].w : 0; }

// Schwere Aufgabe (dann gibt es den Knopf „Tipp“): Stufe 3, oder der Wert ist für diese Stufe noch niedrig. Die Grenzen sind so gewählt, dass
// der Tipp etwa so oft kommt wie mit der alten Rechnung (voraussichtlich unter 40 % Erfolg).
const TIPP = { 1: 770, 2: 975 };
export function isHard(task) {
  if (!task || !task.lv) return false;
  if (task.lv >= 3) return true;
  const R = niveau(task.topic);
  return besonders(task.topic) ? erfolg(R, task.lv, true) < 0.4 : R < TIPP[task.lv];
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
// Zuletzt falsch beantwortete Aufgaben zählen als nicht gewusst. Verblasst ist nur, was man schon einmal konnte.
export function topicStats(id, today = dayNum()) {
  const list = content.taskList[id] || [];
  const t = S().topics[id];
  const when = new Date(dayToDate(today).getTime() + DAY);
  let seen = 0, due = 0, sumR = 0, known = 0;
  for (const task of list) {
    const r = S().tasks[task.id];
    if (!r || !r.n) continue;
    seen++;
    if (r.due <= today) due++;
    if (r.r === 1) { known++; sumR += recall(r, when); }
  }
  const R = t ? t.R : START_R;
  if (!t || t.last == null || seen === 0) {
    return { R, skill: 0, retention: 0, brightness: 0, due, seen, total: list.length, last: null, faded: false, fresh: true };
  }
  const retention = sumR / seen;
  const cover = clamp(seen / 6);
  const skill = 0.5 * clamp((R - 850) / 350) + 0.5 * cover;
  const brightness = clamp(retention * cover);
  return { R, skill, retention, brightness, due, seen, total: list.length, last: t.last, faded: known > 0 && sumR / known < 0.8, fresh: false };
}

// Bis v31 gab es 27 Themen doppelt (content.alias). Der Lernstand des zweiten zieht einmalig zum ersten um:
// Werte werden nach der Zahl der Antworten gemittelt, Listen umgeschrieben. Aufgaben behalten ihre eigenen Karten.
export function migrateThemen() {
  const st = S(), neu = l => [...new Set((l || []).map(themaId))];
  const alt = Object.keys(content.alias).filter(id => st.topics[id] || st.unlocked.includes(id));
  // Was geübt wurde, war offen und bleibt es, auch wenn das zusammengelegte Thema jetzt eine Voraussetzung hat
  if (alt.length) st.unlocked = neu([...st.unlocked, ...Object.keys(st.topics).filter(id => st.topics[id].n > 0)]);
  for (const id of alt.filter(x => st.topics[x])) {
    const a = st.topics[id], b = st.topics[themaId(id)];
    if (!b || !b.n) st.topics[themaId(id)] = a;
    else if (a.n) st.topics[themaId(id)] = { R: Math.round((a.R * a.n + b.R * b.n) / (a.n + b.n)), n: a.n + b.n, last: Math.max(a.last || 0, b.last || 0) };
    delete st.topics[id];
  }
  for (const [zwei, eins] of Object.entries(content.gleich)) if (st.tasks[zwei] && !st.tasks[eins]) st.tasks[eins] = { ...st.tasks[zwei] };
  for (const e of [...st.exams, ...st.ablage]) { e.topics = neu(e.topics); if (e.rev) e.rev.hard = neu(e.rev.hard); }
  for (const x of st.nach) x.topics = neu(x.topics);
  st.review = neu(st.review);
  if (st.settings.focus && st.settings.focus.topics) st.settings.focus.topics = neu(st.settings.focus.topics);
  if (st.plan) { const da = new Set(); st.plan.items = st.plan.items.map(x => ({ ...x, t: themaId(x.t) })).filter(x => !da.has(x.t) && da.add(x.t)); }
  for (const [id, v] of Object.entries((st.round || {}).before || {})) if (content.alias[id]) { st.round.before[themaId(id)] = Math.max(v, st.round.before[themaId(id)] || 0); delete st.round.before[id]; }
  store.save();
}

export function subjectStats(subjectId, today = dayNum()) {
  const ts = content.topics.filter(t => t.subject === subjectId && onMap(t) && isUnlocked(t.id));
  if (!ts.length) return { brightness: 0, due: 0 };
  let b = 0, due = 0;
  for (const t of ts) { const s = topicStats(t.id, today); b += s.brightness; due += s.due; }
  return { brightness: b / ts.length, due };
}

// ---------- Wachsen der Karte ----------
// Voraussetzungen zählen nur, wenn sie selbst zum Stoff meiner Klasse gehören. Sonst könnte man sie nie erfüllen,
// und eine dazugeholte Wiederholung würde Themen sperren, die vorher offen waren.
const openRequires = t => (t.requires || []).filter(r => inPlan(content.byTopic[r]));
export function isUnlocked(id) {
  const t = content.byTopic[id];
  if (!t) return false;
  if (S().unlocked.includes(id) || !openRequires(t).length) return true;
  // selbst gewählte Wiederholungen und Themen aus Fokus, Prüfung oder Fahrplan sind sofort offen
  const x = extraTopics().get(id);
  if (x === 'review' || x === 'auto') return true;
  // ab Klasse 9: Was schon in einer früheren Klasse dran war, muss sich niemand erst freispielen
  const g = planGrade();
  if (g >= 9 && t.grades && t.grades[0] < g) return true;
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
      if (!onMap(t) || isUnlocked(t.id)) continue;
      if (openRequires(t).every(r => isUnlocked(r) && topicStats(r).brightness >= UNLOCK_AT)) {
        S().unlocked.push(t.id);
        fresh.push(t.id);
        changed = true;
      }
    }
  }
  if (fresh.length) store.save();
  return fresh;
}
// Gleichnamige Themen in einer Liste unterscheiden: Klassen dazuschreiben
export function topicLabel(t, list) {
  if (!t.grades || !list.some(x => x !== t && x.name === t.name)) return t.name;
  return `${t.name} (Klasse ${t.grades[0] === t.grades[1] ? t.grades[0] : t.grades.join(' bis ')})`;
}

// ---------- Aufgaben auswählen ----------
// Ein Stück über dem eigenen Niveau. Nur lesen: Die Vorschau auf dem Start darf nichts anlegen
export const targetLevel = topicId => stufeZu(niveau(topicId));
// Mit welcher Stufe (1 bis 3) ein neues Thema in einem Fach gerade beginnt, z. B. nach der Kennenlern-Runde
export const startStufe = fach => stufeZu((S().koennen[fach] || START_FACH).R - VORSICHT);
function stufeZu(wert) {
  const R = wert + 100;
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
    if (opts.nur && !opts.nur(task)) continue;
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

// ---------- Lernzeit gerecht auf die Fächer verteilen ----------
// Jedes Schulfach in der Tagesrunde bekommt gleich viel Zeit. Logik, Gedächtnis und Allgemeinwissen teilen sich TRAINING_ANTEIL, das Tagesrätsel
// zählt mit. Das Ziel liegt etwas unter den erlaubten 15 %, weil sich Aufgaben nicht teilen lassen. Was ein Fach an einem Tag zu viel oder zu
// wenig hatte, zum Beispiel wegen eines langen Lesetexts, gleichen die nächsten Tage aus: Es steht im Tag unter `konto` (Sekunden, plus = zu viel).
const TRAINING = ['lo', 'ge', 'aw'], TRAINING_ANTEIL = 0.13;
const fachVon = t => (TRAINING.includes(t.subject) ? t.subject : t.own ? 'own-' + hash(t.fach || '').toString(36) : topicFach(t) || t.pack || t.subject);
const topf = t => (TRAINING.includes(t.subject) ? 'training' : fachVon(t));
// Anteil je Topf: Map Topf → 0 … 1
function anteile(pool) {
  const alle = new Set(pool.map(topf)), schule = [...alle].filter(f => f !== 'training'), t = !alle.has('training') ? 0 : schule.length ? TRAINING_ANTEIL : 1;
  return new Map([...schule.map(f => [f, (1 - t) / schule.length]), ...(t ? [['training', t]] : [])]);
}
function zeitKonto(today) {
  for (let d = today; d > today - 7; d--) { const x = S().days[dayKey(d)]; if (x && x.konto) return x.konto; }
  return {};
}
// Fahrplan, Generalprobe und nahe Prüfungen verschieben die Verteilung mit Absicht. Diese Zeit wird später nicht ausgeglichen.
const BEWUSST = ['focus', 'exam', 'nach', 'plan', 'alt'];
function bewussteThemen(today) {
  const ids = new Set([...nachTopics(today), ...planThemen(today)]);
  return x => BEWUSST.includes(x.kind) || (x.kind === 'deep' && (ids.has(content.tasks[x.id].topic) || examBoost(content.tasks[x.id].topic, today) > 1));
}
// Geschätzte Sekunden je Topf: Map
function zeitJeTopf(items, riddle) {
  const out = new Map(), texte = new Set();
  for (const x of items) {
    const t = content.tasks[x.id]; if (!t) continue;
    const f = topf(content.byTopic[t.topic]), quelle = t.text || t.listen;
    out.set(f, (out.get(f) || 0) + estimate(t, !quelle || !texte.has(quelle)));
    texte.add(quelle);
  }
  if (riddle) out.set('training', (out.get('training') || 0) + estimate(content.tasks[riddle.id] || riddle));
  return out;
}
function neuesKonto(round) {
  const today = keyToNum(round.date), alt = zeitKonto(today - 1), bewusst = bewussteThemen(today);
  const zeit = zeitJeTopf(round.items.filter(x => content.tasks[x.id] && !bewusst(x)), round.riddle), alle = [...zeit.values()].reduce((a, b) => a + b, 0), max = alle / 2;
  return Object.fromEntries([...anteile(teilePool(normalPool()).neu)].map(([f, a]) => [f, Math.round(clamp((alt[f] || 0) + (zeit.get(f) || 0) - a * alle, -max, max))]));
}

// ---------- Profil: Relevanz eines Themas ----------
// Kindermodus: Klasse 1–4 (abschaltbar im Eltern-Bereich). Dann gibt es nur Grundschul-Themen, sonst keine.
export function kidMode(p = S().profile) { return !!p && p.grade <= 4 && p.kidMode !== false; }
// Grobe Stufe: Grundschule, Schule oder Studium
function stufePasst(t, profil) {
  if (!t) return false;
  if (t.own) return true;
  const p = profil || {};
  if (p.stage === 'grundschule' || kidMode(p)) return t.stufe === 'grundschule';
  if (p.stage === 'studium') return t.stufe === 'studium' || ['lo', 'ge', 'aw'].includes(t.subject);
  return t.stufe !== 'grundschule' && t.stufe !== 'studium';
}
export function topicFach(t) { return t.fach || (['de', 'ma', 'en', 'lo', 'ge', 'aw'].includes(t.subject) ? t.subject : null); }
// Gehört das Thema zu diesem Fach? Allgemeinwissen zählt nur als Allgemeinwissen (auch wenn es z. B. zu Erdkunde passt).
export function matchesSubject(t, s) { return t.subject === 'aw' ? s === 'aw' : topicFach(t) === s || t.subject === s; }
// Gehört das Thema zu einem gewählten Fach? Eigener Stoff und Themen ohne Fach (z. B. Studienpakete) immer.
export function topicChosen(t) {
  if (!t || t.own) return true;
  const p = S().profile;
  if (!p) return true;
  if (t.subject === 'aw') return p.subjects.includes('aw');
  const f = topicFach(t);
  return !f || p.subjects.includes(f);
}
export const fachChosen = f => { const p = S().profile; return !p || p.subjects.includes(f); };

// ---------- Mein Stoff: Was gehört auf die Karte und in die Tagesrunde? ----------
// Klasse, nach der gefiltert wird (Regeln in schule.js)
export const planGrade = () => stoffKlasse(S().profile);
content.klasse = planGrade;
// Passt das Thema zu Klasse und Schulform eines Profils (ohne auf das Fach zu achten)?
export function passtZu(t, p) {
  if (!stufePasst(t, p)) return false;
  if (t.own || !p || p.stage === 'studium') return true;
  const g = stoffKlasse(p);
  if (t.grades && (g < t.grades[0] || g > t.grades[1])) return false;
  return !t.schools || t.schools.includes('all') || t.schools.includes(stoffSchule(p));
}
export const fitsLevel = t => passtZu(t, S().profile);
export const inPlan = t => fitsLevel(t) && topicChosen(t);

// Themen, die zusätzlich dazukommen: selbst gewählte Wiederholungen (state.review), Fokus, offene Prüfungen und der Fahrplan bis zu dieser Woche.
// Ergebnis: Map id → 'review' | 'auto'. Gemerkt, solange sich die Auswahl nicht ändert.
// Themen der nächsten Schritte nach einer Generalprobe, eine Woche lang (nur solange die ZP10 dran ist)
export const nachTopics = (today = dayNum()) => new Set(!schreibtZP10(S().profile) ? [] : (S().nach || []).filter(x => x.bis >= today).flatMap(x => x.topics));
let extraSig = '', extraPlan = null, extraMap = new Map(), altSet = new Set();
export function extraTopics() {
  const s = S(), p = s.profile, f = (s.settings || {}).focus, pl = s.plan, today = dayNum();
  const sig = [today, content.topics.length, p ? [p.stage, p.grade, p.school, p.track, p.land, p.g8, p.kidMode, p.subjects].join() : '', (s.review || []).join(), (s.nach || []).map(x => [x.bis, x.topics].join()).join(';'),
    f ? [f.subject, f.topics, f.until, f.date, f.examId, f.set].join() : '', pl && p ? [p.examTypes, p.modules, Object.values(p.niveau || {})].join() : '', (s.exams || []).map(e => [e.id, e.date, e.subject, e.topics, e.rev ? [e.rev.day, e.rev.hard].join() : ''].join()).join(';')].join('|');
  if (sig === extraSig && pl === extraPlan) return extraMap; // ein neu verteilter Fahrplan ist ein neues Objekt
  const m = new Map();
  const auto = (topics, subject) => {
    if (topics && topics.length) { for (const id of topics) if (content.byTopic[id]) m.set(id, 'auto'); return; }
    if (subject) for (const t of content.topics) if (!t.special && !topicChosen(t) && matchesSubject(t, subject) && fitsLevel(t)) m.set(t.id, 'subject');
  };
  if (focusState(today)) auto(f.topics, f.subject);
  for (const e of s.exams || []) if (!e.date || keyToNum(e.date) >= today) auto(e.topics, e.subject);
  for (const id of [...hardTopics(today), ...nachTopics(today), ...planThemen(today)]) if (content.byTopic[id]) m.set(id, 'auto');
  // Alte Themen: nur zum Wiederholen da. Was gerade für Fokus, Prüfung oder Fahrplan gebraucht wird, zählt wie Stoff der eigenen Klasse.
  const review = (s.review || []).filter(id => frueher(content.byTopic[id]));
  altSet = new Set(review.filter(id => m.get(id) !== 'auto' && !inPlan(content.byTopic[id])));
  for (const id of review) m.set(id, 'review');
  extraSig = sig; extraPlan = pl; extraMap = m;
  return m;
}
export function alteThemen() { extraTopics(); return altSet; }
// „Was kam dran?“: Themen, die in einer Prüfung schwierig waren, kommen danach vier Wochen lang öfter
export const HARD_DAYS = 28;
export function hardTopics(today = dayNum()) {
  return new Set((S().exams || []).filter(e => e.rev && today - e.rev.day < HARD_DAYS).flatMap(e => e.rev.hard));
}
// Gehört das Thema auf meine Karte (und damit in Tagesrunde, Album und Tests)?
export function onMap(t) { return !!t && (t.own || inPlan(t) || extraTopics().has(t.id)); }
// 'review' = selbst zum Wiederholen gewählt, 'auto' = kommt aus Fokus, Prüfung oder Fahrplan, null = normaler Stoff
export function extraKind(id) {
  const t = content.byTopic[id];
  if (!t || t.own || inPlan(t)) return null;
  const k = extraTopics().get(id);
  return k === 'review' ? 'review' : k ? 'auto' : null;
}
// Stammt das Thema aus einer früheren Klasse? Nach einem Wechsel in eine niedrigere Klasse ruhen Wiederholungen von weiter oben.
// In der Ausbildung zählt der Stoff bis Klasse 10. Was darüber liegt, ist nur dann früherer Stoff, wenn man schon daraus gelernt hat.
function frueher(t) {
  const stage = (S().profile || {}).stage, g = stage === 'studium' ? 14 : planGrade();
  return !!t && !t.own && t.stufe !== 'studium' && !!t.grades && (t.grades[1] < g || (stage === 'beruf' && geuebt(t.id)));
}
const geuebt = id => (content.taskList[id] || []).some(x => (S().tasks[x.id] || {}).n > 0);
// Themen aus früheren Klassen zu einem Fach, nach Klasse sortiert (die neuesten zuerst): [{ grade, topics }]
export function reviewCandidates(fach) {
  const by = {};
  for (const t of content.topics) {
    if (t.special || !frueher(t) || !matchesSubject(t, fach) || inPlan(t) || !(content.taskList[t.id] || []).length) continue;
    (by[t.grades[1]] = by[t.grades[1]] || []).push(t);
  }
  return Object.keys(by).map(Number).sort((a, b) => b - a).map(grade => ({ grade, topics: by[grade].sort((a, b) => a.name.localeCompare(b.name, 'de')) }));
}
export const toggleReview = (id, on) => setReview([id], on);
export function setReview(ids, on) {
  const r = (S().review || []).filter(id => !ids.includes(id));
  S().review = on ? [...r, ...ids.filter(id => content.byTopic[id])] : r;
  resetUnstartedRound();
  store.save();
}
// Alle früheren Themen aus den gewählten Fächern je Klasse, die höchste zuerst: [{ grade, ids }]
export function reviewKlassen() {
  const by = new Map();
  for (const f of (S().profile || {}).subjects || []) for (const g of reviewCandidates(f)) by.set(g.grade, new Set([...(by.get(g.grade) || []), ...g.topics.map(t => t.id)]));
  return [...by].sort((a, b) => b[0] - a[0]).map(([grade, ids]) => ({ grade, ids: [...ids] }));
}
// Wechsel in eine höhere Klasse: Themen, aus denen man schon etwas gelernt hat und die nicht mehr zum Stoff gehören, bleiben in den
// Wiederholungen. Vor dem Wechsel gelernteThemen() merken, danach damit wiederholeWeiter() aufrufen. Ergebnis: Zahl der Themen
export const gelernteThemen = () => content.topics.filter(t => !t.own && !t.special && onMap(t) && geuebt(t.id)).map(t => t.id);
export function wiederholeWeiter(ids, vorher) {
  if (rang(S().profile) <= rang(vorher)) return 0;
  const alt = ids.filter(id => { const t = content.byTopic[id]; return frueher(t) && !inPlan(t); });
  if (alt.length) setReview(alt, true);
  return alt.length;
}
// Eine heute noch nicht begonnene Runde neu bauen lassen, damit eine Änderung sofort wirkt
export function resetUnstartedRound() {
  for (const k of ['round', 'bonus']) { const r = S()[k]; if (r && r.date === dayKey() && !r.results.length) S()[k] = null; }
}

// Gewicht in der Tagesrunde: 0 = nicht auf meiner Karte, größer = angekreuzte Schwierigkeit
export function topicRelevant(id) {
  const t = content.byTopic[id];
  if (!onMap(t)) return 0;
  if (t.own) return 1.2;
  const p = S().profile;
  const diffs = ((p && p.difficulties) || {})[topicFach(t)] || [];
  return t.skills && t.skills.some(k => diffs.includes(k)) ? 2 : 1;
}

// Prüfungen in den nächsten 14 Tagen ziehen ihre Themen nach vorne
export function examBoost(id, today = dayNum()) {
  const t = content.byTopic[id];
  let b = 1;
  for (const e of S().exams || []) {
    if (!e.date) continue;
    const d = Math.floor(Date.parse(e.date + 'T00:00:00Z') / 86400000) - today;
    if (d < 0 || d > 14) continue;
    if (e.topics.length ? e.topics.includes(id) : (t && e.subject && matchesSubject(t, e.subject))) b = Math.max(b, 4);
  }
  return b;
}

// Neu oder wieder fällig. Alles andere war vor Kurzem richtig und hat noch Zeit.
const istDran = x => !S().tasks[x.id] || S().tasks[x.id].due <= dayNum();
// Gibt es im Stoff der eigenen Klasse gerade noch etwas, das neu oder fällig ist? Sonst wäre eine Bonusrunde nur Wiederholung von heute.
export const nochDran = () => teilePool(normalPool()).neu.some(t => content.taskList[t.id].some(x => isShort(x) && istDran(x) && !(onTheGo() && isPaperTask(x))));
function normalPool() {
  return content.topics.filter(t => isUnlocked(t.id) && !t.special && (content.taskList[t.id] || []).length && topicRelevant(t.id) > 0.1);
}

// Alte Themen (alteThemen) bekommen höchstens ein Viertel der Runde, der Rest ist Stoff der eigenen Klasse. Gibt es dort in keinem Schulfach
// etwas, gilt die Grenze nicht, sonst bliebe die Runde leer. Ergebnis: { neu: Themen der eigenen Klasse, alt: alte Themen }
const ALT_ANTEIL = 0.25;
function teilePool(pool) {
  const weg = alteThemen(), neu = pool.filter(t => !weg.has(t.id));
  return neu.some(t => topf(t) !== 'training') ? { neu, alt: pool.filter(t => weg.has(t.id)) } : { neu: pool, alt: [] };
}

// Obergrenze für eine Runde samt Rätsel, damit niemand vor mehr als 60 Aufgaben sitzt: 27 bei 5 Minuten, 35 bei 10, 50 bei 20, 60 bei 30
export const hoechstzahl = minuten => Math.min(60, Math.floor(20 + 1.5 * minuten));

// Hörtexte kommen in der Tagesrunde nur als Block: ein Text, drei bis sechs Fragen hintereinander. Höchstens jeden dritten Tag, damit sie sich mit
// Lesetext und Schreibaufgabe abwechseln. „Heute nicht“ (hoerNein) zählt wie gehört. Ohne Netz zählen nur Aufnahmen, die schon geladen sind.
// Derselbe Hörtext kommt erst nach `ruhe` Tagen wegen fälliger Fragen vor einem neuen, sonst hört man immer dieselben zwei.
export const HOEREN = { min: 3, max: 6, abstand: 3, ruhe: 20 };
const hoerFrage = x => !!x.listen && HOER_ARTEN.includes(x.type) && hoerbar(x.listen);
function hoerDran(today) {
  let last = S().hoerNein || 0;
  for (const [id, r] of Object.entries(S().tasks)) if (r.last > last && content.tasks[id] && content.tasks[id].listen) last = r.last;
  return last ? today - last >= HOEREN.abstand : today % HOEREN.abstand === 0;
}
// Statt der Hörtexte im offenen Rest der Runde kommt ein Lesetext, notfalls einzelne Aufgaben. nein: „Heute nicht“ angetippt
export function ohneHoeren(round, nein = false) {
  const today = dayNum(), rest = round.items.slice(round.idx), ist = i => !!(content.tasks[i.id] || {}).listen, k = rest.findIndex(ist);
  if (nein) S().hoerNein = today;
  delete round.hoer;
  if (k >= 0) {
    const used = new Set(round.items.map(i => i.id)), secs = rest.filter(ist).reduce((a, i, n) => a + estimate(content.tasks[i.id], !n), 0), ersatz = [], minuten = (S().profile && S().profile.minutes) || 20;
    const platz = Math.max(rest.filter(ist).length, hoechstzahl(minuten) - round.items.length + rest.filter(ist).length - (round.riddle ? 1 : 0)); // nie mehr als die Obergrenze
    headOnly = onTheGo();
    try {
      const d = deepItems(today, used, Math.min(420, minuten * 24), planTopicsNow(today), { nur: 'lesen', sparsam: !!round.knapp });
      if (d) ersatz.push(...d.tasks.slice(0, platz).map(t => ({ id: t.id, kind: 'deep' })));
      else for (let n = 0, x; n < secs && ersatz.length < platz && (x = refill(used, [...round.items.slice(0, round.idx + k), ...ersatz], round.items.length - rest.filter(ist).length + ersatz.length)); n += estimate(content.tasks[x.id], true)) ersatz.push(x);
    } finally { headOnly = false; }
    round.items = [...round.items.slice(0, round.idx), ...rest.slice(0, k), ...ersatz, ...rest.slice(k).filter(i => !ist(i))];
  }
  store.save();
}

// Tiefen-Aufgabe des Tages: abwechselnd Lesetext mit Fragen oder kleine Schreibaufgabe, jeden dritten Tag ein Hörtext. Ist die Runde so kurz, dass die Schreibaufgabe nicht in
// maxSecs passt (10 Minuten am Tag), kommt sie höchstens einmal pro Woche und sonst ein Lesetext, der hineinpasst. maxSecs rechnet mit den festen
// Zeiten: Wer schnell ist, bekommt mehr kurze Aufgaben dazu, aber keine größere Tiefen-Aufgabe.
// nur: 'lesen' (statt eines Hörtexts) oder 'hoeren' (im Fokus, aus diesen Themen)
// sparsam: nur, was neu oder fällig ist (wenig Stoff). Zu einem Text kommen dann höchstens so viele andere Fragen dazu, dass es die Mindestzahl wird.
function deepItems(today, used, maxSecs, plan, { nur = '', themen = [], sparsam = false } = {}) {
  const ohne = new Set(teilePool(normalPool()).alt.map(t => t.id)); // alte Themen: altTief
  const relevantTopics = content.topics.filter(t => isUnlocked(t.id) && !ohne.has(t.id) && topicRelevant(t.id) >= 0.5);
  const text = x => x.text && x.type !== 'write', schreiben = x => x.type === 'write', hoer = x => hoerFrage(x), hat = (ids, f) => relevantTopics.some(t => ids.has(t.id) && content.taskList[t.id].some(f));
  // Nach einer Generalprobe zuerst deren Themen, sonst das älteste offene Lesethema aus dem Fahrplan. Lesetexte kommen nur hier vor.
  const nach = nachTopics(today), lesen = [...plan].find(id => hat(new Set([id]), text));
  const vorn = lesen && !hat(nach, x => text(x) || schreiben(x)) ? new Set([lesen]) : nach, kurz = maxSecs < 360;
  const block = (topics, feld, near, mind, max) => {
    const byText = {};
    for (const t of topics) for (const task of content.taskList[t.id]) if (task[feld] && task.type !== 'write' && !used.has(task.id) && (feld === 'text' || hoerFrage(task)) && !(headOnly && isPaperTask(task))) (byText[task[feld]] = byText[task[feld]] || []).push(task);
    const texts = Object.values(byText).filter(l => !sparsam || l.some(istDran)).map(l => schneide(l, mind, max)).filter(x => x.tasks.length >= Math.max(2, mind) && (!kurz || x.fest <= maxSecs));
    if (!texts.length) return null;
    // Texte mit fälligen Fragen vor neuen Texten. Sonst das Fach, das am längsten keinen Text hatte, daraus der am längsten nicht gelesene Text
    const dran = reihum(Object.values(byText).flat());
    texts.sort((a, b) => score(a.alle) - score(b.alle));
    function score(tasks) {
      const last = Math.max(-1, ...tasks.map(x => (S().tasks[x.id] || {}).last ?? -1));
      const due = tasks.filter(x => (S().tasks[x.id] || { due: Infinity }).due <= today).length;
      return last - due * 5 + dran(tasks[0]) * 1e5 - (due > 1 && (feld === 'text' || today - last >= HOEREN.ruhe) ? 1e7 : 0) - (tasks.some(near) ? 1e9 : 0) + Math.random();
    }
    return { tasks: texts[0].tasks, secs: texts[0].secs };
  };
  const reading = () => block(relevantTopics, 'text', x => vorn.has(x.topic), kurz ? 1 : 2, Infinity);
  // Hörtext: mindestens drei Fragen am Stück. Themen aus Generalprobe, Fahrplan und naher Prüfung zuerst.
  const listening = (topics = relevantTopics) => block(topics, 'listen', x => nach.has(x.topic) || plan.has(x.topic) || examBoost(x.topic, today) > 1, HOEREN.min, HOEREN.max);
  // Zwei Fragen oder mehr, solange die Zeit reicht: neue und fällige zuerst, gestellt werden sie in der Reihenfolge des Texts
  const schneide = (alle, mind, max) => {
    const wahl = []; let secs = 0;
    for (const x of [...alle.filter(istDran), ...alle.filter(x => !istDran(x))]) { if (sparsam && wahl.length >= mind && !istDran(x)) break; const e = Math.max(festeZeit(x, !wahl.length), estimate(x, !wahl.length)); if (wahl.length >= max) break; if (secs + e > maxSecs && wahl.length >= mind) { if (kurz) continue; break; } wahl.push(x); secs += e; }
    const tasks = alle.filter(x => wahl.includes(x));
    return { alle, tasks, fest: secs, secs: tasks.reduce((a, x, i) => a + estimate(x, !i), 0) };
  };
  // Fächer wechseln sich ab: Rang eines Fachs, 0 = am längsten nicht dran
  const reihum = tasks => {
    const last = {}, f = x => topf(content.byTopic[x.topic]);
    for (const x of tasks) last[f(x)] = Math.max(last[f(x)] ?? -1, (S().tasks[x.id] || {}).last ?? -1);
    const folge = Object.keys(last).map(k => [k, last[k] + Math.random() / 2]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
    return x => folge.indexOf(f(x));
  };
  const writing = () => {
    if (headOnly) return null; // Schreibaufgaben brauchen den Schreibtisch
    const cands = relevantTopics.flatMap(t => content.taskList[t.id].filter(x => x.type === 'write' && (!sparsam || istDran(x))));
    if (!cands.length || (kurz && cands.some(x => (S().tasks[x.id] || {}).last > today - 7))) return null;
    cands.sort((a, b) => ((S().tasks[a.id] || {}).last ?? -1) - ((S().tasks[b.id] || {}).last ?? -1) + (Math.random() - 0.5));
    const dran = reihum(cands), mine = cands.filter(x => vorn.has(x.topic)), list = mine.length ? mine : cands.filter(x => !dran(x));
    const lvT = targetLevel(list[0].topic);
    const task = list.slice(0, 6).sort((a, b) => Math.abs(a.lv - lvT) - Math.abs(b.lv - lvT))[0];
    return { tasks: [task], secs: estimate(task) };
  };
  const r = hat(vorn, text), w = !headOnly && hat(vorn, schreiben);
  const first = (r !== w ? r : today % 2 === 0) ? reading : writing, second = first === reading ? writing : reading;
  // Jeden dritten Tag ist ein Hörtext dran. Nur in der Woche nach einer Generalprobe gehen deren Themen vor.
  const hoeren = nur === 'hoeren' || (!nur && hoerDran(today) && (hat(nach, hoer) || !hat(nach, x => text(x) || schreiben(x))));
  const d = nur === 'hoeren' ? listening(themen) : nur === 'lesen' ? reading() : (hoeren && listening()) || first() || second();
  if (!d) return null;
  d.tasks.forEach(t => used.add(t.id));
  return d;
}

// An jedem vierten Tag kommt die Tiefen-Aufgabe aus einem alten Thema, wenn dort eine fällig ist und in maxSecs passt: der Text, der Hörtext oder
// die Schreibaufgabe, die am längsten fällig ist. Zu einem Lesetext kommen die fälligen Fragen, mindestens aber zwei. Für Hörtexte gelten die
// Regeln aus HOEREN: drei bis sechs Fragen, höchstens jeden dritten Tag.
function altTief(today, used, maxSecs, alt) {
  if (today % 4) return null;
  const due = x => (S().tasks[x.id] || { due: Infinity }).due, ton = hoerDran(today), by = new Map();
  for (const t of alt) for (const x of content.taskList[t.id]) {
    const schreiben = x.type === 'write', geht = schreiben ? !headOnly : (x.text || (ton && hoerFrage(x))) && !(headOnly && isPaperTask(x));
    if (geht) { const k = schreiben ? x.id : x.text || x.listen; by.set(k, [...(by.get(k) || []), x]); }
  }
  const bloecke = [...by.values()].map(l => ({ l, due: Math.min(...l.map(due)) })).filter(b => b.due <= today).sort((a, b) => a.due - b.due);
  for (const { l } of bloecke) {
    const hoeren = !!l[0].listen, mind = hoeren ? HOEREN.min : 2, max = hoeren ? HOEREN.max : Infinity, wahl = [];
    const dauer = wer => l.filter(x => wer.includes(x)).reduce((a, x, i) => a + estimate(x, !i), 0); // gefragt wird in der Reihenfolge des Texts
    for (const x of [...l].sort((a, b) => due(a) - due(b) || 0)) { if ((due(x) > today && wahl.length >= mind) || wahl.length >= max || dauer([...wahl, x]) > maxSecs) break; wahl.push(x); }
    if (wahl.length < (hoeren ? mind : 1)) continue;
    wahl.forEach(x => used.add(x.id));
    return { tasks: l.filter(x => wahl.includes(x)), secs: dauer(wahl), kind: 'alt' };
  }
  return null;
}

// Tagesrunde nach Zeit (Standard 20 Minuten): in jedem Fach 40 % fällig, 40 % Schwachstellen, 20 % neu, bei einem Stau mehr Fälliges,
// dazu ein Gedächtnisspiel und jeden Tag eine Tiefen-Aufgabe. Sonntags Wochen-Check. Wie viel jedes Fach bekommt, steht bei anteile().
// Läuft ein Fahrplan, arbeitet die Runde ihn ab: bis zu `anteil` der ganzen Zeit für höchstens `themen` offene Themen, je Thema höchstens
// `jeThema` Aufgaben am Tag. Jede neue Aufgabe muss auch wiederholt werden, darum bekommt Fälliges dann `faellig` von der übrigen Zeit und
// Neues aus anderen Themen kommt nur noch ab und zu. Nachgemessen in tools/fahrplan.test.mjs.
const PLAN = { anteil: 0.4, themen: 4, jeThema: 4, faellig: 0.9 };
// Wartet viel, bekommt Fälliges mehr Zeit. Der Stau zählt je Fach in Tagen: 2 heißt, das Fällige braucht doppelt so viel Zeit, wie das Fach heute
// hat. Bis `ab` bleibt es beim normalen Mix, bei `voll` sind es die Anteile hier. Dazwischen geht es gleitend. Nachgemessen in tools/wiederholungen.test.mjs.
const MIX = { due: 0.4, weak: 0.4, new: 0.2 }, STAU = { ab: 2, voll: 6, due: 0.7, weak: 0.15, new: 0.15 };
function mischung(stau) {
  const s = clamp((stau - STAU.ab) / (STAU.voll - STAU.ab));
  return Object.fromEntries(Object.keys(MIX).map(art => [art, MIX[art] + (STAU[art] - MIX[art]) * s]));
}
// Themen der nächsten eingetragenen Prüfung und des Fahrplans. Von gleich stark verblassten Aufgaben kommen ihre zuerst.
function pruefungsThemen(today) {
  const next = (S().exams || []).filter(e => e.date && keyToNum(e.date) >= today), tag = Math.min(...next.map(e => keyToNum(e.date)));
  return new Set([...planThemen(today), ...next.filter(e => keyToNum(e.date) === tag).flatMap(e => examTopics(e).map(t => t.id))]);
}
// War in den letzten drei Wochen eine Pause von mindestens einer Woche? So lange dauert es, bis das Liegengebliebene wieder aufgeholt ist.
function nachPause(today) {
  let leer = 0;
  for (let d = today - 1; d >= today - 400; d--) {
    if ((S().days[dayKey(d)] || {}).done) { if (leer >= 7) return true; if (d < today - 21) return false; leer = 0; }
    else leer++;
  }
  return false;
}
export function buildRound(opts = {}) {
  // Der Start hat die Runde für heute schon gebaut, um ihre Dauer zu zeigen: Dann kommt genau diese
  if (!opts.bonus && !opts.schau && vorschauGilt()) { const r = vorschau.round; vorschau = null; S().round = { ...r, started: Date.now() }; store.save(); return S().round; }
  headOnly = onTheGo();
  try {
    // Greift die Obergrenze, bleibt Zeit übrig. Dann noch einmal mit der Zeit bauen, die wirklich gebraucht wird, sonst stimmen die Anteile
    // für Fächer, Fahrplan und Prüfungen nicht.
    // Wurde die Runde kürzer oder länger als gedacht, passt auch das Viertel für alte Themen nicht mehr genau. Dann noch einmal bauen und die beste
    // nehmen: 0 = passt, 1 = es wäre noch Platz für Altes, 2 = zu viel Altes
    const daneben = x => (x.altZeit > x.spent * ALT_ANTEIL ? 2 : x.altLuecke ? 1 : 0);
    const baue = o => {
      let r = buildRoundInner(o);
      if (r.uebrig > 40) r = buildRoundInner({ ...o, zeit: r.spent });
      for (let k = 0, x = r; k < 8 && daneben(r); k++) { x = buildRoundInner({ ...o, zeit: x.spent - (daneben(x) === 2 ? 15 : 0) }); if (daneben(x) < daneben(r)) r = x; }
      return r;
    };
    let r = baue(opts);
    // Zu wenig Stoff für die ganze Zeit: lieber eine kürzere Runde als Aufgaben, die vor Kurzem richtig waren
    if (r.knapp) r = baue({ ...opts, sparsam: true });
    if (!opts.schau) { S()[opts.bonus ? 'bonus' : 'round'] = r.round; store.save(); }
    return r.round;
  } finally { headOnly = false; }
}
// Wovon eine noch nicht begonnene Runde abhängt. Ändert sich etwas davon, wird sie neu gebaut.
let vorschau = null;
function rundenStand() {
  const s = S(), { place, focus } = s.settings || {};
  return JSON.stringify([dayKey(), content.topics.length, s.profile, place, focus, s.exams, s.nach, s.plan, s.review, s.unlocked.length, s.hoerNein, s.own.topics.map(t => t.cards.map(c => c.id).join()), Object.values(s.topics).reduce((a, t) => a + t.n, 0), Object.keys(s.days).length, (s.tempo || {}).n]);
}
// Auch neu bauen, wenn inzwischen das Netz fehlt und die Aufnahme für den Hörtext noch nicht da ist
const vorschauGilt = () => !!vorschau && vorschau.stand === rundenStand() && vorschau.round.items.every(x => { const t = content.tasks[x.id]; return !t || !t.listen || hoerbar(t.listen); });
// Minuten für den Start: die eingestellte Lernzeit, außer die Runde wird spürbar kürzer oder länger (Obergrenze, wenig Stoff)
export function rundenMinuten() {
  const ziel = (S().profile && S().profile.minutes) || 20, r = S().round && S().round.date === dayKey() ? S().round : vorschauRunde();
  return !r.items.length || Math.abs(r.minutes - ziel) <= ziel / 20 ? ziel : r.minutes;
}
function vorschauRunde() {
  if (!vorschauGilt()) vorschau = { stand: rundenStand(), round: buildRound({ schau: true }) };
  return vorschau.round;
}
// zeit: Sekunden, nach denen sich die Anteile richten. Weniger als die eingestellte Lernzeit, wenn die Obergrenze greift.
// Ergebnis knapp: Es war nicht genug neu oder fällig. Dann baut buildRound noch einmal mit sparsam: nur, was dran ist, mindestens aber MINDESTENS
// Aufgaben. Mit genug Stoff bleibt es beim ersten Mal, dort ändert sich nichts. Nachgemessen in tools/wenig-stoff.test.mjs.
const MINDESTENS = 5;
function buildRoundInner({ bonus = false, zeit = Infinity, sparsam = false } = {}) {
  const today = dayNum();
  const p = S().profile;
  const minuten = bonus ? 5 : (p && p.minutes) || 20, ganz = minuten * 60, budget = Math.min(zeit, ganz), riddle = bonus || kidMode() || !fachChosen('lo') ? null : riddleOfDay(today);
  const platzFrei = () => items.length + (deep ? deep.tasks.length : 0) + (riddle ? 1 : 0) < hoechstzahl(minuten);
  let deep = null; // Tiefen-Aufgabe (nicht in der Bonusrunde, nicht im Fokus)
  let knapp = false;
  const used = new Set();
  const items = [];
  const perTopic = {};
  let spent = riddle ? estimate(riddle) : 0, fest = 0; // fest: dieselbe Runde mit den festen Zeiten gerechnet
  const add = (task, kind) => {
    if (!task || used.has(task.id) || !platzFrei()) return false;
    used.add(task.id);
    if (task.text || task.listen) return false; // Lese- und Hörtexte kommen nur als Block in der Tiefen-Aufgabe
    if (headOnly && isPaperTask(task)) return false; // unterwegs nur Kopf-Aufgaben, auch beim Wiederholen und im Wochen-Check
    if (task.type === 'write') return false; // Schreiben nur als Tiefen-Aufgabe
    const e = estimate(task, true);
    if (spent + e > ganz + 20) return false;
    items.push({ id: task.id, kind }); perTopic[task.topic] = (perTopic[task.topic] || 0) + 1; spent += e; fest += festeZeit(task, true);
    return true;
  };
  const { neu: pool, alt } = teilePool(normalPool()); // ab hier ist pool nur der Stoff der eigenen Klasse
  const poolIds = new Set(pool.map(t => t.id));
  const plan = planTopicsNow(today), lauf = bonus ? null : planRunde(today); // offene Themen aus dem Fahrplan
  const hard = hardTopics(today);     // schwierig in der letzten Prüfung
  const weight = id => topicRelevant(id) * Math.max(examBoost(id, today), plan.has(id) || hard.has(id) ? 3 : 1);
  // Welche fällige Aufgabe kommt zuerst? Die älteste, nach einer langen Pause die, die man am ehesten vergisst (in Stufen von 10 %). Bei gleichem
  // Stand erst die Themen für die nächste Prüfung, dann der Rest.
  const vorn = pruefungsThemen(today), pause = nachPause(today);
  const dringend = (r, task) => 10 * (pause ? Math.floor(10 * (1 - recall(r))) : today - r.due + (lauf ? 3 * Math.log2(weight(task.topic) + 0.5) : 0)) + (vorn.has(task.topic) ? 5 : 0) + Math.min(4, Math.log2(weight(task.topic) + 0.5)) + Math.random() / 2;

  // Fokus (nie automatisch, nur wenn selbst gewählt)
  // Liegt im Fokus nur Listening und fehlen ohne Netz die Aufnahmen, kommt eine normale Runde statt einer leeren
  const taub = f => { const l = focusTopics(f).flatMap(t => content.taskList[t.id] || []); return l.some(x => x.listen) && !l.some(x => isShort(x) || hoerFrage(x)); };
  const wahlFokus = !bonus && !kidMode() ? focusState(today) : null, focus = wahlFokus && !taub(wahlFokus) ? wahlFokus : null;
  // Alte Themen: ein Viertel der Zeit und ein Viertel der Obergrenze. Was am längsten fällig ist, kommt zuerst, egal aus welchem Fach. Ist nichts
  // mehr fällig, kommen Aufgaben aus Themen dazu, aus denen noch keine zehn geübt sind (höchstens drei am Tag), sonst finge ein selbst
  // gewähltes Thema nie an. Die 25 Sekunden darf eine Runde kürzer sein als eingestellt.
  const altZiel = (budget - 25) * ALT_ANTEIL, altMax = Math.floor(hoechstzahl(minuten) * ALT_ANTEIL);
  let altZeit = 0, altZahl = 0;
  const altDazu = (ziel, frisch = true) => {
    const rec = x => S().tasks[x.id], geht = x => altZahl < altMax && !used.has(x.id) && isShort(x) && altZeit + estimate(x, true) <= ziel;
    const nimm = x => { const was = spent; if (add(x, 'alt')) { altZeit += spent - was; altZahl++; } };
    alt.flatMap(t => content.taskList[t.id]).filter(x => rec(x) && rec(x).due <= today).map(x => [x, rec(x).due + Math.random() / 2]).sort((a, b) => a[1] - b[1]).forEach(([x]) => { if (geht(x)) nimm(x); });
    const geuebteZahl = new Map(alt.map(t => [t.id, topicStats(t.id, today).seen])), wenig = t => (perTopic[t.id] || 0) < 3 && geuebteZahl.get(t.id) + (perTopic[t.id] || 0) < GOAL;
    for (let l = frisch ? alt.filter(wenig) : []; l.length && platzFrei(); l = l.filter(wenig)) { const t = weighted(l, c => topicRelevant(c.id) * (perTopic[c.id] ? 0.6 : 1)), x = pickTask(t.id, used, { unseen: true, nur: geht }); if (x) nimm(x); else l = l.filter(y => y !== t); }
  };
  if (!bonus && !kidMode() && !focus) {
    deep = altTief(today, used, altZiel, alt) || deepItems(today, used, Math.min(420, ganz * 0.4), plan, { sparsam });
    if (deep && deep.tasks.every(t => !istDran(t) && S().tasks[t.id].last > today - 7)) knapp = true;
    if (deep) { spent += deep.secs; fest += deep.tasks.reduce((a, t, i) => a + festeZeit(t, !i), 0); }
  }
  if (deep && deep.kind === 'alt') { altZeit = deep.secs; altZahl = deep.tasks.length; }
  if (!focus) altDazu(altZiel);
  // Wie viel Zeit jedem Topf noch fehlt. Zeit, die mit Absicht an ein Fach ging, wird vorher abgezogen.
  const teile = anteile(pool), konto = bonus ? {} : zeitKonto(today), bewusst = bewussteThemen(today);
  const fehlt = () => {
    const alle = [...items, ...(deep ? deep.tasks.map(t => ({ id: t.id, kind: deep.kind === 'alt' ? 'alt' : 'deep' })) : [])], normal = zeitJeTopf(alle.filter(x => !bewusst(x)), riddle);
    const frei = budget - spent + [...normal.values()].reduce((a, b) => a + b, 0);
    return new Map([...teile].map(([f, a]) => [f, clamp(a * frei - (konto[f] || 0), a * frei / 4, a * frei * 1.75) - (normal.get(f) || 0)]));
  };
  // Ein Fach ist so oft da, dass sich mehr als fünf hintereinander nicht mehr vermeiden lassen: erst muss etwas aus einem anderen dazu
  const zuViel = f => { const n = items.filter(i => topf(content.byTopic[content.tasks[i.id].topic]) === f).length; return n >= MAX_LAUF * (items.length - n + 1); };
  // Gedächtnisspiel (misst die Gedächtnisspanne); nicht während eines Fokus. Bei 10 Minuten reicht die Zeit fürs Training nicht für alles:
  // Dort wechselt es sich mit Logik, Gedächtnis und Allgemeinwissen ab.
  const mem = content.topics.find(t => t.special === 'memory-digits' && isUnlocked(t.id));
  const memSecs = mem && content.taskList[mem.id].length ? estimate(content.taskList[mem.id][0]) : 0, platz = minuten > 10 || !teile.has('training') ? Infinity : fehlt().get('training');
  if (mem && !bonus && !kidMode() && fachChosen('ge') && !focus && (platz >= 2 * memSecs || (platz >= memSecs / 2 && Math.random() < 0.3))) add(pickTask(mem.id, used), 'memory');

  const rest = budget - spent + altZeit; // Prüfung und Fokus bekommen so viel wie ohne alte Themen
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
      // Hörtexte aus den Fokus-Themen: jeden dritten Tag einer. Sind es nur Hörthemen, füllen sie jeden Tag die Zeit.
      const nurTon = !ft.some(kurzThema);
      for (let b; spent < goal - 20 && (nurTon || (!deep && hoerDran(today))) && (b = deepItems(today, used, Math.min(420, ganz * 0.4), plan, { nur: 'hoeren', themen: ft }));) {
        if (items.length + (deep ? deep.tasks.length : 0) + b.tasks.length + (riddle ? 1 : 0) > hoechstzahl(minuten)) break;
        deep = { tasks: [...(deep ? deep.tasks : []), ...b.tasks], secs: (deep ? deep.secs : 0) + b.secs }; spent += b.secs;
      }
      while (spent < goal - 20 && platzFrei() && guard++ < 150) {
        const t = weighted(ft, c => 1.25 - topicStats(c.id, today).brightness);
        add(pickTask(t.id, used), 'focus');
      }
      guard = 0;
      fillPool = ft;
    }
    if (!focus.only) {
      altDazu(rest * 0.2 * ALT_ANTEIL, false);
      const due = Object.entries(S().tasks).filter(([id, r]) => content.tasks[id] && !ftIds.has(content.tasks[id].topic) && poolIds.has(content.tasks[id].topic) && r.due <= today)
        .map(([id, r]) => ({ task: content.tasks[id], score: dringend(r, content.tasks[id]) })).sort((a, b) => b.score - a.score);
      for (const d of due) { if (spent >= ganz - 25 || !platzFrei()) break; add(d.task, 'due'); }
      altDazu(altZiel);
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
    // Gibt es in keinem Schulfach mehr etwas Neues, kommt auch im Wochen-Check nur, was falsch war oder fällig ist. Sonst käme sonntags alles noch einmal.
    const schulstoff = pool.filter(t => topf(t) !== 'training');
    if (week.length && !(schulstoff.length ? schulstoff : pool).some(t => content.taskList[t.id].some(x => isShort(x) && !S().tasks[x.id]))) knapp = true;
    if (week.length >= 8) {
      kind = 'week';
      if (sparsam) week.splice(0, week.length, ...week.filter(x => istDran(x.task)));
      week.sort((a, b) => b.score - a.score);
      // Auch sonntags bekommt Training nicht mehr als seinen Anteil, und kein Fach so viel, dass sich lange Blöcke nicht mehr vermeiden lassen
      const geht = f => teile.size < 2 || (!zuViel(f) && (f !== 'training' || fehlt().get(f) >= 20));
      while (spent < ganz - 25 && platzFrei()) { const i = week.findIndex(w => geht(topf(content.byTopic[w.task.topic]))); if (i < 0) break; add(week.splice(i, 1)[0].task, 'week'); }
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
  if (kind === 'day' && !bonus) {
    // Nach einer Generalprobe: etwa 30 % der ganzen Runde für die Themen der nächsten Schritte
    const nach = nachTopics(today), own = pool.filter(t => nach.has(t.id));
    if (own.length) {
      const goal = budget * 0.3;
      let got = items.filter(x => nach.has(content.tasks[x.id].topic)).reduce((a, x) => a + estimate(content.tasks[x.id], true), 0) + (deep && nach.has(deep.tasks[0].topic) ? deep.secs : 0);
      while (got < goal && guard++ < 60) { const was = spent; add(pickTask(weighted(own, c => 1.25 - topicStats(c.id, today).brightness).id, used), 'nach'); got += spent - was; }
      guard = 0;
    }
  }
  if (kind === 'day' && lauf && plan.size) {
    // Fahrplan: die ältesten offenen Themen reihum. Zuerst ungesehene Aufgaben. Sind aus einem Thema schon so viele gesehen, wie richtig sein
    // müssen, kommen erst die falschen noch einmal. Aufgaben, die schon zählen, wiederholt der Teil mit den fälligen.
    const rec = x => S().tasks[x.id], geht = x => isShort(x) && !lauf.ohne.has(x.id);
    const genug = id => content.taskList[id].filter(x => rec(x) && rec(x).last >= lauf.seit).length >= GOAL;
    const nimm = id => (genug(id) && pickTask(id, used, { dueOnly: true, nur: x => geht(x) && !rec(x).r })) || pickTask(id, used, { unseen: true, nur: geht })
      || pickTask(id, used, { nur: x => geht(x) && rec(x) && !zaehlt(rec(x), lauf.seit) && rec(x).last < today });
    const lesen = deep && plan.has(deep.tasks[0].topic) ? [deep.tasks[0].topic] : [];
    // Das Thema der Tiefen-Aufgabe hatte schon Zeit und kommt deshalb nach den anderen
    const dran = [...[...plan].filter(id => !lesen.includes(id) && poolIds.has(id) && nimm(id)).slice(0, PLAN.themen - lesen.length), ...lesen];
    // Was schon in der Runde steht, zählt mit
    let got = (lesen.length ? deep.secs : 0) + items.map(x => content.tasks[x.id]).filter(x => plan.has(x.topic)).reduce((a, x) => a + estimate(x, true), 0);
    for (let mehr = true; mehr;) {
      mehr = false;
      for (const id of dran) {
        if (got >= budget * PLAN.anteil || (perTopic[id] || 0) >= PLAN.jeThema) continue;
        const was = spent;
        if (add(nimm(id), 'plan')) { got += spent - was; mehr = true; }
      }
    }
  }
  if (kind !== 'focus') {
    // Der Rest geht reihum an das Fach, dem am meisten Zeit fehlt. In jedem Fach zuerst Fälliges, dann Schwachstellen, dann Neues.
    // Mit Fahrplan kommen Schwachstellen nur, wenn nicht genug fällig ist.
    const rec = x => S().tasks[x.id], passt = x => isShort(x) && istDran(x);
    const stats = new Map(pool.map(t => [t.id, topicStats(t.id, today)]));
    const faecher = new Map([...teile.keys()].map(f => [f, { themen: pool.filter(t => topf(t) === f), due: [], secs: { due: 0, weak: 0, new: 0 }, leer: false }]));
    for (const [id, r] of Object.entries(S().tasks)) {
      const task = content.tasks[id];
      if (!task || !poolIds.has(task.topic) || r.due > today) continue;
      faecher.get(topf(content.byTopic[task.topic])).due.push({ task, score: dringend(r, task) });
    }
    for (const [f, x] of faecher) {
      x.due.sort((a, b) => b.score - a.score);
      const stau = x.due.reduce((a, y) => a + (passt(y.task) ? estimate(y.task) : 0), 0) / (teile.get(f) * budget);
      x.voll = !lauf && stau > STAU.ab; // dann bringen auch die Schwachstellen nichts Neues dazu
      x.mix = lauf ? { due: PLAN.faellig, weak: 0, new: 1 - PLAN.faellig } : mischung(stau);
    }
    const faellig = x => { while (x.due.length) { const t = x.due.shift().task; if (!used.has(t.id) && passt(t)) return t; } return null; };
    const aus = (themen, gewicht, nur) => { for (let l = themen; l.length;) { const t = weighted(l, gewicht), task = pickTask(t.id, used, { nur }); if (task) return task; l = l.filter(y => y !== t); } return null; };
    const schwach = x => aus(x.themen.filter(t => (perTopic[t.id] || 0) < (examBoost(t.id, today) > 1 ? 7 : 3)), t => (1.1 - stats.get(t.id).brightness) * weight(t.id) * (stats.get(t.id).seen ? 1.4 : 1), x.voll ? y => passt(y) && rec(y) : passt);
    const neu = x => aus(x.themen, t => weight(t.id) * (perTopic[t.id] ? 0.6 : 1), y => passt(y) && !rec(y));
    const holen = { due: faellig, weak: schwach, new: neu };
    const wahl = x => {
      const zeit = x.secs.due + x.secs.weak + x.secs.new + 40, offen = art => x.mix[art] * zeit - x.secs[art]; // was nach dem Mix gerade am meisten fehlt
      // So viel, wie bis v39 in die Runde passte, wird gemischt. Was dazukommt, geht zuerst an Fälliges, dann an Schwachstellen, dann an Neues.
      const arten = ['due', 'weak', 'new']; if (fest < ganz - 25) arten.sort((a, b) => offen(b) - offen(a));
      for (const art of arten) { const t = holen[art](x); if (t) return [t, art]; }
      const t = aus(x.themen, y => weight(y.id), passt);
      return t && [t, 'fill'];
    };
    // Hatte eigentlich noch Zeit. Mit wenig Stoff nur, was mindestens eine Woche her ist.
    const zuFrueh = x => { const t = aus(x.themen, y => weight(y.id), y => isShort(y) && (!sparsam || passt(y) || rec(y).last <= today - 7)); return t && [t, 'fill']; };
    // Etwas Neues ist immer dabei, auch wenn viel wartet. Mit Fahrplan sorgt der dafür.
    if (!bonus && kind === 'day' && !lauf) {
      const luft = fehlt();
      for (const [, x] of [...faecher].filter(([f]) => f !== 'training' || teile.size < 2).sort((a, b) => luft.get(b[0]) - luft.get(a[0]))) { const t = neu(x), was = spent; if (t && add(t, 'new')) { x.secs.new += spent - was; break; } }
    }
    // Alles, was passt (neu oder fällig). Reicht das in keinem Fach mehr, ist die Runde fertig, auch wenn noch Zeit wäre.
    while (spent < ganz - 25 && platzFrei() && guard++ < 400) {
      const offen = [...faecher].filter(([, x]) => !x.leer), schule = offen.filter(([f]) => f !== 'training'), luft = fehlt();
      // Mit Fahrplan entscheidet, was am längsten überfällig ist
      const rang = ([f, x]) => (lauf && x.due.length ? 1e4 + x.due[0].score : luft.get(f));
      // Training bekommt mehr als seinen Anteil nur, wenn in keinem Schulfach mehr etwas passt. In den fünf Minuten der Bonusrunde ist sein Anteil
      // kleiner als eine Aufgabe, dort setzt es aus.
      const folge = (schule.length ? offen.filter(([f]) => f !== 'training' || (!bonus && luft.get(f) >= 20)) : offen).sort((a, b) => rang(b) - rang(a));
      if (!folge.length) { knapp = true; break; }
      const dran = folge.find(y => !zuViel(y[0])) || offen.find(y => !zuViel(y[0]));
      // Passt nur noch etwas aus einem Fach, das schon zu oft da ist, kommt dazwischen etwas aus einem anderen zu früh wieder
      const pause = !dran && [...faecher].filter(([f]) => !zuViel(f)).sort((a, b) => luft.get(b[0]) - luft.get(a[0])).map(y => zuFrueh(y[1])).find(Boolean);
      if (pause) { if (!passt(pause[0])) knapp = true; add(...pause); continue; }
      const x = (dran || folge[0])[1], y = wahl(x), was = spent;
      if (!y) { x.leer = true; continue; }
      if (add(...y) && y[1] !== 'fill') x.secs[y[1]] += spent - was;
    }
    // Ganz ohne geht es nicht: Fehlt etwas an fünf Aufgaben, kommt dazu, was am längsten nicht dran war
    if (sparsam) {
      const zahl = () => items.length + (deep ? deep.tasks.length : 0), mal = new Map(pool.flatMap(t => content.taskList[t.id]).filter(x => isShort(x) && !used.has(x.id)).map(x => [x, ((rec(x) || {}).last ?? 0) + Math.random() / 2]));
      for (const x of [...mal.keys()].sort((a, b) => mal.get(a) - mal.get(b))) { if (zahl() >= MINDESTENS) break; add(x, 'fill'); }
    }
  }
  // Fokus auffüllen
  guard = 0;
  while (kind === 'focus' && spent < ganz - 25 && platzFrei() && guard++ < 80 && fillPool.length) {
    const t = weighted(fillPool, c => weight(c.id));
    add(pickTask(t.id, used), 'fill');
  }

  // Reihenfolge: gemischt, Tiefen-Aufgabe nach etwa einem Drittel als Block
  const mixed = mitBlock(interleave(items), deep ? deep.tasks.map(t => ({ id: t.id, kind: deep.kind === 'alt' ? 'alt' : focus ? 'focus' : 'deep' })) : []);
  const round = {
    date: dayKey(today),
    kind: bonus ? 'bonus' : kind,
    minutes: Math.max(1, Math.round(spent / 60)),
    items: mixed,
    idx: 0,
    results: [],
    riddle: riddle ? { id: riddle.id, done: false, ok: null } : null,
    before: bonus ? {} : snapshotBrightness(),
    started: Date.now(),
    ...(sparsam && kind !== 'focus' && spent < ganz - 25 && platzFrei() ? { knapp: true } : {}), // kürzer, weil nicht mehr dran ist: Das steht am Ende dabei
  };
  const altRest = focus || altZahl >= altMax ? [] : alt.flatMap(t => content.taskList[t.id]).filter(x => (S().tasks[x.id] || { due: Infinity }).due <= today && !used.has(x.id) && isShort(x) && !(headOnly && isPaperTask(x)));
  return { round, spent, knapp, altZeit, altLuecke: altRest.some(x => estimate(x, true) + 10 < spent * ALT_ANTEIL - altZeit), uebrig: platzFrei() ? 0 : ganz - spent };
}

function interleave(items) { return mixTopics(items); }

// Themen mischen: nie dasselbe Thema direkt hintereinander und möglichst auch nicht dasselbe Fach,
// solange es sich vermeiden lässt (verschachteltes Üben statt Blöcke). Hat ein Fach mehr Aufgaben als alle anderen zusammen, verteilen sich
// die anderen gleichmäßig dazwischen. Mehr als MAX_LAUF aus einem Fach kommen nur hintereinander, wenn es gar nicht anders geht.
const MAX_LAUF = 5;
const fachDer = it => { const t = content.tasks[it.id], top = t && content.byTopic[t.topic]; return top ? fachVon(top) : ''; };
export function mixTopics(items) {
  const rest = items.slice().sort(() => Math.random() - 0.5).map(it => ({ it, topic: (content.tasks[it.id] || {}).topic || '', fach: fachDer(it) }));
  const out = []; let lauf = 0;
  while (rest.length) {
    const prev = out[out.length - 1];
    // das Thema mit den meisten übrigen Aufgaben zuerst, damit am Ende keine Blöcke übrig bleiben
    const left = {}, je = {};
    for (const x of rest) { left[x.topic] = (left[x.topic] || 0) + 1; je[x.fach] = (je[x.fach] || 0) + 1; }
    const gross = Object.keys(je).reduce((a, b) => (je[b] > je[a] ? b : a)), andere = rest.length - je[gross];
    const dran = prev && prev.fach === gross ? lauf < Math.ceil((je[gross] + lauf) / (andere + 1)) : true;
    const score = x => {
      const gleich = !!prev && x.fach === prev.fach;
      let s = (prev && x.topic === prev.topic ? -100 : 0) + (gleich ? -10 : 0) + left[x.topic];
      if (je[gross] > andere && dran && x.fach === gross) s += 50;
      if (gleich && lauf >= MAX_LAUF) s -= 5000;
      if (x.fach === gross && je[gross] > MAX_LAUF * andere) s += 1000; // sonst bleibt am Ende ein zu langer Block übrig
      return s;
    };
    let best = 0;
    for (let k = 1; k < rest.length; k++) if (score(rest[k]) > score(rest[best])) best = k;
    const x = rest.splice(best, 1)[0];
    lauf = prev && prev.fach === x.fach ? lauf + 1 : 1;
    out.push(x);
  }
  return out.map(x => x.it);
}
// Längste Folge aus einem Fach. Fragen zu einem Lese- oder Hörtext zählen nicht mit.
function laengsterLauf(items) {
  let max = 0, n = 0, fach = null;
  for (const it of items) { const t = content.tasks[it.id] || {}; if (t.text || t.listen) continue; const f = fachDer(it); n = f === fach ? n + 1 : 1; fach = f; max = Math.max(max, n); }
  return max;
}
// Tiefen-Aufgabe als Block einfügen: nach etwa einem Drittel, wenn nötig etwas früher oder später, damit kein zu langer Lauf aus einem Fach entsteht
function mitBlock(items, block) {
  if (!block.length) return items;
  const ziel = Math.round(items.length / 3), mit = k => [...items.slice(0, k), ...block, ...items.slice(k)], orte = [...Array(items.length + 1).keys()].sort((a, b) => Math.abs(a - ziel) - Math.abs(b - ziel));
  const ort = orte.find(k => laengsterLauf(mit(k)) <= MAX_LAUF);
  return mit(ort ?? ziel);
}

// Offenen Rest der Runde anpassen: Themen, die nicht mehr auf der Karte stehen, fallen weg.
// „Unterwegs“: Papier-Aufgaben durch Kopf-Aufgaben desselben Themas ersetzen.
// Für alles, was wegfällt, rücken Aufgaben aus dem jetzigen Stoff nach, sonst wäre der Tag sofort geschafft. Ist dort nicht genug dran, wird die
// Runde kürzer, mindestens bleiben es MINDESTENS Aufgaben.
export function adaptRound(round) {
  if (!round) return false;
  const used = new Set(round.items.map(i => i.id));
  const out = round.items.slice(0, round.idx);
  let changed = false, zahl = round.items.length;
  for (const it of round.items.slice(round.idx)) {
    const task = content.tasks[it.id];
    const stays = task && onMap(content.byTopic[task.topic]);
    if (stays && (!onTheGo() || !isPaperTask(task))) { out.push(it); continue; }
    changed = true;
    const alt = stays && it.kind !== 'deep' && !task.text && task.type !== 'write' ? pickTask(task.topic, used, { head: true, nur: istDran }) : null;
    if (alt) used.add(alt.id);
    const next = alt ? { ...it, id: alt.id } : refill(used, out, zahl - 1);
    if (next) out.push(next); else { zahl--; round.knapp = true; }
  }
  if (!changed) return false;
  // Gar kein Stoff mehr: Runde leeren. Die Startseite zeigt dann „keine Aufgaben“, ein geschaffter Tag entsteht nicht.
  if (out.length === round.idx) { out.length = 0; round.idx = 0; round.results = []; }
  round.items = out;
  store.save();
  return true;
}
// Eine Ersatz-Aufgabe aus dem jetzigen Stoff: jedes Fach gleich oft, möglichst nicht aus dem Thema direkt davor. Nur, was neu oder fällig ist,
// außer die Runde hätte sonst weniger als MINDESTENS Aufgaben (zahl: so viele hat sie schon).
function refill(used, davor, zahl = davor.length) {
  return ersatzAus(used, davor, istDran) || (zahl < MINDESTENS ? ersatzAus(used, davor) : null);
}
function ersatzAus(used, davor, nur) {
  const prev = davor[davor.length - 1], last = prev && content.tasks[prev.id] ? content.tasks[prev.id].topic : '';
  const ende = davor.slice(-MAX_LAUF).map(fachDer), voll = ende.length === MAX_LAUF && ende.every(f => f === ende[0]) ? ende[0] : null;
  let pool = teilePool(normalPool()).neu;
  while (pool.length) {
    const teile = anteile(pool), g = c => (1.1 - topicStats(c.id).brightness) * topicRelevant(c.id) * examBoost(c.id), summe = {};
    for (const c of pool) summe[topf(c)] = (summe[topf(c)] || 0) + g(c);
    const others = pool.filter(t => t.id !== last), frei = others.filter(t => fachVon(t) !== voll);
    const t = weighted(frei.length ? frei : others.length ? others : pool, c => g(c) / summe[topf(c)] * teile.get(topf(c)));
    const weg = new Set(used);
    for (let task; (task = pickTask(t.id, weg, { head: onTheGo(), nur }));) {
      weg.add(task.id);
      if (isShort(task)) { used.add(task.id); return { id: task.id, kind: 'fill' }; }
    }
    pool = pool.filter(x => x !== t); // Thema ist leer
  }
  return null;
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
// Themen eines Fachs auf meinem Niveau, dazu gewählte Wiederholungen dieses Fachs
export function subjectTopics(subject) {
  return content.topics.filter(t => !t.special && matchesSubject(t, subject) && (fitsLevel(t) || extraKind(t.id) === 'review') && (content.taskList[t.id] || []).length);
}
// Für die Themen-Auswahl bei Fokus und Prüfung: jetziger Stoff und Themen aus früheren Klassen. subject '' = alle Fächer
export function pickerTopics(subject) {
  if (subject) return { now: subjectTopics(subject), earlier: reviewCandidates(subject).flatMap(g => g.topics).filter(t => !(S().review || []).includes(t.id)) };
  return { now: content.topics.filter(t => !t.special && onMap(t) && (content.taskList[t.id] || []).length), earlier: [] };
}
// Ein ganzes Fach ohne einzeln gewählte Themen: nur der Stoff der eigenen Klasse, alte Themen nur, wenn es sonst nichts gibt
function fachThemen(subject) {
  const l = subjectTopics(subject).filter(t => isUnlocked(t.id)), alt = alteThemen(), eigene = l.filter(t => !alt.has(t.id));
  return eigene.length ? eigene : l;
}
export function focusTopics(f) {
  if (f.topics && f.topics.length) return f.topics.map(id => content.byTopic[id]).filter(Boolean);
  return fachThemen(f.subject);
}

// ---------- Arbeits-Modus: Sprints bis zur Klassenarbeit ----------
export function examTopics(e) {
  if (e.topics && e.topics.length) return e.topics.map(id => content.byTopic[id]).filter(Boolean);
  return e.subject ? fachThemen(e.subject) : [];
}
// „Bereit für die Arbeit“: mittlere Helligkeit der Themen, berechnet für den Tag der Arbeit, höchstens aber eine Woche voraus
export function readiness(e, today = dayNum()) {
  const ts = examTopics(e);
  if (!ts.length || !e.date) return 0;
  // Bis zu einer fernen Prüfung wird ja weiter geübt, das Vergessen über Monate wäre irreführend.
  const day = today + Math.max(0, Math.min(7, keyToNum(e.date) - today - 1));
  return ts.reduce((a, t) => a + topicStats(t.id, day).brightness, 0) / ts.length;
}
const isShort = x => x.type !== 'write' && !x.text && !x.listen; // steht für sich, ohne Text oder Tonspur. Nur solche Aufgaben kommen außerhalb der Tiefen-Aufgabe in die Tagesrunde
// Lese- oder Hör-Thema: mehr als die Hälfte der Aufgaben gehört zu einem Text. Es kommt als Block, auch wenn ein paar kurze Aufgaben dabei sind.
const kurzThema = t => { const l = content.taskList[t.id] || [], n = l.filter(isShort).length; return n > 0 && n >= l.length / 2; };
// Lesetexte und Höraufgaben der Themen als Blöcke: alle Fragen zu EINEM Text bleiben direkt hintereinander.
// Fällige und lange nicht geübte Texte zuerst. Ergebnis: [{ tasks, topic }]
function mediaBlocks(topics, ohne = new Set()) {
  const today = dayNum(), by = new Map();
  for (const t of topics) for (const task of content.taskList[t.id] || []) {
    if (task.type === 'write' || isShort(task) || ohne.has(task.id)) continue;
    const key = task.text ? 't:' + task.text : 'h:' + task.listen;
    if (!by.has(key)) by.set(key, { tasks: [], topic: t.id });
    by.get(key).tasks.push(task);
  }
  const score = b => {
    const recs = b.tasks.map(x => S().tasks[x.id]).filter(Boolean);
    return Math.max(-1, ...recs.map(r => r.last ?? -1)) - 5 * recs.filter(r => r.due <= today).length + Math.random();
  };
  return [...by.values()].map(b => ({ ...b, s: score(b) })).sort((a, b) => a.s - b.s);
}
// Block als Aufgaben der Runde, höchstens max Fragen und etwa secs Sekunden (mindestens drei Fragen)
function blockItems(block, kind, max, secs = Infinity) {
  const out = []; let spent = 0;
  for (const task of block.tasks.slice(0, max)) {
    const e = estimate(task, !out.length);
    if (out.length >= 3 && spent + e > secs) break;
    out.push({ id: task.id, kind }); spent += e;
  }
  return { items: out, secs: spent };
}
// ---------- Auswahl für eine zentrale Prüfung ----------
// Sprint, Abschluss-Test und Prüfungsmodus bekommen aus plan.js mit, was dort nicht drankommt (ohne: Set von Aufgaben) und wie die
// Themen gewichtet sind (gewicht: Map Thema → Anteil, nur wo das Land es vorgibt). Selbst dazugenommene Themen zählen wie der Durchschnitt.
function anteil(gewicht) {
  if (!gewicht || !gewicht.size) return () => 1;
  const schnitt = [...gewicht.values()].reduce((a, b) => a + b, 0) / gewicht.size;
  return id => gewicht.get(id) ?? schnitt;
}
// n Plätze auf die Themen verteilen: [[Thema, Anzahl]]. Reihenfolge wie in der Prüfung, damit auch die Anteile der Bereiche stimmen.
function plaetze(ids, n, gewicht) {
  const g = anteil(gewicht), folge = [...gewicht.keys()], l = [...ids].sort((a, b) => folge.indexOf(a) - folge.indexOf(b));
  const schritt = l.reduce((s, id) => s + g(id), 0) / Math.max(1, n);
  let bis = 0, stelle = Math.random() * schritt;
  return l.map(id => { let k = 0; bis += g(id); while (stelle < bis && k < n) { k++; stelle += schritt; } return [id, k]; });
}
// Ein Sprint: etwa 5 Minuten aus den Themen, schwache Themen und fällige Aufgaben zuerst.
// Lese- und Hör-Themen kommen als ein Text mit seinen Fragen dazu.
export function buildSprint(topics, secs = 300, kind = 'sprint', { ohne, gewicht } = {}) {
  const used = new Set(ohne), g = anteil(gewicht); const items = []; let spent = 0, guard = 0;
  const ts = topics.filter(kurzThema);
  const reading = topics.filter(t => !ts.includes(t));
  // Lese- und Hör-Themen neben anderen: nur manchmal ein Text, je nach ihrem Anteil. Allein: so viele Texte, wie in die Zeit passen.
  const texts = [];
  const addTexts = (from, one) => {
    for (const b of mediaBlocks(from, ohne)) {
      const r = blockItems(b, kind, Infinity, secs - spent);
      if (texts.length && (one || spent + r.secs > secs + 20)) break;
      texts.push(...r.items); spent += r.secs;
    }
  };
  if (!ts.length || Math.random() < reading.length / topics.length) addTexts(reading, !!ts.length);
  const count = {}; // höchstens die Hälfte aus einem Thema, sonst lässt es sich nicht mischen
  while (ts.length && spent < secs - 20 && items.length + texts.length < hoechstzahl(secs / 60) && guard++ < 120) {
    const open = ts.length > 1 ? ts.filter(c => (count[c.id] || 0) <= items.length / 2) : ts;
    const t = weighted(open, c => (1.25 - topicStats(c.id).brightness) * g(c.id));
    const task = pickTask(t.id, used);
    if (!task || !isShort(task)) { if (task) used.add(task.id); continue; }
    count[t.id] = (count[t.id] || 0) + 1;
    used.add(task.id); items.push({ id: task.id, kind }); spent += estimate(task);
  }
  if (ts.length && !texts.length && spent < secs / 2) addTexts(topics, false); // zu wenig kurze Aufgaben
  return [...mixTopics(items), ...texts];
}
// Abschluss-Test am Tag vor der Arbeit und Gesamt-Test: reihum aus allen Themen.
// Lese- und Hör-Themen bekommen ihren Anteil als Block (ein Text, seine Fragen).
export function buildCheck(topics, n = 20, kind = 'check', { ohne, gewicht } = {}) {
  const used = new Set(ohne); const items = [];
  const ts = topics.filter(kurzThema).sort(() => Math.random() - 0.5);
  const media = topics.filter(t => !ts.includes(t));
  const texts = [];
  const addBlocks = (from, max) => {
    for (const b of mediaBlocks(from, ohne)) {
      const room = max - texts.length;
      if (room >= Math.min(2, b.tasks.length)) texts.push(...blockItems(b, kind, room).items);
    }
  };
  addBlocks(media, ts.length ? Math.round(n * Math.min(0.5, media.length / topics.length)) : n);
  const nimm = id => {
    let task;
    while ((task = pickTask(id, used))) { used.add(task.id); if (isShort(task)) break; }
    if (task) items.push({ id: task.id, kind });
    return !!task;
  };
  if (gewicht) for (const [id, k] of plaetze(ts.map(t => t.id), n - texts.length, gewicht)) for (let i = 0; i < k && nimm(id); i++);
  for (let miss = 0; ts.length && items.length + texts.length < n && miss < ts.length;) {
    miss = 0;
    for (const t of ts) {
      if (items.length + texts.length >= n) break;
      if (!nimm(t.id)) miss++;
    }
  }
  if (ts.length) addBlocks(ts, n - items.length); // zu wenig kurze Aufgaben: mit Texten auffüllen
  return [...interleave(items), ...texts];
}
// Übungsprobe: Aufgaben für einen Prüfungsteil. parts: [{ themen, bloecke, max }] für Texte, Hörtexte und Aufgaben mit Kontext,
// [{ themen, aufgaben, hilfe }] für einzelne Aufgaben. Lange nicht gesehene zuerst, ohne Selbstbewertung und Gedächtnisspiele.
export function probeItems(parts, { ohne, gewicht } = {}) {
  const out = [], used = new Set(ohne);
  const fits = (x, s) => !['short', 'write', ...MEMORY_TYPES].includes(x.type) && (!s.hilfe || x.aid === s.hilfe) && !used.has(x.id);
  const take = x => { used.add(x.id); out.push(x.id); };
  for (const s of parts || []) {
    const topics = s.themen.map(id => content.byTopic[id]).filter(Boolean);
    if (s.bloecke) {
      let n = 0;
      for (const b of mediaBlocks(topics, ohne)) {
        const ts = b.tasks.filter(x => fits(x, s)).slice(0, s.max || 10);
        if (ts.length < 3) continue;
        ts.forEach(take);
        if (++n >= s.bloecke) break;
      }
      continue;
    }
    const by = new Map(topics.map(t => [t.id, (content.taskList[t.id] || []).filter(x => isShort(x) && fits(x, s))
      .map(x => [x, ((S().tasks[x.id] || {}).last ?? -30) + Math.random() * 20]).sort((a, b) => a[1] - b[1]).map(x => x[0])]).filter(([, l]) => l.length).sort(() => Math.random() - 0.5));
    const lists = [...by.values()];
    let n = 0;
    if (gewicht) for (const [id, k] of plaetze([...by.keys()], s.aufgaben, gewicht)) for (const x of by.get(id).splice(0, k)) { take(x); n++; }
    for (let i = 0; n < s.aufgaben && lists.some(l => l.length); i++) { const x = lists[i % lists.length].shift(); if (x) { take(x); n++; } }
  }
  return out;
}
// Aufgaben für alle Teile einer Übungsprobe. Zwei Teile können dieselbe Art haben (Lesen), trotzdem kommt nichts zweimal.
export function probeTeile(c, a) {
  const schon = new Set(a.ohne);
  return c.teile.map(t => {
    const ids = probeItems(t.aufgaben, c.eigene ? { ...a, ohne: schon } : a), text = q => q.text || q.listen;
    const texte = new Set(ids.map(id => text(content.tasks[id])).filter(Boolean));
    for (const id of new Set(t.aufgaben.flatMap(s => s.themen))) for (const q of content.taskList[id] || []) if (ids.includes(q.id) || texte.has(text(q))) schon.add(q.id);
    return ids;
  });
}
// Gesamt-Test: quer durch alle gewählten Fächer und freigeschalteten Themen
export function buildOverallCheck(n = 24) {
  return buildCheck(content.topics.filter(t => !t.special && isUnlocked(t.id) && topicRelevant(t.id) > 0), n, 'check');
}

export function refreshSet(topicId, n = 5, ohne = null) {
  const used = new Set(ohne);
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
  for (const t of content.topics) if (onMap(t) && isUnlocked(t.id)) out[t.id] = Math.round(topicStats(t.id).brightness * 100);
  return out;
}

// Wiederholungen, die gerade fällig sind und in der Tagesrunde wiederkommen (für den Wochenrückblick). Schreibaufgaben zählen nicht.
export function wartende(today = dayNum()) {
  const themen = new Set(normalPool().map(t => t.id));
  return Object.entries(S().tasks).filter(([id, r]) => { const t = content.tasks[id]; return t && t.type !== 'write' && themen.has(t.topic) && r.n && r.due <= today; }).length;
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
    secs: normal.length ? Math.round(normal.reduce((a, r) => a + Math.min(180, r.secs), 0) / normal.length) : 0,
    span: Math.max(0, ...res.map(r => r.span || 0)),
    riddle: round.riddle ? round.riddle.ok : null,
    kind: round.kind || 'day',
    bonus: false,
    before: round.before,
    after: snapshotBrightness(),
    // nur aktive Lernzeit: Antworten, Erklärungen und das Rätsel zusammen, nicht die Uhrzeit-Spanne
    minutes: activeMinutes(round.riddle && round.riddle.secs ? [...res, { id: round.riddle.id, secs: round.riddle.secs }] : res),
    done: true,
  };
  const extra = (S().days[round.date] || {}).extra; // Minuten aus einer Generalprobe vom selben Tag
  if (extra) day.extra = extra;
  if (round.knapp) day.knapp = true; // die Runde war kürzer, weil nicht mehr dran war
  if (round.kind !== 'focus') day.konto = neuesKonto(round); // mit Fokus bleibt die Verteilung außen vor
  S().days[round.date] = day;
  store.save();
  return day;
}

export function activeMinutes(results) {
  const secs = results.reduce((a, r) => a + Math.min(content.tasks[r.id] ? hoechstens(content.tasks[r.id], true) : 180, r.secs || 0) + Math.min(LESEN_MAX, r.nach || 0), 0);
  return results.length ? Math.max(1, Math.round(secs / 60)) : 0;
}

export function previousDay(key) {
  const keys = Object.keys(S().days).filter(k => k < key && S().days[k].done && S().days[k].total).sort();
  return keys.length ? { key: keys[keys.length - 1], ...S().days[keys[keys.length - 1]] } : null;
}

// ---------- Flamme (Serie) ----------
// Jeder Tag mit erreichtem Tagesziel lässt sie um 1 wachsen. Pro Woche (Montag bis Sonntag) darf ein Tag ausfallen,
// der Joker wird automatisch genutzt. Ein zweiter verpasster Tag in derselben Woche löscht die Flamme.
// Ergebnis: { days, best, doneToday, jokerUsed (diese Woche), out (erloschen und noch nicht neu entzündet), marks }
// marks: Tag (dayNum) → 'done' | 'joker' | 'miss', heute ohne Tagesziel → 'open'. Tage vor dem ersten Lerntag fehlen.
export function flameState(today = dayNum()) {
  const days = S().days;
  const keys = Object.keys(days).filter(k => days[k].done).map(keyToNum).filter(n => n <= today);
  const saved = (S().flame || {}).best || 0;
  const monday = x => x - ((weekday(x) + 6) % 7);
  const res = { days: 0, best: saved, doneToday: false, jokerUsed: false, out: false, marks: {} };
  if (!keys.length) return res;
  const done = new Set(keys);
  let jokerWeek = null;
  for (let d = Math.min(...keys); d <= today; d++) {
    if (done.has(d)) { res.days++; res.out = false; res.best = Math.max(res.best, res.days); res.marks[d] = 'done'; continue; }
    if (d === today) { res.marks[d] = 'open'; break; }
    if (res.days > 0 && jokerWeek !== monday(d)) { jokerWeek = monday(d); res.marks[d] = 'joker'; continue; }
    if (res.days > 0) { res.days = 0; res.out = true; }
    res.marks[d] = 'miss';
  }
  res.doneToday = done.has(today);
  res.jokerUsed = jokerWeek === monday(today);
  return res;
}

function clamp(x, a = 0, b = 1) { return Math.max(a, Math.min(b, x)); }
