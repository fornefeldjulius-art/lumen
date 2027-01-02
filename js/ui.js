// Kleine UI-Bausteine: Elemente, Blatt (Bottom-Sheet), Hinweis, Zurück-Leiste.
import { overlay, goBack } from './nav.js';

export const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// ---------- Hintergrund sperren ----------
// Liegt ein Blatt oder eine Übung oben, ist alles dahinter auch per Tab-Taste nicht erreichbar (inert).
export function syncInert() {
  const app = document.getElementById('app'), session = document.getElementById('session'), sheet = document.getElementById('sheet-wrap');
  if (!app || !session || !sheet) return;
  app.inert = !session.hidden || !sheet.hidden;
  session.inert = !sheet.hidden;
}
// Fokus in ein Overlay setzen. Ergebnis: Funktion, die ihn danach zurückgibt (nie in ein Textfeld, sonst ginge die Tastatur auf)
export function moveFocus(el) {
  const from = document.activeElement;
  el.tabIndex = -1; el.focus({ preventScroll: true });
  return () => { if (from && from !== document.body && from.isConnected && !from.matches('input, textarea, select')) from.focus({ preventScroll: true }); };
}

// ---------- Blatt ----------
let sheetOv = null;
export function openSheet(el) {
  const wrap = document.getElementById('sheet-wrap');
  const sheet = document.getElementById('sheet');
  sheet.replaceChildren();
  const close = h('button', 'sheet-close', '×');
  close.setAttribute('aria-label', 'Schließen');
  close.onclick = () => closeSheet();
  sheet.append(close, el);
  const title = el.querySelector('h1, h2, h3');
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', title ? title.textContent : 'Hinweis');
  wrap.hidden = false;
  wrap.querySelector('.sheet-bg').onclick = () => closeSheet();
  if (sheetOv && sheetOv.open) { sheet.focus({ preventScroll: true }); return; } // nur der Inhalt wechselt
  const back = moveFocus(sheet);
  syncInert();
  sheetOv = overlay(() => { wrap.hidden = true; sheet.replaceChildren(); syncInert(); back(); });
}
export function closeSheet(after) {
  if (sheetOv && sheetOv.open) sheetOv.close(after);
  else { document.getElementById('sheet-wrap').hidden = true; syncInert(); after && after(); }
}

// ---------- Hinweis (blockiert keine Klicks) ----------
export function toast(msg) {
  let box = document.querySelector('.toasts'); // kommen mehrere kurz nacheinander, stehen sie übereinander statt aufeinander
  if (!box) document.body.append(box = h('div', 'toasts'));
  const t = h('div', 'toast', msg);
  box.append(t);
  setTimeout(() => t.remove(), Math.max(2600, msg.length * 60)); // lange Sätze bleiben länger stehen
}

// ---------- Zurück-Leiste oben links ----------
export function backBar(parent, label = 'Zurück') {
  const b = h('button', 'back', '‹ ' + label);
  b.onclick = () => goBack(parent);
  return b;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Fallback */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.className = 'offscreen';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

// Datei über das Teilen-Menü des Handys verschicken (Web Share API mit Datei), sonst herunterladen
export async function shareFile(blob, name, title) {
  const fileObj = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.share && /iPhone|iPad|Android|Macintosh.*Mobile/i.test(navigator.userAgent)) {
    try { if (navigator.canShare({ files: [fileObj] })) { await navigator.share({ files: [fileObj], title }); return 'shared'; } }
    catch (e) { if (e.name === 'AbortError') return 'aborted'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return 'downloaded';
}

// ---------- Einheitliche Seiten-Bausteine (Update 3) ----------
// Seitenkopf: optional Zurück, Überschrift, ein kurzer Satz darunter
export function pageHead(title, { back = null, sub = '' } = {}) {
  const w = h('header', 'page-head');
  if (back) w.append(backBar(back[0], back[1]));
  w.append(h('h1', null, title));
  if (sub) w.append(h('p', 'muted', sub));
  return w;
}
// Zeile in einer Liste: Titel, kleiner Text darunter, Wert rechts (oder ›)
export function row({ title, sub = '', value = '', onClick, danger = false, label = '' }) {
  const b = h('button', 'row-item' + (danger ? ' danger' : ''));
  const l = h('span', 'row-text');
  l.append(h('span', 'row-title', title));
  if (sub) l.append(h('span', 'row-sub', sub));
  b.append(l);
  if (value !== '') b.append(h('span', 'row-value', String(value)));
  b.append(h('span', 'row-arrow', '›'));
  if (label) b.setAttribute('aria-label', label);
  b.onclick = onClick;
  return b;
}
// Gruppe: kleine Überschrift und eine Karte mit Zeilen
export function group(title, rows) {
  const s = h('section', 'group');
  if (title) s.append(h('h2', 'group-title', title));
  const c = h('div', 'card rows'); c.append(...rows.filter(Boolean));
  s.append(c);
  return s;
}
// Aufklappbarer Bereich für Selteneres
export function fold(title, body, sub = '') {
  const d = h('details', 'card fold');
  const s = h('summary', 'fold-head');
  const t = h('span', 'row-text'); t.append(h('span', 'row-title', title)); if (sub) t.append(h('span', 'row-sub', sub));
  s.append(t, h('span', 'fold-arrow', '›'));
  const b = h('div', 'fold-body'); b.append(...[].concat(body).filter(Boolean));
  d.append(s, b);
  return d;
}
// Merksätze zu einem Thema (regelFuer in content.js) als Liste
export function merkListe(saetze) {
  const ul = h('ul', 'merk-liste');
  ul.append(...saetze.map(s => h('li', null, s.text || s)));
  return ul;
}
// Leerer Zustand: ein freundlicher Satz und ein passender Knopf
export function empty(text, label, onClick, primary = false) {
  const c = h('div', 'card empty');
  c.append(h('p', null, text));
  if (label) { const b = h('button', 'btn' + (primary ? ' primary' : ''), label); b.onclick = onClick; c.append(b); }
  return c;
}
