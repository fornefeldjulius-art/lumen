// Zentrale Prüfungen im eigenen Kalender: Termine eintragen und beiseitelegen, dazu der Fahrplan (nur Rechnen, gezeichnet wird in
// fahrplan.js). Termine und Stoff stehen in content/laender/*.json. Gibt es dort neue, braucht es keinen neuen Code.
import { store, dayNum, dayKey, keyToNum, weekday } from './store.js';
import { content } from './content.js';
import { topicStats, topicRelevant } from './learn.js';
import { FAECHER, pruefungen, zielPruefung, inSchule, inLand, landDaten } from './schule.js';
import { fuerJahr, zerlege, auswahl, niveauVon, niveauKey, frueh, spaet } from './pruefung.js';

export const GOAL = 10;      // so viele Aufgaben aus einem Thema müssen richtig sein
const REPEAT_WEEKS = 2;      // die letzten Wochen vor jeder Prüfung sind zum Wiederholen
export const LEAD_DAYS = 28; // ab dann tägliche Sprints
const S = () => store.state;
export const mondayOf = n => n - ((weekday(n) + 6) % 7);

// ---------- Meine Prüfung ----------
const modulOf = id => content.modules.find(m => m.pruefung && m.pruefung.id === id);
// Modul zu einer möglichen Prüfung (Eintrag aus pruefungen() in schule.js) mit den Angaben des eigenen Jahrgangs. Fehlen dessen Termine noch,
// trägt man sie im Schuljahr der Prüfung selbst ein.
export function modulZu(e) { const m = e && modulOf(e.x.id); return m ? fuerJahr(m, e, e.klasse === S().profile.grade) : null; }
// Die Prüfung, auf die gelernt wird: das Ziel, ohne Ziel die aus dem eigenen Prüfungstrainer
export function meinePruefung(p = S().profile) {
  return zielPruefung(p) || pruefungen(p).find(e => { const m = modulOf(e.x.id); return m && (p.modules || []).includes(m.id); }) || null;
}
// Ihr Modul, solange noch Termine kommen. Sonst null, auch wenn die Prüfung erst später ist und das Land noch keine veröffentlicht hat.
export function zielModul(today = dayNum()) {
  const m = modulZu(meinePruefung());
  return m && (kommende(m, today).length || m.termine.liste.some(t => { const e = examFor(m, t); return e && keyToNum(e.date) >= today; })) ? m : null;
}
// Den Fahrplan gibt es erst im Schuljahr der Prüfung und nur für Fächer, die man wirklich schreibt
export function planModul(today = dayNum()) {
  const m = zielModul(today);
  return m && m.klasse === S().profile.grade && planExams(m, today).some(x => x.stoff) ? m : null;
}

// ---------- Termine ----------
const fachVon = f => (FAECHER.some(x => x[0] === f) ? f : ''); // „Wahlpflichtfach“ und Ähnliches steht ohne Fach im Kalender
// Einträge aus Fassungen bis v31 haben noch kein Feld „amt“. Man erkennt sie am Namen („alteNamen“ in der Länderdatei: Der erste ist
// eindeutig, die anderen zählen nur, wenn das Profil diese Prüfung schreibt, denn „ZAP“ heißen auch Prüfungen in anderen Ländern).
const heisst = (e, x, sicher = false) => !e.amt && (x.alteNamen || []).slice(0, sicher ? 1 : 9).some(n => new RegExp(n, 'i').test(e.name));
// Schon eingetragene Prüfung zu einem Termin: von Lumen eingetragen, am richtigen Tag (auch Nachtermin) oder mit passendem Namen. Nennt das
// Land nur den Zeitraum, reicht eine Prüfung im selben Fach, die darin liegt.
function examFor(m, t) {
  const { x } = m.pruefung, fach = fachVon(t.fach), jahr = frueh(t).slice(0, 4), da = S().exams.filter(e => e.date);
  const own = da.filter(e => !e.amt && (fach ? e.subject === fach : e.name === t.name));
  return da.find(e => e.amt === t.key && e.date.slice(0, 4) === jahr) || own.find(e => (t.datum ? e.date === t.datum : (e.kind || 'pruefung') === 'pruefung' && e.date >= t.von && e.date <= t.bis))
    || own.find(e => e.date === t.nach && heisst(e, x))    || own.find(e => heisst(e, x) && e.date.slice(0, 4) === jahr) || null;
}
function examDate(m, t) { const e = examFor(m, t); return e ? e.date : frueh(t); }
// Alter Eintrag „ZP10“ ganz ohne Fach und Themen am selben Tag: wird ergänzt statt verdoppelt
const bareFor = (m, t) => S().exams.find(e => !e.subject && !e.topics.length && e.date === t.datum && heisst(e, m.pruefung.x)) || null;

