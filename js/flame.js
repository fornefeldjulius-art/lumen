// Die Flamme: Serie als Flamme auf der Startseite, Flammen-Fenster und Meilenstein-Animation.
import { store, dayNum, dayKey, keyToNum, weekday } from './store.js';
import { h, pageHead } from './ui.js';
import { navigate, overlay } from './nav.js';
import { flameState } from './learn.js';

// ---------- Hier einstellen ----------
// Meilensteine: erst die feste Liste, danach geht es in gleichen Schritten endlos weiter (150, 200, 250 …).
export const MEILENSTEINE = { fest: [5, 10, 15, 20, 25, 50, 75, 100], danachAlle: 50 };
// Ab so vielen Tagen wird die Flamme eine Stufe größer und heller (mehr Schichten, stärkerer Schein).
export const STUFEN = [10, 25, 50, 100, 200];
// Ab diesem Meilenstein steigen bei der Animation zusätzlich feine Funken auf.
export const FUNKEN_AB = 50;
// Ab dieser Uhrzeit pulsiert die Flamme sanft, wenn das Tagesziel noch offen ist.
export const ABEND_AB = 18;
// Meilenstein-Animation in Millisekunden: Bewegung, dann ruhiges Endbild.
const PARTY_MS = 2000, PARTY_REST = 1500;

const SATZ_AUS = 'Deine Flamme ist erloschen. Heute zündest du sie neu an.';
const SATZ_NEU = 'Mit deinem ersten Tagesziel zündest du sie an.';

// ---------- Reine Funktionen ----------
const lastFixed = () => MEILENSTEINE.fest[MEILENSTEINE.fest.length - 1];
export function nextMilestone(n) {
  const f = MEILENSTEINE.fest.find(m => m > n);
  if (f) return f;
  const step = MEILENSTEINE.danachAlle;
  return Math.max(lastFixed(), Math.floor(n / step) * step) + step;
}
export const isMilestone = n => n > 0 && nextMilestone(n - 1) === n;
// Alle Meilensteine bis einschließlich best
export function reached(best) {
  const out = [];
  for (let m = nextMilestone(0); m <= best; m = nextMilestone(m)) out.push(m);
  return out;
}
export const flameStage = n => STUFEN.filter(s => n >= s).length;
const days = n => `${n} ${n === 1 ? 'Tag' : 'Tage'}`;

