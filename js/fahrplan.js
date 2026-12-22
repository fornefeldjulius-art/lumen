// Seite „Fahrplan“ (#/fahrplan) und die Karte mit den amtlichen ZP10-Terminen. Gerechnet wird in plan.js.
import { store, dayNum } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, fold, empty, toast } from './ui.js';
import { navigate } from './nav.js';
import { buildSprint, examTopics } from './learn.js';
import { runSession } from './session.js';
import { openWriting } from './write.js';
import { startExam } from './review.js';
import { fachName } from './profile.js';
import { newExamId, changed, dayText } from './exams.js';
import { practiceTopic } from './trainer.js';
import { zpModule, zpStatus, enterDates, currentPlan, makePlan, planView, planExams, subjectItems, allItems, weekText, GOAL } from './plan.js';

const HERE = '/fahrplan';
const longDate = key => new Date(key + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });

// ---------- Termine mit einem Tipp ----------
// back: Seite, die danach neu gezeichnet wird. Ohne Vorschlag null. hidden: auch zeigen, wenn ausgeblendet
export function datesCard(back, { primary = false, hidden = false } = {}) {
  const m = zpModule();
  if (!m || (!hidden && store.state.settings.zpOff === m.termine.jahr)) return null;
  const list = zpStatus(m), todo = list.filter(x => x.state !== 'da');
  if (!todo.length) return null;
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, `${m.name.replace(' NRW', '')} ${m.termine.jahr}`), h('p', 'muted small', `Amtliche Termine für Nordrhein-Westfalen, Beginn jeweils ${m.termine.uhr} Uhr.`));
  const l = h('div', 'list');
  for (const { t, e, state } of list) {
    const it = h('div', 'list-item'), left = h('span', 'row-text');
    left.append(h('span', 'row-title', fachName(t.fach)));
    if (state !== 'fehlt') left.append(h('span', 'row-sub', state === 'da' ? 'eingetragen' : `bei dir: ${longDate(e.date)}`));
    it.append(left, h('span', 'pct', longDate(t.datum)));
    l.append(it);
  }
  const neu = todo.filter(x => x.state === 'fehlt').length;
  const b = h('button', 'btn wide' + (primary ? ' primary' : ''), !neu ? 'Datum berichtigen' : neu < todo.length ? 'Termine übernehmen' : neu === 1 ? 'Termin eintragen' : `${neu === 3 ? 'Alle ' : ''}${neu} Termine eintragen`);
  b.onclick = () => {
    const r = enterDates(m, newExamId);
    changed();
    toast(!r.neu ? 'Datum berichtigt.' : r.neu === 1 ? 'Termin eingetragen.' : `${r.neu} Termine eingetragen.`);
    navigate(back, { replace: true });
  };
  c.append(l, b);
  if (!hidden) {
    const off = h('button', 'link', 'Nicht mehr zeigen');
    off.onclick = () => { store.state.settings.zpOff = m.termine.jahr; store.save(); navigate(back, { replace: true }); };
    const w = h('div', 'center'); w.append(off); c.append(w);
  }
  return c;
}

// Zeile, die zum Fahrplan führt (Seiten „Prüfungen“ und „ZP10 NRW“)
export function planRow() {
  if (!zpModule()) return null;
  const c = currentPlan();
  let sub = 'Zeigt dir jede Woche, was dran ist';
  if (c) {
    const v = planView(c), it = v.weeks[0] ? v.weeks[0].items : [];
    const n = it.filter(x => x.done).length;
    sub = (it.length ? `Diese Woche: ${n} von ${it.length} geschafft` : 'Diese Woche ist nichts Neues dran') + (v.open.length ? ` · ${v.open.length} noch offen` : '');
  }
  return group('', [row({ title: 'Fahrplan bis zur ZP10', sub, onClick: () => navigate(HERE) })]);
}

// ---------- Seite ----------
const nameOf = x => (x.kind === 'thema' ? content.byTopic[x.id].name : x.kind === 'schreiben' ? (content.writing.find(w => w.id === x.id) || {}).title || 'Schreibaufgabe'
  : x.kind === 'wdh' ? 'Schwache Themen wiederholen' : 'Probeprüfung');
