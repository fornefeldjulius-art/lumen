// Freies Schreiben: Aufgabe und Material lesen, Text schreiben, danach Musterlösung und Checkliste.
// Bewertet wird selbst: Musterlösung vergleichen und Checkliste abhaken. Keine KI, nichts verlässt das Gerät. Wer eine Rückmeldung will,
// teilt oder kopiert seinen Text selbst (rueckmeldung.js).
// Aufgaben mit mehreren Teilen (Feld „parts“, z. B. Englisch wie in der ZP10) haben ein Textfeld je Teil.
// Ein Teil kann eine Wahlaufgabe sein (Feld „wahl“): Dann wird nur eine davon geschrieben.
import { store } from './store.js';
import { content } from './content.js';
import { textCard } from './media.js';
import { overlay } from './nav.js';
import { h, syncInert, moveFocus, toast } from './ui.js';
import { fmtTime, restSek, wachBleiben, NUR_PAUSE } from './session.js';
import { schreibtZP10 } from './schule.js';
import { textKnoepfe, notizFelder, notizKarte } from './rueckmeldung.js';

function draft(id) {
  const w = store.state.writing || (store.state.writing = {});
  return w[id] || (w[id] = { text: '', checks: [], done: false, updated: null });
}
// Art der Aufgabe. Nur wer die ZP10 schreibt, liest deren Namen („Aufgabentyp 4a“).
export const artName = p => (p.labelZp && schreibtZP10(store.state.profile) ? p.labelZp : p.label);
// Für die Zeile auf dem Start: „Stellungnahme schreiben · etwa 45 Minuten“. Die Zeiten sind geschätzt: 60 Minuten für Aufgaben, zu denen man
// erst Texte liest oder drei Teile schreibt, 30 für die kurzen englischen Texte.
const KURZ = { informieren: 'Informierenden Text', dreiteilig: 'Drei kurze Texte auf Englisch' }, DAUER = { analyse: 60, vergleichen: 60, dreiteilig: 60, informieren: 45, stellungnahme: 45 };
export const schreibZeile = p => `${KURZ[p.art] || p.label} schreiben · etwa ${DAUER[p.art] || 30} Minuten`;
export function words(t) { return (t.trim().match(/\S+/g) || []).length; }

export function writingStatus(id) {
  const d = (store.state.writing || {})[id];
  if (!d || !d.text.trim()) return 'neu';
  return d.done ? `fertig · ${d.checks.filter(Boolean).length} Haken` : `Entwurf · ${words(d.text)} Wörter`;
}
// Checkliste passend zur gewählten Wahlaufgabe
const chosen = (q, d) => (q.wahl ? q.wahl[d.pick] || null : q);
export function checklistOf(p, d) { return p.parts ? p.parts.flatMap(q => (chosen(q, d) || { checklist: [] }).checklist) : p.checklist; }

