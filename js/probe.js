// Übungsprobe (#/generalprobe/ma): alle Teile einer zentralen Prüfung nacheinander, jeder mit eigener Uhr und seinen Hilfsmitteln, aus
// vorhandenen Aufgaben. Aufbau und Zeiten kommen aus den Angaben des Bundeslands (pruefung.js), bei der ZP10 aus ihrem Modul.
// Der Stand liegt in state.probe, man kann jederzeit Pause machen. Fertige Proben liegen in state.probes.
// Solange die Uhr läuft, steht in bis der Zeitpunkt, an dem die Zeit um ist. So läuft sie auch weiter, wenn das iPhone die App beendet.
// Für die ZP10 in NRW gibt es die echte Generalprobe (gp-start.js). Dort bleiben hier nur die alten Ergebnisse.
import { store, dayNum, dayKey } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, fold, empty, toast } from './ui.js';
import { navigate } from './nav.js';
import { probeTeile } from './learn.js';
import { runSession, evalList, fmtTime, restSek } from './session.js';
import { openWriting, checklistOf, words, artName } from './write.js';
import { canSpeak } from './media.js';
import { currentPlan, mondayOf, modulZu, meinePruefung, setzeNiveau } from './plan.js';
import { modulPasst, pruefungen, mitGeneralprobe, satzAnfang } from './schule.js';
import { probe as bauplan, auswahl, dauer, fachIn, fachDaten, faecher, fuerJahr, niveauVon, niveauWahl, ohneProbe } from './pruefung.js';
import { fachQuellen, jahrSatz, erlaubt } from './pruefinfo.js';

// Fächer mit echter Generalprobe (setzt app.js beim Start)
let neu = new Set();
export const setNeu = fachs => { neu = new Set(fachs); };
const echt = (m, fach) => !!m.pruefung.x.generalprobe && neu.has(fach);

const S = () => store.state;
const running = () => S().probe;
const fertige = () => S().probes || [];
// Modul zu einer laufenden oder fertigen Probe, mit dem Jahrgang von damals
function modulVon(p) { const m = p && content.modules.find(m => m.id === p.modul && m.pruefung); return m ? fuerJahr(m, { jahr: p.jahr, klasse: 0 }) : null; }
// Modul für eine neue Probe: die eigene Prüfung oder eine andere, die zum Profil passt
function modulFuer(id = '') { return modulZu(id ? pruefungen(S().profile).find(e => e.x.id === id) : meinePruefung()); }
const bau = (m, p) => (m ? bauplan(content, m, p.fach, p.niveau || '', m.jahr) : null);
const niveau = (m, fach) => niveauVon(m.pruefung.x, fach, S().profile);
// Adresse. Nur bei einer anderen als der eigenen Prüfung steht das Modul dabei
const here = (fach, m) => { const e = meinePruefung(); return '/generalprobe/' + fach + (m && !(e && e.x.id === m.id) ? '/' + m.id : ''); };
const go = p => navigate(here(p.fach, modulVon(p)), { replace: true });
const ergebnisSeite = x => `/generalprobe/${x.fach}/${x.id}`;

const minText = s => (s < 90 ? 'eine Minute' : `${Math.round(s / 60)} Minuten`);
const dateText = n => new Date(dayKey(n) + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const okOf = log => log.filter(x => x.ok).length;
const taskOf = id => content.writing.find(w => w.id === id);
const teileOf = x => [1, 2, 3, 4, 5, 6].filter(n => (x['q' + n] || []).length);
const summe = x => teileOf(x).reduce(([ok, n], i) => [ok + okOf(x['log' + i]), n + x['q' + i].length], [0, 0]);
const zahl = n => ['', 'Ein Teil', 'Beide Teile', 'Drei Teile', 'Vier Teile'][n] || `${n} Teile`;
const oder = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' oder ' + l[l.length - 1] : l.join(''));
const niveauName = (m, n) => (n && (m.pruefung.x.niveaus || {})[n]) || '';

