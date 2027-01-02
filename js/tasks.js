// Aufgabentypen. Jede Funktion baut die Aufgabe in `el` und ruft am Ende api.done(ok, info).
// api.setCheck(fn|null) schaltet den Knopf "Prüfen" unten an oder aus.
import { formOk, dreiTeile, formenText } from './vokabel.js';
import { wuerfle } from './merkstoff.js';
import { bewerte } from './antwort.js';
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

export function parseNumber(s) {
  let t = String(s).trim().replace(/\s/g, '').replace(/[^\d.,\/-]+$/, '').replace(/^\+/, '').replace(/^[−–]/, '-');
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
  t = t.replace(',', '.');
  if (/^-?\d+\/\d+$/.test(t)) { const [a, b] = t.split('/').map(Number); return b ? a / b : NaN; }
  return t === '' ? NaN : Number(t);
}
// Drei Nachkommastellen, bei kleinen Zahlen so viele, dass drei gültige Stellen stehen bleiben (0,00227 statt 0,002)
export function fmtNumber(x) {
  if (Number.isInteger(x) || !Number.isFinite(x)) return String(x);
  const d = Math.min(12, Math.max(3, 2 - Math.floor(Math.log10(Math.abs(x)))));
  return x.toFixed(d).replace(/\.?0+$/, '').replace('.', ',');
}
// Hat die Zahl höchstens drei Nachkommastellen? (Rechenfehler wie 0,04000000000000001 zählen nicht)
const isShort = x => /^-?\d+(\.\d{1,3})?$/.test(String(Number(x.toPrecision(12))));
// Lösung einer Zahlenaufgabe als Text, z. B. „0,167 (gerundet)“
export function numberSolution(task) {
  const t = fmtNumber(task.answer), exact = Math.abs(parseNumber(t) - task.answer) <= Math.abs(task.answer) * 1e-9;
  return t + (task.unit ? ' ' + task.unit : '') + (exact ? '' : ' (gerundet)');
}
// Stimmt die Eingabe? Bei langen Dezimalzahlen (1/6 = 0,1666…) zählt auch die richtig gerundete Zahl:
// mindestens zwei Nachkommastellen, bei kleinen Zahlen mindestens zwei gültige Stellen (1/36 → 0,028).
export function numberOk(text, task) {
  const v = parseNumber(text), x = task.answer;
  if (Number.isNaN(v)) return false;
  if (Math.abs(v - x) <= (task.tol ?? 1e-9)) return true;
  const m = String(text).replace(/\D+$/, '').match(/[.,](\d+)$/);
  if (isShort(x) || !m || String(text).includes('/')) return false;
  const n = m[1].length;
  return n >= Math.max(2, 1 - Math.floor(Math.log10(Math.abs(x)))) && Math.abs(v - Number(x.toFixed(n))) < 1e-9;
}

export function question(el, task, text) {
  // Nur reiner Text: Lücken (___) werden als eigene Elemente eingefügt, nie als HTML.
  const q = h('div', 'q');
  String(text ?? task.q).split(/_{3,}/).forEach((part, k) => {
    if (k > 0) { const g = h('span', 'gap'); g.textContent = '\u00a0'; q.append(g); }
    q.append(document.createTextNode(part));
  });
  el.append(q);
  if (task.code) el.append(h('pre', 'code', task.code)); // Programmcode nur als Text
  if (task.hint) el.append(h('p', 'hint', task.hint));
  return q;
}

// ---------- Multiple Choice ----------
function mc(task, el, api) {
  question(el, task);
  const order = task.fixed ? task.options.map((_, i) => i) : shuffle(task.options.map((_, i) => i));
  const box = h('div', 'opts' + (task.options.length === 2 && task.options.every(o => o.length < 14) ? ' two' : ''));
  order.forEach(i => {
    const b = h('button', 'opt', task.options[i]);
    b.onclick = () => {
      box.classList.add('locked');
      const ok = i === task.answer;
      b.classList.add(ok ? 'right' : 'wrong');
      [...box.children].forEach((c, k) => { if (order[k] === task.answer) c.classList.add('right'); else if (c !== b) c.classList.add('dim'); });
      api.done(ok, { solution: task.options[task.answer] });
    };
    box.append(b);
  });
  el.append(box);
}

