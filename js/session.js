// Ablauf einer Übungsrunde (Tagesrunde oder freies Üben).
import { content, regelFuer } from './content.js';
import { renderers, fmtNumber, numberSolution, numberOk } from './tasks.js';
import { recordAnswer, refreshUnlocks, isPaperTask, rateLast, GRADE, wantsFree, freeVersion, typoFix, isHard, setWhy } from './learn.js';
import { h, toast, syncInert, moveFocus, merkListe } from './ui.js';
import { store, dayNum } from './store.js';
import { textCard, audioCard, transcript } from './media.js';
import { overlay } from './nav.js';
import { kidMode, ohneHoeren, onTheGo } from './learn.js';
import { hoerblock } from './hoerblock.js';
import { geladen, hatAufnahme, hole, HOER_ARTEN } from './hoeren.js';
import { estimate, merkeZeit, hoechstens, LESEN_MAX } from './tempo.js';
import { readAloudButton, stopSpeaking } from './kids.js';
import { bildschirmAn, bildschirmAus, SPERRE_AUS } from './wach.js';
import { merkeMeldung, schickKnopf } from './meldung.js';

// ---------- Aktive Lernzeit ----------
// Die Uhr läuft nur, solange die App sichtbar ist. Pro Aufgabe zählen höchstens 3 Minuten, beim Schreiben und Lesen mehr (hoechstens in tempo.js).
const clock = { ms: 0, since: null };
function clockStart() { clock.ms = 0; clock.since = document.hidden ? null : performance.now(); }
const clockSecs = () => Math.round((clock.ms + (clock.since != null ? performance.now() - clock.since : 0)) / 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (clock.since != null) clock.ms += performance.now() - clock.since; clock.since = null; }
  else if (clock.since == null) clock.since = performance.now();
});

// ---------- Für den Schreibtisch ----------
// Papier-Aufgaben, die man unterwegs auf später legt. Sie zählen nicht als falsch.
export function deskList() { return store.state.desk || (store.state.desk = []); }
function addDesk(id) { const d = deskList(); if (!d.includes(id)) d.push(id); store.save(); }
function removeDesk(id) { const d = deskList(); const i = d.indexOf(id); if (i >= 0) { d.splice(i, 1); store.save(); } }

// Lösungsweg: eigene Schritte (Feld „loesungsweg“) oder die Erklärung in Schritte zerlegt.
// Rechenketten „c² = 9 + 16 = 25“ werden Zeile für Zeile gezeigt.
const ABBR = /\b(z\. B|d\. h|u\. a|ca|bzw|vgl|Nr|S|ggf|etc|evtl|usw|Abb)\./g;
export function solutionSteps(task) {
  if (Array.isArray(task.steps) && task.steps.length) return task.steps;
  const text = String(task.explain || '').replace(ABBR, m => m.replace(/\./g, '\u0000'));
  // Satzende: nach einer Zahl nur trennen, wenn klein weitergeht (sonst wäre „die 2. Ableitung“ betroffen)
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(/([.!?])\s+|\s*;\s+/g)) {
    const before = text[m.index - 1] || '', after = text[m.index + m[0].length] || '';
    const ok = m[0].includes(';') || !/\d/.test(before) || /[a-zäöüß′]/.test(after);
    if (ok) { parts.push(text.slice(last, m.index + (m[1] ? 1 : 0))); last = m.index + m[0].length; }
  }
  parts.push(text.slice(last));
  for (let i = 0; i < parts.length; i++) parts[i] = parts[i].replace(/\u0000/g, '.').trim();
  const out = [];
  for (const p of parts.filter(Boolean)) {
    const eq = p.split(/\s=\s/);
    if (eq.length >= 3 && !/,\s/.test(p)) { out.push(`${eq[0]} = ${eq[1]}`); for (const e of eq.slice(2)) out.push(`= ${e}`); } else out.push(p);
  }
  return out;
}

// ---------- Tipp statt Lösung ----------
// Hinweis für schwere Aufgaben, ohne die Lösung zu verraten.
function hintFor(task) {
  const steps = solutionSteps(task);
  const sol = String(solutionOf(task) || '').replace(' (gerundet)', '').toLowerCase();
  // gerundete Lösung: auch „1/6“ oder „0,17“ im ersten Schritt würde sie verraten
  const rounded = task.type === 'number' && numberSolution(task).endsWith('(gerundet)');
  const tells = x => rounded && (x.match(/\d+(?:[.,/]\d+)?/g) || []).some(n => numberOk(n, task));
  const safe = x => x && x.length <= 220 && (!sol || sol.length < 2 || !x.toLowerCase().includes(sol)) && !tells(x);
  if (steps.length >= 2 && safe(steps[0])) return { text: 'Erster Schritt: ' + steps[0] };
  if ((task.type === 'mc' || task.type === 'gap') && Array.isArray(task.options) && task.options.length >= 3) return { text: 'Zwei falsche Antworten sind jetzt ausgeblendet.', cut: true };
  if (task.type === 'gap' && Array.isArray(task.accept) && task.accept[0]) {
    const a = String(task.accept[0]);
    return { text: `Die Antwort beginnt mit „${a[0]}“ und hat ${a.length} Zeichen.` };
  }
  if (task.type === 'number' && Number.isFinite(task.answer) && task.answer !== 0) {
    const x = task.answer, m = Math.pow(10, Math.floor(Math.log10(Math.abs(x))));
    const lo = Math.floor(x / m) * m, hi = lo + m;
    return { text: `Das Ergebnis liegt zwischen ${fmtNumber(lo)} und ${fmtNumber(hi)}.` };
  }
  if (task.type === 'match' && task.pairs && task.pairs.length >= 3) return { text: `Ein Paar: ${task.pairs[0][0]} → ${task.pairs[0][1]}` };
  if (task.type === 'order' && task.items && task.items.length >= 3) return { text: `Ganz vorne steht: ${task.items[0]}` };
  return null;
}
// Lösung einer Aufgabe als Text (für „Lösung zeigen“ und die Auswertung im Prüfungsmodus)
export function solutionOf(task) {
  if (!task) return '';
  if ((task.type === 'mc' || task.type === 'gap') && Array.isArray(task.options)) return task.options[task.answer];
  if (task.type === 'gap' && Array.isArray(task.accept)) return task.accept[0];
  if (task.type === 'number') return numberSolution(task);
  if (task.type === 'match' && task.pairs) return task.pairs.map(p => p[0] + ' → ' + p[1]).join('\n');
  if (task.type === 'order' && task.items) return task.items.map((t, k) => (k + 1) + '. ' + t).join('\n');
  if (task.type === 'tf' && task.reasons) return (task.answer ? 'Richtig' : 'Falsch') + ', weil: ' + task.reasons[task.reason];
  if (task.type === 'error') return 'Richtig: ' + task.fix;
  if (task.type === 'short' && task.sample) return task.sample;
  return '';
}