// Termine, die noch kommen: { t, e } mit der eingetragenen Prüfung dazu. Nennt das Land keinen Tag, zählt der eingetragene. Stehen die Termine
// hier noch gar nicht, zählen Fächer ohne Eintrag nur, solange auch eine eingetragene Prüfung noch kommt.
function kommende(m, today) {
  const l = m.termine.liste.map(t => ({ t, e: examFor(m, t) })), nochDa = ({ t, e }) => keyToNum(!t.datum && e ? e.date : spaet(t)) >= today;
  const da = l.filter(y => y.t.offen && y.e), vorbei = da.length > 0 && !da.some(nochDa);
  return l.filter(y => nochDa(y) && !(vorbei && y.t.offen));
}
// Stand je Termin, der nächste zuerst: 'da', 'anders' (anderes Datum eingetragen) oder 'fehlt'. Vergangene Termine fallen weg.
export function terminStand(m, today = dayNum()) {
  return kommende(m, today).sort((a, b) => frueh(a.t).localeCompare(frueh(b.t)))
    .map(({ t, e }) => ({ t, e, state: !e ? 'fehlt' : !t.datum || e.date === t.datum || e.date === t.nach ? 'da' : 'anders' }));
}
// Themen und Schreibaufgaben eines Fachs, die in dieser Prüfung drankommen: { topics, writing, ohne, gewicht }
export const stoffVon = (m, fach) => auswahl(content, m, fach, m.pruefung ? niveauVon(m.pruefung.x, fach, S().profile) : '', m.jahr);
// Zu welchem amtlichen Termin eine Prüfung gehört: { m, fach, niveau } oder null. Auch von Hand eingetragene zählen, wenn Fach und Tag
// stimmen oder der Name passt.
export function terminVon(e) {
  const a = zerlege(e && e.amt), eigen = a ? modulOf(a.id) : e && modulZu(meinePruefung()), t = !a && eigen && eigen.termine.liste.find(t => examFor(eigen, t) === e);
  if (!eigen || (!a && !t)) return null;
  const m = a ? fuerJahr(eigen, { jahr: Number(e.date.slice(0, 4)), klasse: 0 }) : eigen, { fach, niveau } = a || t;
  return { m, fach, niveau: niveau || niveauVon(m.pruefung.x, fach, S().profile) };
}
// Dasselbe zu einer Prüfung aus dem Kalender. Leer, wenn es keine zentrale ist.
export function auswahlZu(e) { const a = terminVon(e); return a ? auswahl(content, a.m, a.fach, a.niveau, a.m.jahr) : {}; }
// Termine eintragen und falsche Daten berichtigen. key: nur dieser Termin. Ohne key bleiben die weg, bei denen man eins von mehreren
// Fächern schreibt oder der Tag nicht feststeht. tag: der Tag, wenn das Land nur den Zeitraum nennt. Rückgabe: Anzahl neuer und geänderter
export function enterDates(m, newId, key = '', tag = '') {
  let neu = 0, geaendert = 0;
  for (const { t, e, state } of terminStand(m)) {
    if (key && t.key !== key) continue;
    if (state === 'anders') { e.date = t.datum; e.amt = t.key; geaendert++; }
    if (state !== 'fehlt' || (!key && t.einzeln) || !(t.datum || tag)) continue;
    const fach = fachVon(t.fach), base = bareFor(m, t);
    if (t.niveau && fach) S().profile.niveau = { ...S().profile.niveau, [niveauKey(m.pruefung.x, fach)]: t.niveau };
    const e2 = { name: t.name, subject: fach, topics: stoffVon(m, t.fach).topics, amt: t.key };
    if (base) Object.assign(base, e2, { sprints: base.sprints || 1, lead: LEAD_DAYS });
    else S().exams.push({ id: newId(), ...e2, date: t.datum || tag, kind: 'pruefung', sprints: 1, lead: LEAD_DAYS, log: {}, final: '', finalScore: null });
    neu++;
  }
  if (neu && m.pruefung.x.wahl) planNeu(m);
  return { neu, geaendert };
}
// Grund- oder Leistungskurs wählen: Die Themen der eingetragenen Prüfung ziehen mit, wenn sie niemand geändert hat
export function setzeNiveau(m, fach, niveau) {
  const p = S().profile, vorher = stoffVon(m, fach).topics.join();
  p.niveau = { ...p.niveau, [niveauKey(m.pruefung.x, fach)]: niveau };
  const topics = stoffVon(m, fach).topics;
  for (const e of S().exams) { const a = zerlege(e.amt); if (a && a.id === m.pruefung.id && a.fach === fach && e.topics.join() === vorher) e.topics = topics; }
  planNeu(m);
}
function planNeu(m) { if (S().plan && S().plan.modul === m.id) S().plan = makePlan(m, S().plan); }

