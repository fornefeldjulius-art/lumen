// Lumen: Start, Navigation und Bildschirme.
import { store, dayNum, dayKey, keyToNum, weekday } from './store.js';
import { isUnlocked as lockOpen, showLock } from './lock.js';
import { loadContent, content, syncOwn } from './content.js';
import { renderOwn, renderOwnTopic } from './own.js';
import { renderExamEdit, migrateExamDate, nextExam, daysLeft, examList } from './exams.js';
import { renderTrainer, renderModule } from './trainer.js';
import { renderParents } from './kids.js';
import { kidMode, topicFach, topicChosen, visibleTopic, fachChosen } from './learn.js';
import { migrateToFsrs, buildRound, adaptRound, onTheGo, finishDay, previousDay, streak, topicStats, subjectStats, isUnlocked, refreshSet, refreshUnlocks, unlockHint, topicRec, weekTaskCount } from './learn.js';
import { renderAlbum } from './album.js';
import { openWriting, writingStatus } from './write.js';
import { parseDuel, receiveDuel, renderDuel } from './duel.js';
import { BrainMap } from './map.js';
import { runSession, deskList, pausedSession, resumePaused, dropPaused } from './session.js';
import { mistakesCard, renderMistakes, renderSearch, startExam, updateSnap, weekReviewCard, helpOnce } from './review.js';
import { renderHub, renderHelp, applyLook, backupReminder } from './hub.js';
import { focusLine, workCards, renderFocus } from './focus.js';
import { examTopics as examTopicsOf } from './learn.js';
import { startRouter, navigate, currentPath } from './nav.js';
import { h, openSheet, closeSheet, backBar } from './ui.js';
import { renderSetup, renderProfile, needsSetup, profile, fachName, laterQuestion, askLater, postponeLater, LATER_TITLES } from './profile.js';
const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
let current = 'heute';
let activeMap = null;
const ui = { go: (...a) => go(...a), openSheet: (...a) => openSheet(...a), closeSheet: after => closeSheet(after) };

// ---------- Start ----------
applyLook();
setInterval(applyLook, 60000);
if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyLook);
// Auf localhost nur mit ?sw, damit beim Entwickeln immer die neuesten Dateien laden.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && (!['localhost', '127.0.0.1'].includes(location.hostname) || location.search.includes('sw'))) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Lumen: Service Worker', e));
}
lockOpen().then(open => (open ? start() : showLock(start)));

async function start() {
  await store.load();
  applyLook(); // Schriftgröße und Darstellung aus dem Profil
  if (['localhost', '127.0.0.1'].includes(location.hostname)) window.__lumen = { store, content }; // nur für Tests
  try { await loadContent(); }
  catch (e) { view.textContent = 'Inhalte konnten nicht geladen werden.'; console.error(e); document.getElementById('app').hidden = false; return; }
  syncOwn(store.state.own);
  migrateExamDate();
  migrateToFsrs(); // alter Fortschritt → FSRS-Karten (einmalig)
  refreshUnlocks();
  updateSnap();
  document.getElementById('app').hidden = false;
  tabbar.querySelectorAll('.tab').forEach(b => b.onclick = () => go(b.dataset.tab));
  // Duell-Links (#duell=…) zuerst auswerten, dann normale Seiten (#/heute …)
  const duelHash = () => {
    if (!location.hash.startsWith('#duell=')) return false;
    const d = parseDuel(location.hash.slice(1));
    history.replaceState(null, '', '#/heute');
    if (d) receiveDuel(d, ui); else render('/heute');
    return true;
  };
  window.addEventListener('hashchange', duelHash);
  if (duelHash()) { startRouter(render); return; }
  if (needsSetup() && !(location.hash || '').startsWith('#/einrichtung')) history.replaceState(null, '', '#/einrichtung');
  startRouter(render);
}

