// Seite „Fahrplan“ (#/fahrplan) und die Karte mit den amtlichen Terminen der eigenen Prüfung. Gerechnet wird in plan.js.
import { store, dayNum } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, fold, empty, toast, openSheet, closeSheet } from './ui.js';
import { navigate } from './nav.js';
import { buildSprint, examTopics } from './learn.js';
import { runSession } from './session.js';
import { openWriting } from './write.js';
import { startExam } from './review.js';
import { profile } from './profile.js';
import { fuerLand, FAECHER } from './schule.js';
import { fachIn, frueh, spaet, niveauWahl } from './pruefung.js';
import { spanne, beginn } from './pruefinfo.js';
import { newExamId, changed, dayText, field } from './exams.js';
import { practiceTopic } from './trainer.js';
import { probeFaecher, niveauCard } from './probe.js';
import { zielModul, planModul, terminStand, enterDates, currentPlan, makePlan, planView, planExams, stoffVon, auswahlZu, allItems, weekText, zurWahl, GOAL } from './plan.js';

const HERE = '/fahrplan';
const longDate = key => new Date(key + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });

// ---------- Termine mit einem Tipp ----------
const ausKey = m => `${m.id}:${m.jahr}`;
let weitereOffen = false; // „Weitere Fächer eintragen“ bleibt offen, solange man dabei ist
// back: Seite, die danach neu gezeichnet wird. Ohne Vorschlag null. hidden: auch zeigen, wenn ausgeblendet. id: nur zu diesem Modul
export function datesCard(back, { primary = false, hidden = false, id = '' } = {}) {
  const m = zielModul();
  if (!m || (id && m.id !== id) || (!hidden && store.state.settings.termineAus.includes(ausKey(m)))) return null;
  const list = terminStand(m), { x } = m.pruefung, frei = x.wahl ? [] : list.filter(y => y.t.einzeln), pflicht = list.filter(y => !frei.includes(y));
  // Von den Fächern zur Wahl schreibt man eins. Steht eins im Kalender, zählen die anderen nicht mehr.
  const gewaehlt = frei.some(y => y.e) ? frei.filter(y => y.e) : frei, offen = l => l.filter(y => y.state !== 'da');
  if (!offen(pflicht).length && !offen(gewaehlt).length) return null;
  const again = () => navigate(back, { replace: true });
  const { uhr } = m.termine, kopf = [h('h2', null, `${x.name} ${m.jahr}`), h('p', 'muted small', list.some(y => y.t.offen) ? `Die Termine für ${m.jahr} stehen hier noch nicht. Den Tag sagt dir deine Schule.${x.wahl ? '' : ' Trag ihn selbst ein, dann bekommst du auch einen Fahrplan dazu.'}` : list.some(y => !y.t.datum) ? `Schriftliche Prüfungen: ${zeitraum(list)}. Das Land nennt nur den Zeitraum. Trag den Tag ein, sobald deine Schule ihn dir sagt.` : `Amtliche Termine ${fuerLand(m.pruefung.land)}${!uhr ? '.' : typeof uhr === 'string' ? `, Beginn jeweils ${uhr} Uhr.` : `. ${beginn(x, uhr)}`}`)];
  const ende = [];
  if (!hidden) {
    const off = h('button', 'link', 'Nicht mehr zeigen');
    off.onclick = () => { store.state.settings.termineAus.push(ausKey(m)); store.save(); again(); };
    const w = h('div', 'center'); w.append(off); ende.push(w);
  }
  if (x.wahl) return wahlCard(m, list, kopf, ende, again);
  const c = h('div', 'card stack-s'), todo = offen(pflicht);
  c.append(...kopf);
  if (todo.some(y => !y.t.datum)) {
    const l = h('div', 'list');
    l.append(...pflicht.map(y => terminZeile(m, y, again)));
    c.append(l);
  } else if (todo.length) {
    const l = h('div', 'list'), neu = todo.filter(y => y.state === 'fehlt').length;
    for (const { t, e, state } of pflicht) {
      const it = h('div', 'list-item'), left = h('span', 'row-text');
      left.append(h('span', 'row-title', t.titel));
      if (state !== 'fehlt') left.append(h('span', 'row-sub', state === 'da' ? 'eingetragen' : `bei dir: ${longDate(e.date)}`));
      it.append(left, h('span', 'pct', longDate(t.datum)));
      l.append(it);
    }
    const b = h('button', 'btn wide' + (primary ? ' primary' : ''), !neu ? 'Datum berichtigen' : neu < todo.length ? 'Termine übernehmen' : neu === 1 ? 'Termin eintragen' : `${neu !== pflicht.length ? neu : neu === 2 ? 'Beide' : 'Alle ' + neu} Termine eintragen`);
    b.onclick = () => {
      const r = enterDates(m, newExamId);
      changed();
      toast(!r.neu ? 'Datum berichtigt.' : r.neu === 1 ? 'Termin eingetragen.' : `${r.neu} Termine eingetragen.`);
      again();
    };
    c.append(l, b);
  }
  if (offen(gewaehlt).length) {
    const l = h('div', 'list');
    l.append(...gewaehlt.map(y => terminZeile(m, y, again)));
    c.append(h('p', 'small', todo.length ? 'Dazu kommt das Fach, das du gewählt hast:' : 'Trag noch das Fach ein, das du gewählt hast:'), l);
  }
  c.append(...ende);
  return c;
}
// Vorschlag für „Nächste Prüfung“ auf dem Start, im Schuljahr der Prüfung: ihr erster amtlicher Termin, der noch nicht im Kalender steht.
// { name: „ZP10 Deutsch“, wann: „am 11. Mai“ } oder null, auch wenn der Tag hier noch nicht steht. Wer die Karte mit den Terminen ausgeblendet
// hat, bekommt keinen. Welche Fächer jemand im Abitur schreibt, weiß Lumen nicht, dann steht dort nur die Prüfung.
export function terminVorschlag() {
  const m = zielModul();
  if (!m || m.klasse !== profile().grade || store.state.settings.termineAus.includes(ausKey(m))) return null;
  const list = terminStand(m).filter(y => !y.e && !y.t.offen), fest = list.find(y => !zurWahl(m, y.t)), y = fest || list[0];
  if (!y) return null;
  const tag = new Date(frueh(y.t) + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
  return { name: fest ? y.t.name : m.pruefung.x.kurz, wann: `${fest && y.t.datum ? 'am' : 'ab'} ${tag}` };
}
const zeitraum = list => spanne({ von: list.map(y => frueh(y.t)).sort()[0], bis: list.map(y => spaet(y.t)).sort().pop() });
// Ein Fach mit eigenem Knopf
function terminZeile(m, { t, e, state }, again) {
  const it = h('div', 'list-item'), left = h('span', 'row-text'), wann = t.datum ? longDate(t.datum) : e ? longDate(e.date) : 'Tag noch offen';
  left.append(h('span', 'row-title', t.titel), h('span', 'row-sub', wann + (state === 'anders' ? `, bei dir: ${longDate(e.date)}` : state === 'da' ? ' · eingetragen' : '')));
  it.append(left);
  if (state !== 'da') {
    const b = h('button', 'btn small-btn', state === 'anders' ? 'Berichtigen' : 'Eintragen'), w = h('div', 'row tight');
    b.setAttribute('aria-label', `${t.titel} ${state === 'anders' ? 'berichtigen' : 'eintragen'}`);
    const tun = (tag = '') => { const y = window.scrollY; weitereOffen = true; enterDates(m, newExamId, t.key, tag); changed(); toast(state === 'anders' ? 'Datum berichtigt.' : `${t.titel} ist eingetragen.`); again(); window.scrollTo(0, y); };
    b.onclick = () => (t.datum ? tun() : fragTag(t, tun));
    w.append(b); it.append(w);
  }
  return it;
}
// Steht der Tag nicht fest, fragt Lumen danach
function fragTag(t, fertig) {
  const c = h('div', 'stack-s'), d = h('input', 'date-input'), b = h('button', 'btn primary wide', 'Eintragen'), nein = h('p', 'small');
  Object.assign(d, { type: 'date', min: t.von, max: t.bis });
  nein.setAttribute('role', 'alert');
  b.onclick = () => { if (d.value >= t.von && d.value <= t.bis) { const tag = d.value; closeSheet(() => fertig(tag)); } else nein.textContent = d.value ? `Der Tag muss im Zeitraum ${spanne(t)} liegen.` : 'Tippe auf das Feld und wähle den Tag.'; };
  c.append(h('h2', null, `Wann schreibst du ${t.titel}?`), h('p', 'muted small', t.offen ? 'Den Tag sagt dir deine Schule.' : `Der Tag liegt im Zeitraum ${spanne(t)}. Welcher es ist, sagt dir deine Schule.`), field('Tag der Prüfung', d), nein, b); // Ein leeres Datumsfeld ist auf dem iPhone nur ein weißer Kasten
  openSheet(c);
}
// Abitur: Hier wählt man die Fächer, deshalb hat jedes seinen eigenen Knopf. Die eigenen Fächer stehen vorn.
function wahlCard(m, list, kopf, ende, again) {
  const { x } = m.pruefung, da = new Set(list.filter(y => y.e).map(y => y.t.fach)), eigene = profile().subjects;
  // Steht ein Fach schon mit einem Niveau im Kalender, fällt die Zeile zum anderen weg
  const zeilen = list.filter(y => y.e || !da.has(y.t.fach)), meine = zeilen.filter(y => y.e || eigene.includes(y.t.fach) || !FAECHER.some(f => f[0] === y.t.fach)), andere = zeilen.filter(y => !meine.includes(y));
  const liste = l => { const c = h('div', 'list'); c.append(...l.map(y => terminZeile(m, y, again))); return c; };
  const inhalt = [meine.length ? liste(meine) : liste(andere)];
  if (meine.length && andere.length) { const d = h('details', 'exam-info'); d.append(h('summary', null, 'Weitere Fächer'), liste(andere)); inhalt.push(d); }
  if (list.some(y => y.e)) {
    const f = fold('Weitere Fächer eintragen', [kopf[1], ...inhalt, ...ende], `${x.name} ${m.jahr}`);
    f.open = weitereOffen;
    f.addEventListener('toggle', () => { if (f.isConnected) weitereOffen = f.open; });
    return f;
  }
  const c = h('div', 'card stack-s');
  c.append(...kopf, h('p', 'small', `Trag die Fächer ein, die du schriftlich schreibst.${m.klasse === profile().grade ? ` Dann bekommst du auch einen Fahrplan${probeFaecher(m).length ? ' und Übungsproben' : ''} dazu.` : ''}`), ...inhalt, ...ende);
  return c;
}

// Zeile, die zum Fahrplan führt (Seite „Prüfungen“ und die Seite des Moduls)
export function planRow(id = '') {
  const m = planModul();
  if (!m || (id && m.id !== id)) return null;
  const c = currentPlan();
  let sub = 'Zeigt dir jede Woche, was dran ist';
  if (c) {
    const v = planView(c), it = v.weeks[0] ? v.weeks[0].items : [];
    const n = it.filter(x => x.done).length;
    sub = (it.length ? `Diese Woche: ${n} von ${it.length} geschafft` : 'Diese Woche ist nichts Neues dran') + (v.open.length ? ` · ${v.open.length} noch offen` : '');
  }
  return group('', [row({ title: 'Fahrplan bis ' + m.pruefung.x.bis, sub, onClick: () => navigate(HERE) })]);
}

// ---------- Seite ----------
const nameOf = x => (x.kind === 'thema' ? content.byTopic[x.id].name : x.kind === 'schreiben' ? (content.writing.find(w => w.id === x.id) || {}).title || 'Schreibaufgabe'
  : x.kind === 'wdh' ? 'Schwache Themen wiederholen' : 'Prüfungsmodus');
const fachOf = (m, f) => fachIn(m.pruefung.x, f);
function noteOf(x, m) {
  const f = fachOf(m, x.f);
  if (x.kind === 'thema') return `${f} · ${x.done ? 'geschafft' : `${x.n} von ${x.goal} richtig`}`;
  return `${f} · ${x.done ? 'geschafft' : x.kind === 'schreiben' ? 'Schreibaufgabe' : x.kind === 'wdh' ? 'etwa 10 Minuten' : '12 Aufgaben mit Timer'}`;
}
const redraw = () => navigate(HERE, { replace: true });

function startItem(x, c) {
  const { e: eigen } = terminStand(c.m).find(y => y.t.fach === x.f && y.e) || {}, a = eigen ? auswahlZu(eigen) : stoffVon(c.m, x.f);
  if (x.kind === 'thema') { practiceTopic(x.id, GOAL, a.ohne); return; }
  if (x.kind === 'schreiben') { openWriting(content.writing.find(w => w.id === x.id), redraw); return; }
  const mark = () => { if (store.state.plan) { store.state.plan.log[x.key] = dayNum(); store.save(); } };
  // Themen der eingetragenen Prüfung, sonst alle, die drankommen
  const topics = eigen && eigen.topics.length ? examTopics(eigen) : a.topics.map(id => content.byTopic[id]);
  if (x.kind === 'probe') { startExam(topics, `${c.m.pruefung.x.kurz} ${fachOf(c.m, x.f)}`, HERE, 12, mark, a); return; }
  const items = buildSprint(topics, 600, 'sprint', a);
  if (!items.length) { toast('Für diese Themen gibt es noch keine Aufgaben.'); return; }
  runSession({ items, onEnd: ({ results, aborted } = {}) => { if (!aborted && results && results.length) mark(); redraw(); } });
}
const itemRow = (x, c) => row({ title: nameOf(x), sub: noteOf(x, c.m), value: x.done ? '✓' : '', label: `${nameOf(x)}, ${noteOf(x, c.m)}`, onClick: () => startItem(x, c) });

export function renderPlan(view) {
  const box = h('div', 'stack fade-in');
  view.append(box);
  const back = ['/pruefen', 'Prüfungen'], m = planModul();
  if (!m) { box.append(pageHead('Fahrplan', { back }), empty(ohnePlan(), 'Zu den Prüfungen', () => navigate('/pruefen'))); return; }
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
  for (const x of week.exams) card.append(h('p', null, x.offen ? `${x.t.name}: ${spanne(x.t)}` : `${x.t.name}: ${dayText({ date: keyOf(x.day) })}, ${longDate(keyOf(x.day))}`));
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
      for (const f of [...new Set(w.items.map(x => x.f))]) d.append(h('span', 'muted small', `${fachOf(m, f)}: ${w.items.filter(x => x.f === f)
        .map(x => (x.kind === 'schreiben' ? 'Schreiben: ' : '') + nameOf(x) + (x.done ? ' ✓' : '')).join(' · ')}`));
      for (const x of w.exams) d.append(h('span', 'small plan-exam', `${x.t.name}${x.offen ? `: ${spanne(x.t)}` : ` am ${longDate(keyOf(x.day))}`}`));
      return d;
    });
    box.append(fold('Die nächsten Wochen', body, rest.length === 1 ? 'Eine Woche' : `${rest.length} Wochen bis zur letzten Prüfung`));
  }
  const end = h('button', 'link danger', 'Fahrplan beenden');
  end.onclick = () => { if (!confirm('Fahrplan beenden? Dein Lernfortschritt bleibt.')) return; store.state.plan = null; changed(); redraw(); };
  const w = h('div', 'center'); w.append(end);
  box.append(h('p', 'muted small', `Ein Thema ist geschafft, wenn du seit dem Start ${GOAL} Aufgaben daraus richtig hast. Die Tagesrunde arbeitet die Themen ab, die ältesten zuerst. Schreibaufgaben machst du extra.`), w);
}
const keyOf = n => new Date(n * 86400000).toISOString().slice(0, 10);
// Warum es gerade keinen Fahrplan gibt
function ohnePlan() {
  const z = zielModul(), g = profile().grade;
  if (z && z.klasse > g) return `Den Fahrplan gibt es ab Klasse ${z.klasse}. Dann schreibst du die Prüfung.`;
  if (!z) return 'Einen Fahrplan gibt es, wenn in diesem Schuljahr noch eine zentrale Prüfung ansteht.';
  if (planExams(z).length) return 'Für deine Prüfungsfächer hat Lumen noch keine Themen.';
  return `Trag zuerst unter „Prüfungen“ ein, ${z.pruefung.x.wahl ? 'welche Fächer du schriftlich schreibst' : 'wann du schreibst'}.`;
}