// ---------- Zeilen auf anderen Seiten ----------
// Fächer dieser Prüfung, zu denen Lumen eine Übungsprobe hat (bei offenem Niveau: auf mindestens einem)
export const probeFaecher = m => (m.probe ? Object.keys(m.probe) : faecher(m.pruefung.x, m.jahr)).filter(f => (niveau(m, f) ? [niveau(m, f)] : ['', ...niveauWahl(m.pruefung.x, f)]).some(n => bauplan(content, m, f, n, m.jahr)));
// Zeilen für das Modul, die Seite „Prüfungen“ und die Seite einer Prüfung. only: nur diese Fächer
export function probeRows(m, only = null) {
  const { x } = m.pruefung;
  return probeFaecher(m).filter(f => !only || only.includes(f)).map(f => {
    const name = fachIn(x, f);
    if (echt(m, f)) return row({ title: 'Generalprobe ' + name, sub: 'Beide Teile mit Uhr, Korrektur und Übungsnote', onClick: () => navigate('/generalprobe') });
    const p = running(), done = fertige().find(y => y.fach === f && y.modul === m.id), c = bau(m, { fach: f, niveau: niveau(m, f) });
    const neueProbe = () => (!c ? `Vorher wählst du ${oder(niveauWahl(x, f).map(n => niveauName(m, n)))}` : `${dauer(c)} Minuten, ${c.eigene ? (c.teile.length > 1 ? `${c.teile.length} Teile` : 'am Stück') : 'beide Prüfungsteile'}`);
    return row({
      title: 'Übungsprobe ' + name, onClick: () => navigate(here(f, m)),
      sub: p && p.fach === f && p.modul === m.id ? 'läuft, tippe zum Weitermachen' : done ? `zuletzt am ${dateText(done.day)}: ${summe(done).join(' von ')} richtig` : neueProbe(),
    });
  });
}
// Hinweis auf der Seite „Prüfungen“, solange eine Übungsprobe läuft
export function runningRow() {
  const p = running(), m = modulVon(p);
  return m && modulPasst(m, S().profile) ? group('', [row({ title: `Übungsprobe ${fachIn(m.pruefung.x, p.fach)} läuft`, sub: p.bis > Date.now() ? 'Die Uhr läuft. Tippe zum Weitermachen' : 'Mach genau dort weiter, wo du warst', onClick: () => navigate(here(p.fach, m)) })]) : null;
}

