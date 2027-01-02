// Startseite, Tagesrunde und Ergebnis des Tages.
import { store, dayNum, dayKey, keyToNum, weekday } from './store.js';
import { content } from './content.js';
import { nextExam, daysLeft } from './exams.js';
import { kidMode, buildRound, adaptRound, onTheGo, finishDay, previousDay, weekTaskCount, focusState, rundenMinuten, nochDran, reviewCandidates } from './learn.js';
import { runSession } from './session.js';
import { weekReview } from './review.js';
import { focusLine, workDue } from './focus.js';
import { spickReady } from './spick.js';
import { planStand } from './plan.js';
import { terminVorschlag } from './fahrplan.js';
import { durchgehen, vorPruefung } from './durchgang.js';
import { openWriting, schreibZeile } from './write.js';
import { navigate } from './nav.js';
import { h, pageHead, openSheet, closeSheet } from './ui.js';
import { profile, laterQuestion, askLater, postponeLater, LATER_TITLES } from './profile.js';
import { exportProgress } from './hub.js';
import { hinweisKarte } from './homescreen.js';
import { kennenKarte, kennenRunde, starteKennen, ergebnisSatz, ERGEBNIS_TITEL } from './kennen.js';
import { schuljahrKarte } from './schuljahr.js';
import { flameButton, flameNote, celebrateIfDue } from './flame.js';

let view = null;
const go = (tab, arg) => navigate('/' + tab + (arg ? '/' + encodeURIComponent(arg) : ''));
const FREI_BIS = 13; // Uhr: So lange hat die Tagesrunde am Tag einer Prüfung Zeit
const today0 = () => store.state.days[dayKey()];
export function renderHome(v, arg) { view = v; heute(arg); }
// Ergebnis des Tages (eigene Seite nach der Runde)
export function renderResult(v) { view = v; const day = today0(); if (day && day.done) resultView(dayKey(), day); else navigate('/heute', { replace: true }); }

