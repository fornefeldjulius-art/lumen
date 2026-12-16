// Wissensalbum: jede gemeisterte Aufgabe wird eine Karte. Grau → Silber → Dunkelblau → Gold.
// Gold gibt es erst, wenn die Aufgabe nach 30 Tagen noch richtig beantwortet wird (siehe learn.js).
import { store } from './store.js';
import { content } from './content.js';
import { fmtNumber } from './tasks.js';
import { backBar } from './ui.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export const TIERS = [null, 'Grau', 'Silber', 'Dunkelblau', 'Gold'];
const HOW = [
  '',
  'Einmal richtig beantwortet.',
  'Zweimal hintereinander richtig, nach mehreren Tagen.',
  'Bis zur 30-Tage-Wiederholung geschafft.',
  'Nach 30 Tagen immer noch gewusst.',
];

export function albumCards() {
  const out = [];
  for (const [id, r] of Object.entries(store.state.tasks)) {
    const t = content.tasks[id];
    if (!t || !r.g || ['digits', 'pattern', 'sequence', 'pairs', 'chain'].includes(t.type)) continue;
    out.push({ task: t, g: r.g });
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
    case 'number': return fmtNumber(t.answer) + (t.unit ? ' ' + t.unit : '');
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

export function renderAlbum(view, { openSheet }) {
  const cards = albumCards();
  const counts = [0, 0, 0, 0, 0];
  for (const c of cards) counts[c.g]++;
  const box = h('div', 'stack fade-in');
  box.append(backBar('/mehr', 'Mehr'), h('h1', null, 'Wissensalbum'));
  box.append(h('p', 'muted', 'Jede Aufgabe, die du richtig beantwortest, wird eine Karte. Mit jeder Wiederholung steigt sie auf. Gold gibt es nur, wenn du sie nach 30 Tagen noch weißt.'));
  const tiers = h('div', 'tiers');
  for (let g = 1; g <= 4; g++) { const d = h('div', 'tier'); d.append(h('b', null, String(counts[g])), h('span', null, TIERS[g])); tiers.append(d); }
  box.append(tiers);
  if (!cards.length) box.append(h('p', 'muted center', 'Noch keine Karten. Nach deiner ersten Tagesrunde liegen hier die ersten.'));
  for (const s of content.subjects) {
    const list = cards.filter(c => content.byTopic[c.task.topic].subject === s.id).sort((a, b) => b.g - a.g);
    if (!list.length) continue;
    const sec = h('div', 'stack-s');
    sec.append(h('p', 'eyebrow', `${s.name} · ${list.length}`));
    const grid = h('div', 'album-grid');
    for (const c of list) {
      const card = h('button', 'acard g' + c.g);
      card.append(h('span', 'aq', questionText(c.task)), h('span', 'at', TIERS[c.g]));
      card.onclick = () => {
        const el = h('div', 'stack');
        el.append(h('p', 'eyebrow', `${content.byTopic[c.task.topic].name} · ${TIERS[c.g]}`));
        el.append(h('h3', null, questionText(c.task)));
        const sol = h('p', 'sample', solutionText(c.task)); sol.style.fontWeight = '600';
        el.append(sol);
        if (c.task.explain) el.append(h('p', 'muted small', c.task.explain));
        el.append(h('p', 'muted small', HOW[c.g] + (c.g < 4 ? ' Nächste Stufe: ' + TIERS[c.g + 1] + '.' : '')));
        openSheet(el);
      };
      grid.append(card);
    }
    sec.append(grid);
    box.append(sec);
  }
  view.append(box);
}