// ---------- Ablauf ----------
// Am längsten nicht geschriebene Aufgabe einer Gruppe
function pickTask(ids) {
  const last = id => Math.max((S().writing[id] || {}).updated || 0, ...fertige().filter(x => x.w && x.w.id === id).map(x => x.day * 86400000));
  return ids.filter(taskOf).map(id => [id, last(id) + Math.random()]).sort((a, b) => a[1] - b[1]).map(x => x[0])[0];
}
// Sekunden für Teil n: seine feste Zeit (zählt der Rest des vorigen Teils mit, kommt er dazu) oder was von der ganzen Zeit noch übrig ist
function zeitFuer(c, p, n, rest = 0) {
  const t = c.teile[n - 1];
  if (t.min) return t.min * 60 + (c.restzeit ? rest : 0);
  let uebrig = c.gesamt * 60;
  for (let i = 1; i < n; i++) uebrig -= p['used' + i] || 0;
  return Math.max(0, t.max ? Math.min(t.max * 60, uebrig) : uebrig);
}
function begin(m, fach) {
  const n = niveau(m, fach), c = bau(m, { fach, niveau: n }), old = running(), a = auswahl(content, m, fach, n, m.jahr);
  if (old && !confirm(`Deine angefangene Übungsprobe in ${fachIn((modulVon(old) || m).pruefung.x, old.fach)} geht dabei verloren. Neu beginnen?`)) return;
  if (old) dropDraft(old);
  const p = S().probe = { id: 'g' + Math.random().toString(36).slice(2, 10), modul: m.id, fach, niveau: n, jahr: m.jahr, day: dayNum(), stage: 'q1', teil: 1, idx: 0, left: 0, bis: 0, total: 0, wahl: [], w: null };
  probeTeile(c, a).forEach((ids, i) => Object.assign(p, { ['q' + (i + 1)]: ids, ['log' + (i + 1)]: [], ['used' + (i + 1)]: 0 }));
  p.wahl = ((c.teile.find(t => t.wahl) || {}).wahl || []).map(pickTask).filter(Boolean);
  p.left = p.total = zeitFuer(c, p, 1);
  store.save();
  starte(p, c);
}
function dropDraft(p) { if (p.w) delete S().writing[p.w.draft]; }
// Den Teil beginnen, der gerade dran ist: erst seine Aufgaben, dann das Schreiben
function starte(p, c) {
  if (p['q' + p.teil].length) { p.stage = 'q' + p.teil; store.save(); runPart(p, c); return; }
  schreibTeil(p, c);
  store.save();
  if (p.stage === 'text') write(p, c); else if (S().probe) go(p);
}
// Die App war zu, während die Uhr lief: Restzeit neu rechnen. Ist sie um, wird der Teil abgegeben wie sonst auch. Ergebnis: true = abgegeben
function nachholen(p, c) {
  if (!p.bis) return false;
  p.left = Math.min(p.left, restSek(p.bis));
  if (p.left) return false;
  p.bis = 0;
  if (p.stage === 'text') { const d = S().writing[p.w.draft]; if (d) d.done = true; naechster(p, c); } else schreibTeil(p, c);
  store.save();
  toast('Die Zeit für diesen Teil ist um.');
  if (S().probe) go(p);
  return true;
}
function runPart(p, c) {
  const n = p.teil, T = c.teile[n - 1], items = p['q' + n].map(id => ({ id, kind: 'exam' }));
  runSession({
    items, startIdx: p.idx, rate: false,
    exam: { secs: p.left, log: p['log' + n], title: T.titel, teil: { id: p.id, save: (idx, left, list, bis) => { p.idx = idx; p.left = left; p.bis = bis; p['q' + n] = list.map(x => x.id); store.save(); } } },
    onEnd: ({ aborted, left }) => {
      if (S().probe !== p) return;
      p.left = left; p.bis = 0;
      if (!aborted) schreibTeil(p, c);
      store.save();
      if (S().probe) go(p);
    },
  });
}
// Nach den Aufgaben: Gehört ein Text zu diesem Teil und ist noch Zeit, kommt er jetzt. Sonst ist der Teil abgegeben.
function schreibTeil(p, c) {
  if (!c.teile[p.teil - 1].wahl || !p.wahl.length || p.left < 60) { naechster(p, c); return; }
  if (p.wahl.length === 1) choose(p, p.wahl[0]); else p.stage = 'wahl';
}
// Teil abgeben: Der nächste beginnt erst auf Knopfdruck. Nach dem letzten kommt die Auswertung.
function naechster(p, c) {
  const rest = p.left;
  p['used' + p.teil] = Math.max(0, p.total - p.left);
  const n = p.teil + 1, zeit = n <= c.teile.length ? zeitFuer(c, p, n, rest) : 0;
  if (n > c.teile.length || zeit < 60) { finish(p); return; }
  Object.assign(p, { teil: n, total: zeit, left: zeit, idx: 0, stage: 'pause' });
}
function choose(p, id) {
  p.w = { id, draft: 'gp-' + p.id, ok: 0, n: 0, words: 0 };
  p.stage = 'text';
}
function write(p, c) {
  const t = taskOf(p.w.id), d = S().writing[p.w.draft], fertig = () => { naechster(p, c); store.save(); if (S().probe) go(p); };
  if (!t) { fertig(); return; }
  openWriting(t, ({ done }) => {
    if (S().probe !== p) return;
    if (done) fertig(); else { store.save(); go(p); }
  }, { draftId: p.w.draft, timer: d && d.done ? null : { id: p.id, left: Math.max(1, p.left), save: (left, bis) => { p.left = Math.max(0, left); p.bis = bis; } } });
}
// Fertig: Ergebnis ablegen (höchstens zwölf) und im Fahrplan den Prüfungsmodus dieser Woche abhaken
function finish(p) {
  const st = S();
  if (!Array.isArray(st.probes)) st.probes = [];
  if (p.w) countText(p.w);
  const { stage, teil, idx, left, bis, total, wahl, ...x } = p;
  st.probes.unshift({ ...x, day: dayNum() });
  for (const old of st.probes.splice(12)) dropDraft(old);
  st.probe = null;
  const plan = currentPlan();
  if (plan && plan.m.id === p.modul) plan.p.log[`probe-${p.fach}-${mondayOf(dayNum())}`] = dayNum();
  store.save();
  navigate(ergebnisSeite(p), { replace: true });
}
function countText(w) {
  const d = S().writing[w.draft], t = taskOf(w.id);
  if (!d || !t) return;
  Object.assign(w, { ok: d.checks.filter(Boolean).length, n: checklistOf(t, d).length, words: words(d.text) });
}

