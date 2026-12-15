// Freies Schreiben: Aufgabe und Material lesen, Text schreiben, danach Musterlösung und Checkliste.
// "Feedback holen" kopiert Text und fertigen Bewertungs-Prompt in die Zwischenablage (für Claude).
import { store } from './store.js';
import { content } from './content.js';
import { textCard } from './media.js';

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
  const btn = h('button', 'btn primary wide');
  foot.append(btn);
  root.append(top, body, foot);
  const exit = () => { store.save(); root.hidden = true; root.innerHTML = ''; document.body.style.overflow = ''; onClose && onClose(); };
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
    const fb = h('div', 'card stack-s');
    fb.append(h('p', 'eyebrow', 'Feedback von Claude'));
    fb.append(h('p', 'muted small', 'Kopiert deinen Text mit einem fertigen Bewertungs-Auftrag. Öffne dann Claude und füge ihn ein.'));
    const copy = h('button', 'btn wide', 'Feedback holen');
    copy.onclick = async () => {
      const prompt = feedbackPrompt(p, d.text);
      if (await copyText(prompt)) { toast('Kopiert. Jetzt in Claude einfügen.'); return; }
      // Ohne Zwischenablage: Text zum Markieren zeigen
      const ta = h('textarea', 'answer-area'); ta.readOnly = true; ta.rows = 10; ta.value = prompt;
      fb.append(h('p', 'muted small', 'Kopieren ging nicht automatisch. Tippe in das Feld, wähle „Alles auswählen“ und kopiere.'), ta);
      ta.focus(); ta.select();
      copy.remove();
    };
    fb.append(copy);
    if (navigator.share) {
      const share = h('button', 'btn wide', 'Direkt an Claude teilen');
      share.onclick = async () => { try { await navigator.share({ text: feedbackPrompt(p, d.text) }); } catch { /* abgebrochen */ } };
      fb.append(share);
    }
    box.append(fb);
    body.append(box);
    btn.textContent = 'Fertig';
    btn.onclick = exit;
  };

  if (d.done && d.text.trim()) pageCheck(); else pageTask();
}

function feedbackPrompt(p, text) {
  const mats = (p.material || []).map(m => content.texts[m]).filter(Boolean)
    .map(t => `### ${t.title}${t.kind ? ' (' + t.kind + ')' : ''}\n` + t.lines.map((l, i) => `${String(i + 1).padStart(2, ' ')}  ${l}`).join('\n')).join('\n\n');
  const en = p.subject === 'en';
  return [
    en
      ? 'Du bist eine erfahrene Englischlehrkraft in NRW und bewertest Schülertexte für die Zentrale Prüfung 10 (ZP10, Mittlerer Schulabschluss). In der Prüfung sind keine Wörterbücher erlaubt.'
      : 'Du bist eine erfahrene Deutschlehrkraft in NRW und bewertest Schülertexte für die Zentrale Prüfung 10 (ZP10, Mittlerer Schulabschluss). In der Prüfung ist ein Rechtschreibwörterbuch erlaubt.',
    '',
    `## Aufgabe (${p.label})`,
    p.task,
    p.length ? `Umfang: ${p.length}` : '',
    mats ? '\n## Material (mit Zeilennummern)\n' + mats : '',
    '',
    '## Mein Text',
    text.trim(),
    '',
    '## So sollst du antworten (auf Deutsch, kurz und klar)',
    '1. Gesamteindruck in zwei Sätzen und eine Notenschätzung nach ZP10-Maßstab.',
    '2. Inhalt: Was ist gelungen? Was fehlt im Vergleich zur Aufgabe?',
    en ? '3. Language: Wortschatz, Satzbau, typische Fehler. Liste jeden Fehler mit Verbesserung.' : '3. Aufbau und Sprache: Einleitung, Gliederung, Zitate mit Zeilenangaben, Fachbegriffe, Satzbau.',
    en ? '4. Achte besonders auf das Textformat (z. B. Anrede und Gruß bei E-Mail/Brief, Datum beim Tagebuch).' : '4. Rechtschreibung, Grammatik, Zeichensetzung: jeden Fehler mit Verbesserung und kurzer Regel.',
    '5. Die drei wichtigsten Tipps für meinen nächsten Text.',
    '6. Schreib einen Absatz meines Textes so um, wie er für eine sehr gute Note aussehen müsste.',
    `Checkliste der Aufgabe: ${p.checklist.join('; ')}`,
  ].filter(x => x !== '').join('\n');
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Fallback unten */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

export function toast(msg) {
  const t = h('div', 'toast', msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
