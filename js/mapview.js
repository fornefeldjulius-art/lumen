// Seite „Karte“: Gehirn-Karte mit Themen-Blatt.
import { store, dayNum, keyToNum } from './store.js';
import { content, regelFuer } from './content.js';
import { topicLabel, topicStats, subjectStats, isUnlocked, onMap, extraKind, toggleReview, matchesSubject, refreshSet, inPlan, kidMode } from './learn.js';
import { planThemen } from './plan.js';
import { BrainMap, mapSubjects, markIcon, LIT_AT } from './map.js';
import { farben } from './farben.js';
import { runSession } from './session.js';
import { startExam, helpOnce } from './review.js';
import { navigate, currentPath } from './nav.js';
import { h, openSheet, closeSheet, empty, row, toast, fold, merkListe } from './ui.js';

let view = null, activeMap = null, refresh = null;
export function renderMap(v) { view = v; karte(); }
export function destroyMap() { if (activeMap) { activeMap.destroy(); activeMap = null; } refresh = null; }

// ---------- Karte ----------
function karte() {
  const wrap = h('div', 'map-wrap fade-in' + (farben().muster ? ' muster' : '')); // Leo und Leo Pink: Muster hinter der Karte (css/design.css)
  const head = h('div', 'map-head');
  const sub = h('p');
  head.append(h('h1', null, 'Karte'), sub);
  view.append(wrap);

  if (!mapSubjects().length) {
    const none = !((store.state.profile || {}).subjects || []).length;
    const box = h('div', 'map-empty');
    box.append(empty(none ? 'Wähle deine Fächer, dann wächst hier deine Karte.' : 'Für deine Fächer gibt es in deiner Klasse noch keine Themen.', none ? 'Fächer wählen' : 'Fächer ändern', () => navigate('/angaben'), true));
    wrap.append(head, box);
    return;
  }

  const cv = h('canvas');
  cv.setAttribute('role', 'img');
  const fit = h('button', 'map-fit', 'Alles zeigen');
  fit.hidden = true;
  const foot = h('div', 'map-foot');
  const more = h('button', 'btn primary wide', 'Themen zum Wiederholen hinzufügen');
  more.onclick = () => navigate('/wiederholen');
  const legend = h('div', 'map-legend');
  foot.append(more, legend);
  wrap.append(cv, head, fit, foot);
  const tip = helpOnce('karte', true); if (tip) foot.append(tip); // liegt über dem Knopf, verdeckt ihn nicht

  const title = () => {
    const c = activeMap.litCount();
    sub.textContent = `${c.lit} von ${c.total} ${c.total === 1 ? 'Thema' : 'Themen'} ${c.lit === 1 || c.total === 1 ? 'leuchtet' : 'leuchten'}` + (activeMap.far && activeMap.topicVis() < 0.5 ? ' · Tippe auf ein Fach' : '');
  };
  const info = () => {
    title();
    const c = activeMap.litCount();
    cv.setAttribute('aria-label', 'Karte mit ' + mapSubjects().map(s => s.name).join(', '));
    // nur erklären, was auch zu sehen ist
    legend.replaceChildren();
    const item = (sign, label) => { const s = h('span'); s.append(sign, document.createTextNode(label)); legend.append(s); };
    if (c.glow) item(h('i', 'lg-glow'), 'frisch');
    if (c.faded) item(h('i', 'lg-grey'), 'verblasst');
    if (c.due) item(h('i', 'lg-due'), 'fällig');
    if (c.review) item(markIcon('review', 15), 'Wiederholung');
    if (c.auto) item(markIcon('auto', 15), autoLabel());
    // passt nicht alles in eine Zeile: enger setzen (immer ohne „tight“ messen)
    legend.classList.remove('tight');
    const need = [...legend.children].reduce((a, x) => a + x.offsetWidth + 16, 0);
    legend.classList.toggle('tight', need > legend.clientWidth);
  };
  requestAnimationFrame(() => {
    if (!cv.isConnected) return; // Seite schon wieder verlassen
    activeMap = new BrainMap(cv, {
      area: () => {
        const r = cv.getBoundingClientRect(), a = { top: head.getBoundingClientRect().bottom - r.top + 10, bottom: foot.getBoundingClientRect().top - r.top - 10 };
        // Hinweis „Kurz erklärt“: Kopfzeile und ein Stück Karte bleiben immer frei
        if (tip) tip.style.setProperty('--tip-room', Math.max(150, Math.round((a.bottom - a.top) * 0.7)) + 'px');
        return a;
      },
      rand: () => { const y = cv.getBoundingClientRect().top; return [head.getBoundingClientRect().bottom - y, foot.getBoundingClientRect().top - y]; },
      onTap: n => (n.kind === 'subject' && activeMap.topicVis() < 0.5 ? activeMap.zoomTo(n) : nodeSheet(n.id)),
      onLong: n => extraSheet(n.id),
      onView: () => { if (activeMap) { fit.hidden = activeMap.isFit(); title(); } },
    });
    window.__lumenMap = activeMap;
    info();
    fit.onclick = () => activeMap.fit(true);
    refresh = () => {
      if (!mapSubjects().length) { destroyMap(); view.replaceChildren(); karte(); return; }
      activeMap.rebuild(); info();
    };
  });
}