// ---------- Seite ----------
// id: ein Ergebnis oder das Modul einer anderen Prüfung
export function renderProbe(view, fach, id = '') {
  const box = h('div', 'stack fade-in'), x = id && fertige().find(y => y.id === id);
  view.append(box);
  if (id && !x && !content.modules.some(m => m.id === id)) { box.append(pageHead('Auswertung', { back: [here(fach), 'Übungsprobe'] }), empty('Diese Übungsprobe gibt es nicht mehr.', 'Zur Übungsprobe', () => navigate(here(fach)))); return; }
  const lauf = !x && running() && running().fach === fach && (!id || running().modul === id) ? running() : null;
  const m = x ? modulVon(x) : lauf ? modulVon(lauf) : modulFuer(id);
  const alt = fertige().filter(y => y.fach === fach && (!m || y.modul === m.id));
  // Für wen es die Generalproben zur ZP10 gibt, steht auf deren Seite
  if (!x && !lauf && !alt.length && (m ? m.pruefung.x.generalprobe && !mitGeneralprobe(S().profile) : ['de', 'ma', 'en'].includes(fach))) { setTimeout(() => navigate('/generalprobe', { replace: true }), 0); return; }
  const back = m && modulPasst(m, S().profile) ? ['/modul/' + m.id, m.name] : ['/pruefen', 'Prüfungen'];
  if (x) { result(box, m, fach, x); return; }
  const titel = 'Übungsprobe ' + (m ? fachIn(m.pruefung.x, fach) : (content.bySubject[fach] || { name: '' }).name);
  if (lauf) { box.append(pageHead(titel, { back })); stage(box, m, bau(m, lauf), lauf); return; }

  const oldList = () => group('Deine Übungsproben', alt.map(y => row({ title: dateText(y.day), sub: resultText(y), onClick: () => navigate(ergebnisSeite(y)) })));
  if (m && m.pruefung.x.generalprobe && (neu.has(fach) || !mitGeneralprobe(S().profile))) {
    const go2 = h('button', 'btn primary wide', 'Zur Generalprobe');
    go2.onclick = () => navigate('/generalprobe');
    box.append(pageHead(titel, { back, sub: 'Dafür gibt es jetzt die echte Generalprobe' }), go2);
    if (alt.length) box.append(oldList());
    return;
  }
  if (!m || m.klasse > S().profile.grade) {
    box.append(pageHead(titel, { back }), alt.length ? oldList() : empty(m ? `Übungsproben gibt es ab Klasse ${m.klasse}. Dann schreibst du die Prüfung.` : 'Für dieses Fach gibt es keine Übungsprobe.', 'Zu den Prüfungen', () => navigate('/pruefen')));
    return;
  }
  start(box, m, fach, titel, back);
  if (alt.length) box.append(oldList());
}
// Seite vor dem Start: Niveau wählen, Teile mit Zeiten und Hilfsmitteln, Regeln, Knopf
function start(box, m, fach, titel, back) {
  const { x } = m.pruefung, wahl = niveauWahl(x, fach), n = niveau(m, fach), c = bau(m, { fach, niveau: n }), d = fachDaten(x, fach, n);
  box.append(pageHead(titel, { back, sub: !c ? '' : !c.eigene ? `Beide Teile, zusammen ${dauer(c)} Minuten` : c.teile.length > 1 ? `${zahl(c.teile.length)}, zusammen ${dauer(c)} Minuten` : `${dauer(c)} Minuten am Stück` }));
  if (wahl.length > 1) box.append(niveauCard(m, [fach], () => navigate(here(fach, m), { replace: true })));
  if (!c) {
    if (n || !wahl.length) box.append(empty(d && ohneProbe(content, m, fach, n, m.jahr) ? `Für eine Übungsprobe in ${fachIn(x, fach)} fehlen in Lumen noch passende Aufgaben.` : `Zu ${fachIn(x, fach)} gibt es noch keine Angaben, wie die Prüfung aufgebaut ist.`, 'Zu den Prüfungen', () => navigate('/pruefen')));
    return;
  }
  const card = h('div', 'card stack-s');
  c.teile.forEach((t, i) => card.append(partInfo(t, i === c.teile.length - 1), ...(t.pause ? [h('p', 'muted small', `Danach sind ${t.pause} Minuten Pause.`)] : [])));
  if (c.auswahl) card.append(h('p', 'muted small', `Dazu kommen ${c.auswahl} Minuten, um die Schreibaufgabe auszuwählen. Dabei läuft keine Uhr.`));
  box.append(card);
  const g = h('div', 'stack-s'), fehlt = c.teile.map(t => t.fehlt).filter(Boolean), weg = c.weg || [];
  for (const s of [
    c.eigene ? `Teile${c.teile.some(t => /^nicht/.test(t.hilfen)) ? ' und Zeiten' : ', Zeiten und Hilfsmittel'} sind wie in der Prüfung. Die Aufgaben kommen aus Lumen: Sie sind kürzer als dort, dafür sind es mehr.` : '',
    c.eigene ? jahrSatz(d, m.jahr) : '',
    weg.length ? `${weg.map(t => `„${t.titel}“`).join(' und ')} ${weg.length > 1 ? 'fehlen' : 'fehlt'} hier, denn dafür hat Lumen keine Aufgaben.${c.gesamt && weg.some(t => !t.min) ? ' Du hast also mehr Zeit als in der Prüfung.' : ''}` : '',
    fehlt.length ? `Nicht dabei: ${fehlt.join(' und ')}. Das übst du auf Papier.` : '',
    c.restzeit ? 'Gibst du Teil 1 früher ab, bekommst du die Zeit für Teil 2 dazu.' : c.gesamt && c.teile.length > 1 ? 'Die Zeit gilt für alle Teile zusammen. Was du nicht brauchst, bleibt dir für den nächsten.' : '',
    c.rat || '', 'Tipps und Lösungen gibt es erst am Ende.', 'Mit „Pause“ hältst du die Uhr an. Verlässt du die App ohne Pause, läuft sie weiter.',
  ].filter(Boolean)) g.append(h('p', 'small', s));
  if (fach === 'en' && !canSpeak()) g.append(h('p', 'small', 'Achtung: Dieser Browser kann keine Hörtexte vorlesen. Nimm für die Übungsprobe dein Handy.'));
  const b = h('button', 'btn primary wide', c.teile.length > 1 ? (c.eigene ? 'Ersten Teil starten' : 'Teil 1 starten') : 'Übungsprobe starten');
  b.onclick = () => begin(m, fach);
  box.append(g, b, ...(c.eigene ? fachQuellen(m.pruefung.quellen, x.faecher[fach], 'Teile und Zeiten: ') : [h('p', 'muted small', m.probeQuelle)]));
}
// Grund- oder Leistungskurs, mit den Namen des Bundeslands. namen: der Name des Fachs steht darüber
export function niveauCard(m, faecher, danach, namen = false) {
  const { x } = m.pruefung, c = h('div', 'card stack-s'), fertig = faecher.every(f => niveau(m, f));
  c.append(h('h2', null, fertig ? 'Dein Niveau' : 'Was schreibst du?'));
  for (const f of faecher) {
    const n = niveau(m, f), l = h('div', 'choices');
    for (const k of niveauWahl(x, f)) {
      const b = h('button', 'choice small-choice' + (k === n ? ' sel' : ''), satzAnfang(x.niveaus[k]));
      b.setAttribute('aria-pressed', String(k === n));
      if (namen) b.setAttribute('aria-label', `${fachIn(x, f)}: ${x.niveaus[k]}`);
      b.onclick = () => { if (k === n) return; setzeNiveau(m, f, k); store.save(); danach(); };
      l.append(b);
    }
    if (namen) c.append(h('p', 'eyebrow', fachIn(x, f)));
    c.append(l);
  }
  if (!fertig) c.append(h('p', 'muted small', 'Danach richten sich Stoff, Zeiten und Aufgaben.'));
  return c;
}
const partInfo = (t, letzter) => {
  const d = h('div', 'stack-s probe-part');
  const zeit = t.min ? `${t.min} Minuten${t.plus ? ` (${t.plus})` : ''}` : t.max ? `höchstens ${t.max} Minuten` : letzter ? 'die restliche Zeit' : 'Du gibst ab, wenn du fertig bist';
  d.append(h('h2', null, t.titel), h('p', null, zeit), h('p', 'muted small', erlaubt(t.hilfen)));
  return d;
};
function resultText(x) {
  const m = modulVon(x), c = bau(m, x), l = teileOf(x);
  return [m && x.niveau && satzAnfang(niveauName(m, x.niveau)), ...l.map(n => `${l.length === 1 ? '' : (c && c.eigene && c.teile[n - 1] ? c.teile[n - 1].titel : 'Teil ' + n) + ': '}${okOf(x['log' + n])} von ${x['q' + n].length}`), x.w ? `Text: ${x.w.ok} von ${x.w.n} Haken` : ''].filter(Boolean).join(' · ');
}