// ---------- Zeichnung ----------
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
// Schichten von hinten nach vorn: ab Stufe, Form, Verlauf [Stelle, Farbe, Deckkraft] von der Spitze zum Fuß, weiche Kante
const LAYERS = [
  { id: 'left', from: 2, soft: .5, d: 'M40 36C35 64 50 84 53 122C55 146 56 160 61 170C40 163 23 142 25 114C27 90 35 78 34 62C34 51 36 43 40 36Z', stops: [[0, '#6EA8FF', .25], [.4, '#6EA8FF', .75], [.8, '#4C86EE', .45], [1, '#3A72DC', 0]] },
  { id: 'right', from: 3, soft: .5, d: 'M99 28C94 54 105 78 102 110C99 141 82 163 61 170C76 150 82 130 82 106C82 84 88 72 89 56C90 44 94 35 99 28Z', stops: [[0, '#6EA8FF', .25], [.4, '#6EA8FF', .75], [.8, '#4C86EE', .45], [1, '#3A72DC', 0]] },
  { id: 'body', from: 0, d: 'M72 3C67 36 87 62 89 104C91 139 79 167 61 171C44 168 32 145 35 118C38 92 57 80 59 52C59 34 63 19 72 3Z', stops: [[0, '#8FBCFF', .7], [.3, '#6EA8FF', 1], [.68, '#4480EC', 1], [.88, '#2F68DA', 1], [1, '#2453B4', .9]] },
  { id: 'inner', from: 0, soft: 3.6, d: 'M67 48C62 80 78 98 78 126C78 148 70 160 61 162C51 160 43 147 45 130C47 108 63 92 67 48Z', stops: [[0, '#A9CCFF', .5], [.5, '#A9CCFF', .95], [1, '#8FBCFF', .75]] },
  { id: 'core', from: 1, soft: 2.6, d: 'M64 82C60 108 71 120 71 139C71 151 66 157 61 158C54 157 50 150 51 139C52 124 62 114 64 82Z', stops: [[0, '#EAF3FF', .7], [.5, '#FFFFFF', 1], [1, '#E3EEFF', .9]] },
];
const OUTLINE = LAYERS.find(l => l.id === 'body').d;
let uid = 0;
// state: 'on' (brennt), 'dim' (heute noch offen), 'off' (keine Serie) · size: 's' | 'l' | 'xl'
export function flameSvg({ stage = 0, state = 'on', size = 'l', pulse = false } = {}) {
  const f = h('span', `flame flame-${size} st${stage} is-${state}${pulse ? ' pulse' : ''}`);
  f.setAttribute('aria-hidden', 'true');
  const mk = cls => { const s = el('svg', { viewBox: '0 0 120 180', class: 'fl ' + cls, focusable: 'false' }); f.append(s); return s; };
  if (state === 'off') {
    const s = mk('fl-off');
    s.append(el('path', { d: OUTLINE, class: 'fl-line' }), el('path', { d: 'M61 171C62 162 59 156 62 147', class: 'fl-wick' }));
    return f;
  }
  f.append(h('span', 'fl-glow'));
  // Jede Schicht ist ein eigenes SVG: so bewegt das Handy nur fertige Bilder und muss nichts neu zeichnen
  for (const l of LAYERS) {
    if (stage < l.from) continue;
    const s = mk('fl-' + l.id), id = `fl${++uid}`;
    const g = el('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
    for (const [o, c, a] of l.stops) g.append(el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }));
    const defs = el('defs', {}); defs.append(g);
    const p = el('path', { d: l.d, fill: `url(#${id})` });
    if (l.soft) {
      const b = el('filter', { id: id + 'b', x: '-40%', y: '-20%', width: '180%', height: '140%' });
      b.append(el('feGaussianBlur', { stdDeviation: l.soft }));
      defs.append(b); p.setAttribute('filter', `url(#${id}b)`);
    }
    s.append(defs, p);
  }
  return f;
}

// ---------- Zustand ----------
// Längste Serie merken, auch für Lerntage aus der Zeit vor der Flamme
function syncBest(f) {
  const fl = store.state.flame;
  if (f.best > (fl.best || 0)) { fl.best = f.best; store.save(); }
}
const flameLook = f => (!f.days ? 'off' : f.doneToday ? 'on' : 'dim');
const isEvening = () => new Date().getHours() >= ABEND_AB;

// Kleine Flamme mit Zahl für die Startseite (oben rechts)
export function flameButton() {
  const f = flameState();
  syncBest(f);
  const look = flameLook(f);
  const b = h('button', 'flame-btn is-' + look);
  const fl = flameSvg({ stage: flameStage(f.days), state: look, size: 's', pulse: look === 'dim' && isEvening() });
  b.append(fl, h('span', 'flame-num', String(f.days)));
  b.setAttribute('aria-label', `Flamme: ${days(f.days)}${look === 'off' ? '' : f.doneToday ? ', heute geschafft' : ', heute noch offen'}`);
  b.onclick = () => navigate('/flamme');
  // Bleibt die Seite bis zum Abend offen, beginnt das Pulsieren von selbst
  if (look === 'dim' && !isEvening()) {
    const at = new Date(); at.setHours(ABEND_AB, 0, 1, 0);
    setTimeout(() => { if (fl.isConnected) fl.classList.add('pulse'); }, at.getTime() - Date.now());
  }
  return b;
}

