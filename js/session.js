// Ablauf einer Übungsrunde (Tagesrunde oder freies Üben).
import { content } from './content.js';
import { renderers } from './tasks.js';
import { recordAnswer, refreshUnlocks } from './learn.js';
import { store } from './store.js';
import { textCard, audioCard, transcript } from './media.js';
import { overlay } from './nav.js';
import { kidMode } from './learn.js';
import { readAloudButton } from './kids.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function runSession({ items, round = null, riddle = null, onEnd }) {
  const root = document.getElementById('session');
  root.hidden = false;
  root.innerHTML = '';
  document.body.style.overflow = 'hidden';
  const top = h('div', 's-top');
  const close = h('button', 's-close', '×'); close.setAttribute('aria-label', 'Schließen');
  const bar = h('div', 'bar'); const fill = h('i'); bar.append(fill);
  const count = h('span', 's-count');
  top.append(close, bar, count);
  const body = h('div', 's-body');
  const foot = h('div', 's-foot');
  const btn = h('button', 'btn primary wide', 'Prüfen');
  foot.append(btn);
  root.append(top, body, foot);

  let idx = round ? round.idx : 0;
  const results = round ? round.results : [];
  const total = items.length + (riddle ? 1 : 0);

  let cleanup = null;
  let aborted = true; // Zurück-Geste oder × gilt als Abbruch (Fortschritt bleibt gespeichert)
  const ov = overlay(() => {
    if (cleanup) cleanup();
    root.hidden = true; root.replaceChildren();
    document.body.style.overflow = '';
    onEnd && onEnd({ results, aborted });
  });
  const finish = (wasAborted) => { aborted = wasAborted; ov.close(); };
  close.onclick = () => finish(true);

  function progress() {
    const n = Math.min(idx, total);
    fill.style.width = (n / total * 100) + '%';
    count.textContent = `${Math.min(idx + 1, total)} / ${total}`;
  }

  function next() {
    progress();
    if (idx < items.length) return show(content.tasks[items[idx].id], false);
    if (riddle && !riddle.done) return riddleIntro();
    finish(false);
  }

  function riddleIntro() {
    body.innerHTML = '';
    const box = h('div', 'stack fade-in');
    box.style.paddingTop = '12vh';
    box.style.textAlign = 'center';
    box.append(h('div', 'riddle-badge', 'Tagesrätsel'));
    box.append(h('h2', null, 'Zum Schluss: ein Rätsel für heute.'));
    box.append(h('p', 'muted', 'Lass dir Zeit. Es gibt keine Uhr.'));
    body.append(box);
    btn.textContent = 'Rätsel öffnen'; btn.disabled = false; btn.style.visibility = 'visible';
    btn.onclick = () => show(content.tasks[riddle.id], true);
  }

  function show(task, isRiddle) {
    if (cleanup) { cleanup(); cleanup = null; }
    if (!task) { idx++; if (round) { round.idx = idx; store.save(); } return next(); }
    body.innerHTML = '';
    body.scrollTop = 0;
    const wrap = h('div', 'fade-in');
    const topic = content.byTopic[task.topic];
    const subj = content.bySubject[topic.subject];
    const tag = h('div', 'task-tag');
    if (isRiddle) tag.append(h('span', 'riddle-badge', 'Tagesrätsel'));
    else {
      tag.append(h('span', null, `${subj.name} · ${topic.name}`));
      tag.append(h('span', 'lv', '●'.repeat(task.lv) + '○'.repeat(3 - task.lv)));
    }
    wrap.append(tag);
    // Lesetext oder Hörtext über der Frage
    if (task.text && content.texts[task.text]) wrap.append(textCard(content.texts[task.text], { open: true }));
    if (task.listen && content.audios[task.listen]) {
      const ac = audioCard(content.audios[task.listen]);
      cleanup = ac.cleanup;
      wrap.append(ac);
    }
    const area = h('div');
    wrap.append(area);
    body.append(wrap);
    const t0 = performance.now();
    let answered = false;
    let enterInput = null;

    btn.textContent = 'Prüfen';
    btn.disabled = true;
    btn.onclick = null;
    btn.style.visibility = 'hidden'; // bei Auswahl-Aufgaben zählt schon das Antippen

    const api = {
      setCheck(fn, input) {
        if (answered) return;
        btn.disabled = !fn;
        btn.style.visibility = 'visible';
        btn.onclick = fn ? () => fn() : null;
        if (input && input !== enterInput) {
          enterInput = input;
          input.addEventListener('input', () => { btn.disabled = !input.value.trim(); });
          btn.disabled = !input.value.trim();
          input.addEventListener('keydown', e => { if (e.key === 'Enter' && !answered && fn) { e.preventDefault(); fn(); } });
        }
      },
      hide() { btn.style.visibility = 'hidden'; },
      done(ok, info = {}) {
        if (answered) return;
        answered = true;
        const secs = Math.round((performance.now() - t0) / 1000);
        recordAnswer(task, ok);
        const res = { id: task.id, ok, secs, memory: !!info.memory, span: info.span || 0 };
        if (isRiddle) { riddle.done = true; riddle.ok = ok; }
        else { results.push(res); idx++; }
        if (round) { round.idx = idx; round.results = results; store.save(); }
        const fresh = refreshUnlocks();
        feedback(area, task, ok, info, fresh);
        if (task.listen && content.audios[task.listen]) area.append(transcript(content.audios[task.listen]));
        btn.disabled = false;
        btn.style.visibility = 'visible';
        btn.textContent = (idx >= items.length && (!riddle || riddle.done)) ? 'Fertig' : 'Weiter';
        btn.onclick = () => next();
        setTimeout(() => btn.focus({ preventScroll: true }), 30);
      },
    };
    const fn = renderers[task.type];
    if (!fn) { area.append(h('p', 'muted', 'Unbekannter Aufgabentyp: ' + task.type)); api.done(true, {}); return; }
    fn(task, area, api);
    if (kidMode() && store.state.profile && store.state.profile.readAloud) area.prepend(readAloudButton(area));
  }

  next();
}

function feedback(area, task, ok, info, fresh) {
  const fb = h('div', 'feedback ' + (ok ? 'right' : 'wrong'));
  fb.append(h('h3', null, ok ? 'Richtig' : 'Nicht ganz'));
  if (!ok && info.solution) { const s = h('p', 'sol', info.solution); s.style.whiteSpace = 'pre-line'; fb.append(s); }
  if (task.explain) fb.append(h('p', null, task.explain));
  for (const id of fresh) {
    const p = h('p', null, 'Neuer Punkt auf deiner Karte: ' + content.byTopic[id].name);
    p.style.marginTop = '8px'; p.style.fontWeight = '600';
    fb.append(p);
  }
  area.append(fb);
  setTimeout(() => fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
}
