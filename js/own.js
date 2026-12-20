// Eigener Stoff: eigene Fächer, Themen und Karten (Vokabeln oder Fragen), Foto-Texterkennung
// mit Tesseract.js direkt auf dem Gerät, automatische Aufgaben, Export und Import als Datei.
import { store, sanitizeOwn } from './store.js';
import { content, syncOwn } from './content.js';
import { h, toast, backBar, shareFile } from './ui.js';
import { navigate } from './nav.js';
import { runSession } from './session.js';
import { refreshSet, topicStats } from './learn.js';

const uid = p => p + Math.random().toString(36).slice(2, 10);
const own = () => store.state.own;
const changed = () => { store.save(); syncOwn(store.state.own); };

// ---------- Übersicht ----------
export function renderOwn(view) {
  const box = h('div', 'stack fade-in');
  box.append(backBar('/profil', 'Profil'), h('h1', null, 'Eigener Stoff'));
  box.append(h('p', 'muted', 'Eigene Fächer, Themen und Karten. Jedes Thema wird ein Punkt auf deiner Karte und kommt in die Tagesrunde.'));
  const acts = h('div', 'stack-s');
  const add = h('button', 'btn primary wide', 'Neues Thema anlegen');
  add.onclick = () => newTopic();
  const scan = h('button', 'btn wide', 'Vokabeln abfotografieren');
  scan.onclick = () => newTopic(true);
  acts.append(add, scan);
  box.append(acts);

  const subs = own().subjects;
  if (!own().topics.length) box.append(h('p', 'muted center', 'Noch nichts angelegt. Leg los mit einem Thema, zum Beispiel „Latein · Lektion 5“.'));
  const groups = [...subs.map(s => [s.id, s.name]), ['', 'Ohne Fach']];
  for (const [sid, sname] of groups) {
    const ts = own().topics.filter(t => t.subject === sid);
    if (!ts.length) continue;
    const c = h('div', 'card');
    c.append(h('p', 'eyebrow', sname));
    const list = h('div', 'list');
    for (const t of ts) {
      const it = h('button', 'list-item plain');
      const st = topicStats(t.id);
      const left = h('div', 'stack-s'); left.style.gap = '2px';
      left.append(h('span', null, t.name), h('span', 'pct', `${t.cards.length} Karten · ${Math.round(st.brightness * 100)} %`));
      it.append(left, h('span', 'pct', '›'));
      it.onclick = () => navigate('/stoff/' + t.id);
      list.append(it);
    }
    c.append(list);
    box.append(c);
  }

  const io = h('div', 'card stack');
  io.append(h('h2', null, 'Mit Freunden teilen'), h('p', 'muted small', 'Exportiere deinen Stoff als Datei und schick sie weiter. Wer sie importiert, bekommt deine Themen und Karten, nicht deinen Fortschritt.'));
  const ex = h('button', 'btn primary wide', 'Allen Stoff teilen');
  ex.onclick = () => exportOwn();
  const im = h('button', 'btn wide', 'Stoff importieren');
  const file = h('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  im.onclick = () => file.click();
  file.onchange = async () => { const f = file.files[0]; file.value = ''; if (f) importOwn(await f.text()); };
  io.append(ex, im, file);
  box.append(io);
  view.append(box);
}

function newTopic(scan = false) {
  const t = { id: uid('ot-'), subject: own().subjects[0] ? own().subjects[0].id : '', name: 'Neues Thema', kind: 'vocab', langA: 'Latein', langB: 'Deutsch', created: Date.now(), cards: [] };
  own().topics.push(t);
  changed();
  navigate('/stoff/' + t.id + (scan ? '/foto' : ''));
}

// ---------- Thema bearbeiten ----------
export function renderOwnTopic(view, id, mode) {
  const t = own().topics.find(x => x.id === id);
  const box = h('div', 'stack fade-in');
  box.append(backBar('/stoff', 'Eigener Stoff'));
  if (!t) { box.append(h('p', 'muted', 'Dieses Thema gibt es nicht mehr.')); view.append(box); return; }
  if (mode === 'foto') return renderScan(view, box, t);

  const name = h('input', 'answer-input title-input'); name.value = t.name; name.maxLength = 60; name.setAttribute('aria-label', 'Name des Themas');
  name.onchange = () => { t.name = name.value.trim().slice(0, 60) || 'Eigenes Thema'; changed(); };
  box.append(name);

  // Fach wählen oder neu anlegen
  const fRow = h('div', 'row');
  const sel = h('select', 'date-input'); sel.style.flex = '1';
  sel.append(new Option('Ohne Fach', ''));
  for (const s of own().subjects) sel.append(new Option(s.name, s.id));
  sel.append(new Option('+ Neues Fach …', '__new'));
  sel.value = t.subject;
  sel.onchange = () => {
    if (sel.value === '__new') {
      const n = (prompt('Name des Fachs (z. B. Latein)') || '').trim().slice(0, 40);
      if (n) { const s = { id: uid('os-'), name: n }; own().subjects.push(s); t.subject = s.id; }
      changed(); navigate('/stoff/' + t.id, { replace: true }); return;
    }
    t.subject = sel.value; changed();
  };
  fRow.append(sel);
  box.append(fRow);

  // Art der Karten
  const kind = h('div', 'choices');
  for (const [k, label] of [['vocab', 'Vokabeln'], ['term', 'Begriff und Definition'], ['qa', 'Frage und Antwort']]) {
    const b = h('button', 'choice' + (t.kind === k ? ' sel' : ''), label);
    b.onclick = () => { t.kind = k; changed(); navigate('/stoff/' + t.id, { replace: true }); };
    kind.append(b);
  }
  box.append(kind);
  if (t.kind === 'vocab') {
    const langs = h('div', 'row');
    const la = h('input', 'answer-input small-input'); la.value = t.langA; la.placeholder = 'Sprache links';
    const lb = h('input', 'answer-input small-input'); lb.value = t.langB; lb.placeholder = 'Sprache rechts';
    la.onchange = () => { t.langA = la.value.trim().slice(0, 20); changed(); };
    lb.onchange = () => { t.langB = lb.value.trim().slice(0, 20); changed(); };
    langs.append(la, h('span', 'muted', '→'), lb);
    box.append(langs);
  }

  const acts = h('div', 'row');
  const play = h('button', 'btn primary', 'Üben');
  play.style.flex = '1';
  play.disabled = t.cards.length < 2;
  play.onclick = () => { const items = refreshSet(t.id, Math.min(10, t.cards.length * 2)); if (items.length) runSession({ items, pause: { label: t.name }, onEnd: () => navigate('/stoff/' + t.id, { replace: true }) }); };
  const scan = h('button', 'btn', 'Foto');
  scan.onclick = () => navigate('/stoff/' + t.id + '/foto');
  const share = h('button', 'btn', 'Teilen');
  share.disabled = !t.cards.length;
  share.setAttribute('aria-label', 'Thema teilen');
  share.onclick = () => exportOwn(t);
  acts.append(play, scan, share);
  box.append(acts);
  if (t.cards.length < 4) box.append(h('p', 'muted small', 'Ab 4 Karten erzeugt Lumen auch Auswahl- und Zuordnungsaufgaben.'));

  // Karten
  const c = h('div', 'card stack-s');
  c.append(h('p', 'eyebrow', `${t.cards.length} Karten`));
  const head = t.kind === 'vocab' ? [t.langA || 'Wort', t.langB || 'Übersetzung'] : t.kind === 'term' ? ['Begriff', 'Definition'] : ['Frage', 'Antwort'];
  const list = h('div', 'cards-edit');
  const rowFor = card => {
    const r = h('div', 'card-row');
    const a = h('input', 'cell-in'); a.value = card.a; a.placeholder = head[0]; a.maxLength = 300;
    const b = h('input', 'cell-in'); b.value = card.b; b.placeholder = head[1]; b.maxLength = 300;
    const ex = h('input', 'cell-in ex'); ex.value = card.ex; ex.placeholder = t.kind === 'vocab' ? 'Beispielsatz (optional)' : t.kind === 'term' ? 'Beispiel (optional)' : 'Erklärung (optional)'; ex.maxLength = 300;
    const del = h('button', 'icon-btn', '×'); del.setAttribute('aria-label', 'Karte löschen');
    const save = () => { card.a = a.value.trim().slice(0, 300); card.b = b.value.trim().slice(0, 300); card.ex = ex.value.trim().slice(0, 300); changed(); };
    a.onchange = save; b.onchange = save; ex.onchange = save;
    del.onclick = () => { t.cards = t.cards.filter(x => x !== card); changed(); r.remove(); };
    r.append(a, b, del, ex);
    return r;
  };
  t.cards.forEach(card => list.append(rowFor(card)));
  c.append(list);
  const addRow = h('div', 'card-row new');
  const na = h('input', 'cell-in'); na.placeholder = head[0];
  const nb = h('input', 'cell-in'); nb.placeholder = head[1];
  const ok = h('button', 'icon-btn plus', '+'); ok.setAttribute('aria-label', 'Karte hinzufügen');
  const addCard = () => {
    const a = na.value.trim(), b = nb.value.trim();
    if (!a || !b) { toast('Bitte beide Seiten ausfüllen.'); return; }
    const card = { id: uid('c'), a: a.slice(0, 300), b: b.slice(0, 300), ex: '' };
    t.cards.push(card); changed();
    list.append(rowFor(card)); na.value = ''; nb.value = ''; na.focus();
    play.disabled = t.cards.length < 2;
  };
  ok.onclick = addCard;
  nb.onkeydown = e => { if (e.key === 'Enter') addCard(); };
  addRow.append(na, nb, ok);
  c.append(addRow);
  box.append(c);

  const del = h('button', 'link danger', 'Thema löschen');
  del.onclick = () => {
    if (!confirm(`„${t.name}“ mit ${t.cards.length} Karten löschen? Das lässt sich nicht rückgängig machen.`)) return;
    own().topics = own().topics.filter(x => x !== t); changed(); navigate('/stoff', { replace: true });
  };
  const dw = h('div', 'center'); dw.append(del);
  box.append(dw);
  view.append(box);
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
  box.append(h('h1', null, 'Vokabeln abfotografieren'));
  box.append(h('p', 'muted', 'Fotografiere eine Seite aus deinem Vokabelbuch. Die Texterkennung läuft komplett auf deinem Handy. Das Foto wird nicht gespeichert, nur der erkannte Text.'));
  const langRow = h('div', 'row');
  const la = h('select', 'date-input'); const lb = h('select', 'date-input');
  for (const s of [la, lb]) { s.style.flex = '1'; for (const l of Object.keys(LANGS)) s.append(new Option(l, l)); }
  la.value = LANGS[t.langA] ? t.langA : 'Latein'; lb.value = LANGS[t.langB] ? t.langB : 'Deutsch';
  langRow.append(la, h('span', 'muted', '→'), lb);
  box.append(h('p', 'eyebrow', 'Sprachen auf der Seite'), langRow);
  const file = h('input'); file.type = 'file'; file.accept = 'image/*'; file.setAttribute('capture', 'environment'); file.hidden = true;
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
    } catch (e) {
      console.warn(e);
      status.replaceChildren(h('p', 'muted', 'Die Texterkennung hat nicht geklappt. Versuch es mit einem helleren, geraden Foto.'));
    } finally { take.disabled = false; }
  };
  view.append(box);
}