// ---------- Start ----------
// Immer da: Flamme, Begrüßung, „Weiter lernen“, Umschalter, Fokus, Tagesziel-Ring, nächste Prüfung (im Kindermodus nur Flamme, Begrüßung,
// „Los geht’s“ und Ring). Dazu kommen nur, wenn sie passen: die Frage zum neuen Schuljahr, der Hinweis zum Home-Bildschirm oder zur
// Kennenlern-Runde, der Stand des Fahrplans, die Schreibaufgabe dieser
// Woche und kurz vor einer Prüfung mit eigenem Stoff „Alle durchgehen“. Es steht vor der Kachel „Nächste Prüfung“, also auch vor dem Sprint.
// Die Kachel selbst bietet an, was heute für die Prüfung ansteht: Sprint, Abschluss-Test oder Spickzettel (heuteDran).
function heute(arg) {
  const today = dayNum();
  const key = dayKey(today);
  const st = store.state;
  const day = today0();
  const done = !!(day && day.done);
  const nurProbe = done && !day.total && !!day.extra; // Tagesziel mit Generalprobe oder Abschluss-Test erreicht: die Tagesrunde bleibt möglich
  if (arg === 'los') {
    // von der Flamme oder dem Album: sofort die erste Aufgabe
    history.replaceState(null, '', '#/heute');
    if (!done || nurProbe) setTimeout(startDaily, 0);
  }
  const kid = kidMode();
  const round = st.round && st.round.date === key ? st.round : null;
  // das Tagesrätsel gehört zum Tagesziel und zählt mit, auf später verschobene Aufgaben auch (idx statt results)
  const doneN = round ? round.idx + (round.riddle && round.riddle.done ? 1 : 0) : 0;
  const totalN = round ? round.items.length + (round.riddle ? 1 : 0) : 0;
  const onlyRiddle = !!round && !!round.riddle && !round.riddle.done && round.idx >= round.items.length;
  const isWeek = round ? round.kind === 'week' : weekday(today) === 0 && weekTaskCount(today) >= 8 && (kid || !focusState(today)); // mit Fokus gibt es keinen Wochen-Check
  const mins = done && !nurProbe ? profile().minutes : rundenMinuten(); // die Zeit, die wirklich zu erwarten ist, meist die gewählte Lernzeit

  const frei = !kid && new Date().getHours() < FREI_BIS && st.exams.some(e => daysLeft(e) === 0); // am Morgen der Prüfung drängt die Tagesrunde nicht

  let title = kid ? 'Los geht’s ▶' : 'Weiter lernen', sub, action = startDaily;
  if (nurProbe) sub = doneN > 0 ? `Tagesrunde · ${doneN} von ${totalN} geschafft` : 'Tagesrunde · heute freiwillig';
  else if (done && bonusGeht(day)) { sub = bonusText(); action = startBonus; }
  else if (done) { title = 'Für heute geschafft'; sub = 'Ergebnis ansehen'; action = () => go('ergebnis'); }
  else if (onlyRiddle) sub = 'Nur noch das Tagesrätsel';
  else if (doneN > 0) sub = `${isWeek ? 'Wochen-Check' : kennenRunde() ? 'Kennenlern-Runde' : 'Tagesrunde'} · ${doneN} von ${totalN} geschafft`;
  else {
    const normal = isWeek ? 'Wochen-Check · Sonntag' : `${kennenRunde() ? 'Kennenlern-Runde' : 'Tagesrunde'} · ca. ${mins} ${mins === 1 ? 'Minute' : 'Minuten'}`;
    sub = frei ? 'Hat heute Zeit bis nach der Prüfung' : normal;
    if (frei) { const um = new Date(); um.setHours(FREI_BIS, 0, 1, 0); setTimeout(() => { if (btn.isConnected) btn.lastChild.textContent = normal; }, um.getTime() - Date.now()); } // Seite bleibt offen
  }

  const box = h('div', 'stack home fade-in');
  const card = h('div', 'card stack');
  const btn = h('button', 'btn primary wide go-btn');
  btn.append(h('b', null, title), h('span', null, sub));
  btn.onclick = action;
  card.append(btn);
  if (!kid) card.append(...testKnopf(), ...planLines(), placeToggle(() => go('heute')), focusLine(() => go('heute')));
  const goal = h('div', 'goal-row');
  goal.append(done ? goalRing(day.total, day.total, day.minutes, true) : goalRing(doneN, totalN, mins, false));
  if (!kid) {
    const m = examMini(), breit = m.classList.contains('breit');
    goal.classList.toggle('breit', breit);
    if (breit) goal.prepend(m); else goal.append(m); // steht etwas an, kommt die Kachel vor den Ring: auf kleinen Handys sieht man sie sonst nicht
  }
  // bei „los“ geht sofort die Übung auf. Die Frage zum neuen Schuljahr geht vor, ein Hinweis kommt beim nächsten Mal.
  const hinweis = arg === 'los' ? null : schuljahrKarte(() => go('heute')) || hinweisKarte('start', exportProgress) || kennenKarte();
  box.append(headRow(), ...(hinweis ? [hinweis] : []), card, goal);
  view.append(box);
}

function headRow() {
  const head = h('div', 'head-row');
  const t = h('div', 'page-head');
  t.append(h('p', 'eyebrow', dateLabel(new Date())), h('h1', null, greeting()));
  const note = flameNote();
  if (note) t.append(h('p', 'muted small', note));
  head.append(t, flameButton());
  return head;
}

