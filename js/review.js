// Fehlerheft, Suche, Wochenrückblick und kurze Hilfe beim ersten Öffnen.
import { store, dayNum, keyToNum, weekday, dayMinutes, extraMinutes } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, toast } from './ui.js';
import { navigate } from './nav.js';
import { whyStats, whyOf, WHY, mistakes, mixTopics, topicStats, refreshSet, isUnlocked, buildCheck, topicRelevant, wartende, topicFach } from './learn.js';
import { runSession, examSecs } from './session.js';
import { albumCounts, emptyRound } from './album.js';
import { fachName } from './profile.js';
import { neuerIndex, finde, baueWeiter, fragetext as qText } from './suche.js';


// ---------- Fehlerheft ----------
export function practiseMistakes(back = '/fehler') {
  const list = mistakes().slice(0, 15).map(m => ({ id: m.id, kind: 'fehler' }));
  if (!list.length) return;
  runSession({ items: mixTopics(list), pause: { label: 'Fehler wiederholen' }, onEnd: () => navigate(back) });
}

const PAGE = 20;
export function renderMistakes(view) {
  const box = h('div', 'stack fade-in');
  const m = mistakes();
  box.append(pageHead('Fehlerheft', { back: ['/profil', 'Profil'], sub: m.length ? 'Zuletzt falsch oder nicht gewusst. Richtig gelöst verschwinden sie hier.' : '' }));
  if (!m.length) { box.append(emptyRound('Keine offenen Fehler. Gut gemacht.')); view.append(box); return; }
  const n = Math.min(15, m.length);
  const b = h('button', 'btn primary wide', `Fehler wiederholen · ${n} ${n === 1 ? 'Aufgabe' : 'Aufgaben'}`);
  b.onclick = () => practiseMistakes('/fehler');
  box.append(b);
  const why = whyCard(30); if (why) box.append(why);
  const line = x => {
    const r = row({ title: qText(x.task).slice(0, 140), sub: `${content.byTopic[x.task.topic].name} · ${x.wrong}× falsch${whyOf(x.id) ? ' · ' + WHY[whyOf(x.id)] : ''} · ${rel(x.last)}`, onClick: () => runSession({ items: [{ id: x.id, kind: 'fehler' }], onEnd: () => navigate('/fehler') }) });
    r.classList.add('quiet');
    return r;
  };
  const g = group(m.length === 1 ? 'Eine Aufgabe' : `${m.length} Aufgaben`, m.slice(0, PAGE).map(line));
  box.append(g);
  if (m.length > PAGE) {
    const more = h('button', 'btn wide', 'Alle zeigen');
    more.onclick = () => { more.remove(); g.querySelector('.rows').append(...m.slice(PAGE, 200).map(line)); };
    box.append(more);
  }
  view.append(box);
}

// „Woran lag’s?“: Muster aus den freiwilligen Angaben nach falschen Antworten (ab 3 Angaben)
export function whyCard(days) {
  const s = whyStats(days);
  if (s.n < 3) return null;
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, 'Woran lag’s?'), h('p', 'muted small', `${s.n} Angaben aus den letzten ${days} Tagen`));
  const kv = h('div', 'kv kv3');
  for (const [w, l] of [[1, 'nicht gewusst'], [2, 'Flüchtig\u00adkeit'], [3, 'falsch gelesen']]) { const d = h('div'); d.append(h('b', null, String(s[w])), h('span', null, l)); kv.append(d); }
  const top = [1, 2, 3].find(w => s[w] >= s.n / 2);
  c.append(kv, h('p', 'small', top === 1 ? 'Meistens hat Wissen gefehlt. Dagegen hilft Wiederholen, am besten jeden Tag ein bisschen.'
    : top === 2 ? 'Meistens war es Flüchtigkeit. Du kannst den Stoff: Prüf dein Ergebnis zum Schluss mit einer Probe oder einem Überschlag.'
      : top === 3 ? 'Meistens war die Frage falsch gelesen. Lies sie zweimal und achte darauf, was genau gesucht ist.'
        : 'Es ist gemischt. Lies die Frage zweimal und prüf dein Ergebnis kurz, dann bleiben nur die echten Lücken.'));
  return c;
}

