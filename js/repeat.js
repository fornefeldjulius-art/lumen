// Themen aus früheren Klassen zum Wiederholen auf die Karte holen (#/wiederholen).
import { store } from './store.js';
import { content } from './content.js';
import { topicLabel, inPlan, planGrade, reviewCandidates, reviewKlassen, setReview, toggleReview, extraKind, topicStats, topicFach } from './learn.js';
import { fachName } from './profile.js';
import { navigate, goBack } from './nav.js';
import { h, pageHead, empty, fold as foldBox } from './ui.js';

// Umlaute, Akzente und Groß-/Kleinschreibung zählen beim Suchen nicht (ae = ä)
const fold = s => String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const plain = s => fold(String(s).toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u'));
const fachOf = t => fachName(topicFach(t) || t.subject);
let lastFach = null;

export function renderRepeat(view, arg) {
  const box = h('div', 'stack fade-in repeat');
  view.append(box);
  box.append(pageHead('Wiederholen', { back: ['/karte', 'Karte'], sub: 'Angetippte Themen kommen auf deine Karte und in die Tagesrunde.' }));

  const mine = (store.state.profile || {}).subjects || [];
  const groups = Object.fromEntries(mine.map(f => [f, reviewCandidates(f).map(g => ({ grade: g.grade, topics: g.topics.filter(t => !inPlan(t)) })).filter(g => g.topics.length)]));
  const faecher = mine.filter(f => groups[f].length);
  const chosen = () => (store.state.review || []).filter(id => extraKind(id) === 'review');

  if (!mine.length) { box.append(empty('Wähle zuerst deine Fächer.', 'Fächer wählen', () => navigate('/angaben'), true)); return; }
  if (!faecher.length && !chosen().length) {
    box.append(empty(mine.length === 1 ? `Für ${fachName(mine[0])} gibt es keine Themen aus früheren Klassen.` : 'Für deine Fächer gibt es keine Themen aus früheren Klassen.', 'Zur Karte', () => goBack('/karte'), true));
    return;
  }

  let fach = [arg, lastFach, faecher[0]].find(f => faecher.includes(f));
  const inp = h('input', 'answer-input search-input');
  inp.type = 'search'; inp.placeholder = 'Thema suchen'; inp.maxLength = 60; inp.autocomplete = 'off'; inp.spellcheck = false;
  inp.setAttribute('aria-label', 'Thema suchen');
  const chips = h('div', 'rep-chips');
  const list = h('div', 'stack');
  const done = h('button', 'btn primary wide');
  done.onclick = () => goBack('/karte');
  const foot = h('div', 'rep-foot'); foot.append(done);
  // Eine ganze Klasse auf einmal, aus allen Fächern. Noch ein Tipp nimmt sie wieder heraus. Ab Klasse 5 stehen Klasse 1 bis 4 unten zugeklappt.
  const alleDa = ids => ids.every(id => (store.state.review || []).includes(id)), ganze = [];
  const paintGanze = () => { for (const { b, ids } of ganze) b.setAttribute('aria-pressed', String(alleDa(ids))); };
  const unten = g => g.grade <= 4 && planGrade() >= 5, reihe = h('div', 'rep-chips'), reiheUnten = h('div', 'rep-chips');
  for (const g of reviewKlassen()) {
    const b = h('button', 'rep-chip'), { ids } = g; b.append(h('span', null, `Alle aus Klasse ${g.grade}`), h('span', 'rep-n', String(ids.length)));
    b.onclick = () => { setReview(ids, !alleDa(ids)); if (!unten(g)) draw(); else list.querySelectorAll('.rep-item').forEach(x => x.paint()); paintGanze(); count(); };
    ganze.push({ b, ids }); (unten(g) ? reiheUnten : reihe).append(b);
  }
  if (reihe.childNodes.length) box.append(reihe);
  if (faecher.length) box.append(inp);
  if (faecher.length > 1) box.append(chips);
  box.append(list, foot);

  const count = () => { const n = chosen().length; done.textContent = n ? `Fertig · ${n} ${n === 1 ? 'Thema' : 'Themen'}` : 'Fertig'; };
  const item = (t, withFach) => {
    const st = topicStats(t.id);
    const b = h('button', 'row-item rep-item');
    b.setAttribute('role', 'checkbox');
    const text = h('span', 'row-text');
    text.append(h('span', 'row-title', topicLabel(t, (groups[topicFach(t)] || []).flatMap(g => g.topics))));
    const sub = [withFach ? fachOf(t) : '', withFach && t.grades ? `Klasse ${t.grades[1]}` : '', st.fresh ? '' : `Stand ${Math.round(st.brightness * 100)} %`].filter(Boolean).join(' · ');
    if (sub) text.append(h('span', 'row-sub', sub));
    b.append(text, h('span', 'rep-check'));
    const paint = () => b.setAttribute('aria-checked', String((store.state.review || []).includes(t.id)));
    b.paint = paint;
    b.onclick = () => { toggleReview(t.id, b.getAttribute('aria-checked') !== 'true'); paint(); paintGanze(); count(); };
    paint();
    return b;
  };
  const part = (title, rows) => {
    const s = h('section', 'group'), c = h('div', 'card rows');
    c.append(...rows); s.append(h('h2', 'group-title', title), c);
    return s;
  };

  const draw = () => {
    paintGanze();
    list.replaceChildren();
    const words = inp.value.trim().split(/\s+/).filter(Boolean);
    chips.hidden = words.length > 0;
    if (words.length) {
      // Suche: alle gewählten Fächer, sortiert nach Klasse
      const hit = t => { const a = fold(t.name + ' ' + fachOf(t)), b = plain(t.name + ' ' + fachOf(t)); return words.every(w => a.includes(fold(w)) || b.includes(plain(w))); };
      const by = new Map();
      for (const f of faecher) for (const g of groups[f]) for (const t of g.topics) if (hit(t)) by.set(g.grade, [...(by.get(g.grade) || []), t]);
      for (const g of [...by.keys()].sort((a, b) => b - a)) list.append(part('Klasse ' + g, by.get(g).map(t => item(t, true))));
      if (!by.size) list.append(empty(`Keine Treffer für „${inp.value.trim()}“.`, 'Suche löschen', () => { inp.value = ''; draw(); inp.focus(); }));
      return;
    }
    // Schon Gewähltes steht oben. Beim Antippen springt nichts, sortiert wird erst beim nächsten Zeichnen.
    const top = chosen();
    if (top.length) list.append(part('Schon auf deiner Karte', top.map(id => item(content.byTopic[id], true))));
    if (!fach) return;
    let rest = 0;
    const primary = []; // ab Klasse 5: Grundschul-Themen zugeklappt, damit die Liste kurz bleibt (die Suche findet sie weiter)
    for (const g of groups[fach]) {
      const ts = g.topics.filter(t => !top.includes(t.id));
      rest += ts.length;
      if (ts.length && g.grade <= 4 && planGrade() >= 5) primary.push({ grade: g.grade, topics: ts });
      else if (ts.length) list.append(part('Klasse ' + g.grade, ts.map(t => item(t, false))));
    }
    if (primary.length || reiheUnten.childNodes.length) {
      const n = primary.reduce((a, g) => a + g.topics.length, 0);
      list.append(foldBox('Grundschule (Klasse 1 bis 4)', [reiheUnten, ...primary.flatMap(g => { const c = h('div', 'rows'); c.append(...g.topics.map(t => item(t, false))); return [h('p', 'eyebrow', 'Klasse ' + g.grade), c]; })], !n ? 'Ganze Klassen hinzufügen' : n === 1 ? 'Ein Thema' : `${n} Themen`));
    }
    if (!rest) list.append(h('p', 'muted small', `Alle früheren Themen aus ${fachName(fach)} sind schon auf deiner Karte.`));
  };
  for (const f of faecher) {
    const n = groups[f].reduce((a, g) => a + g.topics.length, 0);
    const b = h('button', 'rep-chip'); b.append(h('span', null, fachName(f)), h('span', 'rep-n', String(n)));
    b.setAttribute('aria-pressed', String(f === fach));
    b.onclick = () => { fach = lastFach = f; chips.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); };
    chips.append(b);
  }
  let tm = null;
  inp.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { if (inp.isConnected) draw(); }, 120); };
  draw(); count();
}