// ---------- Beiseitelegen ----------
// Wer Klasse, Schulform, Bundesland oder Ziel wechselt, schreibt eine andere Prüfung. Die Termine der alten werden dann nicht gelöscht,
// sondern liegen in state.ablage und kommen zurück, sobald sie wieder passt. Selbst eingetragene Prüfungen bleiben immer.
const kommt = (e, today) => !e.date || keyToNum(e.date) >= today;
const landVon = e => (modulOf(zerlege(e.amt).id) || { pruefung: { land: '' } }).pruefung.land;
// „Termine zur ZP10“. Gehören Termine zu einem anderen Bundesland als dem eigenen, steht es dabei: „Termine zum Abitur in Bayern“
function terminWort(l, fremd) {
  const bis = [...new Set(l.map(e => (modulOf(zerlege(e.amt).id) || { pruefung: { x: {} } }).pruefung.x.bis))], land = [...new Set(l.map(landVon))];
  return (bis.length === 1 && bis[0] ? 'Termine ' + bis[0] : 'Prüfungstermine') + (fremd && land.length === 1 && land[0] ? ' ' + inLand(land[0]) : '');
}
// Ergebnis: { weg, da } mit den Worten für die Meldung („Termine zur ZP10“) oder leer
export function ordneTermine(today = dayNum()) {
  const s = S(), liste = pruefungen(s.profile), ziel = zielPruefung(s.profile);
  if (inSchule(s.profile) && s.profile.land && !landDaten(s.profile.land)) return { weg: '', da: '' }; // Angaben nicht geladen (kein Netz): nichts anfassen
  const passt = e => { const a = zerlege(e.amt), l = a && liste.find(l => l.x.id === a.id); return !!l && (!ziel || ziel === l || ziel.x.id === l.x.id) && (!e.date || e.date.startsWith(l.jahr + '-')); };
  const weg = s.exams.filter(e => zerlege(e.amt) && kommt(e, today) && !passt(e)), da = s.ablage.filter(e => kommt(e, today) && passt(e) && !s.exams.some(x => x.id === e.id));
  s.exams = [...s.exams.filter(e => !weg.includes(e)), ...da];
  s.ablage = [...s.ablage.filter(e => !da.includes(e) && !weg.some(x => x.id === e.id) && kommt(e, today)), ...weg];
  const fremd = [...weg, ...da].some(e => landVon(e) !== s.profile.land);
  return { weg: weg.length ? terminWort(weg, fremd) : '', da: da.length ? terminWort(da, fremd) : '' };
}
// Alte Einträge an einem amtlichen Termin bekommen ihr „amt“ (einmal beim Start)
export function erkenneTermine() {
  let n = 0;
  for (const m of content.modules.filter(m => m.pruefung && m.pruefung.x.alteNamen)) for (const jahr of Object.keys(m.pruefung.x.jahre)) {
    const liste = fuerJahr(m, { jahr, klasse: 0 }).termine.liste;
    for (const e of [...S().exams, ...S().ablage]) {
      const t = heisst(e, m.pruefung.x, true) && liste.find(t => e.subject && t.fach === e.subject && [t.datum, t.nach].includes(e.date));
      if (t) { e.amt = t.key; n++; }
    }
  }
  return n > 0;
}
// Gibt es einen Beleg, dass jemand diese Prüfung wirklich schreibt? (nur für die Übernahme aus Fassungen bis v30)
export const frueherBelegt = () => content.modules.some(m => m.pruefung && m.pruefung.x.alteNamen && ((S().plan && S().plan.modul === m.id) || S().exams.some(e => heisst({ name: e.name }, m.pruefung.x, true))));