function noteOf(x) {
  const f = fachName(x.f);
  if (x.kind === 'thema') return `${f} · ${x.done ? 'geschafft' : `${x.n} von ${x.goal} richtig`}`;
  return `${f} · ${x.done ? 'geschafft' : x.kind === 'schreiben' ? 'Schreibaufgabe' : x.kind === 'wdh' ? 'etwa 10 Minuten' : '12 Aufgaben mit Timer'}`;
}
const redraw = () => navigate(HERE, { replace: true });

function startItem(x, c) {
  if (x.kind === 'thema') { practiceTopic(x.id, GOAL); return; }
  if (x.kind === 'schreiben') { openWriting(content.writing.find(w => w.id === x.id), redraw); return; }
  const mark = () => { if (store.state.plan) { store.state.plan.log[x.key] = dayNum(); store.save(); } };
  // Themen der eingetragenen Prüfung, sonst alle aus dem Modul
  const exam = store.state.exams.find(e => e.subject === x.f && e.topics.length && c.m.termine.liste.some(t => t.fach === x.f && [t.datum, t.nach].includes(e.date)));
  const topics = exam ? examTopics(exam) : subjectItems(c.m, x.f).topics.map(id => content.byTopic[id]);
  if (x.kind === 'probe') { startExam(topics, 'ZP10 ' + fachName(x.f), HERE, 12, mark); return; }
  const items = buildSprint(topics, 600);
  if (!items.length) { toast('Für diese Themen gibt es noch keine Aufgaben.'); return; }
  runSession({ items, onEnd: ({ results, aborted } = {}) => { if (!aborted && results && results.length) mark(); redraw(); } });
}
const itemRow = (x, c) => row({ title: nameOf(x), sub: noteOf(x), value: x.done ? '✓' : '', label: `${nameOf(x)}, ${noteOf(x)}`, onClick: () => startItem(x, c) });