// Ring: Anteil der heutigen Runde (fertig = voller Ring)
function goalRing(doneN, totalN, mins, complete) {
  const c = h(complete ? 'button' : 'div', 'card goal-card');
  const frac = complete ? 1 : totalN ? doneN / totalN : 0;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('class', 'ring'); svg.setAttribute('aria-hidden', 'true');
  const mk = (cls, dash) => { const ci = document.createElementNS(NS, 'circle'); ci.setAttribute('cx', '32'); ci.setAttribute('cy', '32'); ci.setAttribute('r', '27'); ci.setAttribute('class', cls); if (dash != null) { ci.setAttribute('stroke-dasharray', `${dash} 200`); ci.setAttribute('transform', 'rotate(-90 32 32)'); } return ci; };
  const L = 2 * Math.PI * 27;
  svg.append(mk('ring-bg')); if (frac > 0) svg.append(mk('ring-fg', (frac * L).toFixed(1))); // bei 0 % kein Punkt
  const wrap = h('span', 'ring-wrap'); wrap.append(svg, h('span', 'ring-pct', Math.round(frac * 100) + ' %'));
  const txt = h('span', 'row-text');
  txt.append(h('span', 'eyebrow', 'Tagesziel'), h('b', null, complete ? 'Geschafft' : `${mins} ${mins === 1 ? 'Minute' : 'Minuten'}`), h('span', 'muted small', complete ? 'Zum Ergebnis' : totalN ? `${doneN} von ${totalN}` : 'Noch offen'));
  c.append(wrap, txt);
  if (complete) c.onclick = () => go('ergebnis'); else c.setAttribute('role', 'group');
  c.setAttribute('aria-label', `Tagesziel: ${Math.round(frac * 100)} Prozent${complete ? ', Ergebnis ansehen' : ''}`);
  return c;
}

// In den Tagen vor einer Prüfung mit eigenem Stoff: „Alle durchgehen“ für genau dieses Thema
function testKnopf() {
  const p = vorPruefung();
  if (!p) return [];
  const b = h('button', 'btn wide go-btn test-btn');
  b.append(h('b', null, `Alle durchgehen: ${p.t.name}`), h('span', null, p.sub));
  b.onclick = () => durchgehen(p.t, () => go('heute'));
  return [b];
}

// Stand des Fahrplans und die Schreibaufgabe dieser Woche, die nicht in die Tagesrunde passt
function planLines() {
  const s = planStand();
  if (!s) return [];
  const fehlt = [[s.themen, 'Thema', 'Themen'], [s.texte, 'Schreibaufgabe', 'Schreibaufgaben']].filter(x => x[0]).map(([n, ein, mehr]) => `${n} ${n === 1 ? ein : mehr}`);
  const out = [h('p', 'muted small plan-line', `Fahrplan: ${s.done} von ${s.total} geschafft, ${fehlt.length ? `${fehlt.join(' und ')} Rückstand` : 'du liegst im Plan'}`)];
  const p = s.schreiben && content.writing.find(w => w.id === s.schreiben);
  if (p) { const b = h('button', 'link plan-write', `Diese Woche: ${schreibZeile(p)}`); b.onclick = () => openWriting(p, () => go('heute')); out.push(b); }
  return out;
}

// Was die Kachel heute für die nächste Prüfung anbietet: { text, los } oder null. Ein Tipp führt genau dorthin.
function heuteDran(e) {
  const due = workDue(e), d = daysLeft(e);
  if (due && due.kurz) return { text: due.kurz, los: () => due.start(() => navigate('/heute', { replace: true })) };
  if (d > 1) return null;
  if (spickReady(e)) return { text: d === 0 ? 'Viel Erfolg! Spickzettel ansehen' : 'Spickzettel ansehen', los: () => go('spickzettel', e.id) };
  return d === 0 ? { text: 'Viel Erfolg!', los: () => go('pruefung', e.id) } : null; // ohne Themen gibt es keinen Spickzettel
}
function examMini() {
  const e = nextExam();
  const c = h('button', 'card exam-mini');
  if (!e) {
    const v = terminVorschlag(); // amtlicher Termin, führt zu den Terminen und zum Fahrplan
    c.append(h('span', 'eyebrow', 'Nächste Prüfung'), ...(v ? [h('b', 'two-lines', v.name), h('span', 'muted small', v.wann)] : [h('b', null, '+ Eintragen')]));
    c.onclick = () => (v ? go('pruefen') : go('pruefung', 'neu'));
    return c;
  }
  const d = daysLeft(e), dran = heuteDran(e);
  c.append(h('span', 'eyebrow', 'Nächste Prüfung'), h('b', 'cd-num', d === 0 ? 'Heute' : d === 1 ? 'Morgen' : `${d} Tage`), h('span', 'muted small two-lines', e.name));
  if (dran) { c.classList.add('breit'); c.append(h('span', 'mini-los', dran.text)); }
  c.onclick = dran ? dran.los : () => go('pruefung', e.id);
  return c;
}

