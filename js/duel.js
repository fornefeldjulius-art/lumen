// Duelle mit Freunden, ganz ohne Server: Das Duell steckt im Link.
// A spielt 8 Aufgaben und schickt den Link. B öffnet ihn (braucht den Lumen-Code), spielt dieselben
// 8 Aufgaben und schickt das Ergebnis per Link zurück. Beide sehen dann den Vergleich.
import { store } from './store.js';
import { content } from './content.js';
import { runSession } from './session.js';
import { questionText } from './album.js';
import { copyText, toast, backBar } from './ui.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const N = 8;
const OK_TYPES = new Set(['mc', 'gap', 'number', 'match', 'order', 'tf', 'error']);

// ---------- Link ----------
function b64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
export function duelLink(d) {
  const pack = { v: 1, id: d.id, ids: d.ids, a: d.a, b: d.b || undefined };
  return location.origin + location.pathname + '#duell=' + b64(JSON.stringify(pack));
}
const cleanPlayer = p => p && typeof p === 'object'
  ? { n: String(p.n || 'Jemand').slice(0, 20), r: String(p.r || '').replace(/[^01]/g, '').slice(0, N), t: Math.max(0, Math.min(36000, Number(p.t) || 0)) }
  : null;
export function parseDuel(hash) {
  const m = /^#?duell=([A-Za-z0-9_-]+)$/.exec(hash || '');
  if (!m) return null;
  try {
    const d = JSON.parse(unb64(m[1]));
    if (!d || d.v !== 1 || !Array.isArray(d.ids)) return null;
    const ids = d.ids.slice(0, N).map(String).filter(id => content.tasks[id]);
    if (ids.length < 3) return null;
    return { id: String(d.id).replace(/[^a-z0-9]/gi, '').slice(0, 12), ids, a: cleanPlayer(d.a), b: cleanPlayer(d.b) };
  } catch { return null; }
}

// ---------- Duell anlegen ----------
function pickTasks() {
  const want = { de: 3, ma: 2, en: 2, lo: 1 };
  const out = [];
  for (const [sid, n] of Object.entries(want)) {
    const pool = content.topics.filter(t => t.subject === sid && !t.special)
      .flatMap(t => content.taskList[t.id])
      .filter(t => OK_TYPES.has(t.type) && t.lv <= 2 && !t.text && !t.listen);
    for (let k = 0; k < n && pool.length; k++) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
  }
  return out.sort(() => Math.random() - 0.5);
}
const duels = () => store.state.duels || (store.state.duels = {});
const score = p => (p && p.r ? [...p.r].filter(c => c === '1').length : 0);

// ---------- Name ----------
function askName(ui) {
  return new Promise(resolve => {
    const have = store.state.settings.name;
    if (have) return resolve(have);
    const el = h('div', 'stack');
    el.append(h('h2', null, 'Dein Name für Duelle'), h('p', 'muted small', 'Den sieht nur, wem du einen Duell-Link schickst. Ein Spitzname reicht.'));
    const inp = h('input', 'answer-input'); inp.maxLength = 20; inp.placeholder = 'Name'; inp.autocomplete = 'nickname';
    const b = h('button', 'btn primary wide', 'Weiter');
    b.onclick = () => {
      const v = inp.value.trim().slice(0, 20);
      if (!v) { inp.focus(); return; }
      store.state.settings.name = v; store.save(); ui.closeSheet(() => resolve(v)); // erst weiter, wenn das Blatt zu ist
    };
    el.append(inp, b);
    ui.openSheet(el);
    setTimeout(() => inp.focus(), 100);
  });
}

function play(ids, onDone) {
  const t0 = Date.now();
  runSession({
    items: ids.map(id => ({ id, kind: 'duel' })),
    rate: false, // Duell: keine Selbstbewertung
    onEnd: ({ results, aborted }) => {
      if (aborted || results.length < ids.length) { onDone(null); return; }
      const r = ids.map(id => (results.find(x => x.id === id) || {}).ok ? '1' : '0').join('');
      onDone({ r, t: Math.round((Date.now() - t0) / 1000) });
    },
  });
}

export async function startNewDuel(ui) {
  const name = await askName(ui);
  const d = { id: Math.random().toString(36).slice(2, 10), ids: pickTasks(), created: Date.now() };
  play(d.ids, res => {
    if (!res) { ui.go('heute'); return; }
    d.a = { n: name, ...res }; d.role = 'a';
    duels()[d.id] = d; store.save();
    ui.go('duell', d.id);
  });
}

// Link geöffnet
export function receiveDuel(d, ui) {
  const mine = duels()[d.id];
  if (mine) {
    // eigenes Duell: Antwort von B übernehmen
    if (mine.role === 'a' && d.b && !mine.b) { mine.b = d.b; store.save(); toast(`${d.b.n} hat geantwortet.`); }
    ui.go('duell', d.id);
    return;
  }
  if (d.a && d.b) { duels()[d.id] = { ...d, role: 'x', created: Date.now() }; store.save(); ui.go('duell', d.id); return; }
  duels()[d.id] = { ...d, role: 'b', created: Date.now(), b: null }; store.save();
  ui.go('duell', d.id);
}