// Ruhiger Satz für die Startseite am ersten Tag, an dem die Flamme erloschen ist, sonst ''
export function flameNote() {
  const today = dayNum(), f = flameState(today);
  if (!f.out) return '';
  const fl = store.state.flame, key = dayKey(today);
  if (fl.note === key) return SATZ_AUS;
  // Erloschen ist sie am ersten verpassten Tag nach dem letzten Lerntag. Ein Hinweis von danach gehört schon dazu.
  let outDay = today;
  for (let d = today; f.marks[d] && f.marks[d] !== 'done'; d--) if (f.marks[d] === 'miss') outDay = d;
  if (fl.note && keyToNum(fl.note) > outDay) return '';
  fl.note = key; store.save();
  return SATZ_AUS;
}

// ---------- Meilenstein-Animation ----------
// Nach dem Tagesziel: Meilenstein-Animation, falls heute einer erreicht ist.
// Löst genau einmal auf, wenn sie vorbei ist: true = wurde gezeigt, false = nichts fällig.
export async function celebrateIfDue() {
  // Runde kurz vor Mitternacht begonnen und danach beendet: es zählt der Tag der Runde
  const st = store.state, today = dayNum();
  const rk = st.round && st.round.date;
  const day = rk && st.days[rk] && st.days[rk].done && keyToNum(rk) === today - 1 && !(st.days[dayKey(today)] || {}).done ? today - 1 : today;
  const f = flameState(day), key = dayKey(day);
  syncBest(f);
  if (!f.doneToday || !isMilestone(f.days) || st.flame.party === key) return false;
  st.flame.party = key; store.save();
  await showParty(f.days);
  return true;
}

function showParty(n) {
  return new Promise(resolve => {
    const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const big = n >= FUNKEN_AB;
    const text = `${days(n)}. ${big ? 'Deine Flamme leuchtet hell.' : 'Deine Flamme brennt.'}`;
    const root = h('div', 'flame-party' + (big ? ' big' : '') + (calm ? ' calm' : ''));
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', text); root.tabIndex = -1;
    const stage = h('div', 'fp-stage');
    stage.append(h('span', 'fp-ring'));
    if (big) stage.append(h('span', 'fp-ring two'));
    const lift = h('div', 'fp-flame'); lift.append(flameSvg({ stage: flameStage(n), size: 'xl' }));
    stage.append(lift);
    if (big && !calm) for (let i = 0; i < 16; i++) {
      const s = h('span', 'fp-spark');
      s.style.setProperty('--x', `${Math.round(Math.sin(i * 2.4) * 62)}px`);
      s.style.setProperty('--dx', `${Math.round(Math.cos(i * 1.7) * 26)}px`);
      s.style.setProperty('--up', `${-170 - (i * 47) % 130}px`);
      s.style.setProperty('--d', `${450 + (i * 131) % 900}ms`);
      stage.append(s);
    }
    const prev = reached(n - 1).pop() || 0;
    const num = h('div', 'fp-num', String(calm ? n : prev));
    root.append(stage, num, h('p', 'fp-text', text));
    document.body.append(root);
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Zahl zählt hoch
    let raf = 0;
    const t0 = performance.now(), from = 450, dur = 1000;
    const count = t => {
      const p = Math.min(1, Math.max(0, (t - t0 - from) / dur));
      num.textContent = String(Math.round(prev + (n - prev) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(count);
    };
    if (!calm) raf = requestAnimationFrame(count);

    // Ende: Ablauf, Tipp und Zurück-Geste laufen alle durch onClose
    let closing = false, timer = 0;
    const ov = overlay(() => {
      clearTimeout(timer); cancelAnimationFrame(raf);
      document.body.style.overflow = oldOverflow;
      root.classList.add('out'); // blendet weich aus, nimmt aber keine Tipps mehr an
      setTimeout(() => root.remove(), 280);
      resolve();
    });
    const close = () => { if (closing || !ov.open) return; closing = true; clearTimeout(timer); ov.close(); };
    timer = setTimeout(close, PARTY_MS + PARTY_REST);
    root.onclick = close;
    root.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(); } };
    root.focus({ preventScroll: true });
  });
}

