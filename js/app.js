// Lumen: Start, Navigation und Bildschirme.
import { store, dayNum, dayKey, keyToNum, weekday } from './store.js';
import { isUnlocked as lockOpen, showLock } from './lock.js';
import { loadContent, content } from './content.js';
import { buildRound, finishDay, previousDay, streak, topicStats, subjectStats, isUnlocked, refreshSet, refreshUnlocks, unlockHint, topicRec, weekTaskCount } from './learn.js';
import { renderAlbum, albumCounts } from './album.js';
import { openWriting, writingStatus } from './write.js';
import { parseDuel, receiveDuel, renderDuel, startNewDuel, duelList, duelStatus } from './duel.js';
import { BrainMap } from './map.js';
import { runSession } from './session.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
let current = 'heute';
let activeMap = null;
const ui = { go: (...a) => go(...a), openSheet: (...a) => openSheet(...a), closeSheet: () => closeSheet() };

// ---------- Start ----------
applyTheme();
setInterval(applyTheme, 60000);
// Auf localhost nur mit ?sw, damit beim Entwickeln immer die neuesten Dateien laden.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && (!['localhost', '127.0.0.1'].includes(location.hostname) || location.search.includes('sw'))) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Lumen: Service Worker', e));
}
if (lockOpen()) start(); else showLock(start);

async function start() {
  store.load();
  try { await loadContent(); }
  catch (e) { view.textContent = 'Inhalte konnten nicht geladen werden.'; console.error(e); document.getElementById('app').hidden = false; return; }
  refreshUnlocks();
  document.getElementById('app').hidden = false;
  tabbar.querySelectorAll('.tab').forEach(b => b.onclick = () => go(b.dataset.tab));
  const hash = location.hash.slice(1);
  const duel = hash.startsWith('duell=') ? parseDuel(hash) : null;
  window.addEventListener('hashchange', () => {
    const d = location.hash.startsWith('#duell=') ? parseDuel(location.hash.slice(1)) : null;
    if (d) receiveDuel(d, ui);
  });
  if (duel) { receiveDuel(duel, ui); return; }
  go(['heute', 'karte', 'zap', 'mehr', 'album'].includes(hash) ? hash : 'heute');
}

function applyTheme() {
  const hr = new Date().getHours();
  const dark = hr >= 20 || hr < 6;
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]').setAttribute('content', dark ? '#0B1630' : '#F5F7FA');
}

function go(tab, arg) {
  current = tab;
  if (activeMap) { activeMap.destroy(); activeMap = null; }
  closeSheet();
  history.replaceState(null, '', '#' + (tab === 'duell' ? 'heute' : tab));
  tabbar.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === ({ album: 'mehr', duell: 'heute' }[tab] || tab)));
  tabbar.classList.toggle('on-dark', tab === 'karte');
  view.className = 'view' + (tab === 'karte' ? ' full' : '');
  view.innerHTML = '';
  window.scrollTo(0, 0);
  ({ heute, karte, zap, mehr, album, duell: id => renderDuel(view, id, ui) })[tab](arg);
}