// ---------- Fehler melden ----------
const REPORT_KINDS = ['Antwort ist falsch', 'Frage ist unklar', 'Tippfehler', 'Anderes'];
function reportPanel(task, onClose) {
  const box = h('div', 'report-box card stack-s');
  box.append(h('h3', null, 'Fehler in dieser Aufgabe melden'), h('p', 'muted small', 'Die Meldung bleibt auf diesem Gerät, bis du sie schickst.'));
  let kind = '';
  const ch = h('div', 'choices');
  for (const k of REPORT_KINDS) { const b = h('button', 'choice small-choice', k); b.onclick = () => { kind = k; ch.querySelectorAll('.choice').forEach(x => x.classList.toggle('sel', x === b)); send.disabled = false; }; ch.append(b); }
  const note = h('textarea', 'answer-input report-note'); note.maxLength = 300; note.rows = 2; note.placeholder = 'Was stimmt nicht? (optional)';
  const row = h('div', 'row');
  const send = h('button', 'btn grow', 'Melden'); send.disabled = true;
  const no = h('button', 'btn', 'Abbrechen');
  send.onclick = () => {
    const topic = content.byTopic[task.topic];
    const r = merkeMeldung({ id: task.id, topic: topic ? topic.name : '', q: String(task.q || task.prompt || '').slice(0, 200), kind, note: note.value.trim().slice(0, 300) });
    // Danach: mit einem Tipp verschicken oder einfach weitermachen
    const zu = h('button', 'btn', 'Schließen'); zu.onclick = onClose;
    const los = schickKnopf('Meldung schicken', 'btn', () => [r], () => { toast('Geschickt. Danke!'); onClose(); });
    box.replaceChildren(h('h3', null, 'Danke, ist gemerkt'), h('p', 'muted small', 'Schick die Meldung an die Person, von der du Lumen hast. Nur so kann der Fehler behoben werden.'), los, zu);
    moveFocus(box);
  };
  no.onclick = onClose;
  row.append(send, no);
  box.append(ch, note, row);
  return box;
}

// ---------- Uhr in Prüfungen ----------
// Das Ende ist ein fester Zeitpunkt, die Restzeit wird immer neu daraus gerechnet. Deshalb läuft die Zeit weiter, auch wenn die App im
// Hintergrund oder das iPhone gesperrt ist. setInterval dient nur der Anzeige.
export const restSek = bis => Math.max(0, Math.ceil((bis - Date.now()) / 1000));
export const NUR_PAUSE = 'Die Uhr läuft weiter. Tippe auf „Pause“, um sie anzuhalten.';
// Bildschirm anlassen, solange die Uhr läuft. Kann das Gerät es nicht, steht einmal je Prüfung (wer) ein Satz dazu über dem Knopf.
// Ergebnis: Funktion, die den Bildschirm wieder freigibt
const gesagt = new Set();
export function wachBleiben(foot, wer) {
  let hinweis = null;
  const sagen = () => {
    if (gesagt.has(wer) || !foot.isConnected) return;
    gesagt.add(wer);
    hinweis = h('div', 'gp-meldung'); hinweis.setAttribute('role', 'status');
    const x = h('button', 's-close', '×'); x.setAttribute('aria-label', 'Hinweis schließen'); x.onclick = () => hinweis.remove();
    hinweis.append(h('p', null, 'Der Bildschirm kann ausgehen. ' + SPERRE_AUS), x);
    foot.before(hinweis);
  };
  let an = true;
  bildschirmAn('uhr', () => { if (an) sagen(); }).then(r => { if (an && !r.ok) sagen(); });
  return () => { if (!an) return; an = false; if (hinweis) hinweis.remove(); bildschirmAus('uhr'); };
}

export const fmtTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const NO_RATE = ['digits', 'pattern', 'sequence', 'pairs', 'chain', 'memo'];

// Zeit für den Prüfungsmodus: je nach Stufe und Art der Aufgabe
export function examSecs(items) {
  const texts = new Set(); // jeder Lesetext braucht einmal Lesezeit, jede Höraufgabe Zeit zum Anhören
  return items.reduce((a, it) => { const t = content.tasks[it.id]; if (!t) return a; if (t.listen) a += 40; if (t.text && !texts.has(t.text)) { texts.add(t.text); a += 150; } return a + ({ 1: 45, 2: 75, 3: 120 }[t.lv] || 60) + (isPaperTask(t) ? 60 : 0); }, 0);
}

// ---------- Pause ----------
// Pausierte Übungen (außer der Tagesrunde, die sich selbst merkt) liegen als Liste in state.paused, neueste zuerst.
const MAX_PAUSED = 8;
export function pausedSessions() { return store.state.paused || []; }
export function dropPaused(pz) { store.state.paused = pausedSessions().filter(x => x.id !== pz.id); store.save(); }
export function resumePaused(pz, onEnd) {
  runSession({ items: pz.items, startIdx: pz.idx, pause: { label: pz.label }, resumed: pz, onEnd });
}

