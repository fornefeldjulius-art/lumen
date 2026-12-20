// Kindermodus (Klasse 1–4): Vorlesen und Eltern-Bereich.
import { store, dayNum, keyToNum } from './store.js';
import { content } from './content.js';
import { h, backBar, toast } from './ui.js';
import { navigate } from './nav.js';
import { kidMode, topicStats, visibleTopic, isUnlocked } from './learn.js';

// ---------- Vorlesen (Sprachausgabe des Geräts, Deutsch) ----------
export function canSpeakDe() { return 'speechSynthesis' in window; }
export function speakDe(text) {
  if (!canSpeakDe() || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/_{2,}/g, ' … ').replace(/[*]/g, ''));
  const v = speechSynthesis.getVoices().find(x => /^de(-|_|$)/i.test(x.lang));
  if (v) u.voice = v;
  u.lang = v ? v.lang : 'de-DE';
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

// Vorlese-Knopf über einer Aufgabe: liest Frage und Antwortmöglichkeiten
export function readAloudButton(area) {
  const b = h('button', 'btn read-aloud', '🔊 Vorlesen');
  b.setAttribute('aria-label', 'Aufgabe vorlesen');
  b.onclick = () => {
    const q = area.querySelector('.q');
    const opts = [...area.querySelectorAll('.opt, .choice, .word')].map(x => x.textContent.trim()).filter(Boolean);
    speakDe([q ? q.textContent : '', opts.length ? 'Antworten: ' + opts.join(', ') : ''].join('. '));
  };
  return b;
}

// ---------- Eltern-Bereich ----------
let unlockedUntil = 0; // nach richtiger Rechenaufgabe 10 Minuten offen

export function renderParents(view) {
  const box = h('div', 'stack fade-in');
  box.append(backBar('/heute', 'Start'), h('h1', null, 'Für Eltern'));
  if (Date.now() > unlockedUntil) {
    const a = 13 + Math.floor(Math.random() * 27), b = 12 + Math.floor(Math.random() * 7);
    const c = h('div', 'card stack');
    c.append(h('p', null, 'Dieser Bereich ist für Erwachsene. Bitte rechne:'), h('h2', null, `${a} × ${b} = ?`));
    const inp = h('input', 'answer-input'); inp.inputMode = 'numeric'; inp.placeholder = 'Ergebnis';
    const ok = h('button', 'btn primary wide', 'Öffnen');
    const check = () => {
      if (Number(inp.value.trim()) === a * b) { unlockedUntil = Date.now() + 10 * 60000; view.replaceChildren(); renderParents(view); }
      else { inp.value = ''; toast('Das stimmt leider nicht.'); }
    };
    ok.onclick = check;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
    c.append(inp, ok);
    box.append(c);
    view.append(box);
    return;
  }
  const p = store.state.profile;
  // Fortschritt der letzten 7 Tage
  const today = dayNum();
  const days = Object.entries(store.state.days || {}).filter(([k]) => keyToNum(k) > today - 7);
  const done = days.filter(([, d]) => d.done).length;
  const total = days.reduce((s, [, d]) => s + (d.total || 0), 0), correct = days.reduce((s, [, d]) => s + (d.correct || 0), 0);
  const prog = h('div', 'card stack-s');
  prog.append(h('h2', null, 'Fortschritt'),
    h('p', null, `Diese Woche: ${done} von 7 Tagen geübt` + (total ? `, ${Math.round(correct / total * 100)} % richtig.` : '.')));
  const list = h('div', 'list');
  const topics = content.topics.filter(t => visibleTopic(t) && isUnlocked(t.id)).map(t => [t, topicStats(t.id)]).sort((x, y) => y[1].brightness - x[1].brightness);
  for (const [t, st] of topics.slice(0, 12)) {
    const it = h('div', 'list-item');
    it.append(h('span', null, t.name), h('span', 'pct', Math.round(st.brightness * 100) + ' %'));
    list.append(it);
  }
  if (!topics.length) list.append(h('p', 'muted small', 'Noch keine Themen geübt.'));
  prog.append(list);
  box.append(prog);

  // Einstellungen
  const set = h('div', 'card stack-s');
  set.append(h('h2', null, 'Einstellungen'));
  const row = (label, opts, cur, pick) => {
    const r = h('div', 'stack-s'); r.append(h('span', 'muted small', label));
    const w = h('div', 'row');
    for (const [v, l] of opts) {
      const b = h('button', 'btn' + (v === cur ? ' primary' : ''), l); b.style.flex = '1';
      b.onclick = () => { pick(v); store.save(); view.replaceChildren(); renderParents(view); };
      w.append(b);
    }
    r.append(w); return r;
  };
  set.append(
    row('Tägliche Lernzeit', [[5, '5 Minuten'], [10, '10 Minuten']], p.minutes, v => (p.minutes = v)),
    row('Vorlesen', [[true, 'An'], [false, 'Aus']], !!p.readAloud, v => (p.readAloud = v)),
    row('Klasse', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], p.grade, v => (p.grade = v)),
    row('Ansicht', [[true, 'Kindermodus'], [false, 'Normal']], kidMode(), v => { p.kidMode = v; document.body.classList.toggle('kid', kidMode()); }),
  );
  if (!canSpeakDe()) set.append(h('p', 'muted small', 'Dieses Gerät unterstützt keine Sprachausgabe.'));
  box.append(set);

  const more = h('div', 'card stack-s');
  more.append(h('h2', null, 'Daten'), h('p', 'muted small', 'Alle Daten bleiben auf diesem Gerät. Unter „Profil“ kannst du den Fortschritt als Datei sichern.'));
  const b = h('button', 'btn wide', 'Zu „Profil“ (Sichern, Profile wechseln)');
  b.onclick = () => navigate('/profil');
  more.append(b);
  box.append(more);
  view.append(box);
}

export function parentsUnlocked() { return Date.now() <= unlockedUntil; }