// ---------- Heute ----------
function heute() {
  const today = dayNum();
  const key = dayKey(today);
  const st = store.state;
  if (st.days[key] && st.days[key].done) return doneView(key);

  const box = h('div', 'stack fade-in');
  const head = h('div', 'stack-s');
  head.append(h('p', 'eyebrow', dateLabel(new Date())), h('h1', null, greeting()));
  box.append(head);

  // kleine Karte als Fortschritts-Fenster
  const hero = h('div', 'card navy hero-map');
  const cv = h('canvas');
  hero.append(cv);
  const label = h('span', 'hero-label');
  hero.append(label);
  hero.onclick = () => go('karte');
  box.append(hero);

  const round = st.round && st.round.date === key ? st.round : null;
  const doneN = round ? round.results.length : 0;
  const isWeek = round ? round.kind === 'week' : weekday(today) === 0 && weekTaskCount(today) >= 8;
  const card = h('div', 'card stack');
  const top = h('div', 'spread');
  top.append(h('h2', null, isWeek ? 'Wochen-Check' : 'Tagesrunde'), h('span', 'pill', '15 Aufgaben · ca. 12 Min.'));
  card.append(top);
  if (isWeek && !(round && doneN > 0)) {
    card.append(h('p', 'muted', 'Sonntag: Aufgaben aus allem, was du diese Woche gelernt hast. Was noch wackelt, kommt zuerst.'));
  } else if (round && doneN > 0) {
    const bar = h('div', 'bar'); const i = h('i'); i.style.width = (doneN / round.items.length * 100) + '%'; bar.append(i);
    card.append(bar, h('p', 'muted small', `${doneN} von ${round.items.length} geschafft. Du machst genau dort weiter.`));
  } else {
    card.append(h('p', 'muted', 'Wiederholen, Schwachstellen stärken, etwas Neues. Deutsch bekommt Vorrang.'));
  }
  const btn = h('button', 'btn primary wide', round && doneN > 0 ? 'Weiterlernen' : isWeek ? 'Wochen-Check starten' : 'Runde starten');
  btn.onclick = startDaily;
  card.append(btn);
  box.append(card);

  const riddle = h('div', 'card riddle-card stack-s');
  riddle.append(h('span', 'riddle-badge', 'Tagesrätsel'), h('p', 'muted', 'Wartet am Ende der Runde auf dich.'));
  box.append(riddle);

  box.append(duelCard());

  const s = streak(today);
  const sl = h('p', 'muted small center');
  sl.textContent = s.days ? `Serie: ${s.days} ${s.days === 1 ? 'Tag' : 'Tage'} · ${s.restThisWeek ? 'Ruhetag diese Woche genutzt' : 'Ein Ruhetag pro Woche ist frei'}` : 'Ein Ruhetag pro Woche ist immer drin. Kein Druck.';
  box.append(sl);
  view.append(box);

  requestAnimationFrame(() => {
    activeMap = new BrainMap(cv, { interactive: false, labels: true, rotate: true });
    const c = activeMap.litCount();
    label.textContent = c.lit ? `${c.lit} von ${c.total} Punkten leuchten` : 'Deine Karte wartet auf das erste Licht';
  });
}

function startDaily() {
  const key = dayKey();
  let round = store.state.round;
  if (!round || round.date !== key) round = buildRound();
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

  const s = streak();
  box.append(h('p', 'center', `Serie: ${s.days} ${s.days === 1 ? 'Tag' : 'Tage'}`));
  box.append(h('p', 'muted center', 'Leg das Handy ruhig weg. Morgen geht es weiter.'));
  const map = h('button', 'btn wide', 'Karte ansehen');
  map.onclick = () => go('karte');
  box.append(map);
  const cnt = albumCounts();
  const alb = h('button', 'btn wide', `Wissensalbum · ${cnt[1] + cnt[2] + cnt[3] + cnt[4]} Karten`);
  alb.onclick = () => go('album');
  box.append(alb);
  box.append(duelCard());
  const free = h('button', 'link', 'Frei üben');
  free.onclick = () => go('karte');
  const fw = h('div', 'center'); fw.append(free);
  box.append(fw);
  view.append(box);
}

function duelCard() {
  const c = h('div', 'card stack-s');
  const open = duelList().filter(d => d.role === 'b' && !d.b);
  const top = h('div', 'spread');
  top.append(h('h3', null, 'Duell'), h('span', 'pill', '8 Aufgaben'));
  c.append(top);
  if (open.length) {
    for (const d of open.slice(0, 2)) {
      const b = h('button', 'btn primary wide', `${d.a.n} wartet auf dich`);
      b.onclick = () => go('duell', d.id);
      c.append(b);
    }
  } else {
    c.append(h('p', 'muted small', 'Fordere eine Freundin oder einen Freund heraus: dieselben Aufgaben, wer hat mehr richtig?'));
    const b = h('button', 'btn wide', 'Duell starten');
    b.onclick = () => startNewDuel(ui);
    c.append(b);
  }
  return c;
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
  const legend = h('div', 'map-legend');
  legend.innerHTML = '<span><i style="background:#6EA8FF;box-shadow:0 0 8px #6EA8FF"></i>gut und frisch</span><span><i style="background:#8A94A6"></i>verblasst</span><span><i style="border:1px dashed #C9D3E6"></i>fällig</span>';
  wrap.append(cv, head, fit, legend);
  view.append(wrap);
  requestAnimationFrame(() => {
    activeMap = new BrainMap(cv, { interactive: true, onTap: n => nodeSheet(n.id) });
    window.__lumenMap = activeMap;
    const c = activeMap.litCount();
    sub.textContent = `${c.lit} von ${c.total} Punkten leuchten · Tippe auf einen Punkt`;
    fit.onclick = () => activeMap.fit(true);
  });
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
  const b = h('button', 'btn primary wide', 'Auffrischen · 5 Aufgaben');
  b.disabled = !(content.taskList[id] || []).length;
  b.onclick = () => practice(id, 5);
  el.append(b);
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
  closeSheet();
  const list = items || refreshSet(topicId, n);
  if (!list.length) return;
  runSession({ items: list, onEnd: () => go(current) });
}

