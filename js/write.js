// Freies Schreiben: Aufgabe und Material lesen, Text schreiben, danach Musterlösung und Checkliste.
// Bewertet wird selbst: Musterlösung vergleichen und Checkliste abhaken. Keine KI, nichts verlässt das Gerät.
import { store } from './store.js';
import { content } from './content.js';
import { textCard } from './media.js';
import { overlay } from './nav.js';
import { toast } from './ui.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function draft(id) {
  const w = store.state.writing || (store.state.writing = {});
  return w[id] || (w[id] = { text: '', checks: [], done: false, updated: null });
}
export function words(t) { return (t.trim().match(/\S+/g) || []).length; }

export function writingStatus(id) {
  const d = (store.state.writing || {})[id];
  if (!d || !d.text.trim()) return 'neu';
  return d.done ? `fertig · ${d.checks.filter(Boolean).length} Haken` : `Entwurf · ${words(d.text)} Wörter`;
}

export function openWriting(p, onClose) {
  const root = document.getElementById('session');
  root.hidden = false; root.innerHTML = '';
  document.body.style.overflow = 'hidden';
  const d = draft(p.id);
  const top = h('div', 's-top');
  const close = h('button', 's-close', '×'); close.setAttribute('aria-label', 'Schließen');
  const title = h('span', 'muted small', p.label); title.style.flex = '1';
  top.append(close, title);
  const body = h('div', 's-body');
  const foot = h('div', 's-foot');
  const btn = h('button', 'btn primary wide s-main');
  foot.append(btn);
  root.append(top, body, foot);
  const ov = overlay(() => { store.save(); root.hidden = true; root.replaceChildren(); document.body.style.overflow = ''; onClose && onClose(); });
  const exit = () => ov.close();
  close.onclick = exit;

  // Seite 1: Aufgabe und Material, Seite 2: Schreiben, Seite 3: Musterlösung und Checkliste
  const pageTask = () => {
    body.innerHTML = ''; body.scrollTop = 0;
    const box = h('div', 'stack fade-in');
    box.append(h('p', 'eyebrow', p.label), h('h2', null, p.title));
    const task = h('div', 'card stack-s');
    task.append(h('p', 'eyebrow', 'Aufgabe'), h('p', 'task-box', p.task));
    if (p.length) task.append(h('p', 'muted small', 'Umfang: ' + p.length));
    box.append(task);
    for (const m of p.material || []) {
      const t = content.texts[m];
      if (t) box.append(textCard(t, { open: false }));
    }
    if (p.hints && p.hints.length) {
      const hc = h('div', 'card stack-s');
      hc.append(h('p', 'eyebrow', 'So gehst du vor'));
      p.hints.forEach((x, i) => hc.append(h('p', 'small', `${i + 1}. ${x}`)));
      box.append(hc);
    }
    body.append(box);
    btn.textContent = d.text.trim() ? 'Weiterschreiben' : 'Losschreiben';
    btn.onclick = pageWrite;
  };

  const pageWrite = () => {
    body.innerHTML = ''; body.scrollTop = 0;
    const box = h('div', 'stack fade-in');
    const back = h('button', 'back', '‹ Aufgabe und Material');
    back.onclick = () => { store.save(); pageTask(); };
    box.append(back);
    for (const m of p.material || []) { const t = content.texts[m]; if (t) box.append(textCard(t, { open: false })); }
    const ta = h('textarea', 'answer-area write-area');
    ta.value = d.text;
    ta.placeholder = p.subject === 'en' ? 'Write your text here …' : 'Schreib hier deinen Text …';
    ta.setAttribute('autocapitalize', 'sentences');
    ta.spellcheck = p.subject !== 'en'; // in der Englisch-Prüfung gibt es kein Wörterbuch
    const wc = h('p', 'wc');
    const upd = () => { d.text = ta.value; d.updated = Date.now(); wc.textContent = `${words(ta.value)} Wörter${p.length ? ' · Ziel: ' + p.length : ''}`; btn.disabled = words(ta.value) < 15; };
    let t = null;
    ta.addEventListener('input', () => { upd(); clearTimeout(t); t = setTimeout(() => store.save(), 600); });
    box.append(ta, wc);
    body.append(box);
    btn.textContent = 'Fertig · Musterlösung zeigen';
    btn.onclick = () => { d.done = true; store.save(); pageCheck(); };
    upd();
  };

  const pageCheck = () => {
    body.innerHTML = ''; body.scrollTop = 0;
    const box = h('div', 'stack fade-in');
    const back = h('button', 'back', '‹ Text bearbeiten');
    back.onclick = pageWrite;
    box.append(back);
    const mine = h('div', 'card stack-s');
    mine.append(h('p', 'eyebrow', `Dein Text · ${words(d.text)} Wörter`), h('p', 'sample', d.text));
    box.append(mine);
    const sample = h('div', 'card stack-s');
    sample.append(h('p', 'eyebrow', 'Musterlösung'), h('p', 'sample', p.sample));
    box.append(sample);
    const cl = h('div', 'card');
    cl.append(h('p', 'eyebrow', 'Checkliste: Was hast du geschafft?'));
    p.checklist.forEach((c, i) => {
      const lab = h('label', 'check-item');
      const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!d.checks[i];
      cb.onchange = () => { d.checks[i] = cb.checked; store.save(); };
      lab.append(cb, h('span', null, c));
      cl.append(lab);
    });
    box.append(cl);
    body.append(box);
    btn.textContent = 'Fertig';
    btn.onclick = exit;
  };

  if (d.done && d.text.trim()) pageCheck(); else pageTask();
}
