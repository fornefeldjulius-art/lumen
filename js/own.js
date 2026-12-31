// Eigener Stoff: eigene Fächer, Themen und Karten (Vokabeln oder Fragen), Foto-Texterkennung
// mit Tesseract.js direkt auf dem Gerät, automatische Aufgaben, Export und Import als Datei.
import { store, sanitizeOwn } from './store.js';
import { content, syncOwn } from './content.js';
import { h, pageHead, row, group, fold, empty, toast, shareFile } from './ui.js';
import { navigate } from './nav.js';
import { runSession } from './session.js';
import { refreshSet, topicStats } from './learn.js';
import { durchgehen, offenerGang, standText, uebeWackelige, vergiss, wackelige, zustand } from './durchgang.js';

const uid = p => p + Math.random().toString(36).slice(2, 10);
const own = () => store.state.own;
const cardsN = n => (n === 1 ? '1 Karte' : `${n} Karten`), topicsN = n => (n === 1 ? '1 Thema' : `${n} Themen`);
const changed = () => { store.save(); syncOwn(store.state.own); };

// ---------- Übersicht ----------
export function renderOwn(view) {
  const box = h('div', 'stack fade-in');
  // leer gebliebene „Neues Thema“-Einträge wieder wegräumen
  if (own().topics.some(t => t.name === 'Neues Thema' && !t.cards.length)) { own().topics = own().topics.filter(t => t.name !== 'Neues Thema' || t.cards.length); changed(); }
  const topics = own().topics;
  box.append(pageHead('Eigener Stoff', { back: ['/profil', 'Profil'], sub: topics.length ? 'Jedes Thema ist ein Punkt auf deiner Karte und kommt in die Tagesrunde.' : '' }));
  const scan = h('button', 'btn grow', 'Foto'); scan.setAttribute('aria-label', 'Vokabeln abfotografieren');
  scan.onclick = () => newTopic('foto');
  const paste = h('button', 'btn grow', 'Liste'); paste.setAttribute('aria-label', 'Vokabeln als Liste einfügen');
  paste.onclick = () => newTopic('liste');
  const quick = h('div', 'row'); quick.append(paste, scan);
  if (!topics.length) box.append(empty('Noch nichts angelegt. Leg los, zum Beispiel mit „Latein, Lektion 5“.', 'Neues Thema anlegen', () => newTopic(), true), quick);
  else {
    const add = h('button', 'btn primary wide', 'Neues Thema anlegen');
    add.onclick = () => newTopic();
    const acts = h('div', 'stack-s'); acts.append(add, quick);
    box.append(acts);
  }
  const known = new Set(own().subjects.map(s => s.id));
  for (const [sid, sname] of [...own().subjects.map(s => [s.id, s.name]), ['', 'Ohne Fach']]) {
    const ts = topics.filter(t => (known.has(t.subject) ? t.subject : '') === sid);
    if (ts.length) box.append(group(sname, ts.map(t => row({ title: t.name, sub: t.cards.length === 1 ? 'Eine Karte' : `${t.cards.length} Karten`, value: Math.round(topicStats(t.id).brightness * 100) + ' %', onClick: () => navigate('/stoff/' + t.id) }))));
  }

  const ex = h('button', 'btn wide', 'Allen Stoff teilen');
  ex.disabled = !topics.length;
  ex.onclick = () => exportOwn();
  const im = h('button', 'btn wide', 'Stoff importieren');
  const file = h('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  im.onclick = () => file.click();
  file.onchange = async () => { const f = file.files[0]; file.value = ''; if (f) importOwn(await f.text()); };
  box.append(fold('Teilen und importieren', [h('p', 'muted small', 'Schick deinen Stoff als Datei weiter. Wer sie importiert, bekommt deine Themen und Karten, nicht deinen Fortschritt.'), ex, im, file], 'Stoff als Datei verschicken'));
  view.append(box);
}

function newTopic(mode = '') {
  // Fach und Sprachen vom letzten Vokabel-Thema übernehmen, beim ersten Mal trägt man sie selbst ein
  const last = own().topics.filter(x => x.kind === 'vocab').pop() || { subject: (own().subjects[0] || {}).id || '', langA: '', langB: 'Deutsch' };
  const t = { id: uid('ot-'), subject: last.subject, name: 'Neues Thema', kind: 'vocab', langA: last.langA, langB: last.langB, created: Date.now(), cards: [] };
  own().topics.push(t);
  infoOpen = t.id;
  changed();
  navigate('/stoff/' + t.id + (mode ? '/' + mode : ''));
}

// ---------- Thema bearbeiten ----------
let infoOpen = ''; // Thema, dessen Angaben gerade aufgeklappt sind
export function renderOwnTopic(view, id, mode) {
  const t = own().topics.find(x => x.id === id);
  const box = h('div', 'stack fade-in');
  const back = ['/stoff', 'Eigener Stoff'];
  if (!t) { box.append(pageHead('Eigener Stoff', { back }), empty('Dieses Thema gibt es nicht mehr.', 'Zum eigenen Stoff', () => navigate('/stoff'))); view.append(box); return; }
  if (mode === 'foto') return renderScan(view, box, t);
  if (mode === 'liste') return renderList(view, box, t);
  const head = pageHead(t.name, { back });
  box.append(head);

  const acts = h('div', 'stack-s');
  const here = () => navigate('/stoff/' + t.id, { replace: true });
  // „Alle durchgehen“ nimmt jedes Wort dran. Ist ein Durchgang offen, geht es genau dort weiter.
  const alle = h('button', 'btn primary wide go-btn all-btn'), alleSub = h('span');
  alle.append(h('b', null, 'Alle durchgehen'), alleSub);
  alle.onclick = () => durchgehen(t, here);
  const vonVorn = h('button', 'link', 'Von vorn anfangen');
  vonVorn.onclick = () => durchgehen(t, here, { neu: true });
  const vw = h('div', 'center'); vw.append(vonVorn);
  const play = h('button', 'btn grow', 'Üben');
  const wack = h('button', 'btn grow');
  wack.onclick = () => uebeWackelige(t, here);
  const uebe = h('div', 'row'); uebe.append(play, wack);
  play.onclick = () => { const items = refreshSet(t.id, Math.min(10, t.cards.length * 2)); if (items.length) runSession({ items, pause: { label: t.name }, onEnd: here }); };
  const scan = h('button', 'btn grow', 'Foto');
  scan.setAttribute('aria-label', 'Karten per Foto hinzufügen');
  scan.onclick = () => navigate('/stoff/' + t.id + '/foto');
  const share = h('button', 'btn grow', 'Teilen');
  share.setAttribute('aria-label', 'Thema teilen');
  share.onclick = () => exportOwn(t);
  const paste = h('button', 'btn grow', 'Liste');
  paste.setAttribute('aria-label', 'Karten als Liste einfügen');
  paste.onclick = () => navigate('/stoff/' + t.id + '/liste');
  const two = h('div', 'row'); two.append(paste, scan, share);
  acts.append(alle, vw, uebe, two);
  const hint = h('p', 'muted small'); acts.append(hint);
  // Knöpfe und Hinweis passen immer zur Zahl der Karten
  const sync = () => {
    const n = t.cards.length;
    const g = offenerGang(t), w = wackelige(t).length;
    alle.disabled = play.disabled = n < 2; share.disabled = !n; hint.hidden = n >= 4;
    alleSub.textContent = g ? `Weitermachen · ${standText(g)}` : t.kind === 'vocab' ? 'Jedes Wort, bis es sitzt' : 'Jede Karte, bis sie sitzt';
    vw.hidden = !g;
    wack.hidden = !w; wack.textContent = `Wackelige (${w})`; wack.setAttribute('aria-label', w === 1 ? 'Nur das eine wackelige üben' : `Nur die ${w} wackeligen üben`);
    hint.textContent = n < 2 ? 'Zum Üben brauchst du mindestens 2 Karten.' : 'Ab 4 Karten gibt es auch Auswahl- und Zuordnungsaufgaben.';
  };
  sync();
  box.append(acts, topicInfo(t, head));

  // Karten
  const c = h('section', 'group');
  c.append(h('h2', 'group-title', 'Karten'));
  const cols = t.kind === 'vocab' ? [t.langA || 'Wort', t.langB || 'Übersetzung'] : t.kind === 'term' ? ['Begriff', 'Definition'] : ['Frage', 'Antwort'];
  const list = h('div', 'cards-edit');
  const rowFor = card => {
    const r = h('div', 'card-row');
    const a = h('input', 'cell-in'); a.value = card.a; a.placeholder = cols[0]; a.maxLength = 300;
    const b = h('input', 'cell-in'); b.value = card.b; b.placeholder = cols[1]; b.maxLength = 300;
    const ex = h('input', 'cell-in ex'); ex.value = card.ex; ex.placeholder = t.kind === 'vocab' ? 'Beispielsatz (optional)' : t.kind === 'term' ? 'Beispiel (optional)' : 'Erklärung (optional)'; ex.maxLength = 300;
    const del = h('button', 'icon-btn', '×'); del.setAttribute('aria-label', 'Karte löschen');
    const save = () => {
      // Eine Karte mit leerer Seite würde beim nächsten Start ganz verschwinden: alten Text zurückholen
      if (!a.value.trim() || !b.value.trim()) {
        if (!a.value.trim()) a.value = card.a;
        if (!b.value.trim()) b.value = card.b;
        toast('Beide Seiten müssen ausgefüllt sein. Zum Löschen tippe auf ×.');
      }
      card.a = a.value.trim().slice(0, 300); card.b = b.value.trim().slice(0, 300); card.ex = ex.value.trim().slice(0, 300); changed();
    };
    a.onchange = save; b.onchange = save; ex.onchange = save;
    del.onclick = () => { t.cards = t.cards.filter(x => x !== card); changed(); r.remove(); sync(); };
    const z = zustand(t, card), st = h('span', 'stand ' + z, z);
    st.setAttribute('aria-label', 'Stand: ' + z);
    r.append(a, b, del, ex, st);
    return r;
  };
  t.cards.forEach(card => list.append(rowFor(card)));
  const addRow = h('div', 'card-row new');
  const na = h('input', 'cell-in'); na.placeholder = cols[0];
  const nb = h('input', 'cell-in'); nb.placeholder = cols[1];
  const ok = h('button', 'icon-btn plus', '+'); ok.setAttribute('aria-label', 'Karte hinzufügen');
  const addCard = () => {
    const a = na.value.trim(), b = nb.value.trim();
    if (!a || !b) { toast('Bitte beide Seiten ausfüllen.'); return; }
    const card = { id: uid('c'), a: a.slice(0, 300), b: b.slice(0, 300), ex: '' };
    t.cards.push(card); changed();
    list.append(rowFor(card)); na.value = ''; nb.value = ''; na.focus();
    sync();
  };
  ok.onclick = addCard;
  nb.onkeydown = e => { if (e.key === 'Enter') addCard(); };
  addRow.append(na, nb, ok);
  const cc = h('div', 'card stack-s'); cc.append(list, addRow);
  c.append(cc);
  box.append(c);

  const del = h('button', 'link danger', 'Thema löschen');
  del.onclick = () => {
    if (!confirm(`„${t.name}“ mit ${cardsN(t.cards.length)} löschen? Das lässt sich nicht rückgängig machen.`)) return;
    own().topics = own().topics.filter(x => x !== t); vergiss(t.id); changed(); navigate('/stoff', { replace: true });
  };
  const dw = h('div', 'center'); dw.append(del);
  box.append(dw);
  view.append(box);
}

// Angaben zum Thema: Name, Fach, Art der Karten, Sprachen (bei neuen Themen aufgeklappt)
const KIND_NAMES = [['vocab', 'Vokabeln'], ['term', 'Begriff und Definition'], ['qa', 'Frage und Antwort']];
function topicInfo(t, head) {
  const field = (text, el, tag = 'label') => { const w = h(tag, 'field'); w.append(h('span', 'group-title', text), el); return w; };
  const again = () => navigate('/stoff/' + t.id, { replace: true });
  const name = h('input', 'answer-input small-input'); name.value = t.name; name.maxLength = 60;
  name.onchange = () => { t.name = name.value.trim().slice(0, 60) || 'Eigenes Thema'; head.querySelector('h1').textContent = t.name; changed(); };
  // Fach wählen oder neu anlegen
  const sel = h('select', 'date-input');
  sel.append(new Option('Ohne Fach', ''));
  for (const s of own().subjects) sel.append(new Option(s.name, s.id));
  sel.append(new Option('+ Neues Fach …', '__new'));
  sel.value = t.subject;
  sel.onchange = () => {
    if (sel.value === '__new') {
      const n = (prompt('Name des Fachs (z. B. Latein)') || '').trim().slice(0, 40);
      if (n) { const s = { id: uid('os-'), name: n }; own().subjects.push(s); t.subject = s.id; }
      changed(); again(); return;
    }
    t.subject = sel.value; changed();
  };
  const kind = h('div', 'choices');
  for (const [k, label] of KIND_NAMES) {
    const b = h('button', 'choice small-choice' + (t.kind === k ? ' sel' : ''), label);
    b.onclick = () => { t.kind = k; changed(); again(); };
    kind.append(b);
  }
  const body = [field('Name', name), field('Fach', sel), field('Art der Karten', kind, 'div')];
  if (t.kind === 'vocab') {
    const langs = h('div', 'row');
    const la = h('input', 'answer-input small-input'); la.value = t.langA; la.placeholder = 'Sprache links'; la.setAttribute('aria-label', 'Sprache links');
    const lb = h('input', 'answer-input small-input'); lb.value = t.langB; lb.placeholder = 'Sprache rechts'; lb.setAttribute('aria-label', 'Sprache rechts');
    la.onchange = () => { t.langA = la.value.trim().slice(0, 20); changed(); };
    lb.onchange = () => { t.langB = lb.value.trim().slice(0, 20); changed(); };
    langs.append(la, h('span', 'muted', '→'), lb);
    body.push(field('Sprachen', langs, 'div'));
  }
  const subject = own().subjects.find(s => s.id === t.subject);
  const f = fold('Angaben', body, [subject ? subject.name : 'Ohne Fach', KIND_NAMES.find(k => k[0] === t.kind)?.[1]].filter(Boolean).join(' · '));
  f.open = infoOpen === t.id;
  f.addEventListener('toggle', () => { if (f.isConnected) infoOpen = f.open ? t.id : ''; });
  return f;
}

// ---------- Liste einfügen: eine Zeile pro Karte ----------
// Trennzeichen in dieser Reihenfolge. Es gilt das erste, das in den meisten Zeilen vorkommt, sonst wird jede Zeile für sich geteilt.
const SEPS = [/\t+/, /\s*(?:=|→|->|=>)\s*/, /\s*;\s*/, /\s*\|\s*/, /\s+[–—-]\s+/, /\s*:\s+/, /\s*,\s*/];
export const MAX_LIST = 500;
// Trennzeichen in Anführungszeichen zählen nicht (CSV): dort steht beim Suchen ein Platzhalter gleicher Länge
const mask = l => l.replace(/"[^"]*"/g, q => '"' + '_'.repeat(q.length - 2) + '"');
const unquote = s => s.trim().replace(/^"(.*)"$/s, '$1').replace(/""/g, '"').trim();
// Ergebnis: [[links, rechts, Beispiel]], ohne Trennzeichen bleibt rechts leer
export function parseList(text) {
  const lines = String(text).split(/\r?\n/).map(l => l.replace(/^\s*(?:\d{1,3}[.)]|[•*·–-])\s+/, '').replace(/^ +| +$/g, '')).filter(l => l.trim());
  const cut = (l, re) => { const m = re.exec(mask(l)); return m && m.index > 0 && l.slice(m.index + m[0].length).trim() ? [l.slice(0, m.index), l.slice(m.index + m[0].length)] : null; };
  const main = SEPS.find(re => lines.filter(l => cut(l, re)).length >= lines.length * 0.6);
  return lines.map(l => {
    const re = main && cut(l, main) ? main : SEPS.find(x => cut(l, x));
    if (!re) return [unquote(l), '', ''];
    const [a, rest] = cut(l, re);
    // dritte Spalte (Tabelle, Quizlet, CSV): Beispielsatz
    const third = re === SEPS[0] || re === SEPS[2] || re === SEPS[3] ? cut(rest, re) : null;
    return [unquote(a), unquote(third ? third[0] : rest), third ? unquote(third[1]) : ''];
  }).filter(([a]) => a);
}
function renderList(view, box, t) {
  const ex = t.kind === 'vocab' ? 'Haus = house' : t.kind === 'term' ? 'Osmose = Wasser wandert durch eine Membran' : 'Hauptstadt von Kanada? = Ottawa';
  box.append(pageHead('Liste einfügen', { back: ['/stoff/' + t.id, t.name], sub: `Eine Zeile pro Karte, zum Beispiel „${ex}“. Auch Strichpunkt, Doppelpunkt, Bindestrich oder eine kopierte Tabelle gehen.` }));
  const ta = h('textarea', 'answer-area list-area');
  ta.placeholder = t.kind === 'vocab' ? 'Haus = house\nBaum = tree\nFluss = river' : ex;
  ta.setAttribute('aria-label', 'Deine Liste'); ta.autocapitalize = 'off'; ta.spellcheck = false;
  const go = h('button', 'btn primary wide', 'Vorschau'); go.disabled = true;
  ta.oninput = () => { go.disabled = !ta.value.trim(); if (!table.hidden) { table.hidden = true; go.hidden = false; } };
  const table = h('div', 'card stack-s'); table.hidden = true;
  const show = pairs => {
    const n = pairs.length, list = pairs.slice(0, MAX_LIST);
    showPairs(table, t, list, n > MAX_LIST ? `Die ersten ${MAX_LIST} von ${n} Zeilen. Füg den Rest danach ein.` : '');
    if (!n) return;
    // Haupt-Knopf ist jetzt „Ausgewählte speichern“
    const swap = h('button', 'btn', 'Seiten tauschen');
    swap.onclick = () => show(list.map(([a, b, x]) => [b || a, b ? a : '', x]));
    table.children[0].after(swap);
    go.hidden = true;
  };
  go.onclick = () => { show(parseList(ta.value)); ta.blur(); table.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  box.append(ta, go, table);
  view.append(box);
  setTimeout(() => { if (ta.isConnected) ta.focus({ preventScroll: true }); }, 60);
}

// ---------- Foto: Texterkennung auf dem Gerät ----------
const LANGS = { Latein: 'lat', Deutsch: 'deu', Englisch: 'eng' };
let tesseractLoad = null;
function loadTesseract() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (!tesseractLoad) {
    tesseractLoad = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL('../vendor/tesseract/tesseract.min.js', import.meta.url).href;
      s.onload = () => resolve(globalThis.Tesseract);
      s.onerror = () => { tesseractLoad = null; reject(new Error('Texterkennung konnte nicht geladen werden')); };
      document.head.append(s);
    });
  }
  return tesseractLoad;
}