// Umschalter unter „Weiter lernen“: Unterwegs (nur Kopf) oder Am Schreibtisch (Kopf und Papier). Bleibt gespeichert.
function placeToggle(onChange) {
  const seg = h('div', 'seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'Wo lernst du?');
  for (const [val, label, sub] of [['unterwegs', 'Unterwegs', 'nur Kopf-Aufgaben'], ['schreibtisch', 'Am Schreibtisch', 'mit Stift und Papier']]) {
    const on = (onTheGo() ? 'unterwegs' : 'schreibtisch') === val;
    const b = h('button', 'seg-btn' + (on ? ' on' : ''));
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(on));
    b.append(h('b', null, label), h('span', null, sub));
    b.onclick = () => { if (on) return; store.state.settings.place = val; store.save(); onChange(); };
    seg.append(b);
  }
  return seg;
}

function startDaily() {
  if (kennenRunde()) { starteKennen(); return; } // angefangen und unterbrochen
  const key = dayKey();
  let round = store.state.round;
  if (!round || round.date !== key) round = buildRound();
  else adaptRound(round);
  if (!round.items.length) { // kein Stoff (z. B. nur ein eigenes Fach ohne Karten): das ist kein geschafftes Tagesziel
    store.state.round = null; store.save();
    noTasks(); return;
  }
  runSession({
    items: round.items, round, riddle: round.riddle,
    onEnd: () => {
      const complete = round.idx >= round.items.length && (!round.riddle || round.riddle.done);
      if (!complete) { go('heute'); return; }
      finishDay(round);
      // Meilenstein-Animation (falls heute einer erreicht ist), danach das Ergebnis des Tages
      celebrateIfDue().finally(() => go('ergebnis'));
    },
  });
}

function noTasks() {
  const el = h('div', 'stack');
  el.append(h('h2', null, 'Für deine Fächer gibt es hier noch keine Aufgaben.'), h('p', 'muted', 'Leg eigenen Stoff an oder wähle weitere Fächer.'));
  const own = h('button', 'btn primary wide', 'Eigenen Stoff anlegen'); own.onclick = () => closeSheet(() => go('stoff'));
  const f = h('button', 'btn wide', 'Fächer wählen'); f.onclick = () => closeSheet(() => go('angaben'));
  el.append(own, f);
  openSheet(el);
}

// ---------- Bonusrunde (einmal am Tag, freiwillig) ----------
// state.bonus merkt sich die Runde wie state.round. Nach einer Pause geht es bei derselben Aufgabe weiter.
const bonusHeute = () => { const b = store.state.bonus; return b && b.date === dayKey() ? b : null; };
// Nach einer kurzen Runde (day.knapp) nur, wenn wieder etwas da ist, zum Beispiel neuer eigener Stoff
const bonusGeht = day => !day.bonus && (!day.knapp || !!bonusHeute() || nochDran());
function bonusText() {
  const b = bonusHeute();
  return b && b.idx ? `Bonusrunde · ${b.idx} von ${b.items.length} geschafft` : 'Bonusrunde · 5 Minuten, freiwillig';
}
function startBonus() {
  // App über Nacht offen: Der Tag hat gewechselt, heute kommt zuerst die Tagesrunde
  if (!(today0() && today0().done)) return startDaily();
  let r = bonusHeute();
  if (r) adaptRound(r); else r = buildRound({ bonus: true });
  if (!r.items.length) { store.state.bonus = null; store.save(); noTasks(); return; }
  runSession({
    items: r.items, round: r,
    onEnd: () => {
      const day = store.state.days[r.date]; // Tag, an dem die Runde begonnen hat
      if (r.idx >= r.items.length) { store.state.bonus = null; if (day) day.bonus = true; }
      store.save(); go('heute');
    },
  });
}

