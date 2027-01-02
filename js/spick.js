// Spickzettel (#/spickzettel/ID): ruhige Seite für den letzten Abend vor einer Prüfung.
// Zeiten und Hilfsmittel (nur zentrale Prüfungen), die letzten Fehler mit Lösung und die wichtigsten Regeln (data/regeln.json).
import { store } from './store.js';
import { content, regelFuer } from './content.js';
import { h, pageHead, fold, empty, merkListe } from './ui.js';
import { navigate } from './nav.js';
import { examTopics, mistakes, topicStats } from './learn.js';
import { solutionOf } from './session.js';
import { questionText } from './album.js';
import { daysLeft, dayText } from './exams.js';
import { ablauf } from './pruefinfo.js';
import { terminVon, auswahlZu } from './plan.js';

const EARLY = 3; // so viele Tage vorher taucht er auf der Seite der Prüfung auf
export const spickReady = e => { const d = daysLeft(e); return d != null && d >= 0 && d <= EARLY && examTopics(e).length > 0; };
const MAX_WRONG = 8, MAX_RULES = 8;

export function renderSpick(view, id) {
  const e = store.state.exams.find(x => x.id === id), box = h('div', 'stack fade-in spick');
  view.append(box);
  if (!e) { box.append(pageHead('Spickzettel', { back: ['/pruefen', 'Prüfungen'] }), empty('Diese Prüfung gibt es nicht mehr.', 'Zu den Prüfungen', () => navigate('/pruefen'))); return; }
  const day = daysLeft(e);
  box.append(pageHead('Spickzettel', { back: ['/pruefung/' + e.id, e.name], sub: `${e.name} · ${dayText(e)}` }));
  const facts = h('div'), rulesBox = h('div', 'stack');
  box.append(facts);
  const topics = examTopics(e), ids = new Set(topics.map(t => t.id));

  // Die letzten Fehler. Aufgaben mit Lese- oder Hörtext ergeben ohne den Text keinen Sinn.
  const wrong = mistakes().filter(m => ids.has(m.task.topic) && !m.task.text && !m.task.listen && m.task.type !== 'write' && solutionOf(m.task));
  if (wrong.length) {
    const c = h('div', 'card list');
    for (const m of wrong.slice(0, MAX_WRONG)) {
      const it = h('div', 'list-item'), l = h('div', 'row-text');
      l.append(h('span', null, questionText(m.task).replace(/\s+/g, ' ').trim().slice(0, 200)), h('span', 'sol', solutionOf(m.task)));
      if (m.task.explain && m.task.explain.length <= 220) l.append(h('span', 'muted small', m.task.explain));
      it.append(l); c.append(it);
    }
    const g = h('section', 'group'); g.append(h('h2', 'group-title', 'Das war zuletzt falsch'), c); box.append(g);
  } else box.append(h('p', 'muted', 'In diesen Themen hast du keine offenen Fehler.'));
  box.append(rulesBox, h('p', null, day === 0 ? 'Du hast genug geübt. Atme ruhig und fang mit dem an, was du sicher kannst.' : 'Einmal in Ruhe durchlesen, dann ist Schluss für heute. Pack deine Tasche und geh rechtzeitig schlafen.'));

  // Zuerst die Themen mit offenen Fehlern, dann die schwächsten
  const miss = {}; for (const m of wrong) miss[m.task.topic] = (miss[m.task.topic] || 0) + 1;
  const seen = new Set(), list = [], { ohne } = auswahlZu(e);
  // Merksatz zu einer Aufgabenart, die in dieser Prüfung nicht drankommt: weglassen
  const kommt = l => !l.merkmal || !ohne || ![l.merkmal].flat().every(m => content.stoff.merkmale[m].aufgaben.every(a => ohne.has(a)));
  for (const t of [...topics].sort((a, b) => (miss[b.id] || 0) - (miss[a.id] || 0) || topicStats(a.id).brightness - topicStats(b.id).brightness)) {
    const saetze = regelFuer(t.id);
    if (!saetze || seen.has(saetze)) continue; // zwei Themen mit denselben Sätzen: nur einmal zeigen
    const lines = saetze.filter(kommt);
    seen.add(saetze); if (lines.length) list.push({ t, lines });
  }
  const card = x => { const c = h('div', 'card stack-s'); c.append(h('h2', null, x.t.name)); c.append(merkListe(x.lines)); return c; };
  if (list.length) {
    const g = h('section', 'group'); g.append(h('h2', 'group-title', 'Merk dir das'), ...list.slice(0, MAX_RULES).map(card)); rulesBox.append(g);
    if (list.length > MAX_RULES) rulesBox.append(fold('Regeln zu den übrigen Themen', list.slice(MAX_RULES).map(card), `${list.length - MAX_RULES} weitere Themen`));
  }

  // Zentrale Prüfung: Beginn, Teile und Hilfsmittel
  const a = terminVon(e), zeilen = a ? ablauf(a.m, a.fach, a.niveau) : [];
  if (!zeilen.length) return;
  const c = h('div', 'card stack-s');
  c.append(...zeilen);
  const g = h('section', 'group'); g.append(h('h2', 'group-title', day === 0 ? 'Heute' : 'Der Ablauf'), c); facts.replaceWith(g);
}