// Bild verkleinern, in Graustufen umwandeln und kontrastreicher machen (hilft der Erkennung)
async function prepareImage(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close && bmp.close();
  const img = ctx.getImageData(0, 0, cv.width, cv.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = Math.max(0, Math.min(255, (g - 128) * 1.35 + 128));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// Zeilen in Paare teilen: erst über Trennzeichen, sonst über die größte Lücke zwischen Wörtern (zwei Spalten)
export function linesToPairs(lines) {
  const pairs = [];
  for (const line of lines) {
    const text = (line.text || '').replace(/\s+/g, ' ').trim();
    if (text.length < 2) continue;
    const m = text.match(/^(.+?)\s*(?:\t|\s[–—-]\s|\s?=\s?|\s?:\s|\s\|\s|;\s)\s*(.+)$/);
    if (m) { pairs.push([m[1].trim(), m[2].trim()]); continue; }
    const words = (line.words || []).filter(w => w.text && w.text.trim());
    if (words.length >= 2) {
      const gaps = words.slice(1).map((w, k) => w.bbox.x0 - words[k].bbox.x1);
      const sorted = [...gaps].sort((a, b) => a - b);
      const med = sorted[Math.floor((sorted.length - 1) / 2)] || 0;
      const max = Math.max(...gaps);
      const k = gaps.indexOf(max);
      const height = Math.max(...words.map(w => w.bbox.y1 - w.bbox.y0)) || 20;
      if (max > height * 1.5 && (gaps.length === 1 || max > med * 3)) {
        pairs.push([words.slice(0, k + 1).map(w => w.text).join(' '), words.slice(k + 1).map(w => w.text).join(' ')]);
        continue;
      }
    }
    pairs.push([text, '']);
  }
  return pairs.map(([a, b]) => [a.replace(/^[•·\-–\d.)\s]+/, '').trim(), b.trim()]).filter(([a]) => a);
}

export async function recognize(fileOrCanvas, langs, onProgress) {
  const T = await loadTesseract();
  const base = new URL('../vendor/tesseract/', import.meta.url).href;
  const worker = await T.createWorker(langs, 1, {
    workerPath: base + 'worker.min.js', corePath: base + 'core', langPath: base + 'lang',
    gzip: false, workerBlobURL: false, cacheMethod: 'none',
    logger: m => onProgress && m.progress != null && onProgress(m.status, m.progress),
  });
  try {
    const src = fileOrCanvas instanceof HTMLCanvasElement ? fileOrCanvas : await prepareImage(fileOrCanvas);
    const { data } = await worker.recognize(src);
    return linesToPairs(data.lines || []);
  } finally { await worker.terminate(); }
}

function renderScan(view, box, t) {
  box.append(pageHead('Vokabeln abfotografieren', { back: ['/stoff/' + t.id, t.name], sub: 'Die Texterkennung läuft auf deinem Gerät. Das Foto wird nicht gespeichert, nur der erkannte Text.' }));
  const langRow = h('div', 'row');
  const la = h('select', 'date-input'); const lb = h('select', 'date-input');
  for (const s of [la, lb]) { s.classList.add('grow'); for (const l of Object.keys(LANGS)) s.append(new Option(l, l)); }
  la.value = LANGS[t.langA] ? t.langA : 'Latein'; lb.value = LANGS[t.langB] ? t.langB : 'Deutsch';
  langRow.append(la, h('span', 'muted', '→'), lb);
  const lf = h('div', 'field'); lf.append(h('span', 'group-title', 'Sprachen auf der Seite'), langRow);
  box.append(lf);
  const file = h('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true; // ohne „capture“: sonst öffnet das iPhone nur die Kamera
  const take = h('button', 'btn primary wide', 'Foto aufnehmen oder auswählen');
  take.onclick = () => file.click();
  const status = h('div', 'stack-s');
  const table = h('div', 'card stack-s'); table.hidden = true;
  box.append(take, file, status, table);
  file.onchange = async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type) || f.size > 25e6) { toast('Bitte ein Foto (Bild-Datei) wählen.'); return; }
    take.disabled = true;
    status.replaceChildren(h('p', 'muted', 'Erkenne Text …'));
    const bar = h('div', 'bar'); const fill = h('i'); bar.append(fill); status.append(bar);
    try {
      const langs = [...new Set([LANGS[la.value], LANGS[lb.value]])].join('+');
      const pairs = await recognize(f, langs, (s, p) => { fill.style.width = Math.round(p * 100) + '%'; });
      status.replaceChildren();
      t.langA = la.value; t.langB = lb.value;
      showPairs(table, t, pairs);
      if (pairs.length) { take.classList.remove('primary'); take.textContent = 'Anderes Foto wählen'; } // Haupt-Knopf ist jetzt „Ausgewählte speichern“
    } catch (e) {
      console.warn(e);
      status.replaceChildren(h('p', 'muted', 'Die Texterkennung hat nicht geklappt. Versuch es mit einem helleren, geraden Foto.'));
    } finally { take.disabled = false; }
  };
  view.append(box);
}