// ---------- Suche ----------
// Was gefunden wird und in welcher Reihenfolge, steht in suche.js, die Stichwörter in data/suche.json.
export function renderSearch(view, q0 = '') {
  const ix = neuerIndex();
  const box = h('div', 'stack fade-in');
  box.append(pageHead('Suche', { back: ['/profil', 'Profil'] }));
  const inp = h('input', 'answer-input');
  inp.type = 'search'; inp.placeholder = 'z. B. Brüche'; inp.value = q0; inp.maxLength = 60;
  inp.setAttribute('aria-label', 'Suchen'); inp.autocomplete = 'off'; inp.spellcheck = false;
  const res = h('div', 'stack');
  box.append(inp, res);
  view.append(box);
  const back = () => '/suche/' + encodeURIComponent(inp.value.trim());
  const liste = (titel, themen, zeile) => {
    const g = h('section', 'group'), c = h('div', 'card list');
    if (titel) g.append(h('h2', 'group-title', titel));
    c.append(...themen.map(zeile)); g.append(c);
    return g;
  };
  const ueben = (t, label) => {
    const b = h('button', 'btn small-btn', label);
    b.onclick = () => { const items = refreshSet(t.id, 5); if (items.length) runSession({ items, pause: { label: t.name }, onEnd: () => navigate(back()) }); };
    return b;
  };
  const zeile = (t, sub, ...knoepfe) => {
    const line = h('div', 'list-item'), left = h('div', 'row-text'), acts = h('div', 'row tight');
    left.append(h('span', null, t.name), h('span', 'muted small', sub));
    acts.append(...knoepfe); line.append(left, acts);
    return line;
  };
  const meins = t => {
    const ex = h('button', 'btn small-btn', 'Prüfung');
    ex.setAttribute('aria-label', 'Prüfungsmodus: ' + t.name);
    ex.onclick = () => startExam([t], t.name, back());
    return zeile(t, `${content.bySubject[t.subject].name} · ${Math.round(topicStats(t.id).brightness * 100)} %`, ueben(t, 'Üben'), ex);
  };
  const fremd = t => { const b = ueben(t, 'Einmal üben'); b.setAttribute('aria-label', 'Einmal üben: ' + t.name); return zeile(t, fachName(topicFach(t) || t.subject), b); };
  const draw = () => {
    res.replaceChildren();
    const r = finde(ix, inp.value);
    if (!r) { res.append(h('p', 'muted small', 'Gesucht wird in allen Themen und Aufgaben aus deinem Stoff.')); return; }
    const ks = r.aufgaben;
    if (r.aehnlich.length) { res.append(h('p', 'muted', 'Dazu gibt es in deinem Stoff nichts. Vielleicht hilft dir eins davon:'), liste('Ähnliche Themen', r.aehnlich, meins)); return; }
    const seiten = r.seiten.length ? group('Seiten in Lumen', r.seiten.map(s => row({ title: s.titel, sub: s.sub, onClick: () => navigate(s.pfad) }))) : null;
    if (seiten && r.seitenZuerst) res.append(seiten);
    if (r.themen.length) res.append(liste(`Themen · ${r.themen.length}`, r.themen, meins));
    if (r.andere.length) { const g = liste(`In anderen Fächern · ${r.andere.length}`, r.andere, fremd); g.append(h('p', 'muted small', 'Diese Fächer hast du nicht gewählt. Üben geht trotzdem, deine Fächer bleiben gleich.')); res.append(g); }
    if (seiten && !r.seitenZuerst) res.append(seiten);
    if (ks.length) {
      const g = group(`Aufgaben · ${ks.length > 300 ? 'über 300' : ks.length}`, ks.slice(0, PAGE).map(t => {
        // direkt üben: die gefundene Aufgabe und vier passende aus demselben Thema
        const r = row({ title: qText(t).slice(0, 140), sub: content.byTopic[t.topic].name, onClick: () => {
          const more = refreshSet(t.topic, 6).filter(x => x.id !== t.id).slice(0, 4);
          runSession({ items: [{ id: t.id, kind: 'suche' }, ...more], pause: { label: content.byTopic[t.topic].name }, onEnd: () => navigate(back()) });
        } });
        r.classList.add('quiet');
        return r;
      }));
      const all = h('button', 'btn wide', ks.length === 1 ? 'Aufgabe üben' : `${Math.min(10, ks.length)} Aufgaben üben`);
      all.onclick = () => runSession({ items: mixTopics(ks.slice(0, 10).map(t => ({ id: t.id, kind: 'suche' }))), pause: { label: 'Suche: ' + inp.value.trim() }, onEnd: () => navigate(back()) });
      res.append(g, all);
      if (ks.length > PAGE) res.append(h('p', 'muted small center', `Die ersten ${PAGE} Treffer. Mit mehr Wörtern wird die Suche genauer.`));
    }
  };
  // Gezeichnet wird bei jedem Buchstaben. Die Adresse folgt erst nach einer kurzen Pause, denn Safari erlaubt nur 100 Änderungen in 30 Sekunden.
  let tm = null;
  const merke = () => { if (inp.isConnected) history.replaceState(null, '', '#' + back()); }; // Seite schon verlassen: Adresse nicht mehr ändern
  inp.oninput = () => { draw(); clearTimeout(tm); tm = setTimeout(merke, 250); };
  draw(); merke();
  // Das Wörterbuch der Aufgaben entsteht nebenbei in kleinen Stücken, damit schon der erste Buchstabe schnell ist
  const weiter = () => { if (inp.isConnected && !baueWeiter(ix, 8)) setTimeout(weiter, 0); };
  setTimeout(weiter, 30);
  setTimeout(() => inp.focus({ preventScroll: true }), 60);
}