const ROUTES = ['heute', 'karte', 'pruefen', 'mehr', 'album', 'duell', 'einrichtung', 'profil', 'angaben', 'stoff', 'pruefung', 'modul', 'eltern', 'fokus', 'fehler', 'suche', 'hilfe'];
const TABS = ['heute', 'karte', 'pruefen', 'album', 'profil', 'eltern'];
const TAB_OF = { mehr: 'profil', angaben: 'profil', stoff: 'profil', hilfe: 'profil', duell: 'profil', pruefung: 'pruefen', modul: 'pruefen', fokus: 'heute', fehler: 'heute', suche: 'heute' };
function go(tab, arg) { navigate('/' + tab + (arg ? '/' + encodeURIComponent(arg) : '')); }

function render(path) {
  const [, tabRaw, argRaw, sub] = path.split('/');
  let tab = tabRaw === 'zap' ? 'pruefen' : ROUTES.includes(tabRaw) ? tabRaw : 'heute';
  if (tab === 'mehr') tab = 'profil';
  const arg = argRaw ? decodeURIComponent(argRaw) : undefined;
  current = tab;
  document.body.classList.toggle('kid', kidMode());
  if (activeMap) { activeMap.destroy(); activeMap = null; }
  tabbar.querySelectorAll('.tab').forEach(b => { const on = b.dataset.tab === (TAB_OF[tab] || tab); b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  tabbar.classList.toggle('on-dark', tab === 'karte');
  view.className = 'view' + (tab === 'karte' ? ' full' : '');
  view.innerHTML = '';
  window.scrollTo(0, 0);
  tabbar.hidden = tab === 'einrichtung';
  ({ heute, karte, pruefen, modul: a => renderModule(view, a), album, pruefung: a => { renderExamEdit(view, a); addHelp('arbeit', 1); }, duell: id => renderDuel(view, id, ui), einrichtung: a => renderSetup(view, a), eltern: () => renderParents(view), fokus: () => renderFocus(view), profil: () => renderHub(view, ui), angaben: () => renderProfile(view), stoff: a => (a ? renderOwnTopic(view, a, sub) : renderOwn(view)), fehler: () => renderMistakes(view), suche: a => renderSearch(view, a || ''), hilfe: () => renderHelp(view) })[tab](arg);
  if (!TABS.includes(tab) && tab !== 'einrichtung' && !view.querySelector('.back')) view.prepend(backBar('/heute', 'Start'));
}

// Kurze Hilfe beim ersten Öffnen (erscheint nur einmal)
function addHelp(key, pos = 0) {
  const tip = helpOnce(key);
  if (!tip) return;
  const box = view.firstElementChild || view;
  box.insertBefore(tip, box.children[pos] || null);
}

// ---------- Heute ----------
// Startseite: großer Knopf „Weiter lernen“, Ring für das Tagesziel, nächste Prüfung mit Countdown.
function heute(arg) {
  const today = dayNum();
  const key = dayKey(today);
  const st = store.state;
  if (arg === 'los') {
    // nach dem schnellen Start: sofort die erste Aufgabe
    history.replaceState(null, '', '#/heute');
    setTimeout(startDaily, 0);
  }
  if (st.days[key] && st.days[key].done) return doneView(key);

  const box = h('div', 'stack fade-in');
  const kid = kidMode();
  box.append(headRow());

  const round = st.round && st.round.date === key ? st.round : null;
  const doneN = round ? round.results.length : 0;
  const totalN = round ? round.items.length : 0;
  const isWeek = round ? round.kind === 'week' : weekday(today) === 0 && weekTaskCount(today) >= 8;
  const mins = round ? round.minutes || profile().minutes : profile().minutes;

  const card = h('div', 'card stack go-card');
  const btn = h('button', 'btn primary wide go-btn');
  btn.append(h('b', null, kid ? 'Los geht’s ▶' : 'Weiter lernen'), h('span', null, round && doneN > 0 ? `${isWeek ? 'Wochen-Check' : 'Tagesrunde'} · ${doneN} von ${totalN} geschafft` : isWeek ? 'Wochen-Check · Sonntag' : `Tagesrunde · ca. ${mins} Minuten`));
  btn.onclick = startDaily;
  card.append(btn);
  if (!kid) card.append(placeToggle(() => go('heute')), focusLine(() => go('heute')));
  box.append(card);

  // Ring für das Tagesziel und nächste Prüfung mit Countdown
  const goal = h('div', 'goal-row');
  goal.append(goalRing(doneN, totalN, mins, false));
  if (!kid) goal.append(examMini());
  box.append(goal);

  for (const c of extras(today, kid)) box.append(c);

  const s = streak(today);
  const sl = h('p', 'muted small center');
  sl.textContent = s.days ? `Serie: ${s.days} ${s.days === 1 ? 'Tag' : 'Tage'} · ${s.restThisWeek ? 'Ruhetag diese Woche genutzt' : 'Ein Ruhetag pro Woche ist frei'}` : 'Ein Ruhetag pro Woche ist immer drin. Kein Druck.';
  box.append(sl);
  view.append(box);
}

function headRow() {
  const head = h('div', 'head-row');
  const t = h('div', 'stack-s');
  t.append(h('p', 'eyebrow', dateLabel(new Date())), h('h1', null, greeting()));
  const search = h('button', 'icon-round', '⌕');
  search.setAttribute('aria-label', 'Suche');
  search.onclick = () => go('suche');
  head.append(t);
  if (!kidMode()) head.append(search);
  return head;
}

// Ring: Anteil der heutigen Runde (fertig = voller Ring)
function goalRing(doneN, totalN, mins, complete) {
  const c = h('div', 'card goal-card');
  const frac = complete ? 1 : totalN ? doneN / totalN : 0;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('class', 'ring'); svg.setAttribute('aria-hidden', 'true');
  const mk = (cls, dash) => { const ci = document.createElementNS(NS, 'circle'); ci.setAttribute('cx', '32'); ci.setAttribute('cy', '32'); ci.setAttribute('r', '27'); ci.setAttribute('class', cls); if (dash != null) { ci.setAttribute('stroke-dasharray', `${dash} 200`); ci.setAttribute('transform', 'rotate(-90 32 32)'); } return ci; };
  const L = 2 * Math.PI * 27;
  svg.append(mk('ring-bg'), mk('ring-fg', (frac * L).toFixed(1)));
  const wrap = h('div', 'ring-wrap'); wrap.append(svg, h('span', 'ring-pct', Math.round(frac * 100) + ' %'));
  const txt = h('div', 'stack-s'); txt.style.gap = '2px';
  txt.append(h('span', 'eyebrow', 'Tagesziel'), h('b', null, complete ? 'Geschafft' : `${mins} Minuten`), h('span', 'muted small', complete ? 'Für heute erledigt.' : totalN ? `${doneN} von ${totalN} Aufgaben` : 'Noch nicht angefangen'));
  c.append(wrap, txt);
  c.setAttribute('aria-label', `Tagesziel: ${Math.round(frac * 100)} Prozent`);
  return c;
}

function examMini() {
  const e = nextExam();
  const c = h('button', 'card exam-mini');
  if (!e) { c.append(h('span', 'eyebrow', 'Prüfung'), h('b', null, '+ Eintragen'), h('span', 'muted small', 'Lumen zählt die Tage')); c.onclick = () => go('pruefung', 'neu'); return c; }
  const d = daysLeft(e);
  c.append(h('span', 'eyebrow', 'Nächste Prüfung'), h('b', 'cd-num', d === 0 ? 'Heute' : d === 1 ? 'Morgen' : `${d} Tage`), h('span', 'muted small ellip', e.name));
  c.onclick = () => go('pruefen');
  return c;
}

// Karten unter dem Knopf: Pause, Arbeits-Modus, Schreibtisch, Fehlerheft, Wochenrückblick, Später-Frage, Backup
function extras(today, kid) {
  const out = [];
  const pz = pausedSession();
  if (pz) {
    const c = h('div', 'card stack-s paused-card');
    c.append(h('p', 'eyebrow', 'Pausiert'), h('h3', null, pz.label), h('p', 'muted small', `${pz.idx} von ${pz.items.length} geschafft. Es geht genau dort weiter.`));
    const row = h('div', 'row');
    const b = h('button', 'btn primary', 'Fortsetzen'); b.style.flex = '1';
    b.onclick = () => resumePaused(() => go('heute'));
    const x = h('button', 'btn', 'Verwerfen'); x.onclick = () => { dropPaused(); go('heute'); };
    row.append(b, x); c.append(row); out.push(c);
  }
  if (kid) return out;
  const work = workCards(() => go('heute'));
  out.push(...work);
  if (work.length) { const tip = helpOnce('arbeit'); if (tip) out.push(tip); }
  const desk = deskList().filter(id => content.tasks[id]);
  if (desk.length) {
    const dc = h('div', 'card stack-s desk-card');
    const dt = h('div', 'spread'); dt.append(h('h3', null, '✎ Für den Schreibtisch'), h('span', 'pill', String(desk.length)));
    dc.append(dt, h('p', 'muted small', onTheGo() ? 'Papier-Aufgaben für später. Wenn du Stift und Papier hast, geht es hier weiter.' : 'Papier-Aufgaben, die du auf später gelegt hast. Stift und Papier bereitlegen.'));
    const db = h('button', 'btn wide', 'Jetzt am Schreibtisch üben');
    db.onclick = () => runSession({ items: desk.map(id => ({ id, kind: 'desk' })), desk: true, onEnd: () => go('heute') });
    dc.append(db);
    out.push(dc);
  }
  const mc = mistakesCard(); if (mc) out.push(mc);
  const wr = weekReviewCard(today); if (wr) out.push(wr);
  const lq = laterQuestion(today);
  if (lq) {
    const c = h('div', 'card stack-s later-card');
    c.append(h('p', 'eyebrow', 'Kurze Frage'), h('h3', null, LATER_TITLES[lq]), h('p', 'muted small', 'Damit passt Lumen besser zu dir. Dauert ein paar Sekunden.'));
    const row = h('div', 'row');
    const b = h('button', 'btn primary', 'Beantworten'); b.style.flex = '1'; b.onclick = () => askLater(lq);
    const no = h('button', 'btn', 'Später'); no.onclick = () => { postponeLater(today); go('heute'); };
    row.append(b, no); c.append(row); out.push(c);
  }
  const bk = backupReminder(today); if (bk) out.push(bk);
  return out;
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
  const key = dayKey();
  let round = store.state.round;
  if (!round || round.date !== key) round = buildRound();
  else adaptRound(round);
  runSession({
    items: round.items, round, riddle: round.riddle,
    onEnd: () => {
      const complete = round.idx >= round.items.length && (!round.riddle || round.riddle.done);
      if (complete) finishDay(round);
      go('heute');
    },
  });
}

function doneView(key) {
  const st = store.state;
  const day = st.days[key];
  const prev = previousDay(key);
  const box = h('div', 'stack fade-in');
  box.append(headRow());
  const top = h('div', 'stack-s center');
  const mark = h('div', 'done-mark'); mark.append(h('span'));
  top.append(mark, h('h1', null, day.kind === 'week' ? 'Wochen-Check geschafft' : 'Fertig für heute'), h('p', 'muted', `${day.correct} von ${day.total} richtig in etwa ${day.minutes} ${day.minutes === 1 ? 'Minute' : 'Minuten'}.`));
  box.append(top);
  if (day.kind === 'week') {
    const today = keyToNum(key);
    const daysDone = Object.keys(st.days).filter(k => keyToNum(k) > today - 7 && st.days[k].done).length;
    const answered = Object.values(st.tasks).filter(r => r.last != null && r.last > today - 7).length;
    const wk = h('div', 'card stack-s');
    wk.append(h('p', 'eyebrow', 'Deine Woche'), h('p', null, `${daysDone} von 7 Tagen gelernt · ${answered} verschiedene Aufgaben geübt.`));
    wk.append(h('p', 'muted small', 'Was heute noch falsch war, kommt morgen wieder dran.'));
    box.append(wk);
  }

  // Vergleich mit dem gestrigen Ich
  const cmp = h('div', 'stack-s');
  const rel = prev ? relDay(keyToNum(prev.key)) : '';
  cmp.append(h('p', 'eyebrow', !prev ? 'Dein erster Tag' : rel === 'gestern' ? 'Du im Vergleich zu gestern' : `Im Vergleich zur letzten Runde (${rel})`));
  const row = h('div', 'stat-row');
  row.append(stat('Richtige', day.correct, prev && day.correct - prev.correct, true));
  row.append(stat('Sek. pro Aufgabe', day.secs, prev && day.secs - prev.secs, false));
  row.append(stat('Gedächtnisspanne', day.span || '–', prev && day.span && prev.span ? day.span - prev.span : null, true));
  cmp.append(row);
  box.append(cmp);

  // Was heller geworden ist
  const gains = Object.keys(day.after || {})
    .map(id => ({ id, d: (day.after[id] || 0) - ((day.before || {})[id] || 0) }))
    .filter(x => x.d > 0 && content.byTopic[x.id]).sort((a, b) => b.d - a.d).slice(0, 5);
  if (gains.length) {
    const c = h('div', 'card');
    c.append(h('p', 'eyebrow', 'Heller geworden'));
    const list = h('div', 'list');
    for (const g of gains) {
      const it = h('div', 'list-item');
      it.append(h('span', null, content.byTopic[g.id].name), h('span', 'delta up', `+${g.d} %`));
      list.append(it);
    }
    c.append(list);
    box.append(c);
  }
  if (day.riddle != null) box.append(h('p', 'muted center small', day.riddle ? 'Tagesrätsel gelöst.' : 'Das Tagesrätsel war heute knifflig. Die Lösung steckt jetzt in deinem Kopf.'));
  const goal = h('div', 'goal-row');
  goal.append(goalRing(day.total, day.total, day.minutes, true));
  if (!kidMode()) goal.append(examMini());
  box.append(goal);
  for (const c of extras(keyToNum(key), kidMode())) box.append(c);

  const s = streak();
  box.append(h('p', 'center', `Serie: ${s.days} ${s.days === 1 ? 'Tag' : 'Tage'}`));
  box.append(h('p', 'muted center', 'Leg das Handy ruhig weg. Morgen geht es weiter.'));
  if (!day.bonus && !(st.bonus && st.bonus.date === key)) {
    const bo = h('button', 'btn wide', 'Bonusrunde · 5 Minuten, freiwillig');
    bo.onclick = () => {
      const r = buildRound({ bonus: true });
      runSession({ items: r.items, onEnd: () => { day.bonus = true; store.save(); go('heute'); } });
    };
    box.append(bo);
  } else box.append(h('p', 'muted small center', 'Bonusrunde erledigt. Mehr gibt es heute nicht, und das ist gut so.'));
  view.append(box);
}

function stat(label, value, delta, higherIsBetter) {
  const s = h('div', 'stat');
  s.append(h('b', null, String(value)), h('span', null, label));
  if (delta != null && !Number.isNaN(delta) && delta !== 0) {
    const better = higherIsBetter ? delta > 0 : delta < 0;
    const d = h('div', 'delta ' + (better ? 'up' : 'down'), (delta > 0 ? '+' : '') + delta);
    s.append(d);
  } else if (delta === 0) s.append(h('div', 'delta down', 'gleich'));
  return s;
}

// ---------- Karte ----------
function karte() {
  const wrap = h('div', 'map-wrap fade-in');
  const cv = h('canvas');
  const head = h('div', 'map-head');
  head.append(h('h2', null, 'Deine Karte'));
  const sub = h('p'); head.append(sub);
  const fit = h('button', 'map-fit', 'Alles zeigen');
  // andere Fächer sind ausgeblendet; der Schalter zeigt sie grau
  const showAll = !!store.state.settings.showAll;
  const allBtn = h('button', 'map-fit map-all', showAll ? 'Nur meine Fächer' : 'Alle Fächer zeigen');
  allBtn.setAttribute('aria-pressed', String(showAll));
  allBtn.onclick = () => { store.state.settings.showAll = !showAll; store.save(); redrawMap(wrap); };
  const legend = h('div', 'map-legend');
  for (const [cls, label] of [['lg-glow', 'gut und frisch'], ['lg-grey', 'verblasst'], ['lg-due', 'fällig']]) {
    const sp = h('span'); sp.append(h('i', cls), document.createTextNode(label)); legend.append(sp);
  }
  const back = backBar('/heute', 'Start'); back.classList.add('map-back');
  wrap.append(cv, back, head, fit, allBtn, legend);
  const tip = helpOnce('karte', true); if (tip) wrap.append(tip);
  view.append(wrap);
  requestAnimationFrame(() => {
    activeMap = new BrainMap(cv, { interactive: true, showAll, onTap: n => (n.off ? addFachSheet(n, wrap) : n.kind === 'subject' && activeMap.topicVis() < 0.5 ? activeMap.zoomTo(n) : nodeSheet(n.id)) });
    window.__lumenMap = activeMap;
    const c = activeMap.litCount();
    sub.textContent = `${c.lit} von ${c.total} Punkten leuchten · ${activeMap.topicVis() < 0.5 ? 'Tippe auf einen Bereich oder zoome hinein' : 'Tippe auf einen Punkt'}`;
    fit.onclick = () => activeMap.fit(true);
  });
}

function redrawMap(wrap) {
  if (activeMap) { activeMap.destroy(); activeMap = null; }
  wrap.remove();
  karte();
}

// Tipp auf ein graues Fach: „Fach hinzufügen?“
function addFachSheet(n, wrap) {
  const topics = n.kind === 'subject' ? content.topics.filter(t => t.subject === n.id && visibleTopic(t) && !topicChosen(t)) : [content.byTopic[n.id]];
  const fs = [...new Set(topics.map(topicFach).filter(Boolean))];
  if (!fs.length) return;
  const el = h('div', 'stack');
  el.append(h('h2', null, 'Fach hinzufügen?'), h('p', 'muted', `${fs.map(fachName).join(', ')} ${fs.length > 1 ? 'sind' : 'ist'} nicht in deinen Fächern. Hinzugefügte Fächer kommen in deine Tagesrunde.`));
  for (const f of fs) {
    const b = h('button', 'btn primary wide', `${fachName(f)} hinzufügen`);
    b.onclick = () => { const p = profile(); if (!p.subjects.includes(f)) p.subjects.push(f); store.save(); closeSheet(); redrawMap(wrap); };
    el.append(b);
  }
  const no = h('button', 'btn wide', 'Abbrechen'); no.onclick = () => closeSheet();
  el.append(no);
  openSheet(el);
}

function nodeSheet(id) {
  if (content.bySubject[id]) return subjectSheet(id);
  const t = content.byTopic[id];
  const s = topicStats(id);
  const el = h('div', 'stack');
  const head = h('div', 'stack-s');
  head.append(h('p', 'eyebrow', content.bySubject[t.subject].name), h('h2', null, t.name));
  el.append(head);
  const kv = h('div', 'kv');
  kv.append(kvItem(Math.round(s.brightness * 100) + ' %', 'Stand'));
  kv.append(kvItem(String(topicRec(id).R), 'Wert'));
  kv.append(kvItem(s.last == null ? 'noch nie' : relDay(s.last), 'zuletzt geübt'));
  kv.append(kvItem(String(s.due), s.due === 1 ? 'Aufgabe fällig' : 'Aufgaben fällig'));
  el.append(kv);
  if (s.faded) el.append(h('p', 'muted small', 'Dieser Punkt verblasst. Eine kurze Wiederholung bringt ihn zurück.'));
  if (t.special === 'riddle') el.append(h('p', 'muted small', 'Jeden Tag kommt ein neues Rätsel in der Tagesrunde.'));
  const b = h('button', 'btn primary wide', 'Lernmodus · 5 Aufgaben');
  b.disabled = !(content.taskList[id] || []).length;
  b.onclick = () => practice(id, 5);
  el.append(b);
  if (!t.special && !kidMode() && (content.taskList[id] || []).length >= 4) {
    const ex = h('button', 'btn wide', 'Prüfungsmodus · 10 Aufgaben mit Timer');
    const back = currentPath() || '/karte';
    ex.onclick = () => closeSheet(() => startExam([t], t.name, back));
    el.append(ex, h('p', 'muted small', 'Lernmodus mit Tipps und Erklärungen. Prüfungsmodus ohne Hilfen, mit Auswertung am Ende.'));
  }
  openSheet(el);
}

function subjectSheet(sid) {
  const subj = content.bySubject[sid];
  const s = subjectStats(sid);
  const el = h('div', 'stack');
  const head = h('div', 'stack-s');
  head.append(h('p', 'eyebrow', 'Hauptpunkt'), h('h2', null, subj.name), h('p', 'muted', `Durchschnitt ${Math.round(s.brightness * 100)} % · ${s.due} fällig`));
  el.append(head);
  const list = h('div', 'list');
  for (const t of content.topics.filter(x => x.subject === sid)) {
    const it = h('div', 'list-item');
    if (isUnlocked(t.id)) {
      const st = topicStats(t.id);
      const left = h('div', 'row');
      const dot = h('span', 'glowdot');
      dot.style.background = st.fresh ? '#C9D3E6' : st.faded ? '#8A94A6' : '#6EA8FF';
      dot.style.boxShadow = !st.fresh && !st.faded ? `0 0 ${4 + 10 * st.brightness}px rgba(110,168,255,${0.3 + st.brightness * 0.6})` : 'none';
      left.append(dot, h('span', null, t.name));
      it.append(left, h('span', 'pct', Math.round(st.brightness * 100) + ' %'));
      it.style.cursor = 'pointer';
      it.onclick = () => nodeSheet(t.id);
    } else {
      it.append(h('span', 'muted', t.name), h('span', 'muted small', 'erscheint nach ' + unlockHint(t.id)));
    }
    list.append(it);
  }
  el.append(list);
  openSheet(el);
}

function kvItem(v, l) { const d = h('div'); d.append(h('b', null, v), h('span', null, l)); return d; }

function practice(topicId, n, items) {
  const list = items || refreshSet(topicId, n);
  if (!list.length) return;
  const back = currentPath() || '/heute';
  const t = content.byTopic[topicId];
  closeSheet(() => runSession({ items: list, pause: { label: t ? t.name : 'Üben' }, onEnd: () => navigate(back) }));
}

// ---------- Album ----------
function album() {
  renderAlbum(view, { openSheet });
  addHelp('album', 1);
}

// ---------- Prüfungen ----------
function pruefen() {
  renderTrainer(view);
  addHelp('pruefen', 1);
  // Prüfungsmodus für jede eingetragene Prüfung mit Themen
  const list = store.state.exams.filter(e => (daysLeft(e) == null || daysLeft(e) >= 0));
  const box = view.firstElementChild;
  if (!list.length || !box) return;
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, 'Probeprüfung'), h('p', 'muted small', 'Prüfungsmodus: Timer, keine Hilfen, Auswertung am Ende.'));
  for (const e of list.slice(0, 4)) {
    const topics = examTopicsOf(e);
    const b = h('button', 'btn wide', `${e.name} · 12 Aufgaben`);
    b.disabled = !topics.length;
    b.onclick = () => startExam(topics, e.name, '/pruefen', 12);
    c.append(b);
  }
  const anchor = box.querySelector('.card');
  if (anchor) anchor.after(c); else box.append(c);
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