// pairs: [[links, rechts, Beispiel]]
export function showPairs(table, t, pairs, note = '') {
  table.hidden = false;
  table.replaceChildren(h('p', 'eyebrow', `${pairs.length === 1 ? '1 Zeile' : pairs.length + ' Zeilen'} erkannt · prüfen und korrigieren`));
  if (!pairs.length) { table.append(h('p', 'muted', 'Kein Text gefunden.')); return; }
  if (note) table.append(h('p', 'muted small', note));
  const have = new Set(t.cards.map(c => c.a.toLowerCase()));
  const skip = pairs.filter(([a, b]) => b && have.has(a.toLowerCase())).length, open = pairs.filter(([, b]) => !b).length;
  const hints = [skip && (skip === 1 ? 'Eine Karte hast du schon, sie ist nicht angehakt.' : `${skip} Karten hast du schon, sie sind nicht angehakt.`), open && (open === 1 ? 'Bei einer Zeile fehlt die rechte Seite.' : `Bei ${open} Zeilen fehlt die rechte Seite.`)].filter(Boolean);
  if (hints.length) table.append(h('p', 'small', hints.join(' ')));
  const rows = pairs.map(([a, b, ex = '']) => {
    const r = h('div', 'card-row');
    const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!(a && b) && !have.has(a.toLowerCase()); cb.className = 'row-check'; cb.setAttribute('aria-label', 'übernehmen');
    if (have.has(a.toLowerCase())) r.title = 'schon vorhanden';
    const ia = h('input', 'cell-in'); ia.value = a; ia.maxLength = 300;
    const ib = h('input', 'cell-in'); ib.value = b; ib.maxLength = 300;
    ib.oninput = ia.oninput = () => { cb.checked = !!(ia.value.trim() && ib.value.trim()); };
    const hit = h('label', 'row-hit'); hit.append(cb);
    r.append(hit, ia, ib);
    table.append(r);
    if (ex) r.append(h('p', 'muted small pair-ex', ex));
    return { cb, ia, ib, ex };
  });
  const save = h('button', 'btn primary wide', 'Ausgewählte speichern');
  save.onclick = () => {
    let n = 0;
    for (const r of rows) {
      const a = r.ia.value.trim(), b = r.ib.value.trim();
      if (!r.cb.checked || !a || !b) continue;
      t.cards.push({ id: uid('c'), a: a.slice(0, 300), b: b.slice(0, 300), ex: r.ex.slice(0, 300) }); n++;
    }
    if (!n) { toast('Hak mindestens eine Zeile an, bei der beide Seiten ausgefüllt sind.'); return; }
    changed();
    toast(`${cardsN(n)} gespeichert.`);
    navigate('/stoff/' + t.id, { replace: true });
  };
  table.append(save);
}