// ---------- Ergebnis ----------
// Minuten neben der Tagesrunde, z. B. „10 Minuten in Sprints und 12 Minuten im Abschluss-Test“. Schlüssel wie in focus.js und gp-daten.js
function extraText(day) {
  const teile = [['mit deiner Generalprobe', 0], ['in Sprints', 0], ['im Abschluss-Test', 0]];
  for (const [k, v] of Object.entries(day.extra || {})) teile[!k.startsWith('arbeit:') ? 0 : k.endsWith(':test') ? 2 : 1][1] += v;
  return teile.filter(x => x[1]).map(([wo, n]) => `${n} ${n === 1 ? 'Minute' : 'Minuten'} ${wo}`).join(' und ');
}
function resultView(key, day) {
  const today = keyToNum(key);
  const prev = previousDay(key);
  const box = h('div', 'stack fade-in');
  const extra = extraText(day);
  if (!day.total) { // nur Generalprobe, Korrektur oder Abschluss-Test, keine Tagesrunde
    const head = pageHead('Fertig für heute', { sub: extra + '.' });
    const m = h('div', 'done-mark'); m.append(h('span')); head.classList.add('center'); head.prepend(m);
    const ok = h('button', 'btn primary wide', 'Fertig'); ok.onclick = () => go('heute');
    box.append(head, ok); view.append(box);
    return;
  }
  if (day.kind === 'kennen') { kennenErgebnis(box, day); return; }
  const top = pageHead(day.kind === 'week' ? 'Wochen-Check geschafft' : 'Fertig für heute', { sub: `${day.correct} von ${day.total} richtig in etwa ${day.minutes} ${day.minutes === 1 ? 'Minute' : 'Minuten'}.${extra ? ` Dazu ${extra}.` : ''}` });
  top.classList.add('center');
  const mark = h('div', 'done-mark'); mark.append(h('span'));
  top.prepend(mark);
  box.append(top);

  // Vergleich mit dem letzten Mal
  const cmp = h('section', 'group');
  const rel = prev ? relDay(keyToNum(prev.key)) : '';
  cmp.append(h('h2', 'group-title', !prev ? 'Dein erster Tag' : rel === 'gestern' ? 'Im Vergleich zu gestern' : `Im Vergleich zum letzten Mal (${rel})`));
  const row = h('div', 'stat-row');
  // Prozent statt Anzahl: die Runden sind verschieden lang
  const pct = d => (d.total ? Math.round(d.correct / d.total * 100) : null);
  const now = pct(day), before = prev ? pct(prev) : null;
  row.append(stat('Richtige', now == null ? '–' : now + ' %', now != null && before != null ? now - before : null, true, ' %\u2011Punkte'));
  if (!kidMode()) {
    row.append(stat('Sek. pro Aufgabe', day.secs, prev && day.secs - prev.secs, false));
    if (day.span) row.append(stat('Längste gemerkte Reihe', day.span, prev && prev.span ? day.span - prev.span : null, true));
  }
  cmp.append(row);
  box.append(cmp);

  // Was heller geworden ist
  const gains = Object.keys(day.after || {})
    .map(id => ({ id, d: (day.after[id] || 0) - ((day.before || {})[id] || 0) }))
    .filter(x => x.d > 0 && content.byTopic[x.id]).sort((a, b) => b.d - a.d).slice(0, 3);
  if (gains.length) {
    const g = h('section', 'group');
    const list = h('div', 'card list');
    for (const x of gains) {
      const it = h('div', 'list-item');
      it.append(h('span', null, content.byTopic[x.id].name), h('span', 'delta up', `+${x.d} %`));
      list.append(it);
    }
    g.append(h('h2', 'group-title', 'Heller geworden'), list);
    box.append(g);
  }
  if (weekday(today) === 0) box.append(weekLine(today));
  if (day.riddle != null) box.append(h('p', 'muted center small', day.riddle ? 'Tagesrätsel gelöst.' : 'Das Tagesrätsel war heute knifflig. Jetzt kennst du die Lösung.'));

  if (day.knapp && !nochDran()) box.append(knappKarte());
  const hinweis = hinweisKarte('ergebnis', exportProgress); if (hinweis) box.append(hinweis);
  const ok = h('button', 'btn primary wide', 'Fertig');
  ok.onclick = () => go('heute');
  box.append(ok);
  if (bonusGeht(day)) {
    const bo = h('button', 'link', bonusText());
    bo.onclick = startBonus;
    const w = h('div', 'center'); w.append(bo); box.append(w);
  }
  const lq = kidMode() ? null : laterQuestion(dayNum());
  if (lq) box.append(laterCard(lq));
  view.append(box);
}