// ---------- Zusätzliche Themen (Wiederholung, Fokus, Prüfung, Fahrplan) ----------
// Woher kommt ein Thema, das nicht zu meiner Klasse oder meinen Fächern gehört? { exam: die Prüfung, von: „Prüfung“, „Fahrplan“ oder „Fokus“ }
function autoSource(t) {
  const today = dayNum();
  const exam = (store.state.exams || []).find(x => (!x.date || keyToNum(x.date) >= today) && (x.topics && x.topics.length ? x.topics.includes(t.id) : x.subject && matchesSubject(t, x.subject)));
  return { exam, von: exam ? 'Prüfung' : planThemen(today).includes(t.id) ? 'Fahrplan' : 'Fokus' };
}
function autoLabel() {
  const kinds = new Set(activeMap.nodes.filter(n => n.kind === 'topic' && n.extra === 'auto').map(n => autoSource(content.byTopic[n.id]).von));
  return [...kinds].sort().reverse().join('/');
}
function autoText(t) {
  const { exam, von } = autoSource(t);
  return `Kommt aus ${exam ? `deiner Prüfung${exam.name ? ` „${exam.name}“` : ''}` : `deinem ${von}`} und verschwindet danach von selbst.`;
}

// Langes Drücken: Wiederholung entfernen oder erklären, woher das Thema kommt
function extraSheet(id) {
  const t = content.byTopic[id], kind = extraKind(id);
  if (!kind) return;
  const el = h('div', 'stack map-sheet');
  if (kind === 'review') {
    el.append(h('h2', null, `${t.name} aus den Wiederholungen entfernen?`), h('p', 'muted', 'Dein Fortschritt bleibt gespeichert.'));
    const yes = h('button', 'btn primary wide', 'Entfernen');
    yes.onclick = () => {
      toggleReview(id, false);
      closeSheet(() => { if (refresh) refresh(); toast('Aus den Wiederholungen entfernt'); });
    };
    const no = h('button', 'btn wide', 'Behalten');
    no.onclick = () => closeSheet();
    el.append(yes, no);
  } else {
    el.append(h('h2', null, t.name), h('p', 'muted', autoText(t)));
    const ok = h('button', 'btn wide', 'Verstanden');
    ok.onclick = () => closeSheet();
    el.append(ok);
  }
  openSheet(el);
}