// ---------- ZAP ----------
function zap() {
  const st = store.state;
  const box = h('div', 'stack fade-in');
  box.append(h('p', 'eyebrow', 'ZP10 NRW · Mittlerer Schulabschluss'), h('h1', null, 'ZAP-Training'));

  const cd = h('div', 'card navy stack-s');
  const date = st.settings.examDate;
  if (date) {
    const days = keyToNum(date) - dayNum();
    cd.append(h('div', 'countdown', days > 0 ? String(days) : days === 0 ? 'Heute' : '–'));
    cd.append(h('p', null, days > 0 ? (days === 1 ? 'Tag bis zur ersten Prüfung' : 'Tage bis zur ersten Prüfung') : days === 0 ? 'Viel Erfolg. Du bist vorbereitet.' : 'Die Prüfung liegt hinter dir.'));
  } else {
    cd.append(h('h2', null, 'Wann ist deine Prüfung?'), h('p', null, 'Stell das Datum ein, dann zählt Lumen die Tage.'));
  }
  const row = h('div', 'row');
  const inp = h('input', 'date-input'); inp.type = 'date'; inp.value = date || '';
  inp.style.flex = '1';
  inp.onchange = () => { st.settings.examDate = inp.value; store.save(); go('zap'); };
  row.append(inp);
  cd.append(row);
  box.append(cd);

  // Deutsch
  const d = zapSection('Deutsch', 'Teil 1 Leseverstehen, Teil 2 Wahlaufgabe 4a oder 4b. Ein Rechtschreibwörterbuch ist erlaubt.', 'de');
  d.append(writingBlock('de'));
  box.append(d);
  // Mathe Teil 1
  const m = zapSection('Mathe · Teil 1', 'Ohne Taschenrechner und Formelsammlung, nur Zirkel und Geodreieck.', 'ma', t => !t.part);
  const kb = h('button', 'btn primary wide', 'Kopfrechen-Modus · 10 Aufgaben');
  kb.onclick = () => practice('ma-kopf', 10);
  m.insertBefore(kb, m.children[1]);
  box.append(m);
  box.append(zapSection('Mathe · Teil 2', 'Mit Taschenrechner und Formelsammlung. Funktionen, Trigonometrie, Statistik.', 'ma', t => t.part === 2));
  // Englisch
  const e = zapSection('Englisch', 'Teil 1 Hörverstehen, Teil 2 Leseverstehen, Wortschatz und Schreiben. Bezugsländer: Großbritannien und Kanada. Keine Wörterbücher.', 'en');
  e.append(writingBlock('en'));
  box.append(e);
  view.append(box);
}

function writingBlock(subject) {
  const wrap = h('div', 'stack-s');
  wrap.append(h('p', 'eyebrow', subject === 'en' ? 'Writing · mit Musterlösung' : 'Freies Schreiben · mit Musterlösung'));
  const list = h('div', 'list');
  for (const p of content.writing.filter(x => x.subject === subject)) {
    const it = h('div', 'list-item');
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('span', null, p.title), h('span', 'pct', `${p.label} · ${writingStatus(p.id)}`));
    const b = h('button', 'btn', 'Schreiben');
    b.style.minHeight = '44px'; b.style.padding = '8px 14px';
    b.onclick = () => openWriting(p, () => go('zap'));
    it.append(left, b);
    list.append(it);
  }
  wrap.append(list);
  return wrap;
}

function zapSection(title, note, sid, filter = () => true) {
  const c = h('div', 'card stack');
  const head = h('div', 'stack-s');
  head.append(h('h2', null, title), h('p', 'muted small', note));
  c.append(head);
  const list = h('div', 'list');
  for (const t of content.topics.filter(x => x.subject === sid && isUnlocked(x.id) && filter(x))) {
    const it = h('div', 'list-item');
    const st = topicStats(t.id);
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('span', null, t.name), h('span', 'pct', `${Math.round(st.brightness * 100)} %${st.due ? ' · ' + st.due + ' fällig' : ''}`));
    const b = h('button', 'btn', 'Üben');
    b.style.minHeight = '44px'; b.style.padding = '8px 16px';
    b.onclick = () => practice(t.id, 8);
    it.append(left, b);
    list.append(it);
  }
  const locked = content.topics.filter(x => x.subject === sid && !isUnlocked(x.id) && filter(x));
  c.append(list);
  if (locked.length) c.append(h('p', 'muted small', `${locked.length} weitere Themen erscheinen, sobald die Grundlagen leuchten: ${locked.map(t => t.name).join(', ')}.`));
  return c;
}

