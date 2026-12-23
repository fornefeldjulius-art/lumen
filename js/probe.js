// Übungsprobe aus vorhandenen Aufgaben (#/generalprobe/de), ersetzt durch die echte Generalprobe (gp-start.js), sobald es sie im Fach gibt.
// Dann bleiben hier nur die alten Ergebnisse. Aufbau: beide Prüfungsteile nacheinander, jeder mit eigener Uhr und seinen Hilfsmitteln.
// Aufbau und Zeiten stehen im Modul (data/modules/zp10-nrw.json, „probe“). Der Stand liegt in state.probe, man kann jederzeit
// unterbrechen. Fertige Proben liegen in state.probes.
import { store, dayNum, dayKey } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, fold, empty, toast } from './ui.js';
import { navigate } from './nav.js';
import { probeItems } from './learn.js';
import { runSession, evalList, fmtTime } from './session.js';
import { openWriting, checklistOf, words } from './write.js';
import { canSpeak } from './media.js';
import { fachName } from './profile.js';
import { currentPlan, mondayOf } from './plan.js';

// Fächer mit echter Generalprobe (setzt app.js beim Start)
let neu = new Set();
export const setNeu = fachs => { neu = new Set(fachs); };
const moduleFor = fach => content.modules.find(m => m.probe && m.probe[fach]) || null;
const running = () => store.state.probe;
const here = fach => '/generalprobe/' + fach;
const go = fach => navigate(here(fach), { replace: true });
const minText = s => (s < 90 ? 'eine Minute' : `${Math.round(s / 60)} Minuten`);
const total = c => c.auswahl + c.teile.reduce((a, t) => a + t.min, 0);
const dateText = n => new Date(dayKey(n) + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const okOf = log => log.filter(x => x.ok).length;
const taskOf = id => content.writing.find(w => w.id === id);

// Zeilen für das Modul und die Seite einer Prüfung. only: nur dieses Fach
export function probeRows(m, only = '') {
  return Object.keys(m.probe || {}).filter(f => !only || f === only).map(f => {
    if (neu.has(f)) return row({ title: 'Generalprobe ' + fachName(f), sub: 'Beide Teile mit Uhr, Korrektur und Übungsnote', onClick: () => navigate('/generalprobe') });
    const p = running(), done = (store.state.probes || []).find(x => x.fach === f), n = done && done.q1.length + done.q2.length;
    return row({
      title: 'Übungsprobe ' + fachName(f), onClick: () => navigate(here(f)),
      sub: p && p.fach === f ? 'läuft, tippe zum Weitermachen' : done ? `zuletzt am ${dateText(done.day)}: ${okOf(done.log1) + okOf(done.log2)} von ${n} richtig` : `${total(m.probe[f])} Minuten, beide Prüfungsteile`,
    });
  });
}
// Hinweis auf der Seite „Prüfungen“, solange eine Generalprobe läuft
export function runningRow() {
  const p = running();
  return p && moduleFor(p.fach) ? group('', [row({ title: `Übungsprobe ${fachName(p.fach)} läuft`, sub: 'Mach genau dort weiter, wo du warst', onClick: () => navigate(here(p.fach)) })]) : null;
}

// ---------- Ablauf ----------
// Am längsten nicht geschriebene Aufgabe einer Gruppe
function pickTask(ids) {
  const st = store.state, last = id => Math.max((st.writing[id] || {}).updated || 0, ...(st.probes || []).filter(x => x.w && x.w.id === id).map(x => x.day * 86400000));
  return ids.filter(taskOf).map(id => [id, last(id) + Math.random()]).sort((a, b) => a[1] - b[1]).map(x => x[0])[0];
}
function begin(m, fach) {
  const c = m.probe[fach], old = running();
  if (old && !confirm(`Deine angefangene Generalprobe in ${fachName(old.fach)} geht dabei verloren. Neu beginnen?`)) return;
  if (old) dropDraft(old);
  const [a, b] = c.teile;
  const p = store.state.probe = {
    id: 'g' + Math.random().toString(36).slice(2, 10), modul: m.id, fach, day: dayNum(), stage: 'q1', q1: probeItems(a.aufgaben), q2: probeItems(b.aufgaben),
    idx: 0, left: a.min * 60, total: b.min * 60, used1: 0, log1: [], log2: [], wahl: (b.wahl || []).map(pickTask).filter(Boolean), w: null,
  };
  store.save();
  runPart(p, c, 1);
}
function dropDraft(p) { if (p.w) delete store.state.writing[p.w.draft]; }

function runPart(p, c, n) {
  const T = c.teile[n - 1], items = p['q' + n].map(id => ({ id, kind: 'exam' }));
  if (!items.length) { toast('Für diesen Teil fehlen Aufgaben.'); return; }
  runSession({
    items, startIdx: p.idx, rate: false,
    exam: { secs: p.left, log: p['log' + n], title: T.titel, teil: { save: (idx, left, list) => { p.idx = idx; p.left = left; p['q' + n] = list.map(x => x.id); store.save(); } } },
    onEnd: ({ aborted, left }) => {
      if (store.state.probe !== p) return;
      p.left = left;
      if (!aborted) afterPart(p, c, n);
      store.save();
      if (store.state.probe) go(p.fach);
    },
  });
}
function afterPart(p, c, n) {
  if (n === 1) {
    p.used1 = c.teile[0].min * 60 - p.left;
    // Wer Teil 1 früher abgibt, hat mehr Zeit für Teil 2 (nicht in Englisch: Dort endet Teil 1 mit dem Hörtext)
    p.total = c.teile[1].min * 60 + (c.restzeit ? p.left : 0);
    p.left = p.total; p.idx = 0; p.stage = 'pause';
    return;
  }
  if (!p.wahl.length || p.left < 60) { finish(p); return; }
  if (p.wahl.length === 1) choose(p, p.wahl[0]); else p.stage = 'wahl';
}
function choose(p, id) {
  p.w = { id, draft: 'gp-' + p.id, ok: 0, n: 0, words: 0 };
  p.stage = 'text';
}
function write(p) {
  const t = taskOf(p.w.id);
  if (!t) { finish(p); return; }
  openWriting(t, ({ done }) => {
    if (store.state.probe !== p) return;
    if (done) finish(p); else { store.save(); go(p.fach); }
  }, { draftId: p.w.draft, timer: { left: Math.max(1, p.left), save: left => { p.left = Math.max(0, left); } } });
}
// Fertig: Ergebnis ablegen (höchstens zwölf) und im Fahrplan die Probeprüfung dieser Woche abhaken
function finish(p) {
  const st = store.state;
  if (!Array.isArray(st.probes)) st.probes = [];
  if (p.w) countText(p.w);
  st.probes.unshift({ id: p.id, fach: p.fach, day: dayNum(), used1: p.used1, used2: Math.max(0, p.total - p.left), q1: p.q1, q2: p.q2, log1: p.log1, log2: p.log2, w: p.w });
  for (const old of st.probes.splice(12)) dropDraft(old);
  st.probe = null;
  const plan = currentPlan();
  if (plan) plan.p.log[`probe-${p.fach}-${mondayOf(dayNum())}`] = dayNum();
  store.save();
  navigate(`${here(p.fach)}/${p.id}`, { replace: true });
}
function countText(w) {
  const d = store.state.writing[w.draft], t = taskOf(w.id);
  if (!d || !t) return;
  Object.assign(w, { ok: d.checks.filter(Boolean).length, n: checklistOf(t, d).length, words: words(d.text) });
}

// ---------- Seite ----------
export function renderProbe(view, fach, id) {
  const m = moduleFor(fach), box = h('div', 'stack fade-in');
  view.append(box);
  if (!m) { box.append(pageHead('Generalprobe', { back: ['/pruefen', 'Prüfungen'] }), empty('Für dieses Fach gibt es keine Generalprobe.', 'Zu den Prüfungen', () => navigate('/pruefen'))); return; }
  const c = m.probe[fach], back = ['/modul/' + m.id, m.name], title = 'Übungsprobe ' + fachName(fach);
  if (id) { result(box, m, fach, (store.state.probes || []).find(x => x.id === id)); return; }
  const p = running() && running().fach === fach ? running() : null;
  if (p) { box.append(pageHead(title, { back })); stage(box, m, c, p); return; }

  const old = (store.state.probes || []).filter(x => x.fach === fach);
  const oldList = () => group('Deine Übungsproben', old.map(x => row({ title: dateText(x.day), sub: resultText(x), onClick: () => navigate(`${here(fach)}/${x.id}`) })));
  if (neu.has(fach)) {
    const go2 = h('button', 'btn primary wide', 'Zur Generalprobe');
    go2.onclick = () => navigate('/generalprobe');
    box.append(pageHead(title, { back, sub: 'Dafür gibt es jetzt die echte Generalprobe' }), go2);
    if (old.length) box.append(oldList());
    return;
  }
  box.append(pageHead(title, { back, sub: `Beide Teile, zusammen ${total(c)} Minuten` }));
  const card = h('div', 'card stack-s');
  c.teile.forEach(t => card.append(partInfo(t)));
  if (c.auswahl) card.append(h('p', 'muted small', `Dazu kommen ${c.auswahl} Minuten, um die Schreibaufgabe auszuwählen. Dabei läuft keine Uhr.`));
  box.append(card);
  const g = h('div', 'stack-s');
  for (const x of [c.restzeit ? 'Gibst du Teil 1 früher ab, bekommst du die Zeit für Teil 2 dazu.' : '', c.rat || '', 'Tipps und Lösungen gibt es erst am Ende.', 'Du kannst jederzeit Pause machen. Solange die App zu ist, steht die Uhr.'].filter(Boolean)) g.append(h('p', 'small', x));
  if (fach === 'en' && !canSpeak()) g.append(h('p', 'small', 'Achtung: Dieser Browser kann keine Hörtexte vorlesen. Nimm für die Generalprobe dein Handy.'));
  const b = h('button', 'btn primary wide', 'Teil 1 starten');
  b.onclick = () => begin(m, fach);
  box.append(g, b);
  if (old.length) box.append(oldList());
  box.append(h('p', 'muted small', m.probeQuelle));
}
const partInfo = t => {
  const d = h('div', 'stack-s probe-part');
  d.append(h('h2', null, t.titel), h('p', null, `${t.min} Minuten${t.plus ? ` (${t.plus})` : ''}`), h('p', 'muted small', 'Erlaubt: ' + t.hilfen));
  return d;
};
const resultText = x => [`Teil 1: ${okOf(x.log1)} von ${x.q1.length}`, x.q2.length ? `Teil 2: ${okOf(x.log2)} von ${x.q2.length}` : '', x.w ? `Text: ${x.w.ok} von ${x.w.n} Haken` : ''].filter(Boolean).join(' · ');

function stage(box, m, c, p) {
  const card = h('div', 'card stack-s'), b = h('button', 'btn primary wide');
  const left = `Noch ${fmtTime(p.left)} Minuten auf der Uhr.`;
  if (p.stage === 'q1' || p.stage === 'q2') {
    const n = p.stage === 'q1' ? 1 : 2;
    card.append(h('h2', null, c.teile[n - 1].titel), h('p', null, `${p['log' + n].length} von ${p['q' + n].length} Aufgaben beantwortet. ${left}`), h('p', 'muted small', 'Erlaubt: ' + c.teile[n - 1].hilfen));
    b.textContent = 'Weitermachen'; b.onclick = () => runPart(p, c, n);
  } else if (p.stage === 'pause') {
    const T = c.teile[1];
    card.append(h('p', 'eyebrow', 'Teil 1 ist abgegeben'), h('h2', null, T.titel), h('p', null, `Dafür hast du ${minText(p.left)}.`), h('p', null, T.jetzt || 'Erlaubt: ' + T.hilfen));
    b.textContent = 'Teil 2 starten';
    b.onclick = () => {
      if (p.q2.length) { p.stage = 'q2'; store.save(); runPart(p, c, 2); return; }
      if (p.wahl.length === 1) { choose(p, p.wahl[0]); write(p); return; }
      if (!p.wahl.length) { finish(p); return; }
      p.stage = 'wahl'; store.save(); go(p.fach);
    };
  } else if (p.stage === 'wahl') {
    card.append(h('h2', null, 'Wähle eine Aufgabe'), h('p', 'muted small', `In der Prüfung hast du dafür ${c.auswahl} Minuten. Die Uhr läuft erst beim Schreiben.`));
    box.append(card);
    p.wahl.map(taskOf).filter(Boolean).forEach(t => {
      const d = h('div', 'card stack-s');
      d.append(h('p', 'eyebrow', t.label), h('h2', null, t.title), h('p', 'task-box small', t.task));
      const x = h('button', 'btn wide', 'Diese Aufgabe nehmen');
      x.setAttribute('aria-label', `Diese Aufgabe nehmen: ${t.title}`);
      x.onclick = () => { choose(p, t.id); store.save(); write(p); };
      d.append(x); box.append(d);
    });
    if (m.wahlhilfe) box.append(fold(m.wahlhilfe.titel, m.wahlhilfe.punkte.map(x => h('p', 'small', x)), 'Kurz entscheiden, dann dabei bleiben'));
    box.append(endLink(p));
    return;
  } else {
    const t = taskOf(p.w.id), d = store.state.writing[p.w.draft];
    card.append(h('p', 'eyebrow', t ? t.label : 'Schreiben'), h('h2', null, t ? t.title : 'Schreibaufgabe'), h('p', null, `${words((d || { text: '' }).text)} Wörter geschrieben. ${left}`));
    b.textContent = d && d.text.trim() ? 'Weiterschreiben' : 'Losschreiben'; b.onclick = () => write(p);
  }
  card.append(b);
  box.append(card, endLink(p));
}
function endLink(p) {
  const end = h('button', 'link danger', 'Generalprobe abbrechen');
  end.onclick = () => { if (!confirm('Generalprobe abbrechen? Es gibt dann keine Auswertung.')) return; dropDraft(p); store.state.probe = null; store.save(); go(p.fach); };
  const w = h('div', 'center'); w.append(end);
  return w;
}

// ---------- Auswertung ----------
function result(box, m, fach, x) {
  const back = [here(fach), 'Übungsprobe'], c = m.probe[fach];
  if (!x) { box.append(pageHead('Auswertung', { back }), empty('Diese Generalprobe gibt es nicht mehr.', 'Zur Generalprobe', () => navigate(here(fach)))); return; }
  box.append(pageHead('Auswertung', { back, sub: `Übungsprobe ${fachName(fach)} · ${dateText(x.day)}` }));
  const wrong = [];
  c.teile.forEach((t, i) => {
    const n = i + 1, ids = x['q' + n], log = x['log' + n], used = x['used' + n];
    if (!ids.length) return;
    const ok = okOf(log);
    wrong.push(...ids.filter(id => content.tasks[id] && !(log.find(l => l.id === id) || {}).ok));
    const card = h('div', 'card stack-s'), kv = h('div', 'kv kv3');
    for (const [v, l] of [[`${ok} / ${ids.length}`, 'richtig'], [Math.round(ok / ids.length * 100) + ' %', 'Ergebnis'], [fmtTime(used), 'gebraucht']]) { const d = h('div'); d.append(h('b', null, v), h('span', null, l)); kv.append(d); }
    card.append(h('h2', null, t.titel), kv);
    if (log.length < ids.length) card.append(h('p', 'muted small', ids.length - log.length === 1 ? 'Eine Aufgabe blieb offen.' : `${ids.length - log.length} Aufgaben blieben offen.`));
    box.append(card, fold('Alle Aufgaben mit Lösung', evalList(ids, log), t.titel));
  });
  const t = x.w && taskOf(x.w.id);
  if (t) {
    countText(x.w);
    box.append(group('Schreiben', [row({ title: t.title, sub: `${x.w.words ? x.w.words + ' Wörter' : 'auf Papier'} · ${x.w.ok} von ${x.w.n} Haken`, onClick: () => openWriting(t, () => navigate(`${here(fach)}/${x.id}`, { replace: true }), { draftId: x.w.draft }) })]));
  } else if (c.teile[1].wahl) box.append(h('p', 'small', 'Für den Schreibteil war keine Zeit mehr. Teil dir die Zeit in Teil 2 beim nächsten Mal anders ein.'));
  if (wrong.length) {
    const n = Math.min(15, wrong.length), b = h('button', 'btn primary wide', n === 1 ? 'Die falsche Aufgabe üben' : `Fehler üben · ${n} Aufgaben`);
    b.onclick = () => runSession({ items: wrong.slice(0, 15).map(id => ({ id, kind: 'fehler' })), pause: { label: 'Fehler aus der Generalprobe' }, onEnd: () => navigate(`${here(fach)}/${x.id}`, { replace: true }) });
    box.append(b);
  } else box.append(h('p', null, 'Alles richtig. Stark.'));
  box.append(h('p', 'muted small', 'Das ist keine Note. In der echten Prüfung zählen auch Rechenwege, Rechtschreibung und Ausdruck.'));
}