// ---------- Blatt zu einem Punkt ----------
function nodeSheet(id) {
  if (content.bySubject[id]) return subjectSheet(id);
  const t = content.byTopic[id], s = topicStats(id), kind = extraKind(id);
  const el = h('div', 'stack map-sheet');
  const head = h('div', 'stack-s');
  head.append(h('p', 'eyebrow', content.bySubject[t.subject].name), h('h2', null, t.name));
  // höchstens ein Satz: das Wichtigste zuerst
  const note = kind === 'auto' ? autoText(t) : s.faded ? 'Verblasst gerade. Eine kurze Wiederholung bringt den Punkt zurück.' : t.special === 'riddle' ? 'Jeden Tag kommt ein neues Rätsel in der Tagesrunde.' : '';
  if (note) head.append(h('p', 'muted', note));
  const kv = h('div', 'kv');
  kv.append(kvItem(Math.round(s.brightness * 100) + ' %', 'Stand'), kvItem(s.last == null ? 'noch nie' : relDay(s.last), 'zuletzt geübt'),
    kvItem(String(s.due), s.due === 1 ? 'Aufgabe fällig' : 'Aufgaben fällig'));
  const count = (content.taskList[id] || []).length;
  const b = h('button', 'btn primary wide', count > 1 ? `Üben · ${Math.min(5, count)} Aufgaben` : 'Üben');
  b.disabled = !count;
  b.onclick = () => practice(id, 5);
  const regel = regelFuer(id);
  el.append(head, kv, ...(regel ? [fold('Regel', merkListe(regel))] : []), b);
  if (!t.special && !kidMode() && count >= 4) {
    const ex = h('button', 'btn wide', 'Prüfungsmodus mit Timer');
    const back = currentPath() || '/karte';
    ex.onclick = () => closeSheet(() => startExam([t], t.name, back));
    el.append(ex);
  }
  if (kind === 'review') {
    const rm = h('button', 'link map-remove', 'Aus Wiederholungen entfernen');
    rm.onclick = () => extraSheet(id);
    el.append(rm);
  }
  openSheet(el);
}

function subjectSheet(sid) {
  const s = subjectStats(sid);
  const el = h('div', 'stack map-sheet');
  const head = h('div', 'stack-s');
  head.append(h('h2', null, content.bySubject[sid].name), h('p', 'muted', `Stand ${Math.round(s.brightness * 100)} % · ${s.due} fällig`));
  const list = h('div', 'map-topics');
  const all = content.topics.filter(x => x.subject === sid && onMap(x));
  for (const t of all.filter(x => isUnlocked(x.id))) {
    const st = topicStats(t.id), kind = extraKind(t.id), quelle = kind === 'auto' && autoSource(t);
    const more = [kind === 'review' ? 'Wiederholung' : quelle ? `aus ${quelle.exam ? 'deiner' : 'deinem'} ${quelle.von}` : '', st.due ? `${st.due} fällig` : '', st.faded ? 'verblasst' : ''].filter(Boolean).join(' · ');
    list.append(row({ title: topicLabel(t, all), sub: more, value: st.fresh ? 'neu' : Math.round(st.brightness * 100) + ' %', onClick: () => nodeSheet(t.id) }));
  }
  for (const t of all.filter(x => !isUnlocked(x.id))) {
    const it = h('div', 'row-item map-locked'), l = h('span', 'row-text');
    l.append(h('span', 'row-title', topicLabel(t, all)), h('span', 'row-sub', lockHint(t)));
    it.append(l); list.append(it);
  }
  el.append(head, list);
  openSheet(el);
}

// Wann ein gesperrtes Thema kommt: nennt die Grundlagen, die dafür noch nicht hell genug sind
function lockHint(t) {
  const need = (t.requires || []).map(r => content.byTopic[r]).filter(inPlan);
  const open = need.filter(r => !isUnlocked(r.id) || topicStats(r.id).brightness < LIT_AT);
  const names = (open.length ? open : need).map(r => `„${topicLabel(r, [t])}“`);
  const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' und ' + names[names.length - 1] : names[0];
  return `kommt, wenn ${list} zu ${LIT_AT * 100} % ${names.length > 1 ? 'leuchten' : 'leuchtet'}`;
}

function kvItem(v, l) { const d = h('div'); d.append(h('b', null, v), h('span', null, l)); return d; }

function practice(topicId, n) {
  const list = refreshSet(topicId, n);
  if (!list.length) return;
  const back = currentPath() || '/heute';
  closeSheet(() => runSession({ items: list, pause: { label: content.byTopic[topicId].name }, onEnd: () => navigate(back) }));
}

function relDay(n) {
  const d = dayNum() - n;
  return d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`;
}