// draftId: eigener Entwurf (Übungsprobe). timer: { id, left, save(left, bis) } zeigt eine Uhr, danach wird abgegeben und nichts mehr geändert.
// bis: Zeitpunkt, an dem die Zeit um ist, 0 = Pause.
// onClose({ done }): done = Text ist abgegeben
export function openWriting(p, onClose, { draftId = p.id, timer = null } = {}) {
  const root = document.getElementById('session');
  root.hidden = false; root.innerHTML = '';
  document.body.style.overflow = 'hidden';
  const d = draft(draftId), en = p.subject === 'en', parts = p.parts || null, last = parts ? parts.length - 1 : 0;
  if (parts && !(Array.isArray(d.parts) && d.parts.length === parts.length)) { d.parts = parts.map((_, i) => (d.parts || [])[i] || ''); if (!Number.isInteger(d.pick)) d.pick = -1; }
  const top = h('div', 's-top');
  const close = h('button', 's-close' + (timer ? ' s-pause' : ''), timer ? 'Pause' : '×'); close.setAttribute('aria-label', timer ? 'Pause: später genau hier weitermachen' : 'Schließen');
  const title = h('span', 'muted small grow', artName(p));
  const clock = timer ? h('span', 's-timer', fmtTime(timer.left)) : null;
  top.append(close, title); if (clock) top.append(clock);
  const body = h('div', 's-body');
  const foot = h('div', 's-foot');
  const btn = h('button', 'btn primary wide s-main');
  foot.append(btn);
  root.append(top, body, foot);
  const back = moveFocus(root);
  syncInert();
  let left = timer ? timer.left : 0, tick = null, schlafen = () => {};
  const bis = Date.now() + left * 1000;
  const merken = () => { timer.save(left, bis); store.save(); };
  // Im Hintergrund läuft die Zeit weiter. Ist sie dort abgelaufen, wird beim Zurückkommen abgegeben.
  const takt = () => {
    if (document.hidden || !tick || restSek(bis) >= left) return;
    left = restSek(bis); clock.textContent = fmtTime(left); clock.classList.toggle('low', left <= 300);
    if (left <= 0) submit(true); else if (left % 15 === 0) merken();
  };
  const sicht = () => { if (!tick) return; if (document.hidden) merken(); else takt(); };
  const stop = () => { if (tick) { clearInterval(tick); tick = null; left = Math.min(left, restSek(bis)); timer.save(left, 0); } schlafen(); document.removeEventListener('visibilitychange', sicht); };
  const ov = overlay(() => {
    if (tick) toast('Unterbrochen. Die Uhr steht, du kannst später weitermachen.');
    stop(); store.save(); root.hidden = true; root.replaceChildren(); document.body.style.overflow = ''; syncInert(); back(); onClose && onClose({ done: d.done });
  }, { confirm: () => { if (!tick) return true; toast(NUR_PAUSE); return false; } }); // Nur der Pause-Knopf hält die Uhr an
  const exit = () => ov.close();
  close.onclick = exit;
  const submit = timeUp => { d.done = true; stop(); store.save(); if (clock) clock.remove(); close.textContent = '×'; close.classList.remove('s-pause'); close.setAttribute('aria-label', 'Schließen'); pageCheck(timeUp); };
  if (timer) {
    document.addEventListener('visibilitychange', sicht);
    tick = setInterval(takt, 250);
    merken();
    schlafen = wachBleiben(foot, timer.id);
  }
  const partName = (q, i) => `${en ? 'Part' : 'Teil'} ${i + 1}${q.title ? ' · ' + q.title : ''}`;
  const material = box => { for (const m of p.material || []) { const t = content.texts[m]; if (t) box.append(textCard(t, { open: false })); } };
  const taskCard = (eyebrow, q) => {
    const c = h('div', 'card stack-s');
    c.append(h('p', 'eyebrow', eyebrow), h('p', 'task-box', q.task));
    if (q.length) c.append(h('p', 'muted small', 'Umfang: ' + q.length));
    return c;
  };

  // Seite 1: Aufgabe und Material, Seite 2: Schreiben, Seite 3: Musterlösung und Checkliste
  const pageTask = () => {
    body.innerHTML = ''; body.scrollTop = 0;
    const box = h('div', 'stack fade-in');
    box.append(h('p', 'eyebrow', artName(p)), h('h2', null, p.title));
    if (parts) material(box); else { box.append(taskCard('Aufgabe', p)); material(box); }
    if (parts) parts.forEach((q, i) => {
      if (!q.wahl) { box.append(taskCard(partName(q, i), q)); return; }
      const c = h('div', 'card stack-s');
      c.append(h('p', 'eyebrow', partName(q, i)));
      q.wahl.forEach((x, k) => c.append(h('p', 'task-box', `${i + 1}${'abc'[k]}) ${x.task}`)));
      if (q.wahl[0].length) c.append(h('p', 'muted small', 'Umfang: ' + q.wahl[0].length));
      box.append(c);
    });
    if (p.hints && p.hints.length && !timer) {
      const hc = h('div', 'card stack-s');
      hc.append(h('p', 'eyebrow', 'So gehst du vor'));
      p.hints.forEach((x, i) => hc.append(h('p', 'small', `${i + 1}. ${x}`)));
      box.append(hc);
    }
    if (timer) box.append(h('p', 'muted small', 'Du kannst hier tippen oder wie in der Prüfung auf Papier schreiben. Am Ende vergleichst du mit der Musterlösung.'));
    body.append(box);
    btn.disabled = false;
    btn.textContent = d.text.trim() ? 'Weiterschreiben' : 'Losschreiben';
    btn.onclick = () => pageWrite();
  };

  let cur = 0; // offener Teil
  const pageWrite = () => {
    body.innerHTML = ''; body.scrollTop = 0;
    const box = h('div', 'stack fade-in');
    const back = h('button', 'back', (p.material || []).length ? '‹ Aufgabe und Material' : '‹ Aufgabe');
    back.onclick = () => { store.save(); pageTask(); };
    box.append(back);
    const q = parts ? parts[cur] : p, it = parts ? chosen(q, d) : p;
    if (parts) {
      const nav = h('div', 'choices part-nav');
      parts.forEach((x, i) => {
        const b = h('button', 'choice small-choice' + (i === cur ? ' sel' : ''), `${en ? 'Part' : 'Teil'} ${i + 1}`);
        b.setAttribute('aria-pressed', String(i === cur));
        b.onclick = () => { store.save(); cur = i; pageWrite(); };
        nav.append(b);
      });
      box.append(nav);
    }
    material(box);
    if (parts) {
      if (q.wahl) {
        const c = h('div', 'card stack-s');
        c.append(h('p', 'eyebrow', partName(q, cur)));
        q.wahl.forEach((x, k) => {
          const b = h('button', 'choice wahl' + (d.pick === k ? ' sel' : ''));
          b.append(h('b', null, `${cur + 1}${'abc'[k]}) `), document.createTextNode(x.task));
          b.setAttribute('aria-pressed', String(d.pick === k));
          b.onclick = () => {
            if (d.pick === k) return;
            // Haken der Wahlaufgabe gelten nur für die alte Wahl
            d.checks = d.checks.slice(0, parts.slice(0, cur).reduce((n, y) => n + (chosen(y, d) || { checklist: [] }).checklist.length, 0));
            d.pick = k; store.save(); pageWrite();
          };
          c.append(b);
        });
        if (q.wahl[0].length) c.append(h('p', 'muted small', 'Umfang: ' + q.wahl[0].length));
        box.append(c);
      } else box.append(taskCard(partName(q, cur), q));
    }
    const ta = h('textarea', 'answer-area write-area');
    ta.value = parts ? d.parts[cur] : d.text;
    ta.placeholder = en ? 'Write your text here …' : 'Schreib hier deinen Text …';
    ta.setAttribute('aria-label', parts ? `${partName(q, cur)}: dein Text` : 'Dein Text');
    ta.setAttribute('autocapitalize', 'sentences');
    ta.spellcheck = !en; // in der Englisch-Prüfung gibt es kein Wörterbuch
    const wc = h('p', 'wc');
    const count = () => {
      wc.textContent = `${words(ta.value)} Wörter${it && it.length ? ' · Ziel: ' + it.length : ''}`;
      btn.disabled = !timer && cur === last && words(d.text) < 15;
    };
    let t = null;
    ta.addEventListener('input', () => {
      if (parts) { d.parts[cur] = ta.value; d.text = d.parts.filter(x => x.trim()).join('\n\n'); } else d.text = ta.value;
      d.updated = Date.now(); count(); clearTimeout(t); t = setTimeout(() => store.save(), 600);
    });
    const merk = timer ? null : notizKarte(p); // in der Probe gibt es wie bei den Tipps keine Hilfe
    if (it && merk) box.append(merk);
    if (it) box.append(ta, wc); else box.append(h('p', 'muted small', en ? 'Choose one of the tasks first.' : 'Wähle zuerst eine der Aufgaben.'));
    body.append(box);
    btn.textContent = cur < last ? `Weiter zu ${en ? 'Part' : 'Teil'} ${cur + 2}` : timer ? 'Abgeben' : 'Fertig · Musterlösung zeigen';
    btn.onclick = () => {
      if (cur < last) { store.save(); cur++; pageWrite(); return; }
      if (timer && !confirm(words(d.text) ? 'Jetzt abgeben? Danach kannst du nichts mehr ändern.' : 'Ohne getippten Text abgeben? Mach das nur, wenn du auf Papier geschrieben hast.')) return;
      submit(false);
    };
    count();
  };

  const pageCheck = timeUp => {
    body.innerHTML = ''; body.scrollTop = 0;
    const box = h('div', 'stack fade-in');
    if (!timer && draftId === p.id) { // eine abgegebene Generalprobe bleibt, wie sie ist
      const back = h('button', 'back', '‹ Text bearbeiten');
      back.onclick = () => pageWrite();
      box.append(back);
    }
    if (timeUp) box.append(h('p', null, 'Die Zeit ist um. Dein Text ist abgegeben.'));
    const probe = draftId !== p.id, raus = d.text.trim() ? textKnoepfe(p, d, { probe }) : null;
    let k = 0;
    const checks = list => {
      const cl = h('div', 'card');
      cl.append(h('p', 'eyebrow', 'Checkliste: Was hast du geschafft?'));
      for (const c of list) {
        const i = k++, lab = h('label', 'check-item');
        const cb = h('input'); cb.type = 'checkbox'; cb.checked = !!d.checks[i];
        cb.onchange = () => { d.checks[i] = cb.checked; store.save(); };
        lab.append(cb, h('span', null, c));
        cl.append(lab);
      }
      return cl;
    };
    const mine = text => {
      const c = h('div', 'card stack-s');
      c.append(h('p', 'eyebrow', text.trim() ? `Dein Text · ${words(text)} Wörter` : 'Dein Text'));
      c.append(text.trim() ? h('p', 'sample', text) : h('p', 'muted small', 'Hier steht nichts. Hast du auf Papier geschrieben, leg das Blatt daneben und vergleiche.'));
      return c;
    };
    const model = text => { const c = h('div', 'card stack-s'); c.append(h('p', 'eyebrow', 'Musterlösung'), h('p', 'sample', text)); return c; };
    if (!parts) {
      const c = mine(d.text); if (raus) c.append(raus);
      box.append(c, model(p.sample), checks(p.checklist));
    } else parts.forEach((q, i) => {
      const it = chosen(q, d);
      box.append(h('h2', null, partName(q, i)));
      if (!it) { box.append(h('p', 'muted small', 'Hier hast du keine Aufgabe gewählt.')); return; }
      box.append(mine(d.parts[i]), model(it.sample), checks(it.checklist));
    });
    if (parts && raus) { const c = h('div', 'card stack-s'); c.append(h('p', 'eyebrow', 'Dein ganzer Text'), raus); box.append(c); }
    box.append(notizFelder(p));
    body.append(box);
    btn.disabled = false;
    btn.textContent = 'Fertig';
    btn.onclick = exit;
  };

  if (d.done && (d.text.trim() || draftId !== p.id)) pageCheck(false); else pageTask();
}