export function renderPlan(view) {
  const box = h('div', 'stack fade-in');
  view.append(box);
  const back = ['/pruefen', 'Prüfungen'], m = zpModule();
  if (!m) { box.append(pageHead('Fahrplan', { back }), empty('Den Fahrplan gibt es für die ZP10 in Nordrhein-Westfalen, Klasse 10.', 'Zu den Prüfungen', () => navigate('/pruefen'))); return; }
  const c = currentPlan();
  if (!c) { intro(box, m, back); return; }
  const v = planView(c), week = v.weeks[0], ahead = week.w > dayNum();
  box.append(pageHead('Fahrplan', { back, sub: `Woche ${v.no} von ${v.count} · ${v.done} von ${v.total} geschafft` }));

  // Diese Woche
  const okN = week.items.filter(x => x.done).length;
  const card = h('div', 'card stack-s');
  const top = h('div', 'spread'); top.append(h('h2', null, ahead ? 'Ab Montag' : 'Diese Woche'), h('span', 'pill', weekText(week.w))); card.append(top);
  if (week.items.length) {
    const bar = h('div', 'bar'), fill = h('i'); fill.style.width = Math.round(okN / week.items.length * 100) + '%'; bar.append(fill);
    bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${okN} von ${week.items.length} geschafft`);
    card.append(h('p', 'muted small', `${okN} von ${week.items.length} geschafft`), bar);
  }
  for (const x of week.exams) card.append(h('p', null, `${x.t.name}: ${dayText({ date: keyOf(x.day) })}, ${longDate(keyOf(x.day))}`));
  // Haupt-Knopf: das Nächste aus dieser Woche, dann Liegengebliebenes, dann die nächste Woche
  const later = v.weeks.slice(1).flatMap(w => w.items.filter(x => !x.done && (x.kind === 'thema' || x.kind === 'schreiben')));
  const own = week.items.find(x => !x.done), next = own || v.open[0] || later[0];
  if (!own) card.append(h('p', 'small', week.items.length ? 'Diese Woche ist geschafft.' : 'Diese Woche ist nichts Neues dran.'));
  if (next) {
    const b = h('button', 'btn primary wide', (own ? 'Weiter: ' : v.open.length ? 'Nachholen: ' : 'Vorarbeiten: ') + nameOf(next));
    b.onclick = () => startItem(next, c);
    card.append(b);
  }
  box.append(card);
  if (week.items.length) box.append(group('Das ist dran', week.items.map(x => itemRow(x, c))));

  if (v.open.length) {
    const g = group('Noch offen von vorher', v.open.slice(0, 4).map(x => itemRow(x, c)));
    if (v.open.length > 4) { const l = h('div', 'rows'); l.append(...v.open.slice(4).map(x => itemRow(x, c))); g.append(fold('Alles Offene zeigen', [l], `${v.open.length - 4} weitere`)); }
    box.append(g);
    const re = h('button', 'btn wide', 'Offenes neu verteilen');
    re.onclick = () => { store.state.plan = makePlan(m, c.p); changed(); toast('Neu verteilt.'); redraw(); };
    box.append(re);
  }

  // Alle weiteren Wochen
  const rest = v.weeks.slice(1);
  if (rest.length) {
    const body = rest.map(w => {
      const d = h('div', 'plan-week');
      d.append(h('b', null, weekText(w.w)));
      for (const f of [...new Set(w.items.map(x => x.f))]) d.append(h('span', 'muted small', `${fachName(f)}: ${w.items.filter(x => x.f === f)
        .map(x => (x.kind === 'schreiben' ? 'Schreiben: ' : '') + nameOf(x) + (x.done ? ' ✓' : '')).join(' · ')}`));
      for (const x of w.exams) d.append(h('span', 'small plan-exam', `${x.t.name} am ${longDate(keyOf(x.day))}`));
      return d;
    });
    box.append(fold('Die nächsten Wochen', body, rest.length === 1 ? 'Eine Woche' : `${rest.length} Wochen bis zur letzten Prüfung`));
  }
  const end = h('button', 'link danger', 'Fahrplan beenden');
  end.onclick = () => { if (!confirm('Fahrplan beenden? Dein Lernfortschritt bleibt.')) return; store.state.plan = null; changed(); redraw(); };
  const w = h('div', 'center'); w.append(end);
  box.append(h('p', 'muted small', `Ein Thema ist geschafft, wenn du seit dem Start ${GOAL} Aufgaben daraus richtig hast. Die Tagesrunde zählt mit und nimmt die Themen der Woche öfter.`), w);
}
const keyOf = n => new Date(n * 86400000).toISOString().slice(0, 10);

function intro(box, m, back) {
  const plan = makePlan(m), v = planView({ m, p: plan }), n = Math.max(1, Math.round(plan.items.length / new Set(plan.items.map(x => x.w)).size));
  const ex = planExams(m);
  box.append(pageHead('Fahrplan', { back, sub: `Bis zur ZP10 ${m.termine.jahr}` }));
  const c = h('div', 'card stack-s');
  const all = allItems(m).length;
  c.append(h('h2', null, 'Jede Woche ein Stück'),
    h('p', null, `Lumen verteilt ${all} Themen und Schreibaufgaben auf die Wochen bis zu deinen Prüfungen. Das sind ${n === 1 ? 'etwa eins' : `etwa ${n}`} pro Woche.`),
    h('p', 'muted small', 'Schwächere Themen kommen zuerst. Die letzten zwei Wochen vor jeder Prüfung sind zum Wiederholen da, mit einer Probeprüfung pro Woche.'));
  const b = h('button', 'btn primary wide', 'Fahrplan starten');
  b.onclick = () => { store.state.plan = makePlan(m); changed(); redraw(); };
  c.append(b);
  box.append(c);
  const first = v.weeks.find(w => w.items.length);
  if (first) { const l = h('div', 'card list'); for (const x of first.items) { const it = h('div', 'list-item'); it.append(h('span', null, nameOf(x)), h('span', 'pct', fachName(x.f))); l.append(it); } const g = h('section', 'group'); g.append(h('h2', 'group-title', 'So fängt es an'), l); box.append(g); }
  box.append(h('p', 'muted small', ex.map(x => `${fachName(x.t.fach)}: ${longDate(keyOf(x.day))}`).join(' · ')));
}