// ---------- Fahrplan ----------
export function currentPlan(today = dayNum()) {
  const m = planModul(today), p = S().plan;
  return m && p && p.modul === m.id && p.jahr === m.jahr ? { m, p } : null;
}
const isWriting = id => !content.byTopic[id];
// Zählt diese Aufgabe im Fahrplan? Ihre letzte Antwort war richtig und kam seit dem Start.
export const zaehlt = (r, since) => !!r && r.r === 1 && r.last != null && r.last >= since;
// Fortschritt eines Eintrags: richtige Aufgaben seit dem Start, egal ob im Fahrplan oder in der Tagesrunde geübt. ohne: Aufgaben, die in der
// Prüfung nicht drankommen. Bleiben ohne sie weniger als zehn übrig, reichen diese. Sonst wäre das Thema nie zu schaffen.
export function itemState(id, since, ohne = new Set()) {
  if (isWriting(id)) { const d = !!((S().writing || {})[id] || {}).done; return { n: d ? 1 : 0, goal: 1, done: d }; }
  const list = content.taskList[id] || [], goal = Math.min(GOAL, list.filter(t => !ohne.has(t.id)).length);
  let n = 0;
  for (const t of list) if (zaehlt(S().tasks[t.id], since)) n++;
  return { n: Math.min(n, goal), goal, done: n >= goal };
}
// Welche Aufgaben in einem Fach nicht drankommen, je Aufruf nur einmal nachgesehen
const ohneIn = m => { const merk = {}; return f => merk[f] || (merk[f] = stoffVon(m, f).ohne); };
// Termine, für die es einen Plan gibt. Wo man die Fächer wählt (Abitur), eins von mehreren schreibt oder die Termine hier noch fehlen, zählen
// nur eingetragene.
export const zurWahl = (m, t) => !!(m.pruefung.x.wahl || t.einzeln);
const meineTermine = m => m.termine.liste.filter(t => !(zurWahl(m, t) || t.offen) || examFor(m, t));
// Prüfungen mit Tag und Montag ihrer Woche, die noch kommen. stoff: Lumen hat Themen dazu. offen: Es steht nur der Zeitraum fest, dann
// zählt sein erster Tag.
export function planExams(m, today = dayNum()) {
  return meineTermine(m).map(t => { const n = keyToNum(examDate(m, t)); return { t, day: n, week: mondayOf(n), stoff: stoffVon(m, t.fach).topics.length > 0, offen: !t.datum && !examFor(m, t) }; }).filter(x => x.day >= today).sort((a, b) => a.day - b.day);
}
export function allItems(m) {
  return meineTermine(m).flatMap(t => { const { topics, writing } = stoffVon(m, t.fach); return [...topics, ...writing].map(id => ({ f: t.fach, t: id })); });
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
    const { topics, writing, ohne } = stoffVon(m, t.fach);
    const open = id => !itemState(id, from, ohne).done;
    const rank = id => (topicStats(id, today).fresh ? 0.3 : Math.round(topicStats(id, today).brightness * 5) / 5) - (topicRelevant(id) > 1 ? 1 : 0);
    const list = topics.filter(open).map((id, i) => [id, rank(id), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
    const ws = writing.filter(open), n = list.length;
    ws.forEach((id, i) => list.splice(Math.round((i + 1) * n / (ws.length + 1)) + i, 0, id));
    const weeks = Math.max(1, (week - w0) / 7 - REPEAT_WEEKS);
    list.forEach((id, i) => items.push({ w: w0 + 7 * Math.floor(i * weeks / list.length), f: t.fach, t: id }));
  }
  return { modul: m.id, jahr: m.jahr, since: from, start: Number.isFinite(start) ? start : mondayOf(today), items, log };
}

// Alles für die Anzeige: Wochen von jetzt bis zur letzten Prüfung, dazu was aus früheren Wochen offen ist
export function planView({ m, p }, today = dayNum()) {
  const exams = planExams(m, today), left = new Set(exams.map(x => x.t.fach)), ohne = ohneIn(m);
  const now = Math.max(mondayOf(today), p.start), last = Math.max(now, exams.length ? exams[exams.length - 1].week : now); // immer mindestens eine Woche
  const topicsOf = w => p.items.filter(x => x.w === w && left.has(x.f)).map(x => ({ kind: isWriting(x.t) ? 'schreiben' : 'thema', f: x.f, id: x.t, ...itemState(x.t, p.since, ohne(x.f)) }));
  const repeats = w => exams.filter(x => x.stoff && w >= p.start && x.week > w && x.week - w <= 7 * REPEAT_WEEKS)
    .flatMap(x => ['wdh', 'probe'].map(kind => { const key = `${kind}-${x.t.fach}-${w}`, done = !!(p.log || {})[key]; return { kind, f: x.t.fach, key, n: done ? 1 : 0, goal: 1, done }; }));
  const weeks = [];
  for (let w = now; w <= last; w += 7) weeks.push({ w, items: [...topicsOf(w), ...repeats(w)], exams: exams.filter(x => x.week === w) });
  const open = [];
  for (let w = p.start; w < now; w += 7) open.push(...topicsOf(w).filter(x => !x.done));
  // Prüfungen, die schon waren, zählen nicht mehr mit
  const all = allItems(m).filter(x => left.has(x.f));
  return { now, weeks, open, no: (now - p.start) / 7 + 1, count: (last - p.start) / 7 + 1, done: all.filter(x => itemState(x.t, p.since, ohne(x.f)).done).length, total: all.length };
}

// ---------- Fahrplan in der Tagesrunde ----------
// Alle Themen, die bis zu dieser Woche dran waren: die älteste Woche zuerst, in einer Woche reihum aus den Fächern. Fächer, deren Prüfung
// schon war, zählen nicht mehr mit.
function bisJetzt({ m, p }, today) {
  const now = mondayOf(today), left = new Set(planExams(m, today).map(x => x.t.fach)), n = {};
  return p.items.filter(x => x.w <= now && !isWriting(x.t) && left.has(x.f)).map(x => ({ ...x, i: (n[x.f + x.w] = (n[x.f + x.w] || 0) + 1) })).sort((a, b) => a.w - b.w || a.i - b.i);
}
export function planThemen(today = dayNum()) { const c = currentPlan(today); return c ? bisJetzt(c, today).map(x => x.t) : []; }
// Was davon noch offen ist: Das arbeitet die Tagesrunde ab
export function planTopicsNow(today = dayNum()) {
  const c = currentPlan(today), ohne = c && ohneIn(c.m);
  return new Set(c ? bisJetzt(c, today).filter(x => !itemState(x.t, c.p.since, ohne(x.f)).done).map(x => x.t) : []);
}
// Was die Tagesrunde dafür wissen muss: { seit: Tag des Starts, ohne: Aufgaben, die in der Prüfung nicht drankommen }. Ohne Fahrplan null.
export function planRunde(today = dayNum()) {
  const c = currentPlan(today);
  return c ? { seit: c.p.since, ohne: new Set([...new Set(c.p.items.map(x => x.f))].flatMap(f => [...stoffVon(c.m, f).ohne])) } : null;
}
// Für den Start: { done, total, themen, texte, schreiben }. themen und texte: Was aus früheren Wochen fehlt. Ein Thema, das schon geschafft war
// und nur wegen einer falschen Wiederholung wieder offen ist, zählt dort nicht mit. schreiben: Nummer der Schreibaufgabe dieser Woche oder ''
export function planStand(today = dayNum()) {
  const c = currentPlan(today);
  if (!c) return null;
  const v = planView(c, today), week = v.weeks[0], offen = k => v.open.filter(x => x.kind === k);
  const war = x => content.taskList[x.id].filter(t => { const r = S().tasks[t.id]; return r && r.c > 0 && r.last >= c.p.since; }).length >= x.goal;
  const text = week.w <= today && week.items.find(x => x.kind === 'schreiben' && !x.done);
  return { done: v.done, total: v.total, themen: offen('thema').filter(x => !war(x)).length, texte: offen('schreiben').length, schreiben: text ? text.id : '' };
}
export const weekText = w => {
  const d = n => new Date(dayKey(n) + 'T12:00:00'), a = d(w), b = d(w + 6), mon = x => x.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  return `${a.getMonth() === b.getMonth() ? a.getDate() + '.' : mon(a)} bis ${mon(b)}`;
};
