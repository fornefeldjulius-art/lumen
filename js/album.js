// Album „Eingebrannt“: jede geübte Aufgabe steigt in Stufen auf (siehe learn.js, levelAfter):
// Gelernt (einmal richtig) → Gefestigt (richtig nach ≥ 30 Tagen) → Sicher (≥ 90 Tage)
// → Eingebrannt (≥ 180 Tage und als freie Antwort eingetippt).
import { store, dayKey } from './store.js';
import { content } from './content.js';
import { numberSolution } from './tasks.js';
import { h, pageHead, fold, empty } from './ui.js';
import { navigate } from './nav.js';
import { LEVELS, freeVersion, onMap } from './learn.js';

export const TIERS = [null, ...LEVELS.slice(1)];
const HOW = [
  '',
  'Einmal richtig beantwortet.',
  'Nach mindestens 30 Tagen Pause noch richtig.',
  'Nach mindestens 90 Tagen Pause noch richtig.',
  'Nach mindestens 180 Tagen Pause richtig eingetippt, ohne Auswahl.',
];
const NEXT = ['', 'Gefestigt: richtig nach mindestens 30 Tagen Pause.', 'Sicher: richtig nach mindestens 90 Tagen Pause.', 'Eingebrannt: nach mindestens 180 Tagen als freie Antwort richtig eintippen.', ''];
const SKIP = ['digits', 'pattern', 'sequence', 'pairs', 'chain', 'memo'];

export function albumCards() {
  const out = [];
  for (const [id, r] of Object.entries(store.state.tasks)) {
    const t = content.tasks[id];
    if (!t || !r.L || SKIP.includes(t.type)) continue;
    out.push({ task: t, g: r.L });
  }
  return out;
}

export function albumCounts() {
  const c = [0, 0, 0, 0, 0];
  for (const x of albumCards()) c[x.g]++;
  return c;
}

export function questionText(t) {
  if (t.type === 'match') return t.q + ' ' + t.pairs.map(p => p[0]).join(', ');
  if (t.type === 'order') return t.q;
  if (t.type === 'error') return t.q.replace(/\*/g, '');
  return (t.q || '').replace(/_{3,}/g, '…');
}

export function solutionText(t) {
  switch (t.type) {
    case 'mc': return t.options[t.answer];
    case 'gap': return t.options ? t.options[t.answer] : t.accept[0];
    case 'number': return numberSolution(t);
    case 'match': return t.pairs.map(p => p[0] + ' → ' + p[1]).join('\n');
    case 'order': return t.items.map((x, i) => `${i + 1}. ${x}`).join('\n');
    case 'tf': return (t.answer ? 'Richtig' : 'Falsch') + ', weil: ' + t.reasons[t.reason];
    case 'error': return 'Richtig: ' + t.fix;
    case 'short': return t.sample;
    case 'write': return t.sample;
    case 'memo': return t.ask && t.ask.options ? t.ask.options[t.ask.answer] : String(t.ask ? t.ask.answer : '');
    default: return '';
  }
}

// Leere Seite mit Weg in die Tagesrunde (startet sie direkt). Ist das Tagesziel schon geschafft, geht es zum Start.
export function emptyRound(text) {
  const done = !!(store.state.days[dayKey()] || {}).done;
  return empty(text, done ? 'Zum Start' : 'Tagesrunde starten', () => navigate(done ? '/heute' : '/heute/los'), true);
}

const PAGE = 20;
export function renderAlbum(view, { openSheet }) {
  const cards = albumCards();
  const counts = [0, 0, 0, 0, 0];
  for (const c of cards) counts[c.g]++;
  const box = h('div', 'stack fade-in');
  box.append(pageHead('Album'));
  if (!cards.length) { box.append(emptyRound('Noch nichts gelernt. Nach deiner ersten Tagesrunde stehen hier die ersten Aufgaben.')); view.append(box); return; }
  const tiers = h('div', 'tiers');
  for (let g = 1; g <= 4; g++) { const d = h('div', 'tier t' + g); d.append(h('b', null, String(counts[g])), h('span', null, TIERS[g])); tiers.append(d); }
  box.append(tiers);
  const group = h('section', 'group');
  group.append(h('h2', 'group-title', 'Deine Fächer'));
  for (const s of content.subjects) {
    const list = cards.filter(c => content.byTopic[c.task.topic].subject === s.id).sort((a, b) => b.g - a.g);
    if (list.length) group.append(subjectFold(s, list, openSheet));
  }
  box.append(group);
  view.append(box);
}

// Ein Fach: Name, Stufen-Balken und aufgeklappt die Aufgaben-Karten (werden erst dann gezeichnet)
function subjectFold(s, list, openSheet) {
  // alle Aufgaben meines Stoffs in diesem Fach, dazu schon gelernte aus Themen, die nicht mehr auf der Karte stehen
  const total = content.topics.filter(t => t.subject === s.id && !t.special && onMap(t))
    .reduce((a, t) => a + (content.taskList[t.id] || []).filter(x => !SKIP.includes(x.type)).length, 0)
    + list.filter(c => { const t = content.byTopic[c.task.topic]; return t.special || !onMap(t) || !content.taskList[t.id].includes(c.task); }).length;
  const per = [0, 0, 0, 0, 0]; for (const c of list) per[c.g]++;
  const bar = h('span', 'level-bar'); bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `${per[1]} gelernt, ${per[2]} gefestigt, ${per[3]} sicher, ${per[4]} eingebrannt von ${total}`);
  for (let g = 4; g >= 1; g--) { if (!per[g]) continue; const i = h('i', 'l' + g); i.style.width = (per[g] / total * 100) + '%'; bar.append(i); }
  const grid = h('div', 'album-grid');
  const f = fold(s.name, grid, `${list.length} von ${total} gelernt`);
  f.querySelector('.row-text').append(bar);
  f.addEventListener('toggle', () => {
    grid.append(...list.slice(0, PAGE).map(c => albumCard(c, openSheet)));
    if (list.length <= PAGE) return;
    const more = h('button', 'btn wide', `Alle ${list.length} zeigen`);
    more.onclick = () => { more.remove(); grid.append(...list.slice(PAGE).map(c => albumCard(c, openSheet))); };
    grid.after(more);
  }, { once: true });
  return f;
}

function albumCard(c, openSheet) {
  const card = h('button', 'acard g' + c.g);
  card.append(h('span', 'aq', questionText(c.task)), h('span', 'at', TIERS[c.g]));
  card.onclick = () => {
    const el = h('div', 'stack');
    el.append(h('p', 'eyebrow', `${content.byTopic[c.task.topic].name} · ${TIERS[c.g]}`), h('h3', null, questionText(c.task)), h('p', 'sample strong', solutionText(c.task)));
    if (c.task.explain) el.append(h('p', 'muted small', c.task.explain));
    el.append(h('p', 'muted small', HOW[c.g] + (c.g < 4 ? ' Nächste Stufe: ' + NEXT[c.g] : '')));
    if (c.g === 3 && !freeVersion(c.task)) el.append(h('p', 'muted small', 'Diese Aufgabe lässt sich nicht eintippen und bleibt deshalb bei „Sicher“.'));
    openSheet(el);
  };
  return card;
}
