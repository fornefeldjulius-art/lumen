// Hörblock: ein Hörtext mit seinen Fragen auf einer Seite, wie in einer Prüfung. Erst die Fragen ansehen, hören, antworten, noch einmal hören,
// prüfen. Antworten lassen sich bis zum Prüfen ändern. Lösungen und Text kommen erst danach. Den Rahmen und das Ergebnis macht session.js.
import { h } from './ui.js';
import { content } from './content.js';
import { spieler } from './hoeren.js';
import { transcript } from './media.js';
import { question, numberInput, numberOk, numberSolution, shuffle } from './tasks.js';

// Eine Frage. setze(Wert) meldet die Antwort, undefined heißt offen. Ergebnis: { el, loese() } und loese() gibt zurück, ob sie stimmt
const ARTEN = {
  mc(task, el, wert, setze) {
    const box = h('div', 'opts'), folge = task.fixed ? task.options.map((_, i) => i) : shuffle(task.options.map((_, i) => i));
    const bs = folge.map(i => { const b = h('button', 'opt', task.options[i]); b.onclick = () => { wert = i; zeige(); setze(i); }; box.append(b); return b; });
    const zeige = () => bs.forEach((b, k) => { b.classList.toggle('sel', folge[k] === wert); b.setAttribute('aria-pressed', String(folge[k] === wert)); });
    zeige(); el.append(box);
    return () => { box.classList.add('locked'); bs.forEach((b, k) => { const i = folge[k]; b.classList.remove('sel'); b.classList.add(i === task.answer ? 'right' : i === wert ? 'wrong' : 'dim'); }); return { ok: wert === task.answer, loesung: task.options[task.answer] }; };
  },
  number(task, el, wert, setze) {
    const inp = numberInput(el, 'Zahl', 'decimal', {}, { unit: task.unit, fokus: false });
    inp.setAttribute('aria-label', task.q);
    if (typeof wert === 'string') inp.value = wert;
    inp.addEventListener('input', () => setze(/\d/.test(inp.value) ? inp.value.slice(0, 20) : undefined));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
    return () => { const ok = numberOk(inp.value, task); inp.classList.add(ok ? 'right' : 'wrong'); inp.disabled = true; return { ok, loesung: numberSolution(task) }; };
  },
  // Richtig oder falsch mit Begründung: Beides muss stimmen
  tf(task, el, wert, setze) {
    let [wahl, grund] = Array.isArray(wert) ? wert : [null, null];
    const zwei = h('div', 'opts two'), warum = h('p', 'hint hb-warum', 'Warum?'), box = h('div', 'opts'), folge = shuffle(task.reasons.map((_, i) => i));
    const a = [true, false].map(x => { const b = h('button', 'opt hb-mitte', x ? 'Richtig' : 'Falsch'); b.onclick = () => { wahl = x; zeige(); melde(); }; zwei.append(b); return b; });
    const g = folge.map(i => { const b = h('button', 'opt', task.reasons[i]); b.onclick = () => { grund = i; zeige(); melde(); }; box.append(b); return b; });
    const melde = () => setze(wahl === null || grund === null ? undefined : [wahl, grund]);
    const zeige = () => {
      warum.hidden = box.hidden = wahl === null;
      a.forEach((b, k) => { b.classList.toggle('sel', wahl === !k); b.setAttribute('aria-pressed', String(wahl === !k)); });
      g.forEach((b, k) => { b.classList.toggle('sel', folge[k] === grund); b.setAttribute('aria-pressed', String(folge[k] === grund)); });
    };
    zeige(); el.append(zwei, warum, box);
    return () => {
      zwei.classList.add('locked'); box.classList.add('locked');
      a.forEach((b, k) => { const gut = task.answer === !k; b.classList.remove('sel'); if (gut) b.classList.add('right'); else if (wahl === !k) b.classList.add('wrong'); });
      g.forEach((b, k) => { const i = folge[k]; b.classList.remove('sel'); b.classList.add(i === task.reason ? 'right' : i === grund ? 'wrong' : 'dim'); });
      return { ok: wahl === task.answer && grund === task.reason, loesung: `${task.answer ? 'Richtig' : 'Falsch'}, weil: ${task.reasons[task.reason]}` };
    };
  },
};