// ---------- Ansicht ----------
export function renderDuel(view, id, ui) {
  const d = duels()[id];
  const box = h('div', 'stack fade-in');
  box.append(backBar('/heute', 'Start'));
  if (!d) { box.append(h('p', 'muted', 'Dieses Duell gibt es nicht mehr.')); view.append(box); return; }
  const me = store.state.settings.name || 'Du';

  // B hat noch nicht gespielt
  if (d.role === 'b' && !d.b) {
    box.append(h('p', 'eyebrow', 'Duell'), h('h1', null, `${d.a.n} fordert dich heraus`));
    box.append(h('p', 'muted', `${d.ids.length} Aufgaben aus Deutsch, Mathe, Englisch und Logik. ${d.a.n} hatte ${score(d.a)} von ${d.ids.length} richtig.`));
    box.append(h('p', 'muted small', 'Keine Uhr läuft mit. Bei Gleichstand zählt die Zeit.'));
    const go = h('button', 'btn primary wide', 'Duell annehmen');
    go.onclick = async () => {
      const name = await askName(ui);
      play(d.ids, res => {
        if (!res) { ui.go('duell', d.id); return; }
        d.b = { n: name, ...res }; store.save();
        ui.go('duell', d.id);
      });
    };
    box.append(go);
    view.append(box);
    return;
  }

  // A wartet auf Antwort
  if (d.role === 'a' && !d.b) {
    box.append(h('p', 'eyebrow', 'Duell'), h('h1', null, `${score(d.a)} von ${d.ids.length} richtig`));
    box.append(h('p', 'muted', `In ${fmtTime(d.a.t)}. Schick den Link an eine Freundin oder einen Freund. Wer mehr richtig hat, gewinnt.`));
    box.append(shareButton(d, `Lumen-Duell: Ich habe ${score(d.a)} von ${d.ids.length}. Schaffst du mehr?`, 'Herausforderung senden'));
    box.append(h('p', 'muted small', 'Wer den Link öffnet, braucht den Lumen-Code. Das Ergebnis kommt als Link zurück: einfach öffnen.'));
    box.append(questionList(d));
    view.append(box);
    return;
  }

  // Vergleich
  const sa = score(d.a), sb = score(d.b);
  let winner = sa > sb ? d.a : sb > sa ? d.b : d.a.t < d.b.t ? d.a : d.b.t < d.a.t ? d.b : null;
  const head = h('div', 'card navy stack-s center');
  head.append(h('p', 'eyebrow', 'Duell-Ergebnis'));
  const sc = h('div', 'duel-score');
  sc.append(player(d.a, winner === d.a), h('span', 'duel-vs', ':'), player(d.b, winner === d.b));
  head.append(sc);
  head.append(h('p', null, winner ? `${winner.n} gewinnt${sa === sb ? ' (schneller)' : ''}.` : 'Unentschieden.'));
  box.append(head);
  if (d.role === 'b') {
    box.append(shareButton(d, `Lumen-Duell: ${d.a.n} ${sa} : ${sb} ${d.b.n}`, `Ergebnis an ${d.a.n} senden`));
  }
  box.append(questionList(d));
  if (d.role !== 'x') box.append(h('p', 'muted small center', `Gespielt als ${me}.`));
  view.append(box);
}

function player(p, win) {
  const el = h('div', 'duel-p' + (win ? ' win' : ''));
  el.append(h('b', null, String(score(p))), h('span', null, p.n), h('span', 'small', fmtTime(p.t)));
  return el;
}

function questionList(d) {
  const card = h('div', 'card');
  card.append(h('p', 'eyebrow', 'Die Aufgaben'));
  if (d.b) card.append(h('p', 'muted small', `Links ${d.a.n}, rechts ${d.b.n}`));
  const list = h('div', 'list');
  d.ids.forEach((id, i) => {
    const t = content.tasks[id];
    const it = h('div', 'list-item');
    const q = h('span', 'small', questionText(t)); q.style.flex = '1';
    const marks = h('span', 'duel-marks');
    marks.append(mark(d.a, i));
    if (d.b) marks.append(mark(d.b, i));
    it.append(q, marks);
    list.append(it);
  });
  card.append(list);
  return card;
}
function mark(p, i) { const ok = p.r[i] === '1'; const s = h('span', 'dm ' + (ok ? 'ok' : 'no'), ok ? '✓' : '×'); s.title = p.n; return s; }
function fmtTime(s) { const m = Math.floor(s / 60); return m ? `${m} min ${s % 60} s` : `${s} s`; }

function shareButton(d, text, label) {
  const b = h('button', 'btn primary wide', label);
  b.onclick = async () => {
    const url = duelLink(d);
    if (navigator.share) { try { await navigator.share({ title: 'Lumen-Duell', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    if (await copyText(text + '\n' + url)) toast('Link kopiert. Jetzt in einer Nachricht einfügen.');
    else { const ta = h('textarea', 'answer-area'); ta.readOnly = true; ta.rows = 4; ta.value = text + '\n' + url; b.after(ta); ta.select(); }
  };
  return b;
}

export function duelList() {
  return Object.values(duels()).sort((a, b) => b.created - a.created);
}
export function duelStatus(d) {
  if (d.role === 'b' && !d.b) return `${d.a.n} wartet auf dich`;
  if (!d.b) return `wartet auf Antwort · du ${score(d.a)}/${d.ids.length}`;
  return `${d.a.n} ${score(d.a)} : ${score(d.b)} ${d.b.n}`;
}