const satz = (text, el) => { const e = h('p', null, text); e.append(el); return e; };
function stage(box, m, c, p) {
  const T = c && c.teile[p.teil - 1];
  if (!T || !p['q' + p.teil]) { box.append(h('p', null, 'Der Aufbau dieser Prüfung hat sich geändert. Die angefangene Übungsprobe passt nicht mehr dazu.'), endLink(p)); return; }
  if (!p.total) p.total = zeitFuer(c, p, p.teil); // angefangen in einer Fassung bis v31
  // Die Uhr läuft noch, weil die App ohne Pause zuging: hier mitzählen
  if (p.bis) p.left = Math.min(p.left, restSek(p.bis));
  if (p.bis && !p.left) { setTimeout(() => { if (S().probe === p) nachholen(p, c); }, 0); return; }
  const weiter = tu => () => { if (!nachholen(p, c)) tu(p, c); };
  const card = h('div', 'card stack-s'), b = h('button', 'btn primary wide');
  const uhr = () => (p.bis ? `Die Uhr läuft: noch ${fmtTime(p.left)} Minuten.` : `Noch ${fmtTime(p.left)} Minuten auf der Uhr.`), left = h('span', null, uhr());
  if (p.bis) {
    const takt = setInterval(() => {
      if (!left.isConnected || !document.getElementById('session').hidden || S().probe !== p) { clearInterval(takt); return; }
      if (document.hidden) return;
      if (nachholen(p, c)) clearInterval(takt); else left.textContent = uhr();
    }, 1000);
  }
  if (/^q\d$/.test(p.stage)) {
    card.append(h('h2', null, T.titel), satz(`${p['log' + p.teil].length} von ${p['q' + p.teil].length} Aufgaben beantwortet. `, left), h('p', 'muted small', erlaubt(T.hilfen)));
    b.textContent = 'Weitermachen'; b.onclick = weiter(runPart);
  } else if (p.stage === 'pause') {
    const vor = c.teile[p.teil - 2];
    card.append(h('p', 'eyebrow', c.eigene ? `Abgegeben: ${vor.titel}` : `Teil ${p.teil - 1} ist abgegeben`), h('h2', null, T.titel), h('p', null, `Dafür hast du ${T.min || !c.eigene ? '' : 'noch '}${minText(p.left)}.`), h('p', null, T.jetzt || erlaubt(T.hilfen)));
    if (vor.pause) card.append(h('p', 'small', `In der Prüfung sind jetzt ${vor.pause} Minuten Pause. Die Uhr läuft erst, wenn du startest.`));
    b.textContent = c.eigene ? 'Nächsten Teil starten' : `Teil ${p.teil} starten`;
    b.onclick = () => starte(p, c);
  } else if (p.stage === 'wahl') {
    card.append(h('h2', null, 'Wähle eine Aufgabe'), h('p', 'muted small', c.auswahl ? `In der Prüfung hast du dafür ${c.auswahl} Minuten. Die Uhr läuft erst beim Schreiben.` : 'Lies sie in Ruhe. Die Uhr läuft erst beim Schreiben.'));
    box.append(card);
    p.wahl.map(taskOf).filter(Boolean).forEach(t => {
      const d = h('div', 'card stack-s');
      d.append(h('p', 'eyebrow', artName(t)), h('h2', null, t.title), h('p', 'task-box small', t.task));
      const x = h('button', 'btn wide', 'Diese Aufgabe nehmen');
      x.setAttribute('aria-label', `Diese Aufgabe nehmen: ${t.title}`);
      x.onclick = () => { choose(p, t.id); store.save(); write(p, c); };
      d.append(x); box.append(d);
    });
    if (m.wahlhilfe) box.append(fold(m.wahlhilfe.titel, m.wahlhilfe.punkte.map(x => h('p', 'small', x)), 'Kurz entscheiden, dann dabei bleiben'));
    box.append(endLink(p));
    return;
  } else {
    const t = taskOf(p.w.id), d = S().writing[p.w.draft];
    card.append(h('p', 'eyebrow', t ? artName(t) : 'Schreiben'), h('h2', null, t ? t.title : 'Schreibaufgabe'), satz(`${words((d || { text: '' }).text)} Wörter geschrieben. `, left));
    b.textContent = d && d.text.trim() ? 'Weiterschreiben' : 'Losschreiben'; b.onclick = weiter(write);
  }
  card.append(b);
  box.append(card, endLink(p));
}
function endLink(p) {
  const end = h('button', 'link danger', 'Übungsprobe abbrechen');
  end.onclick = () => { if (!confirm('Übungsprobe abbrechen? Es gibt dann keine Auswertung.')) return; const m = modulVon(p); dropDraft(p); S().probe = null; store.save(); navigate(here(p.fach, m), { replace: true }); };
  const w = h('div', 'center'); w.append(end);
  return w;
}