// ---------- Lückentext ----------
function gap(task, el, api) {
  const q = question(el, task);
  const fill = txt => {
    const gaps = [...q.querySelectorAll('.gap')]; if (!gaps.length) return;
    if (task.fills) txt = task.fills[task.answer];
    const parts = gaps.length > 1 ? txt.split(' … ') : [txt];
    gaps.forEach((g, k) => {
      const t = parts[k] ?? '';
      if (t === '') g.remove(); else { g.textContent = t; g.classList.add('filled'); }
    });
  };
  if (task.options) {
    const box = h('div', 'opts' + (task.options.length <= 4 && task.options.every(o => o.length < 14) ? ' two' : ''));
    task.options.forEach((o, i) => {
      const b = h('button', 'opt', o);
      b.onclick = () => {
        box.classList.add('locked');
        const ok = i === task.answer;
        b.classList.add(ok ? 'right' : 'wrong');
        [...box.children].forEach((c, k) => { if (k === task.answer) c.classList.add('right'); else if (c !== b) c.classList.add('dim'); });
        fill(task.options[task.answer]);
        api.done(ok, { solution: task.options[task.answer] });
      };
      box.append(b);
    });
    el.append(box);
  } else if (task.formen) dreiFormen(task, el, api, fill);
  else {
    const inp = textInput(el, task.placeholder || 'Antwort');
    api.setCheck(() => {
      if (!inp.value.trim()) return;
      const { ok, fast, voll } = task.pruef ? { ok: task.pruef(inp.value) } : bewerte(task, inp.value); // pruef: eigene Karten (vokabel.js)
      inp.classList.add(ok ? 'right' : 'wrong'); inp.disabled = true;
      fill(task.accept[0]);
      api.done(ok, { solution: task.accept[0], fast, voll });
    }, inp);
  }
}

// Drei Verbformen: drei Felder. Wer alle drei ins erste tippt („buy, bought, bought“), hat sie auch.
function dreiFormen(task, el, api, fill) {
  const box = h('div', 'formen');
  el.append(box);
  const felder = task.formen.map((_, k) => { const i = textInput(box, `${k + 1}. Form`, 'text', !k); i.setAttribute('aria-label', `${k + 1}. Form`); return i; });
  const voll = () => felder.every(i => i.value.trim()), alleImErsten = () => (felder.slice(1).some(i => i.value.trim()) ? null : dreiTeile(felder[0].value));
  const check = () => {
    const alle = alleImErsten();
    if (alle) felder.forEach((i, k) => { i.value = alle[k]; });
    if (!voll()) { felder.find(i => !i.value.trim()).focus({ preventScroll: true }); return; }
    const gut = felder.map((i, k) => formOk(i.value, task.formen[k]));
    felder.forEach((i, k) => { i.classList.add(gut[k] ? 'right' : 'wrong'); i.disabled = true; });
    fill(formenText(task.formen));
    api.done(gut.every(Boolean), { solution: formenText(task.formen) });
  };
  api.setCheck(check, felder[0], () => voll() || !!alleImErsten());
  for (const i of felder.slice(1)) i.addEventListener('input', () => felder[0].dispatchEvent(new Event('input')));
  // Eingabetaste: zum nächsten leeren Feld, am Ende prüfen
  felder.forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter' && i !== felder[0]) { e.preventDefault(); check(); } }));
}

function textInput(el, ph, mode = 'text', fokus = true) {
  const inp = h('input', 'answer-input');
  inp.type = 'text'; inp.inputMode = mode; inp.placeholder = ph;
  inp.autocomplete = 'off'; inp.autocapitalize = 'off'; inp.spellcheck = false;
  inp.setAttribute('autocorrect', 'off');
  el.append(inp);
  if (fokus) setTimeout(() => inp.focus({ preventScroll: true }), 80);
  return inp;
}