export function showPairs(table, t, pairs) {
  table.hidden = false;
  table.replaceChildren(h('p', 'eyebrow', `${pairs.length} Zeilen erkannt · prüfen und korrigieren`));
  if (!pairs.length) { table.append(h('p', 'muted', 'Kein Text gefunden.')); return; }
  const have = new Set(t.cards.map(c => c.a.toLowerCase()));
  const rows = pairs.map(([a, b]) => {
    const r = h('div', 'card-row');
    const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!(a && b) && !have.has(a.toLowerCase()); cb.className = 'row-check'; cb.setAttribute('aria-label', 'übernehmen');
    if (have.has(a.toLowerCase())) r.title = 'schon vorhanden';
    const ia = h('input', 'cell-in'); ia.value = a; ia.maxLength = 300;
    const ib = h('input', 'cell-in'); ib.value = b; ib.maxLength = 300;
    ib.oninput = ia.oninput = () => { cb.checked = !!(ia.value.trim() && ib.value.trim()); };
    r.append(cb, ia, ib);
    table.append(r);
    return { cb, ia, ib };
  });
  const save = h('button', 'btn primary wide', 'Ausgewählte speichern');
  save.onclick = () => {
    let n = 0;
    for (const r of rows) {
      const a = r.ia.value.trim(), b = r.ib.value.trim();
      if (!r.cb.checked || !a || !b) continue;
      t.cards.push({ id: uid('c'), a: a.slice(0, 300), b: b.slice(0, 300), ex: '' }); n++;
    }
    changed();
    toast(`${n} Karten gespeichert.`);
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

function importOwn(text) {
  let inc;
  try { inc = parseOwnFile(text); } catch (e) { alert(e.message); return; }
  const cards = inc.topics.reduce((a, t) => a + t.cards.length, 0);
  if (!inc.topics.length) { alert('In der Datei sind keine Themen.'); return; }
  if (!confirm(`${inc.topics.length} Themen mit ${cards} Karten übernehmen?`)) return;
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
  toast(`${inc.topics.length} Themen übernommen.`);
  navigate('/stoff', { replace: true });
}