// stand: { id, n, a } wird laufend ergänzt, merke() speichert ihn. knopf: großer Knopf unten, neben: kleiner Knopf darüber.
// fertig([{ task, ok }]) bucht die Antworten und gibt je Aufgabe zurück, was unter die Lösung kommt. Ergebnis: Element mit cleanup()
export function hoerblock({ tasks, stand, merke, knopf, neben, fertig, weiter }) {
  const id = tasks[0].listen, audio = content.audios[id], box = h('div', 'hoerblock'), schritt = h('p', 'hb-schritt');
  schritt.setAttribute('role', 'status');
  let geprueft = false, zweites = false;
  const karte = h('div', 'audio-card hb-karte'), ton = spieler(id, {
    beiAnfang: () => { if (stand.n >= 1) zweites = true; zeige(); },
    beiEnde: () => { if (geprueft) return; stand.n++; merke(); zeige(); },
    beiWechsel: () => zeige(),
  });
  karte.append(ton);
  const fragen = tasks.map((task, k) => {
    const el = h('section', 'hb-frage'); el.append(h('p', 'eyebrow', `Frage ${k + 1}`));
    question(el, task);
    const loese = ARTEN[task.type](task, el, stand.a[task.id], w => { if (geprueft) return; if (w === undefined) delete stand.a[task.id]; else stand.a[task.id] = w; merke(); zeige(); });
    return { task, el, loese };
  });
  const offen = () => tasks.filter(t => stand.a[t.id] === undefined).length;
  function zeige() {
    if (geprueft) return;
    const o = offen(), noch = o === 1 ? 'Noch eine Frage offen' : `Noch ${o} Fragen offen`;
    const spielt = ton && ton.laeuft, nochmal = stand.n > 1 || zweites;
    schritt.textContent = nochmal ? 'Schritt 4 von 4: Hör noch einmal und prüf deine Antworten.'
      : stand.n ? (o ? 'Schritt 3 von 4: Beantworte jetzt die Fragen.' : 'Schritt 4 von 4: Hör noch einmal und prüf deine Antworten.')
        : spielt ? 'Schritt 2 von 4: Hör gut zu.' : 'Schritt 1 von 4: Lies zuerst kurz die Fragen.';
    neben(null);
    const erst = !spielt && !stand.n, dann = !spielt && !o && stand.n === 1 && !zweites;
    if (erst || dann) {
      knopf(erst ? 'Jetzt hören' : 'Noch einmal hören', () => ton.spiele());
      if (!o) neben('Gleich prüfen', pruefen);
    } else knopf(o ? noch : 'Prüfen', o ? null : pruefen);
  }
  function pruefen() {
    if (geprueft || offen()) return;
    geprueft = true; neben(null); ton.halt();
    const aus = fragen.map(f => ({ ...f, ...f.loese() })), mehr = fertig(aus.map(f => ({ task: f.task, ok: f.ok }))), gut = aus.filter(f => f.ok).length;
    aus.forEach((f, k) => {
      const fb = h('div', 'feedback ' + (f.ok ? 'right' : 'wrong'));
      fb.append(h('h3', null, f.ok ? 'Richtig' : 'Nicht ganz'));
      if (!f.ok) fb.append(h('p', 'sol', f.loesung));
      if (f.task.explain) fb.append(h('p', null, f.task.explain));
      f.el.append(fb, ...mehr[k]);
    });
    schritt.textContent = `${gut} von ${tasks.length} richtig. Unten stehen die Lösungen und der Text.`;
    schritt.classList.add('hb-ergebnis');
    box.append(transcript(audio));
    box.parentElement.parentElement.scrollTop = 0;
    weiter();
  }
  box.append(h('p', 'eyebrow', audio.context || 'Listening'), h('h2', null, audio.title), schritt, karte, ...fragen.map(f => f.el));
  box.cleanup = ton.cleanup;
  zeige();
  return box;
}