// ---------- Zahl eingeben ----------
// Die Zahlentastatur am iPhone hat weder Minus noch Schrägstrich. Darum stehen neben jedem Zahlenfeld eigene
// Tasten (bei allen Zahlenaufgaben, sonst würden sie das Vorzeichen verraten). Im Kindermodus braucht man sie nicht.
export function numberInput(el, ph, mode, api, { unit = '', slash = true, fokus = true } = {}) {
  const row = h('div', 'unit-row');
  el.append(row);
  const inp = textInput(row, ph, mode, fokus);
  if (unit) row.append(h('span', null, unit));
  if (api.kid) return inp;
  const keys = h('div', 'num-keys');
  const key = (text, label, change) => {
    const b = h('button', 'icon-btn', text);
    b.setAttribute('aria-label', label);
    // Das Feld behält den Fokus, damit die Tastatur offen bleibt
    b.onpointerdown = b.onmousedown = e => e.preventDefault();
    b.onclick = () => {
      if (inp.disabled) return;
      const pos = change(inp.selectionStart ?? inp.value.length, inp.selectionEnd ?? inp.value.length);
      inp.focus({ preventScroll: true });
      inp.setSelectionRange(pos, pos);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    };
    keys.append(b);
  };
  key('±', 'Vorzeichen wechseln', from => {
    const minus = /^\s*[-−–]/;
    if (minus.test(inp.value)) { const old = inp.value.length; inp.value = inp.value.replace(minus, ''); return Math.max(0, from - (old - inp.value.length)); }
    inp.value = '−' + inp.value; return from + 1;
  });
  if (slash) key('/', 'Bruchstrich einfügen', (from, to) => { inp.value = inp.value.slice(0, from) + '/' + inp.value.slice(to); return from + 1; });
  row.append(keys);
  return inp;
}
const hasDigit = inp => () => /\d/.test(inp.value);
function number(task, el, api) {
  question(el, task);
  const inp = numberInput(el, 'Zahl', 'decimal', api, { unit: task.unit });
  api.setCheck(() => {
    if (Number.isNaN(parseNumber(inp.value))) { inp.classList.add('wrong'); setTimeout(() => inp.classList.remove('wrong'), 600); return; }
    const ok = numberOk(inp.value, task);
    inp.classList.add(ok ? 'right' : 'wrong'); inp.disabled = true;
    api.done(ok, { solution: numberSolution(task) });
  }, inp, hasDigit(inp));
}

// ---------- Zuordnen ----------
function match(task, el, api) {
  question(el, task);
  const left = task.pairs.map((p, i) => ({ i, t: p[0] }));
  const right = shuffle(task.pairs.map((p, i) => ({ i, t: p[1] })));
  const wrap = h('div', 'match');
  const colL = h('div', 'col'), colR = h('div', 'col');
  wrap.append(colL, colR); el.append(wrap);
  const pairs = new Map(); // links-Index -> rechts-Index
  let selL = null, selR = null; // angetippte Karte links oder rechts, bis die passende Seite dazukommt
  const mark = () => { chipsL.forEach((c, l) => c.classList.toggle('sel', l === selL)); chipsR.forEach(c => c.classList.toggle('sel', +c.dataset.i === selR)); };
  const chipsL = left.map(x => { const c = h('button', 'chip', x.t); c.onclick = () => { selL = x.i; if (selR != null) pair(); else mark(); }; colL.append(c); return c; });
  const chipsR = right.map(x => { const c = h('button', 'chip', x.t); c.dataset.i = x.i; c.onclick = () => { selR = x.i; if (selL != null) pair(); else mark(); }; colR.append(c); return c; });
  let n = 0;
  const label = (c, num) => { const old = c.querySelector('.pair-n'); if (old) old.remove(); if (num) { const s = h('span', 'pair-n', num); c.prepend(s); } };
  function pair() {
    for (const [l, r] of pairs) if (r === selR) { pairs.delete(l); label(chipsL[l], null); chipsL[l].classList.remove('paired'); }
    pairs.set(selL, selR);
    refresh();
    selL = selR = null; mark();
    if (pairs.size === task.pairs.length) api.setCheck(check); else api.setCheck(null);
  }
  function refresh() {
    n = 0;
    chipsL.forEach((c, l) => { label(c, null); c.classList.remove('paired'); });
    chipsR.forEach(c => { label(c, null); c.classList.remove('paired'); });
    for (const [l, r] of pairs) {
      n++; label(chipsL[l], n); chipsL[l].classList.add('paired');
      const c = chipsR.find(z => +z.dataset.i === r); label(c, n); c.classList.add('paired');
    }
  }
  function check() {
    let ok = true;
    for (const [l, r] of pairs) { const good = l === r; if (!good) ok = false; chipsL[l].classList.add(good ? 'right' : 'wrong'); }
    [...chipsL, ...chipsR].forEach(c => (c.disabled = true));
    const sol = task.pairs.map(p => p[0] + ' → ' + p[1]).join('\n');
    api.done(ok, { solution: ok ? null : sol });
  }
}