function intro(box, m, back) {
  const plan = makePlan(m), v = planView({ m, p: plan }), n = Math.max(1, Math.round(plan.items.length / new Set(plan.items.map(x => x.w)).size));
  const ex = planExams(m), mitNiveau = [...new Set(ex.map(y => y.t.fach))].filter(f => niveauWahl(m.pruefung.x, f).length > 1);
  box.append(pageHead('Fahrplan', { back, sub: `Bis ${m.pruefung.x.bis} ${m.jahr}` }));
  if (mitNiveau.length) box.append(niveauCard(m, mitNiveau, redraw, true));
  const c = h('div', 'card stack-s');
  const all = allItems(m).length;
  c.append(h('h2', null, 'Jede Woche ein Stück'),
    h('p', null, `Lumen verteilt ${all} Themen und Schreibaufgaben auf die Wochen bis zu deinen Prüfungen. Das sind ${n === 1 ? 'etwa eins' : `etwa ${n}`} pro Woche.`),
    h('p', 'muted small', 'Schwächere Themen kommen zuerst. Die letzten zwei Wochen vor jeder Prüfung sind zum Wiederholen da, mit einmal Prüfungsmodus pro Woche.'));
  const b = h('button', 'btn primary wide', 'Fahrplan starten');
  b.onclick = () => { store.state.plan = makePlan(m); changed(); redraw(); };
  c.append(b);
  box.append(c);
  const first = v.weeks.find(w => w.items.length);
  if (first) { const l = h('div', 'card list'); for (const x of first.items) { const it = h('div', 'list-item'); it.append(h('span', null, nameOf(x)), h('span', 'pct', fachOf(m, x.f))); l.append(it); } const g = h('section', 'group'); g.append(h('h2', 'group-title', 'So fängt es an'), l); box.append(g); }
  box.append(h('p', 'muted small', ex.map(x => `${x.t.titel}: ${x.offen ? spanne(x.t) : longDate(keyOf(x.day))}`).join(' · ')));
}