// ---------- Export / Import ----------
// Teilen über das Teilen-Menü des Handys (Datei), sonst herunterladen. Mit `topic` nur dieses eine Thema.
async function exportOwn(topic = null) {
  const o = own();
  const data = topic
    ? { subjects: o.subjects.filter(x => x.id === topic.subject), topics: [topic] }
    : o;
  const file = { app: 'lumen', kind: 'stoff', version: 1, exported: new Date().toISOString(), own: data };
  const safe = topic ? topic.name.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'thema' : new Date().toISOString().slice(0, 10);
  const res = await shareFile(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' }), `lumen-stoff-${safe}.json`, topic ? 'Lumen: ' + topic.name : 'Lumen-Stoff');
  if (res === 'downloaded') toast('Datei gespeichert. Schick sie weiter, wer sie importiert, bekommt die Karten.');
}

export function parseOwnFile(text) {
  if (typeof text !== 'string' || text.length > 10e6) throw new Error('Datei zu groß');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Keine gültige Datei'); }
  if (!data || data.app !== 'lumen' || data.kind !== 'stoff' || typeof data.own !== 'object') throw new Error('Keine Lumen-Stoff-Datei');
  return sanitizeOwn(data.own);
}

// Zwei Themen sind gleich, wenn Name, Fach und alle Karten übereinstimmen (Reihenfolge egal)
const topicKey = (t, subjects) => JSON.stringify([t.name, (subjects.find(s => s.id === t.subject) || {}).name || '', t.cards.map(c => JSON.stringify([c.a, c.b, c.ex])).sort()]);

function importOwn(text) {
  let inc;
  try { inc = parseOwnFile(text); } catch (e) { alert(e.message); return; }
  if (!inc.topics.length) { alert('In der Datei sind keine Themen.'); return; }
  // Themen, die es genau so schon gibt, nicht doppelt anlegen
  const have = new Set(own().topics.map(t => topicKey(t, own().subjects)));
  const all = inc.topics.length;
  inc.topics = inc.topics.filter(t => { const k = topicKey(t, inc.subjects); if (have.has(k)) return false; have.add(k); return true; });
  const skipped = all - inc.topics.length;
  if (!inc.topics.length) { toast('Diesen Stoff hast du schon. Es wurde nichts doppelt angelegt.'); return; }
  const cards = inc.topics.reduce((a, t) => a + t.cards.length, 0);
  const dup = !skipped ? '' : skipped === 1 ? ' 1 Thema hast du schon, es wird übersprungen.' : ` ${skipped} Themen hast du schon, sie werden übersprungen.`;
  if (!confirm(`${topicsN(inc.topics.length)} mit ${cardsN(cards)} übernehmen?${dup}`)) return;
  // neue IDs vergeben, damit nichts Vorhandenes überschrieben wird
  const map = {};
  for (const s of inc.subjects) {
    const same = own().subjects.find(x => x.name === s.name);
    if (same) map[s.id] = same.id; else { const n = { id: uid('os-'), name: s.name }; own().subjects.push(n); map[s.id] = n.id; }
  }
  for (const t of inc.topics) {
    own().topics.push({ ...t, id: uid('ot-'), subject: map[t.subject] || '', cards: t.cards.map(c => ({ ...c, id: uid('c') })) });
  }
  changed();
  toast(`${topicsN(inc.topics.length)} übernommen.${skipped ? ` ${skipped} schon vorhanden.` : ''}`);
  navigate('/stoff', { replace: true });
}