// ---------- Reihenfolge ----------
function order(task, el, api) {
  question(el, task);
  const target = h('div', 'order-target');
  const pool = h('div', 'order-pool');
  el.append(target, pool);
  const items = shuffle(task.items.map((t, i) => ({ t, i })));
  const chosen = [];
  const render = () => {
    target.innerHTML = ''; pool.innerHTML = '';
    chosen.forEach((x, k) => { const b = h('button', 'order-item'); b.append(h('span', 'n', k + 1), h('span', null, x.t)); b.onclick = () => { chosen.splice(k, 1); render(); }; target.append(b); });
    items.filter(x => !chosen.includes(x)).forEach(x => { const b = h('button', 'order-item'); b.append(h('span', 'n', '·'), h('span', null, x.t)); b.onclick = () => { chosen.push(x); render(); }; pool.append(b); });
    api.setCheck(chosen.length === items.length ? check : null);
  };
  function check() {
    const ok = chosen.every((x, k) => x.i === k);
    [...target.children].forEach((b, k) => { b.classList.add(chosen[k].i === k ? 'right' : 'wrong'); b.disabled = true; });
    api.done(ok, { solution: ok ? null : task.items.map((t, k) => (k + 1) + '. ' + t).join('\n') });
  }
  render();
}

// ---------- Richtig oder Falsch mit Begründung ----------
function tf(task, el, api) {
  question(el, task);
  const box = h('div', 'opts two');
  const reasons = h('div', 'opts');
  let choice = null;
  ['Richtig', 'Falsch'].forEach((t, k) => {
    const b = h('button', 'opt', t);
    b.style.textAlign = 'center';
    b.onclick = () => {
      choice = k === 0; [...box.children].forEach(c => c.classList.remove('sel')); b.classList.add('sel');
      if (!reasons.childElementCount) {
        el.append(h('p', 'hint', 'Warum?'));
        const order = shuffle(task.reasons.map((_, i) => i));
        order.forEach(i => {
          const r = h('button', 'opt', task.reasons[i]);
          r.onclick = () => {
            reasons.classList.add('locked'); box.classList.add('locked');
            const ok = choice === task.answer && i === task.reason;
            r.classList.add(i === task.reason ? 'right' : 'wrong');
            [...reasons.children].forEach((c, m) => { if (order[m] === task.reason) c.classList.add('right'); else if (c !== r) c.classList.add('dim'); });
            [...box.children].forEach((c, m) => { if ((m === 0) === task.answer) c.classList.add('right'); else if (c.classList.contains('sel')) c.classList.add('wrong'); });
            api.done(ok, { solution: (task.answer ? 'Richtig' : 'Falsch') + ', weil: ' + task.reasons[task.reason] });
          };
          reasons.append(r);
        });
        el.append(reasons);
        reasons.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };
    box.append(b);
  });
  el.append(box);
  box.style.marginBottom = '22px';
}

// ---------- Fehler im Satz antippen ----------
function error(task, el, api) {
  question(el, task, task.prompt || 'Tippe auf das falsche Wort.');
  const words = h('div', 'words');
  const tokens = task.q.split(/\s+/);
  let bad = -1;
  tokens.forEach((tok, k) => {
    let t = tok;
    if (/\*/.test(t)) { bad = k; t = t.replace(/\*/g, ''); }
    const w = h('span', 'word', t);
    w.setAttribute('role', 'button'); w.tabIndex = 0;
    w.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); w.onclick(); } };
    w.onclick = () => {
      if (words.dataset.done) return;
      words.dataset.done = '1';
      [...words.children].forEach(x => x.removeAttribute('tabindex'));
      const ok = k === bad;
      w.classList.add(ok ? 'right' : 'wrong');
      const target = words.children[bad];
      if (target) { target.classList.add('fix'); target.textContent = target.textContent.replace(stripPunct(target.textContent), task.fix); }
      api.done(ok, { solution: 'Richtig: ' + task.fix });
    };
    words.append(w, document.createTextNode(' '));
  });
  // Nur die Wort-Spans sind Kinder mit Index; Textknoten zählen bei children nicht mit.
  el.append(words);
}
function stripPunct(s) { return s.replace(/^[„"'(]+|[.,!?;:"“')]+$/g, ''); }

// ---------- Gedächtnis: Zahlenfolge ----------
function digits(task, el, api) {
  const len = task.len;
  const alpha = task.alphabet || '0123456789';
  const letters = !!task.alphabet;
  let prev = -1;
  const seq = Array.from({ length: len }, () => { let d; do { d = Math.floor(Math.random() * alpha.length); } while (d === prev); prev = d; return alpha[d]; });
  const what = letters ? 'Buchstaben' : 'Ziffern';
  el.append(h('div', 'q', `Merk dir ${len} ${what}.`));
  el.append(h('p', 'hint', task.reverse ? `Sie erscheinen nacheinander. Danach tippst du sie rückwärts ein.` : `Sie erscheinen nacheinander. Danach tippst du sie ein.`));
  const stage = h('div', 'digit-stage');
  el.append(stage);
  const start = h('button', 'btn primary wide', 'Los');
  el.append(start);
  start.onclick = () => {
    start.remove();
    let k = 0;
    const show = () => {
      if (k >= len) { stage.replaceChildren(); ask(); return; }
      stage.replaceChildren(h('span', 'd', seq[k]));
      k++;
      setTimeout(() => { stage.replaceChildren(); setTimeout(show, 220); }, 850);
    };
    show();
  };
  function ask() {
    stage.remove();
    el.querySelector('.hint').textContent = task.reverse ? `Tippe die ${what} rückwärts ein (die letzte zuerst).` : `Welche ${what} waren es?`;
    const inp = textInput(el, what, letters ? 'text' : 'numeric');
    const want = (task.reverse ? [...seq].reverse() : seq).join('');
    api.setCheck(() => {
      const v = inp.value.toUpperCase().replace(letters ? /[^A-ZÄÖÜ]/g : /\D/g, '');
      if (!v) return;
      const ok = v === want;
      inp.classList.add(ok ? 'right' : 'wrong'); inp.disabled = true;
      api.done(ok, { solution: want.split('').join(' '), span: ok && !task.reverse && !letters ? len : 0, memory: true });
    }, inp);
  }
}

// ---------- Gedächtnis: Reihenfolge nachtippen ----------
function sequence(task, el, api) {
  const n = task.size, k = task.cells;
  const cells = shuffle([...Array(n * n).keys()]).slice(0, k);
  el.append(h('div', 'q', `Merk dir die Reihenfolge von ${k} Feldern.`));
  const hint = h('p', 'hint', 'Die Felder leuchten nacheinander auf. Tippe sie danach in derselben Reihenfolge an.');
  el.append(hint);
  const grid = h('div', 'grid-mem locked');
  grid.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
  const els = [...Array(n * n)].map((_, i) => { const c = h('button', 'cell'); c.onclick = () => tap(i); grid.append(c); return c; });
  el.append(grid);
  const start = h('button', 'btn primary wide', 'Los'); start.style.marginTop = '18px';
  el.append(start);
  const picked = [];
  start.onclick = () => {
    start.remove();
    let j = 0;
    const step = () => {
      if (j >= k) { grid.classList.remove('locked'); hint.textContent = `Tippe die ${k} Felder in der richtigen Reihenfolge an.`; return; }
      const c = els[cells[j]]; c.classList.add('show');
      setTimeout(() => { c.classList.remove('show'); j++; setTimeout(step, 250); }, 650);
    };
    step();
  };
  function tap(i) {
    if (grid.classList.contains('locked')) return;
    picked.push(i);
    els[i].classList.add('pick');
    setTimeout(() => els[i].classList.remove('pick'), 220);
    const pos = picked.length - 1;
    if (picked[pos] !== cells[pos] || picked.length === k) {
      grid.classList.add('locked');
      const ok = picked.length === k && picked.every((x, m) => x === cells[m]);
      cells.forEach((c, m) => { els[c].classList.add(m < picked.length && picked[m] === c ? 'okc' : 'missed'); });
      api.done(ok, { solution: ok ? null : `${picked.filter((x, m) => x === cells[m]).length} von ${k} in der richtigen Reihenfolge.`, memory: true });
    }
  }
}

// ---------- Gedächtnis: Memory-Paare ----------
function pairs(task, el, api) {
  const n = task.pairs;
  const symbols = shuffle(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'L', 'M', 'N', 'P', 'R', 'S', 'T', '2', '3', '4', '5', '7', '8', '9']).slice(0, n);
  const deck = shuffle([...symbols, ...symbols]);
  const cols = deck.length <= 12 ? 4 : deck.length <= 16 ? 4 : 5;
  el.append(h('div', 'q', `Finde alle ${n} Paare.`));
  const info = h('p', 'hint', `Höchstens ${task.moves} Züge für „richtig“.`);
  el.append(info);
  const grid = h('div', 'grid-mem pairs-grid'); grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  el.append(grid);
  let open = [], found = 0, moves = 0, busy = false;
  const els = deck.map((sym, i) => {
    const c = h('button', 'cell card-cell'); c.setAttribute('aria-label', 'Karte');
    c.onclick = () => {
      if (busy || c.classList.contains('done') || open.includes(i)) return;
      c.textContent = sym; c.classList.add('face'); open.push(i);
      if (open.length === 2) {
        moves++; info.textContent = `Züge: ${moves} · Ziel: höchstens ${task.moves}`;
        const [a, b] = open;
        if (deck[a] === deck[b]) {
          els[a].classList.add('done', 'okc'); els[b].classList.add('done', 'okc'); open = []; found++;
          if (found === n) { grid.classList.add('locked'); api.done(moves <= task.moves, { solution: `Geschafft in ${moves} Zügen.`, memory: true }); }
        } else {
          busy = true;
          setTimeout(() => { for (const x of [a, b]) { els[x].textContent = ''; els[x].classList.remove('face'); } open = []; busy = false; }, 800);
        }
      }
    };
    grid.append(c); return c;
  });
}

// ---------- Gedächtnis: Rechenkette im Kopf ----------
function chain(task, el, api) {
  if (!task.ops) task = wuerfle(task);
  el.append(h('div', 'q', `Rechne im Kopf mit. Start: ${task.start}`));
  const hint = h('p', 'hint', 'Die Rechenschritte erscheinen nacheinander. Merke dir nur das Zwischenergebnis.');
  el.append(hint);
  const stage = h('div', 'digit-stage chain-stage');
  el.append(stage);
  const start = h('button', 'btn primary wide', 'Los');
  el.append(start);
  start.onclick = () => {
    start.remove();
    let k = 0;
    const show = () => {
      if (k >= task.ops.length) { stage.remove(); ask(); return; }
      stage.replaceChildren(h('span', 'd', task.ops[k]));
      k++;
      setTimeout(() => { stage.replaceChildren(); setTimeout(show, 250); }, task.speed || 1600);
    };
    show();
  };
  function ask() {
    hint.textContent = 'Welches Ergebnis hast du?';
    const inp = numberInput(el, 'Ergebnis', 'numeric', api, { slash: false });
    api.setCheck(() => {
      const v = parseNumber(inp.value);
      if (Number.isNaN(v)) return;
      const ok = v === task.answer;
      inp.classList.add(ok ? 'right' : 'wrong'); inp.disabled = true;
      api.done(ok, { solution: `Ergebnis: ${task.answer}`, explain: task.explain, memory: true });
    }, inp, hasDigit(inp));
  }
}

// ---------- Gedächtnis: Merkliste, danach eine Frage ----------
function memo(task, el, api) {
  if (!task.memo) task = wuerfle(task);
  el.append(h('div', 'q', task.q || 'Präg dir das gut ein.'));
  const card = h('div', 'memo-card');
  for (const line of task.memo) card.append(h('p', null, line));
  el.append(card);
  const secs = task.secs || 20;
  const bar = h('div', 'bar'); const fill = h('i'); bar.append(fill); fill.style.width = '100%';
  const go = h('button', 'btn primary wide', 'Ich habe es mir gemerkt');
  el.append(bar, go);
  const t0 = performance.now();
  const timer = setInterval(() => { const p = 1 - (performance.now() - t0) / (secs * 1000); fill.style.width = Math.max(0, p * 100) + '%'; if (p <= 0) next(); }, 200);
  go.onclick = next;
  let done = false;
  function next() {
    if (done) return; done = true; clearInterval(timer);
    card.remove(); bar.remove(); go.remove();
    const sub = { ...task.ask, id: task.id, explain: task.explain, topic: task.topic, lv: task.lv };
    const area = h('div');
    el.append(area);
    renderers[sub.type](sub, area, { ...api, done: (ok, info = {}) => api.done(ok, { ...info, explain: task.explain, memory: true }) });
  }
}

// ---------- Gedächtnis: Muster nachtippen ----------
function pattern(task, el, api) {
  const n = task.size, k = task.cells;
  const cells = shuffle([...Array(n * n).keys()]).slice(0, k);
  el.append(h('div', 'q', `Merk dir ${k} Felder.`));
  const hint = h('p', 'hint', 'Das Muster leuchtet kurz auf. Danach tippst du die Felder an.');
  el.append(hint);
  const grid = h('div', 'grid-mem locked');
  grid.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
  const els = [...Array(n * n)].map((_, i) => { const c = h('button', 'cell'); c.onclick = () => toggle(i); grid.append(c); return c; });
  el.append(grid);
  const start = h('button', 'btn primary wide', 'Los');
  start.style.marginTop = '18px';
  el.append(start);
  const picked = new Set();
  start.onclick = () => {
    start.remove();
    cells.forEach(i => els[i].classList.add('show'));
    setTimeout(() => {
      cells.forEach(i => els[i].classList.remove('show'));
      grid.classList.remove('locked');
      hint.textContent = `Tippe die ${k} Felder an.`;
    }, 1400 + k * 220);
  };
  function toggle(i) {
    if (picked.has(i)) { picked.delete(i); els[i].classList.remove('pick'); }
    else { picked.add(i); els[i].classList.add('pick'); }
    if (picked.size === k) {
      grid.classList.add('locked');
      let hits = 0;
      els.forEach((c, j) => {
        c.classList.remove('pick');
        if (cells.includes(j) && picked.has(j)) { c.classList.add('okc'); hits++; }
        else if (cells.includes(j)) c.classList.add('missed');
        else if (picked.has(j)) c.classList.add('miss');
      });
      api.done(hits === k, { solution: hits === k ? null : `${hits} von ${k} Feldern richtig.`, memory: true });
    }
  }
}

// ---------- Kurzantwort (halboffen): schreiben, Musterantwort vergleichen, selbst bewerten ----------
function short(task, el, api) {
  question(el, task);
  const ta = h('textarea', 'answer-area');
  ta.rows = 3; ta.placeholder = 'Deine Antwort in ein bis zwei Sätzen';
  ta.setAttribute('autocapitalize', 'sentences');
  el.append(ta);
  api.setCheck(() => {
    if (!ta.value.trim()) return;
    ta.disabled = true;
    api.setCheck(null);
    if (api.hide) api.hide();
    const box = h('div', 'feedback neutral');
    box.append(h('h3', null, 'Vergleiche mit der Musterantwort'));
    box.append(h('p', 'sol', task.sample));
    const low = ta.value.toLowerCase();
    const hits = (task.keywords || []).filter(k => low.includes(k.toLowerCase()));
    if (task.keywords && task.keywords.length) {
      box.append(h('p', 'small muted', hits.length >= (task.need || 1)
        ? 'Deine Antwort enthält die wichtigen Stichworte. Passt sie inhaltlich?'
        : 'Wichtige Stichworte: ' + task.keywords.slice(0, 4).join(', ') + '. Hast du das gemeint?'));
    }
    const row = h('div', 'opts two'); row.style.marginTop = '12px';
    const yes = h('button', 'opt', 'Passt'); const no = h('button', 'opt', 'Passt nicht');
    yes.style.textAlign = no.style.textAlign = 'center';
    yes.onclick = () => { row.classList.add('locked'); yes.classList.add('right'); api.done(true, { selfRated: true }); };
    no.onclick = () => { row.classList.add('locked'); no.classList.add('wrong'); api.done(false, {}); };
    row.append(yes, no); box.append(row);
    el.append(box);
    setTimeout(() => box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  }, ta);
}

// ---------- Kleine Schreibaufgabe: schreiben, Musterlösung ansehen, Checkliste abhaken ----------
function write(task, el, api) {
  question(el, task);
  const ta = h('textarea', 'answer-area');
  ta.rows = 7; ta.placeholder = task.placeholder || 'Schreib hier …';
  ta.setAttribute('autocapitalize', 'sentences');
  ta.spellcheck = !task.noSpell;
  const wc = h('p', 'wc');
  const count = () => { const n = (ta.value.trim().match(/\S+/g) || []).length; wc.textContent = n + ' Wörter' + (task.words ? ' · Ziel: ' + task.words : ''); return n; };
  el.append(ta, wc);
  const check = () => {
    ta.disabled = true; api.setCheck(null); if (api.hide) api.hide();
    const box = h('div', 'feedback neutral');
    box.append(h('h3', null, 'Musterlösung'));
    const sm = h('p', 'sol'); sm.textContent = task.sample; sm.style.whiteSpace = 'pre-line'; box.append(sm);
    box.append(h('p', 'eyebrow', 'Was hast du geschafft?'));
    const checks = task.checklist.map(c => {
      const lab = h('label', 'check-item'); const cb = h('input'); cb.type = 'checkbox';
      lab.append(cb, h('span', null, c)); box.append(lab); return cb;
    });
    const ok = h('button', 'btn primary wide', 'Bewertung übernehmen'); ok.style.marginTop = '12px';
    ok.onclick = () => {
      const got = checks.filter(c => c.checked).length;
      checks.forEach(c => (c.disabled = true)); ok.remove();
      api.done(got / checks.length >= 0.6, { selfRated: true, solution: `${got} von ${checks.length} Punkten geschafft.` });
    };
    box.append(ok);
    el.append(box);
    setTimeout(() => box.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  // „Prüfen“ ist erst ab drei Wörtern aktiv
  const upd = () => api.setCheck(count() < 3 ? null : check);
  ta.addEventListener('input', upd); upd();
}

export const renderers = { mc, gap, number, match, order, tf, error, digits, pattern, short, write, sequence, pairs, chain, memo };