// ---------- Flammen-Fenster (#/flamme) ----------
export function renderFlame(view) {
  const today = dayNum(), f = flameState(today);
  syncBest(f);
  const box = h('div', 'stack fade-in flame-page');
  box.append(pageHead('Deine Flamme', { back: ['/heute', 'Start'] }));

  const look = flameLook(f);
  const hero = h('div', 'flame-hero');
  hero.append(flameSvg({ stage: flameStage(f.days), state: look, size: 'l', pulse: look === 'dim' && isEvening() }));
  if (f.days) {
    const n = h('p', 'flame-count'); n.append(h('b', null, String(f.days)), h('span', null, f.days === 1 ? 'Tag' : 'Tage'));
    hero.append(n);
  } else {
    hero.append(h('p', 'flame-text', f.out ? SATZ_AUS : SATZ_NEU));
    const b = h('button', 'btn primary', 'Weiter lernen'); b.onclick = () => navigate('/heute/los');
    hero.append(b);
  }
  box.append(hero);

  // Bis zum nächsten Meilenstein
  if (f.days) {
    const next = nextMilestone(f.days);
    const prog = h('div', 'flame-next');
    const bar = h('div', 'bar'), fill = h('i'); fill.style.width = f.days / next * 100 + '%'; bar.append(fill);
    bar.setAttribute('aria-hidden', 'true');
    prog.append(bar, h('p', 'flame-sub', `Noch ${days(next - f.days)} bis ${next}`));
    box.append(prog);
  }

  if (f.best) {
    const facts = h('div', 'flame-facts');
    for (const [label, val] of [['Längste Serie', days(f.best)], ['Joker diese Woche', f.jokerUsed ? 'Genutzt' : 'Verfügbar']]) {
      const c = h('div', 'card'); c.append(h('span', 'flame-sub', label), h('b', null, val)); facts.append(c);
    }
    box.append(facts, calendar(f, today), badges(f));
  }
  view.append(box);
}

function section(title, body) {
  const s = h('section', 'group');
  s.append(h('h2', 'group-title', title), body);
  return s;
}

// Letzte 5 Wochen, Montag bis Sonntag als Spalten
function calendar(f, today) {
  const start = today - ((weekday(today) + 6) % 7) - 28;
  const card = h('div', 'card flame-cal');
  const grid = h('div', 'cal-grid');
  for (const d of ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']) grid.append(h('span', 'cal-head', d));
  const sum = { done: 0, joker: 0, miss: 0 };
  for (let d = start; d < start + 35; d++) {
    const m = d > today ? 'future' : f.marks[d] || 'none';
    if (m in sum) sum[m]++;
    grid.append(h('span', `cal-dot ${m}${d === today ? ' today' : ''}`));
  }
  grid.setAttribute('role', 'img');
  grid.setAttribute('aria-label', `Letzte 5 Wochen: ${sum.done} ${sum.done === 1 ? 'Lerntag' : 'Lerntage'}, ${sum.joker} ${sum.joker === 1 ? 'Joker-Tag' : 'Joker-Tage'}, ${sum.miss} ${sum.miss === 1 ? 'verpasster Tag' : 'verpasste Tage'}. ${f.doneToday ? 'Heute ist geschafft.' : 'Heute ist noch offen.'}`);
  const legend = h('div', 'cal-legend'); legend.setAttribute('aria-hidden', 'true');
  for (const [c, t] of [['done', 'Lerntag'], ['joker', 'Joker'], ['miss', 'Verpasst']]) { const s = h('span'); s.append(h('i', 'cal-dot ' + c), document.createTextNode(t)); legend.append(s); }
  card.append(grid, legend);
  return section('Letzte 5 Wochen', card);
}

// Erreichte Meilensteine nach der längsten Serie, dazu dezent der nächste
function badges(f) {
  const list = h('ul', 'flame-badges');
  for (const m of reached(f.best)) { const b = h('li', 'badge', String(m)); b.setAttribute('aria-label', `${m} Tage erreicht`); list.append(b); }
  const next = nextMilestone(f.best);
  const n = h('li', 'badge next', String(next)); n.setAttribute('aria-label', `Als Nächstes: ${next} Tage`);
  list.append(n);
  return section('Meilensteine', list);
}