// ---------- Prüfungsmodus ----------
// Mit Timer, ohne Tipps und Erklärungen, Auswertung am Ende.
// onDone: nur wenn die Prüfung bis zum Ende geschrieben wurde
export function startExam(topics, title, back, n = 10, onDone = null, auswahl = {}) {
  const items = buildCheck(topics, n, 'exam', auswahl);
  if (!items.length) { toast('Für diese Auswahl gibt es noch keine Aufgaben.'); return; }
  runSession({ items, exam: { secs: examSecs(items), title: 'Prüfungsmodus · ' + title }, rate: false, onEnd: ({ results, aborted } = {}) => { if (onDone && !aborted && results && results.length) onDone(results); navigate(back); } });
}

// ---------- Wochenrückblick ----------
// Album-Stand zu Wochenbeginn merken, damit der Rückblick zeigen kann, was dazugekommen ist.
export function updateSnap(today = dayNum()) {
  const st = store.state;
  const monday = today - ((weekday(today) + 6) % 7);
  if (!st.snap || (st.snap.day < monday && weekday(today) !== 0)) { st.snap = { day: monday, c: albumCounts() }; store.save(); }
}

export function weekReview(today = dayNum()) {
  const st = store.state;
  const from = today - 6;
  const days = Object.entries(st.days).filter(([k, d]) => d.done && keyToNum(k) >= from);
  const minutes = Object.entries(st.days).filter(([k]) => keyToNum(k) >= from).reduce((a, [, d]) => a + (d.done ? dayMinutes(d) : extraMinutes(d)), 0);
  const tasks = Object.values(st.tasks).filter(r => r.last != null && r.last >= from).length;
  const now = albumCounts();
  const was = (st.snap && st.snap.c) || now;
  const weak = content.topics.filter(t => !t.special && isUnlocked(t.id) && topicRelevant(t.id) > 0 && topicStats(t.id).seen >= 3)
    .map(t => ({ t, b: topicStats(t.id).brightness })).filter(x => x.b < 0.75).sort((a, b) => a.b - b.b).slice(0, 3);
  return { days: days.length, minutes, tasks, burned: now[4], securedNew: Math.max(0, (now[3] + now[4]) - (was[3] + was[4])), weak, warten: wartende(today) };
}