// Die Runde war kürzer, weil nicht mehr dran war: sagen, warum, und wie mehr dazukommt. Ist inzwischen etwas da, steht dort die Bonusrunde.
function knappKarte() {
  const c = h('div', 'card stack-s knapp');
  const own = h('button', 'btn wide', 'Eigenen Stoff anlegen'); own.onclick = () => go('stoff');
  c.append(h('p', null, 'Mehr ist heute nicht dran. Morgen kommen die nächsten Wiederholungen.'), own);
  // Nur, wenn es aus früheren Klassen noch Themen gibt
  if (profile().subjects.some(f => reviewCandidates(f).some(g => g.topics.some(t => !store.state.review.includes(t.id))))) {
    const w = h('button', 'btn wide', 'Themen zum Wiederholen dazunehmen'); w.onclick = () => go('wiederholen');
    c.append(w);
  }
  return c;
}

// Nach der Kennenlern-Runde: was dabei herauskam, ohne Punkte und Prozente
function kennenErgebnis(box, day) {
  const top = pageHead(ERGEBNIS_TITEL, { sub: ergebnisSatz(day.stufen || {}) }), mark = h('div', 'done-mark');
  mark.append(h('span')); top.classList.add('center'); top.prepend(mark);
  const hinweis = hinweisKarte('ergebnis', exportProgress), ok = h('button', 'btn primary wide', 'Fertig');
  ok.onclick = () => go('heute');
  box.append(top, h('p', 'muted center', 'Das war deine erste Tagesrunde. Deine Flamme brennt.'), ...(hinweis ? [hinweis] : []), ok);
  view.append(box);
}

// Sonntags: „Deine Woche“ in einer Zeile, der ganze Rückblick liegt unter Profil
function weekLine(today) {
  const w = weekReview(today);
  const g = h('section', 'group');
  const c = h('div', 'card stack-s');
  c.append(h('p', null, `${w.days} von 7 Tagen gelernt, ${w.tasks} verschiedene Aufgaben geübt.`));
  if (!kidMode()) { const b = h('button', 'btn small-btn', 'Wochenrückblick ansehen'); b.onclick = () => go('rueckblick'); c.append(b); }
  g.append(h('h2', 'group-title', 'Deine Woche'), c);
  return g;
}

// Eine kurze Frage aus der Einrichtung, höchstens eine am Tag
function laterCard(key) {
  const c = h('div', 'card stack-s');
  const row = h('div', 'row');
  const b = h('button', 'btn small-btn', 'Beantworten'); b.onclick = () => askLater(key);
  const no = h('button', 'link', 'Später'); no.onclick = () => { postponeLater(dayNum(), key); c.remove(); };
  row.append(b, no);
  c.append(h('p', 'eyebrow', 'Kurze Frage'), h('h3', null, LATER_TITLES[key]), row);
  return c;
}

function stat(label, value, delta, higherIsBetter, unit = '') {
  const s = h('div', 'stat');
  s.append(h('b', null, String(value)), h('span', null, label));
  if (delta != null && !Number.isNaN(delta) && delta !== 0) {
    const better = higherIsBetter ? delta > 0 : delta < 0;
    const d = h('div', 'delta ' + (better ? 'up' : 'down'), (delta > 0 ? '+' : '−') + Math.abs(delta) + unit);
    s.append(d);
  } else if (delta === 0) s.append(h('div', 'delta down', 'gleich'));
  return s;
}

// ---------- Texte ----------
function greeting() {
  const hr = new Date().getHours();
  const n = (store.state.profile && store.state.profile.name) ? ', ' + store.state.profile.name : '';
  return (hr < 11 ? 'Guten Morgen' : hr < 18 ? 'Hallo' : 'Guten Abend') + n;
}
function dateLabel(d) {
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}
function relDay(n) {
  const d = dayNum() - n;
  return d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`;
}