// ---------- Auswertung ----------
function result(box, m, fach, x) {
  const c = bau(m, x), seite = ergebnisSeite(x), name = m ? fachIn(m.pruefung.x, fach) : fach, teil = n => (c && c.teile[n - 1]) || { titel: 'Teil ' + n };
  box.append(pageHead('Auswertung', { back: [here(fach, m), 'Übungsprobe'], sub: [`Übungsprobe ${name}`, m && niveauName(m, x.niveau), dateText(x.day)].filter(Boolean).join(' · ') }));
  const wrong = [];
  for (const n of teileOf(x)) {
    const ids = x['q' + n], log = x['log' + n], ok = okOf(log);
    wrong.push(...ids.filter(id => content.tasks[id] && !(log.find(l => l.id === id) || {}).ok));
    const card = h('div', 'card stack-s'), kv = h('div', 'kv kv3');
    for (const [v, l] of [[`${ok} / ${ids.length}`, 'richtig'], [Math.round(ok / ids.length * 100) + ' %', 'Ergebnis'], [fmtTime(x['used' + n]), 'gebraucht']]) { const d = h('div'); d.append(h('b', null, v), h('span', null, l)); kv.append(d); }
    card.append(h('h2', null, teil(n).titel), kv);
    if (log.length < ids.length) card.append(h('p', 'muted small', ids.length - log.length === 1 ? 'Eine Aufgabe blieb offen.' : `${ids.length - log.length} Aufgaben blieben offen.`));
    box.append(card, fold('Alle Aufgaben mit Lösung', evalList(ids, log), teil(n).titel));
  }
  const t = x.w && taskOf(x.w.id);
  if (t) {
    countText(x.w);
    box.append(group('Schreiben', [row({ title: t.title, sub: `${x.w.words ? x.w.words + ' Wörter' : 'auf Papier'} · ${x.w.ok} von ${x.w.n} Haken`, onClick: () => openWriting(t, () => navigate(seite, { replace: true }), { draftId: x.w.draft }) })]));
  } else if (c && c.teile.some(t => t.wahl)) box.append(h('p', 'small', `Für den Schreibteil war keine Zeit mehr. Teil dir die Zeit ${c.eigene ? '' : 'in Teil 2 '}beim nächsten Mal anders ein.`));
  if (wrong.length) {
    const n = Math.min(15, wrong.length), b = h('button', 'btn primary wide', n === 1 ? 'Die falsche Aufgabe üben' : `Fehler üben · ${n} Aufgaben`);
    b.onclick = () => runSession({ items: wrong.slice(0, 15).map(id => ({ id, kind: 'fehler' })), pause: { label: 'Fehler aus der Übungsprobe' }, onEnd: () => navigate(seite, { replace: true }) });
    box.append(b);
  } else box.append(h('p', null, 'Alles richtig. Stark.'));
  box.append(h('p', 'muted small', 'Das ist keine Note. In der echten Prüfung zählen auch Rechenwege, Rechtschreibung und Ausdruck.'));
}