// Seite „Wochenrückblick“ (#/rueckblick): jeden Tag die letzten 7 Tage
export function renderWeek(view) {
  const w = weekReview();
  const box = h('div', 'stack fade-in');
  const any = w.days || w.tasks;
  box.append(pageHead('Wochenrückblick', { back: ['/profil', 'Profil'], sub: any ? `In den letzten 7 Tagen hast du an ${w.days} ${w.days === 1 ? 'Tag' : 'Tagen'} dein Tagesziel erreicht.` : '' }));
  if (!any) { box.append(emptyRound('In den letzten 7 Tagen war es ruhig. Eine kurze Runde reicht für den Anfang.')); view.append(box); return; }
  const stats = h('div', 'stat-row'); // \u00ad: erlaubte Trennstelle für schmale Handys mit großer Schrift
  for (const [v, l] of [[w.tasks, w.tasks === 1 ? 'Aufgabe geübt' : 'Auf\u00adgaben geübt'], [w.minutes, w.minutes === 1 ? 'Minute gelernt' : 'Minuten gelernt'], [w.burned, 'insge\u00adsamt einge\u00adbrannt']]) { const d = h('div', 'stat'); d.append(h('b', null, String(v)), h('span', null, l)); stats.append(d); }
  box.append(stats);
  if (w.securedNew) box.append(h('p', 'muted small', w.securedNew === 1 ? 'Eine Aufgabe sitzt seit Montag sicher.' : `${w.securedNew} Aufgaben sitzen seit Montag sicher.`));
  if (w.warten) box.append(h('p', 'muted small', w.warten === 1 ? 'Eine Wiederholung wartet noch.' : `${w.warten} Wiederholungen warten noch.`));
  if (w.weak.length) {
    const c = h('div', 'card list');
    for (const x of w.weak) { const it = h('div', 'list-item'); it.append(h('span', null, x.t.name), h('span', 'pct', Math.round(x.b * 100) + ' %')); c.append(it); }
    const g = h('section', 'group'); g.append(h('h2', 'group-title', 'Deine Schwachstellen'), c);
    const b = h('button', 'btn primary wide', 'Schwachstellen üben');
    b.onclick = () => { const items = buildCheck(w.weak.map(x => x.t), 9, 'weak'); if (items.length) runSession({ items, pause: { label: 'Schwachstellen' }, onEnd: () => navigate('/rueckblick') }); };
    box.append(g, b);
  } else box.append(h('p', 'muted', 'Gerade gibt es keine echten Schwachstellen. Weiter so.'));
  const why = whyCard(7); if (why) box.append(why);
  view.append(box);
}

// ---------- Kurze Hilfe beim ersten Öffnen ----------
const HELP = {
  karte: 'Jeder Punkt ist ein Thema. Je heller er leuchtet, desto sicherer weißt du es morgen noch. Du siehst nur deinen eigenen Stoff. Themen aus früheren Klassen holst du mit „Themen zum Wiederholen hinzufügen“ dazu.',
  album: 'Hier siehst du, wie fest jede Aufgabe sitzt: Gelernt, Gefestigt (30 Tage), Sicher (90 Tage) und Eingebrannt (180 Tage, frei eingetippt).',
  pruefen: 'Trag deine Prüfungen mit Datum ein. Bis dahin übst du ihre Themen jeden Tag in kurzen Sprints. In den letzten zwei Wochen kommen sie auch in der Tagesrunde öfter dran.',
  arbeit: 'Bis zum Termin übst du jeden Tag in kurzen Sprints von 5 Minuten. „Bereit“ zeigt, wie sicher du die Themen kannst. Am Tag davor kommt ein Abschluss-Test.',
};
export function helpOnce(key, floating = false) {
  const seen = store.state.settings.help || (store.state.settings.help = []);
  if (seen.includes(key) || !HELP[key]) return null;
  const c = h('div', 'help-tip' + (floating ? ' help-float' : ''));
  c.setAttribute('role', 'note');
  c.append(h('b', null, 'Kurz erklärt'), h('p', null, HELP[key]));
  const ok = h('button', 'btn small-btn', 'Verstanden');
  ok.onclick = () => { if (!seen.includes(key)) seen.push(key); store.save(); c.remove(); };
  c.append(ok);
  return c;
}

function rel(n) {
  if (n == null) return '';
  const d = dayNum() - n;
  return d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`;
}