// ---------- Album ----------
function album() {
  renderAlbum(view, { onBack: () => go('mehr'), openSheet });
}

// ---------- Mehr ----------
function mehr() {
  const st = store.state;
  const box = h('div', 'stack fade-in');
  box.append(h('h1', null, 'Mehr'));
  const cnt = albumCounts();
  const alb = h('div', 'card stack');
  const ah = h('div', 'spread'); ah.append(h('h2', null, 'Wissensalbum'), h('span', 'pill', `${cnt[1] + cnt[2] + cnt[3] + cnt[4]} Karten`));
  alb.append(ah, h('p', 'muted small', `Grau ${cnt[1]} · Silber ${cnt[2]} · Dunkelblau ${cnt[3]} · Gold ${cnt[4]}`));
  const ab = h('button', 'btn wide', 'Album öffnen'); ab.onclick = () => go('album');
  alb.append(ab);
  box.append(alb);

  const save = h('div', 'card stack');
  save.append(h('h2', null, 'Fortschritt sichern'));
  save.append(h('p', 'muted small', 'Dein Fortschritt liegt nur auf diesem Gerät. Exportiere ihn ab und zu als Datei, dann geht nichts verloren.'));
  const ex = h('button', 'btn primary wide', 'Fortschritt exportieren');
  ex.onclick = exportProgress;
  const im = h('button', 'btn wide', 'Fortschritt importieren');
  const file = h('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  im.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const text = await f.text();
      if (!confirm('Den Fortschritt auf diesem Gerät durch die Datei ersetzen?')) return;
      store.importText(text);
      localStorage.removeItem('lumen.layout.v2');
      alert('Fortschritt importiert.');
      location.reload();
    } catch (e) { alert('Diese Datei konnte nicht gelesen werden.'); }
    file.value = '';
  };
  save.append(ex, im, file);
  box.append(save);

  const dl = duelList();
  if (dl.length) {
    const dc = h('div', 'card stack-s');
    dc.append(h('h2', null, 'Duelle'));
    const list = h('div', 'list');
    for (const d of dl.slice(0, 6)) {
      const it = h('div', 'list-item'); it.style.cursor = 'pointer';
      it.append(h('span', 'small', duelStatus(d)), h('span', 'pct', '›'));
      it.onclick = () => go('duell', d.id);
      list.append(it);
    }
    dc.append(list);
    box.append(dc);
  }
  const seen = Object.keys(st.tasks).length;
  const answers = Object.values(st.tasks).reduce((a, r) => a + r.n, 0);
  const daysDone = Object.values(st.days).filter(d => d.done).length;
  const info = h('div', 'card stack-s');
  info.append(h('h2', null, 'Bisher'));
  info.append(h('p', 'muted', `${daysDone} Tagesrunden · ${answers} Antworten · ${seen} von ${Object.keys(content.tasks).length} Aufgaben gesehen`));
  box.append(info);

  const about = h('div', 'card stack-s');
  about.append(h('h2', null, 'So funktioniert Lumen'));
  about.append(h('p', 'muted small', 'Jeden Tag eine feste Runde mit 15 Aufgaben: fällige Wiederholungen, Schwachstellen und etwas Neues. Jede Aufgabe kommt nach 1, 3, 7, 14 und 30 Tagen wieder. Eine falsche Antwort setzt sie auf 1 Tag zurück. Sonntags gibt es statt der normalen Runde einen Wochen-Check. Ab 20 Uhr wird Lumen dunkel.'));
  box.append(about);
  view.append(box);
}

async function exportProgress() {
  const blob = store.exportBlob();
  const name = `lumen-fortschritt-${dayKey()}.json`;
  const fileObj = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [fileObj] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [fileObj], title: 'Lumen-Fortschritt' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- Sheet ----------
function openSheet(el) {
  const wrap = document.getElementById('sheet-wrap');
  const sheet = document.getElementById('sheet');
  sheet.innerHTML = '';
  sheet.append(el);
  wrap.hidden = false;
  wrap.querySelector('.sheet-bg').onclick = closeSheet;
}
function closeSheet() { document.getElementById('sheet-wrap').hidden = true; }

// ---------- Texte ----------
function greeting() {
  const hr = new Date().getHours();
  return hr < 11 ? 'Guten Morgen' : hr < 18 ? 'Hallo' : 'Guten Abend';
}
function dateLabel(d) {
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}
function relDay(n) {
  const d = dayNum() - n;
  return d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`;
}