// Alle Aufgaben einer Prüfung mit Haken oder Kreuz, bei Fehlern mit Lösung
export function evalList(ids, log) {
  const list = h('div', 'list eval-list');
  ids.forEach((id, k) => {
    const t = content.tasks[id]; if (!t) return;
    const l = log.find(x => x.id === id);
    const row = h('div', 'eval-item ' + (!l ? 'skip' : l.ok ? 'ok' : 'bad'));
    row.append(h('span', 'eval-mark', !l ? '–' : l.ok ? '✓' : '✗'));
    const txt = h('div', 'row-text');
    txt.append(h('span', 'small', `${k + 1}. ${String(t.q || t.prompt || '').replace(/_{3,}/g, '…').slice(0, 160)}`));
    if (!l || !l.ok) {
      const sol = (l && l.solution) || solutionOf(t);
      if (sol) { txt.append(h('span', 'small sol', 'Lösung: ' + sol)); }
      const explain = (l && l.explain) || t.explain;
      if (explain) txt.append(h('span', 'muted small', explain));
    }
    row.append(txt); list.append(row);
  });
  return list;
}

// regeln: false für Tests und Sprints. Dort würde die Merkregel verraten, was gefragt ist. In Prüfungen (exam), im Duell und im Einstufungstest
// (rate: false) gibt es sie nie.
// gang: „Alle durchgehen“ (durchgang.js) bestimmt selbst, welche Aufgabe als Nächstes kommt, dann ist items leer.
export function runSession({ items, gang = null, round = null, riddle = null, onEnd, desk = false, rate = true, regeln = true, exam = null, pause = null, startIdx = 0, resumed = null }) {
  const root = document.getElementById('session');
  root.hidden = false;
  const focusBack = moveFocus(root);
  syncInert();
  root.innerHTML = '';
  root.className = 'session' + (exam ? ' exam' : '');
  document.body.style.overflow = 'hidden';
  if (kidMode()) pause = null; // im Kindermodus gibt es keinen Profil-Tab zum Fortsetzen
  const pausable = !!((round || pause || gang) && !exam) || !!(exam && exam.teil);
  const top = h('div', 's-top');
  const close = h('button', 's-close' + (pausable ? ' s-pause' : ''), pausable ? 'Pause' : '×');
  close.setAttribute('aria-label', pausable ? 'Pause: später genau hier weitermachen' : 'Schließen');
  const bar = h('div', 'bar'); const fill = h('i'); bar.append(fill);
  const count = h('span', 's-count');
  top.append(close, bar, count);
  const timer = exam ? h('span', 's-timer') : null;
  if (timer) top.append(timer);
  const body = h('div', 's-body');
  const foot = h('div', 's-foot');
  const btn = h('button', 'btn primary wide s-main', 'Prüfen');
  foot.append(btn);
  root.append(top, body, foot);

  let idx = round ? round.idx : startIdx;
  const results = round ? round.results : [];
  // Tagesrätsel gibt es nicht mehr im Bestand: überspringen und als erledigt behandeln
  const riddleGone = !!riddle && !content.tasks[riddle.id];
  if (riddleGone && !riddle.done) { riddle.done = true; riddle.ok = null; if (round) store.save(); }
  let total = items.length + (riddle && !riddleGone ? 1 : 0);
  // Generalprobe (exam.teil): Uhr und Antworten werden gemerkt, man kann unterbrechen, Aufgaben auf später legen und früher abgeben.
  // Die Auswertung zeigt dann probe.js. exam.teil.save(idx, left, items, bis) speichert den Stand. bis: Zeitpunkt, an dem die Zeit um ist, 0 = Pause.
  const teil = exam && exam.teil;
  const mitRegel = regeln && rate && !exam;
  const examLog = (exam && exam.log) || []; // Prüfungsmodus: Antworten für die Auswertung
  let evaluated = false; // Auswertung steht schon da (Zeit abgelaufen oder letzte Aufgabe beantwortet)
  let left = exam ? Math.max(teil ? 1 : 60, exam.secs || examSecs(items)) : 0;
  let tick = null, bis = 0, schlafen = () => {};
  const keep = () => { if (teil && !evaluated) teil.save(idx, left, items, bis); };
  // Im Hintergrund wird nur gespeichert. Ist die Zeit dort abgelaufen, kommt die Auswertung beim Zurückkommen.
  const takt = () => {
    if (document.hidden || !tick || restSek(bis) >= left) return;
    left = restSek(bis); timer.textContent = fmtTime(left);
    timer.classList.toggle('low', left <= (teil ? 300 : 60));
    if (teil && left % 15 === 0) keep();
    if (left <= 0) evaluate(true);
  };
  const sicht = () => { if (document.hidden) keep(); else takt(); };
  if (exam) {
    timer.textContent = fmtTime(left);
    bis = Date.now() + left * 1000;
    keep();
    document.addEventListener('visibilitychange', sicht);
    tick = setInterval(takt, 250);
    schlafen = wachBleiben(foot, teil ? teil.id : {});
  }

  let cleanup = null;
  let aborted = true; // Zurück-Geste oder × gilt als Abbruch (Fortschritt bleibt gespeichert)
  // Prüfung: vor dem Abbrechen nachfragen, solange Antworten verloren gehen würden
  const mayLeave = () => !exam || evaluated || !examLog.length || confirm('Prüfung abbrechen? Deine Antworten werden dann nicht ausgewertet.');
  const ov = overlay(() => {
    if (cleanup) cleanup();
    if (tick) { clearInterval(tick); tick = null; }
    document.removeEventListener('visibilitychange', sicht); schlafen(); bildschirmAus('papier');
    if (teil) { if (aborted) { left = Math.max(1, Math.min(left, restSek(bis))); bis = 0; keep(); toast('Unterbrochen. Die Uhr steht, du kannst später weitermachen.'); } }
    root.hidden = true; root.replaceChildren(); root.className = 'session';
    zeitMerken();
    document.body.style.overflow = '';
    syncInert(); focusBack();
    // Pause: Übung mit offenen Aufgaben merken, um genau dort weiterzumachen
    if (pause) {
      const others = pausedSessions().filter(x => !resumed || x.id !== resumed.id);
      if (aborted && idx > 0 && idx < items.length) {
        store.state.paused = [{ id: resumed ? resumed.id : 'z' + Math.random().toString(36).slice(2, 10), label: pause.label, items: items.map(i => ({ id: i.id, kind: i.kind || '' })), idx, day: dayNum() }, ...others].slice(0, MAX_PAUSED);
        store.save(); toast('Pausiert. Unter Profil geht es genau hier weiter.');
      } else if (resumed) { store.state.paused = others; store.save(); }
    }
    if (round && aborted && idx < items.length) toast(`Pausiert. Mit „${kidMode() ? 'Los geht’s' : 'Weiter lernen'}“ machst du bei derselben Aufgabe weiter.`);
    onEnd && onEnd({ results, aborted, exam: examLog, left: Math.max(0, left) });
  }, { confirm: () => { if (!teil || evaluated) return mayLeave(); toast(NUR_PAUSE); return false; } }); // Übungsprobe: Nur der Pause-Knopf hält die Uhr an
  const finish = (wasAborted) => { aborted = wasAborted; ov.close(); };
  close.onclick = () => { if (teil || mayLeave()) finish(true); };

  function progress() {
    if (gang) { fill.style.width = gang.anteil() * 100 + '%'; count.textContent = gang.text(); return; }
    const n = Math.min(idx, total);
    fill.style.width = (n / total * 100) + '%';
    count.textContent = `${Math.min(idx + 1, total)} / ${total}`;
  }

  // Nach der Antwort läuft die Uhr weiter, bis die nächste Aufgabe kommt: Das Lesen der Erklärung gehört zur Lernzeit
  let gelesen = null;
  function zeitMerken() {
    if (!gelesen) return;
    const { task, erste, secs, res, block } = gelesen, lesen = Math.max(0, clockSecs() - secs);
    gelesen = null;
    // Hörblock: Die Zeit verteilt sich auf seine Fragen, so wie sie geschätzt war
    if (block) { for (const b of block) { merkeZeit(b.task, b.erste, secs * b.teil, lesen * b.teil); b.res.nach = Math.round(Math.min(LESEN_MAX, lesen * b.teil)); } store.save(); return; }
    if (!task.listen) merkeZeit(task, erste, secs, lesen); // einzelne Hörfragen kommen nicht in der Tagesrunde vor
    if (res) res.nach = Math.min(LESEN_MAX, lesen); else riddle.secs = Math.min(hoechstens(task, erste), secs) + Math.min(LESEN_MAX, lesen);
    if (round) round.results = results;
    store.save();
  }

  function next() {
    zeitMerken();
    progress();
    if (gang) return gang.dran() ? show(content.tasks[gang.dran()], false) : gangPause();
    const hoer = hoerFolge();
    if (hoer.length > 1) return hoerStart(hoer);
    if (idx < items.length) return show(content.tasks[items[idx].id], false);
    if (riddle && !riddle.done) return riddleIntro();
    if (exam) return evaluate(false);
    finish(false);
  }

  // „Alle durchgehen“: eine Portion ist geschafft, oder alles sitzt
  function gangPause() {
    if (cleanup) { cleanup(); cleanup = null; }
    bildschirmAus('papier');
    clearRate();
    const fertig = gang.fertig(), box = h('div', 'stack riddle-intro fade-in');
    if (fertig) { const m = h('div', 'done-mark'); m.append(h('span')); box.append(m); }
    box.append(h('h2', null, fertig ? 'Geschafft' : `${gang.portion()} geschafft`), h('p', null, gang.text() + '.'), h('p', 'muted', fertig ? gang.lob : 'Mach gleich weiter oder später genau hier.'));
    body.replaceChildren(box); body.scrollTop = 0;
    if (fertig) close.hidden = true;
    btn.textContent = fertig ? 'Fertig' : 'Nächste Portion'; btn.disabled = false; btn.style.visibility = 'visible';
    btn.onclick = fertig ? () => finish(false) : () => { gang.weiter(); next(); };
    setTimeout(() => btn.focus({ preventScroll: true }), 30);
  }

  // Prüfungsmodus: Auswertung am Ende (oder wenn die Zeit abgelaufen ist)
  function evaluate(timeUp) {
    if (evaluated) return;
    evaluated = true;
    if (tick) { clearInterval(tick); tick = null; }
    left = Math.min(left, restSek(bis));
    schlafen(); bildschirmAus('papier');
    if (teil) { if (timeUp) toast('Die Zeit für diesen Teil ist um.'); finish(false); return; }
    if (timer) timer.hidden = true;
    if (cleanup) { cleanup(); cleanup = null; }
    clearRate();
    body.innerHTML = ''; body.scrollTop = 0;
    const box = h('div', 'stack fade-in exam-eval');
    const right = examLog.filter(x => x.ok).length;
    const n = items.length;
    const pct = n ? Math.round(right / n * 100) : 0;
    box.append(h('p', 'eyebrow', exam.title || 'Prüfungsmodus'), h('h2', null, 'Auswertung'));
    const kv = h('div', 'kv');
    for (const [v, l] of [[`${right} / ${n}`, 'richtig'], [pct + ' %', 'Ergebnis'], [fmtTime(Math.max(0, (exam.secs || examSecs(items)) - Math.max(0, left))), 'gebraucht']]) { const d = h('div'); d.append(h('b', null, v), h('span', null, l)); kv.append(d); }
    box.append(kv);
    if (timeUp) box.append(h('p', 'muted small', 'Die Zeit ist abgelaufen. Offene Aufgaben zählen als nicht gelöst.'));
    box.append(h('p', 'muted small', pct >= 85 ? 'Sehr stark. So kann die Prüfung kommen.' : pct >= 60 ? 'Gut. Die falschen Aufgaben unten kommen in dein Fehlerheft.' : 'Hier ist noch Luft nach oben. Die falschen Aufgaben kommen in dein Fehlerheft und bald wieder dran.'));
    box.append(evalList(items.map(i => i.id), examLog));
    body.append(box);
    btn.textContent = 'Fertig'; btn.disabled = false; btn.style.visibility = 'visible'; btn.style.display = '';
    btn.onclick = () => finish(false);
  }

  // ---------- Hörblock ----------
  // Die nächsten Fragen zum selben Hörtext. Mehrere kommen zusammen auf eine Seite, außer in Prüfungen (dort eine nach der anderen).
  function hoerFolge() {
    const aus = [], id = !exam && !gang && !desk && items[idx] && (content.tasks[items[idx].id] || {}).listen;
    if (!id || !hatAufnahme(id)) return aus;
    for (let k = idx; k < items.length && aus.length < 6; k++) { const t = content.tasks[items[k].id]; if (!t || t.listen !== id || !HOER_ARTEN.includes(t.type)) break; aus.push(t); }
    return aus;
  }
  function leereSeite() {
    if (cleanup) { cleanup(); cleanup = null; }
    bildschirmAus('papier'); clearRate();
    body.replaceChildren(); body.scrollTop = 0;
  }
  function knopf(text, fn) { btn.textContent = text; btn.disabled = !fn; btn.onclick = fn; btn.style.visibility = 'visible'; }
  function neben(text, fn) { foot.querySelectorAll('.neben').forEach(x => x.remove()); if (text) { const b = h('button', 'btn wide neben', text); b.onclick = fn; foot.append(b); } }
  function frageSeite(titel, text) { leereSeite(); const box = h('div', 'stack riddle-intro fade-in'); box.append(h('div', 'riddle-badge', 'Hörtext'), h('h2', null, titel), h('p', 'muted', text)); body.append(box); }
  const stattdessen = nein => { ohneHoeren(round, nein); items = round.items; total = items.length + (riddle && !riddleGone ? 1 : 0); next(); };
  function hoerStart(tasks) {
    const id = tasks[0].listen;
    // Unterwegs vorher fragen, ob Ton gerade geht
    if (round && onTheGo() && !(round.hoer && round.hoer.id === id)) {
      frageSeite('Dafür brauchst du Ton. Kopfhörer dabei?', `Jetzt kommt ein Hörtext auf Englisch mit ${tasks.length} Fragen.`);
      knopf('Ja, los', () => hoerSeite(tasks)); neben('Heute nicht', () => stattdessen(true));
      return;
    }
    hoerSeite(tasks);
  }
  async function hoerSeite(tasks) {
    const id = tasks[0].listen, hier = idx;
    if (!geladen(id)) {
      frageSeite('Die Aufnahme wird geladen …', 'Das dauert nur einen Moment.');
      btn.style.visibility = 'hidden';
      const ok = await hole(id);
      if (!ov.open || idx !== hier) return;
      if (!ok && round) { toast('Die Aufnahme lädt gerade nicht. Heute kommt etwas anderes.'); return stattdessen(false); }
      if (!ok) {
        frageSeite('Die Aufnahme lädt gerade nicht', 'Dafür brauchst du kurz Internet.');
        knopf('Noch einmal versuchen', () => hoerSeite(tasks)); neben('Überspringen', () => { idx += tasks.length; next(); });
        return;
      }
    }
    leereSeite();
    const topic = content.byTopic[tasks[0].topic], wrap = h('div', 'fade-in'), tag = h('div', 'task-tag');
    tag.append(h('span', null, `${content.bySubject[topic.subject].name} · ${topic.name}`));
    wrap.append(tag);
    count.textContent = `${idx + 1}–${idx + tasks.length} / ${total}`;
    const neu = mitRegel && !(store.state.topics[topic.id] || {}).n ? regelBox(topic.id, 'Neu für dich: kurz die Regel ansehen') : null;
    if (neu) { neu.classList.add('neu'); wrap.append(neu); }
    const alt = round && round.hoer, stand = alt && alt.id === id ? alt : { id, n: 0, a: {} };
    if (round) round.hoer = stand;
    const block = hoerblock({
      tasks, stand, knopf, neben, merke: () => { if (round) store.save(); },
      fertig(antworten) {
        const roh = clockSecs(), zeiten = tasks.map((t, k) => estimate(t, !k)), alle = zeiten.reduce((a, b) => a + b, 0);
        const teile = antworten.map(({ task, ok }, k) => {
          const erste = !k, teil = zeiten[k] / alle;
          recordAnswer(task, ok); removeDesk(task.id);
          const res = { id: task.id, ok, secs: Math.round(Math.min(hoechstens(task, erste), roh * teil)), memory: false, span: 0 };
          results.push(res); idx++;
          return { task, erste, teil, res };
        });
        if (rate) gelesen = { block: teile, secs: roh };
        if (round) { delete round.hoer; round.idx = idx; round.results = results; }
        store.save();
        refreshUnlocks();
        if (neu) neu.remove();
        return antworten.map(({ task, ok }, k) => {
          const mehr = [];
          const regel = mitRegel && !ok && !antworten.slice(0, k).some(x => !x.ok) ? regelBox(task.topic, 'Regel ansehen') : null;
          if (regel) mehr.push(regel);
          if (rate && !ok) mehr.push(whyBox(task).el);
          const rep = h('button', 'tool-btn report-btn', '⚑ Fehler melden'), tools = h('div', 'task-tools');
          rep.onclick = () => { if (tools.nextSibling) return; const p = reportPanel(task, () => p.remove()); tools.after(p); p.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
          tools.append(rep); mehr.push(tools);
          return mehr;
        });
      },
      weiter() { knopf(idx >= items.length && (!riddle || riddle.done) ? 'Fertig' : 'Weiter', () => next()); setTimeout(() => btn.focus({ preventScroll: true }), 30); },
    });
    cleanup = block.cleanup;
    wrap.append(block); body.append(wrap);
    clockStart();
  }

  function riddleIntro() {
    bildschirmAus('papier');
    body.innerHTML = '';
    const box = h('div', 'stack riddle-intro fade-in');
    box.append(h('div', 'riddle-badge', 'Tagesrätsel'));
    box.append(h('h2', null, 'Zum Schluss: ein Rätsel für heute.'));
    box.append(h('p', 'muted', 'Lass dir Zeit. Es gibt keine Uhr.'));
    body.append(box);
    btn.textContent = 'Rätsel öffnen'; btn.disabled = false; btn.style.visibility = 'visible';
    btn.onclick = () => show(content.tasks[riddle.id], true);
  }

  // Selbstbewertung nach richtiger Antwort; ersetzt so lange den Weiter-Knopf
  function clearRate() { foot.querySelectorAll('.rate, .typo, .neben').forEach(x => x.remove()); btn.style.display = ''; }
  // schwer: Die Regel war schon vor der Antwort offen. Dann ist „Mit Mühe“ vorgeschlagen, wählen kann man trotzdem alles.
  function askRating(task, schwer) {
    const rate = h('div', 'rate');
    rate.setAttribute('role', 'group'); rate.setAttribute('aria-label', 'Wie gut wusstest du es?');
    for (const [label, grade, cls] of [['Sofort gewusst', GRADE.gewusst, schwer ? 'btn' : 'btn primary'], ['Mit Mühe', GRADE.muehe, schwer ? 'btn primary' : 'btn'], ['Nicht gewusst', GRADE.nicht, 'btn']]) {
      const b = h('button', cls + ' rate-btn', label);
      b.onclick = () => { rateLast(task.id, grade); if (gang && grade === GRADE.nicht) gang.zurueck(task.id); clearRate(); next(); };
      rate.append(b);
    }
    btn.style.display = 'none';
    foot.prepend(rate);
    setTimeout(() => rate.querySelector('.primary').focus({ preventScroll: true }), 30);
  }

  function show(task, isRiddle) {
    if (cleanup) { cleanup(); cleanup = null; }
    clearRate();
    if (!task) { idx++; if (gang) return finish(true); if (round) { round.idx = idx; store.save(); } return next(); }
    body.innerHTML = '';
    body.scrollTop = 0;
    const wrap = h('div', 'fade-in');
    const topic = content.byTopic[task.topic];
    const subj = content.bySubject[topic.subject];
    const tag = h('div', 'task-tag');
    if (isRiddle) tag.append(h('span', 'riddle-badge', 'Tagesrätsel'));
    else {
      tag.append(h('span', null, gang ? [topic.name, gang.portion()].filter(Boolean).join(' · ') : `${subj.name} · ${topic.name}`));
      tag.append(h('span', 'lv', '●'.repeat(task.lv) + '○'.repeat(3 - task.lv)));
    }
    wrap.append(tag);
    // Das Thema kommt zum allerersten Mal dran: Wer mag, liest vorher die Regel
    let regelOffen = false;
    const neu = mitRegel && !isRiddle && !(store.state.topics[task.topic] || {}).n ? regelBox(task.topic, 'Neu für dich: kurz die Regel ansehen', () => { regelOffen = true; }) : null;
    if (neu) { neu.classList.add('neu'); wrap.append(neu); }
    // Lesetext oder Hörtext über der Frage
    if (task.text && content.texts[task.text]) wrap.append(textCard(content.texts[task.text], { open: true }));
    if (task.listen && content.audios[task.listen]) {
      const ac = audioCard(content.audios[task.listen], task.listen);
      cleanup = ac.cleanup;
      wrap.append(ac);
    }
    // Höhere Album-Stufen: bewusst als freie Antwort (eintippen statt auswählen). Im Kindermodus nur, was man dort ohnehin eintippt.
    const free = !exam && !isRiddle && !desk && wantsFree(task) && (!kidMode() || freeVersion(task) === task);
    const shown = free ? freeVersion(task) : task;
    if (free && !kidMode()) wrap.append(h('div', 'free-note', 'Freie Antwort: ohne Auswahl, einfach eintippen. Zählt für „Eingebrannt“.'));
    const area = h('div');
    wrap.append(area);
    body.append(wrap);
    clockStart();
    if (isPaperTask(task)) bildschirmAn('papier'); else bildschirmAus('papier'); // auf Papier rechnen: So lange berührt niemand das Handy
    let answered = false;
    let enterInput = null;
    let hinted = false;
    // Papier-Aufgabe: Stift-Hinweis und „Später am Schreibtisch“ (nicht beim Rätsel)
    let later = null;
    if (!isRiddle && isPaperTask(task)) {
      const note = h('div', 'paper-note');
      note.append(h('span', 'paper-ico', '✎'), h('span', null, 'Stift und Papier bereitlegen'));
      if (!desk && !exam) {
        later = h('button', 'paper-later', 'Später am Schreibtisch');
        later.onclick = () => {
          if (answered) return;
          answered = true;
          addDesk(task.id);
          toast('Liegt jetzt unter „Für den Schreibtisch“. Zählt nicht als falsch.');
          idx++; if (round) { round.idx = idx; store.save(); }
          next();
        };
        note.append(later);
      }
      wrap.insertBefore(note, area);
    }
    // Werkzeuge unter der Aufgabe: Tipp (nur bei schweren Aufgaben, nicht im Prüfungsmodus) und Fehler melden
    const tools = h('div', 'task-tools');
    let tipBtn = null;
    const hint = rate && !exam && !isRiddle && !kidMode() && shown === task && isHard(task) ? hintFor(task) : null; // nicht im Duell und Einstufungstest
    if (hint) {
      tipBtn = h('button', 'tool-btn tip-btn', '💡 Tipp');
      tipBtn.onclick = () => {
        if (answered) return;
        if (!hinted) {
          hinted = true;
          const tb = h('div', 'tip-box'); tb.append(h('b', null, 'Tipp: '), document.createTextNode(hint.text));
          wrap.insertBefore(tb, area);
          if (hint.cut) {
            const sol = String(solutionOf(task));
            const wrong = [...area.querySelectorAll('.opt')].filter(b => b.textContent !== sol && !b.disabled);
            wrong.sort(() => Math.random() - 0.5).slice(0, Math.min(2, wrong.length - 1)).forEach(b => { b.disabled = true; b.classList.add('dim', 'cut'); });
          }
          if (solutionOf(task)) tipBtn.textContent = 'Lösung zeigen'; else tipBtn.remove();
        } else {
          // Lösung zeigen: zählt als „Nicht gewusst“
          [...area.children].forEach(c => { c.style.pointerEvents = 'none'; });
          api.done(false, { solution: solutionOf(task), shown: true });
        }
      };
      tools.append(tipBtn);
    }
    if (!isRiddle && !kidMode()) {
      const rep = h('button', 'tool-btn report-btn', '⚑ Fehler melden');
      rep.onclick = () => {
        if (wrap.querySelector('.report-box')) return;
        const panel = reportPanel(task, () => panel.remove());
        tools.after(panel);
        setTimeout(() => panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 40);
      };
      tools.append(rep);
    }
    if (teil) {
      if (idx < items.length - 1) {
        const later2 = h('button', 'tool-btn', 'Später beantworten');
        later2.onclick = () => { if (answered || evaluated) return; answered = true; items.push(...items.splice(idx, 1)); keep(); next(); };
        tools.prepend(later2);
      }
      const give = h('button', 'tool-btn', 'Teil abgeben');
      give.onclick = () => {
        const n = items.length - idx;
        if (evaluated || !confirm(`Diesen Teil jetzt abgeben? ${n === 1 ? 'Eine Aufgabe ist' : `${n} Aufgaben sind`} noch offen.`)) return;
        answered = true; evaluate(false);
      };
      tools.append(give);
    }
    if (tools.childElementCount) wrap.append(tools);

    btn.textContent = 'Prüfen';
    btn.disabled = true;
    btn.onclick = null;
    btn.style.visibility = 'hidden'; // bei Auswahl-Aufgaben zählt schon das Antippen

    const api = {
      kid: kidMode(),
      // ready(): Ist genug eingegeben, um zu prüfen? Ohne Angabe reicht irgendein Text.
      setCheck(fn, input, ready = () => !!input.value.trim()) {
        if (answered || evaluated) return;
        btn.disabled = !fn;
        btn.style.visibility = 'visible';
        btn.onclick = fn ? () => fn() : null;
        if (input && input !== enterInput) {
          enterInput = input;
          input.addEventListener('input', () => { btn.disabled = !ready(); });
          btn.disabled = !ready();
          input.addEventListener('keydown', e => { if (e.key === 'Enter' && !answered && fn) { e.preventDefault(); fn(); } });
        }
      },
      hide() { if (!evaluated) btn.style.visibility = 'hidden'; },
      done(ok, info = {}) {
        if (answered || evaluated) return;
        answered = true;
        bildschirmAus('papier');
        const roh = clockSecs(), quelle = task.text || task.listen, erste = !quelle || isRiddle || !items.slice(0, idx).some(x => { const t = content.tasks[x.id]; return t && (t.text || t.listen) === quelle; });
        const secs = Math.min(hoechstens(task, erste), roh);
        recordAnswer(task, ok, { free });
        if (info.fast) rateLast(task.id, GRADE.muehe); // nur ein Tippfehler
        removeDesk(task.id);
        if (later) later.remove();
        if (tipBtn) tipBtn.remove();
        const res = { id: task.id, ok, secs, memory: !!info.memory, span: info.span || 0 };
        if (isRiddle) { riddle.done = true; riddle.ok = ok; }
        else { results.push(res); idx++; }
        if ((rate || round) && !exam && !gang) gelesen = { task, erste, secs: roh, res: isRiddle ? null : res };
        if (round) { round.idx = idx; round.results = results; store.save(); }
        if (gang) { gang.antwort(task.id, ok); progress(); }
        const fresh = refreshUnlocks();
        // Prüfungsmodus: keine Rückmeldung, keine Hilfen, gleich weiter; Auswertung am Ende
        if (exam) {
          examLog.push({ id: task.id, ok, solution: info.solution || '', explain: info.explain || '' });
          keep();
          btn.style.visibility = 'hidden';
          setTimeout(() => { if (ov.open && !evaluated) next(); }, 220);
          return;
        }
        feedback(area, task, ok, info, fresh, mitRegel && !ok ? regelBox(task.topic, 'Regel ansehen') : null);
        if (neu && (!ok || !regelOffen)) neu.remove(); // nach einer falschen Antwort steht sie unter der Erklärung
        if (task.listen && content.audios[task.listen]) area.append(transcript(content.audios[task.listen]));
        btn.disabled = false;
        btn.style.visibility = 'visible';
        btn.textContent = !gang && idx >= items.length && (!riddle || riddle.done) ? 'Fertig' : 'Weiter';
        btn.onclick = () => next();
        // Richtig: selbst bewerten (mit Tipp: automatisch „Mit Mühe“). Falsch: zählt als „Nicht gewusst“.
        const rateable = rate && !isRiddle && !info.memory && !kidMode() && !NO_RATE.includes(task.type);
        if (info.fast) {
          if (rateable) area.append(h('p', 'muted small rate-auto', 'Zählt als „Mit Mühe“.'));
          setTimeout(() => btn.focus({ preventScroll: true }), 30);
        } else if (rateable && ok && hinted) {
          rateLast(task.id, GRADE.muehe);
          area.append(h('p', 'muted small rate-auto', 'Mit Tipp gelöst: zählt als „Mit Mühe“.'));
          setTimeout(() => btn.focus({ preventScroll: true }), 30);
        } else if (rateable && ok) {
          if (regelOffen) area.append(h('p', 'muted small rate-auto', 'Du hast vorher die Regel angesehen. „Mit Mühe“ passt dann meist am besten.'));
          askRating(task, regelOffen);
        } else {
          if (rateable && !ok) {
            const note = h('p', 'muted small rate-auto', info.shown ? 'Lösung angesehen: zählt als „Nicht gewusst“ und kommt bald wieder.' : 'Zählt als „Nicht gewusst“ und kommt bald wieder.');
            area.append(note);
            const why = info.shown ? null : whyBox(task);
            if (why) area.append(why.el);
            // Vertippt oder ein Wort, das dasselbe bedeutet: zählt dann als „Mit Mühe“, geprüft wird das nicht. Nicht bei selbst bewerteten Antworten.
            if (!info.shown && !['short', 'write'].includes(shown.type)) {
              const typo = h('button', 'btn typo', 'Meine Antwort war auch richtig');
              typo.onclick = () => {
                if (!typoFix(task.id)) return;
                res.ok = true;
                if (why) why.drop();
                if (round) { round.results = results; store.save(); }
                note.textContent = 'Zählt als „Mit Mühe“. Die Aufgabe kommt trotzdem bald wieder.';
                const fb = area.querySelector('.feedback'); if (fb) { fb.classList.remove('wrong'); fb.classList.add('right'); const h3 = fb.querySelector('h3'); if (h3) h3.textContent = 'Als richtig gezählt'; }
                typo.remove();
              };
              foot.prepend(typo);
            }
          }
          setTimeout(() => btn.focus({ preventScroll: true }), 30);
        }
      },
    };
    const fn = renderers[shown.type];
    if (!fn) { area.append(h('p', 'muted', 'Unbekannter Aufgabentyp: ' + shown.type)); api.done(true, {}); return; }
    fn(shown, area, api);
    if (kidMode() && store.state.profile && store.state.profile.readAloud) {
      area.prepend(readAloudButton(area));
      const before = cleanup; // Vorlesen endet beim Schließen und beim Aufgabenwechsel
      cleanup = () => { if (before) before(); stopSpeaking(); };
    }
  }

  next();
  // Aufnahmen für diese Übung schon holen, damit sie da sind, wenn der Hörtext kommt
  if (!gang) for (const id of new Set(items.slice(idx).map(i => (content.tasks[i.id] || {}).listen))) if (id) hole(id);
}

// „Woran lag’s?“: freiwillig, ein Tipp genügt. Das Muster steht im Fehlerheft und im Wochenrückblick.
function whyBox(task) {
  const calc = task.type === 'number' || ['ma', 'ph', 'ch'].includes(content.byTopic[task.topic].fach || content.byTopic[task.topic].subject);
  const el = h('div', 'why-box');
  el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Woran lag’s? Freiwillig');
  const line = h('div', 'choices');
  let entry = null;
  const bs = [[1, 'Nicht gewusst'], [2, calc ? 'Verrechnet' : 'Flüchtigkeit'], [3, 'Frage falsch gelesen']].map(([w, l]) => {
    const b = h('button', 'choice small-choice', l);
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => {
      entry = setWhy(task.id, w, entry);
      bs.forEach(x => { const on = x === b && !!entry; x.classList.toggle('sel', on); x.setAttribute('aria-pressed', String(on)); });
    };
    return b;
  });
  line.append(...bs);
  el.append(h('p', 'small', 'Woran lag’s?'), line);
  return { el, drop: () => { if (entry) entry = setWhy(task.id, 0, entry); el.remove(); } };
}

// Textknopf, der die Merksätze zum Thema aufklappt. beimOeffnen: einmal, beim ersten Aufklappen. Ergebnis: null, wenn es keine gibt
function regelBox(topicId, label, beimOeffnen = null) {
  const saetze = regelFuer(topicId);
  if (!saetze) return null;
  const el = h('div', 'regel-box'), b = h('button', 'link', label), list = merkListe(saetze);
  const zeige = auf => { list.hidden = !auf; b.textContent = auf ? 'Regel zuklappen' : label; b.setAttribute('aria-expanded', String(auf)); };
  b.onclick = () => {
    zeige(list.hidden);
    if (list.hidden) return;
    if (beimOeffnen) { beimOeffnen(); beimOeffnen = null; }
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  zeige(false);
  el.append(b, list);
  return el;
}

function feedback(area, task, ok, info, fresh, regel = null) {
  const fb = h('div', 'feedback ' + (ok ? 'right' : 'wrong'));
  fb.append(h('h3', null, info.fast ? 'Fast richtig, nur ein Tippfehler' : ok ? 'Richtig' : 'Nicht ganz'));
  if (info.fast) fb.append(h('p', 'sol', `Richtig geschrieben: ${info.solution}`));
  else if (!ok && info.solution) { fb.append(h('p', 'sol', info.solution)); }
  if (info.voll) fb.append(h('p', 'small', `Vollständig: ${info.voll}`));
  if (isPaperTask(task) && task.type !== 'write') {
    // Papier: kompletter Lösungsweg zum Vergleichen mit der eigenen Rechnung
    const steps = solutionSteps(task);
    if (steps.length) {
      fb.append(h('p', 'steps-title', 'Lösungsweg zum Vergleichen'));
      const ol = h('ol', 'steps');
      for (const s of steps) ol.append(h('li', null, s));
      fb.append(ol);
    }
  } else if (info.explain || task.explain) fb.append(h('p', null, info.explain || task.explain)); // info.explain: gewürfelte Listen und Ketten
  if (regel) fb.append(regel);
  for (const id of fresh) {
    fb.append(h('p', 'new-topic', 'Neuer Punkt auf deiner Karte: ' + content.byTopic[id].name));
  }
  area.append(fb);
  setTimeout(() => fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
}
