// Album „Eingebrannt“: jede geübte Aufgabe steigt in Stufen auf (siehe learn.js, levelAfter):
// Gelernt (einmal richtig) → Gefestigt (richtig nach ≥ 30 Tagen) → Sicher (≥ 90 Tage)
// → Eingebrannt (≥ 180 Tage und als freie Antwort eingetippt).
import { store } from './store.js';
import { content } from './content.js';
import { fmtNumber } from './tasks.js';
import { backBar } from './ui.js';
import { LEVELS, freeVersion, visibleTopic, topicChosen } from './learn.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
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
  box.append(h('h1', null, 'Eingebrannt'));
  box.append(h('p', 'muted', 'Jede Aufgabe steigt in Stufen auf: Gelernt, Gefestigt (nach 30 Tagen noch gewusst), Sicher (nach 90 Tagen) und Eingebrannt (nach 180 Tagen, frei eingetippt). Für die höheren Stufen fragt Lumen bewusst ohne Auswahl.'));
  const tiers = h('div', 'tiers');
  for (let g = 1; g <= 4; g++) { const d = h('div', 'tier t' + g); d.append(h('b', null, String(counts[g])), h('span', null, TIERS[g])); tiers.append(d); }
  box.append(tiers);
  if (!cards.length) box.append(h('p', 'muted center', 'Noch nichts gelernt. Nach deiner ersten Tagesrunde stehen hier die ersten Aufgaben.'));
  for (const s of content.subjects) {
    // pro Fach: wie viel ist schon eingebrannt (von allen Aufgaben der eigenen Fächer und Stufe)?
    const total = content.topics.filter(t => t.subject === s.id && !t.special && visibleTopic(t) && topicChosen(t))
      .reduce((a, t) => a + (content.taskList[t.id] || []).filter(x => !SKIP.includes(x.type)).length, 0);
    const list = cards.filter(c => content.byTopic[c.task.topic].subject === s.id).sort((a, b) => b.g - a.g);
    if (!list.length) continue;
    const per = [0, 0, 0, 0, 0]; for (const c of list) per[c.g]++;
    const sec = h('div', 'stack-s');
    const head = h('div', 'spread'); head.append(h('p', 'eyebrow', s.name), h('span', 'muted small', `${per[4]} von ${Math.max(total, list.length)} eingebrannt`));
    const bar = h('div', 'level-bar'); bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `${s.name}: ${per[1]} gelernt, ${per[2]} gefestigt, ${per[3]} sicher, ${per[4]} eingebrannt von ${Math.max(total, list.length)}`);
    for (let g = 4; g >= 1; g--) { if (!per[g]) continue; const i = h('i', 'l' + g); i.style.width = (per[g] / Math.max(total, list.length) * 100) + '%'; bar.append(i); }
    sec.append(head, bar);
    const grid = h('div', 'album-grid');
    for (const c of list.slice(0, 40)) {
      const card = h('button', 'acard g' + c.g);
      card.append(h('span', 'aq', questionText(c.task)), h('span', 'at', TIERS[c.g]));
      card.onclick = () => {
        const el = h('div', 'stack');
        el.append(h('p', 'eyebrow', `${content.byTopic[c.task.topic].name} · ${TIERS[c.g]}`));
        el.append(h('h3', null, questionText(c.task)));
        const sol = h('p', 'sample', solutionText(c.task)); sol.style.fontWeight = '600';
        el.append(sol);
        if (c.task.explain) el.append(h('p', 'muted small', c.task.explain));
        el.append(h('p', 'muted small', HOW[c.g] + (c.g < 4 ? ' Nächste Stufe: ' + NEXT[c.g] : '')));
        if (c.g === 3 && !freeVersion(c.task)) el.append(h('p', 'muted small', 'Diese Aufgabe lässt sich nicht eintippen und bleibt deshalb bei „Sicher“.'));
        openSheet(el);
      };
      grid.append(card);
    }
    sec.append(grid);
    if (list.length > 40) sec.append(h('p', 'muted small', `… und ${list.length - 40} weitere`));
    box.append(sec);
  }
  view.append(box);
}
