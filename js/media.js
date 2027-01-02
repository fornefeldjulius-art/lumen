// Lesetexte mit Zeilennummern und Hörtexte. Gespielt wird die Aufnahme (hoeren.js), nur ohne Aufnahme spricht das Handy (Web Speech API).
import { store } from './store.js';
import { eigenePruefungen } from './schule.js';
import { hatAufnahme, spieler } from './hoeren.js';
import { bildschirmAn, bildschirmAus } from './wach.js';
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// Text als Karte mit Zeilennummern (alle 5 Zeilen), auf- und zuklappbar.
export function textCard(text, { open = true } = {}) {
  const card = h('div', 'text-card' + (open ? ' open' : ''));
  const head = h('button', 'text-head');
  const title = h('span', null, text.title);
  // Leere Zeilen trennen Strophen: Sie werden als Abstand gezeigt und nicht mitgezählt
  const count = text.lines.filter(l => l !== '').length;
  const verse = /gedicht|lyrik/i.test(text.kind || '');
  const kind = h('span', 'muted small', (text.kind ? text.kind + ' · ' : '') + count + (verse ? ' Verse' : ' Zeilen'));
  const tog = h('span', 'text-tog', open ? 'Zuklappen' : 'Text zeigen');
  const left = h('span', 'stack-s'); left.style.gap = '2px'; left.append(title, kind);
  head.append(left, tog);
  const body = h('div', 'text-body');
  let n = 0;
  text.lines.forEach(line => {
    if (line === '') { body.append(h('div', 'tl-gap')); return; }
    n++;
    const row = h('div', 'tl');
    row.append(h('span', 'tn', n % 5 === 0 ? String(n) : ''), h('span', 'tt', line));
    body.append(row);
  });
  if (text.source) body.append(h('p', 'text-src', text.source));
  head.onclick = () => { card.classList.toggle('open'); tog.textContent = card.classList.contains('open') ? 'Zuklappen' : 'Text zeigen'; };
  card.append(head, body);
  return card;
}

// ---------- Hören ----------
let voicesCache = null;
function voices() {
  if (!('speechSynthesis' in window)) return [];
  const v = speechSynthesis.getVoices();
  if (v.length) voicesCache = v;
  return voicesCache || [];
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { voicesCache = speechSynthesis.getVoices(); };

function pickVoices() {
  const all = voices().filter(v => /^en[-_]/i.test(v.lang));
  const gb = all.filter(v => /GB/i.test(v.lang));
  const ca = all.filter(v => /CA/i.test(v.lang));
  const other = all.filter(v => !gb.includes(v) && !ca.includes(v));
  const order = [...gb, ...ca, ...other];
  // Sprecher A, B, C: möglichst verschiedene Stimmen
  return { A: order[0] || null, B: order.find(v => v !== order[0]) || order[0] || null, C: order[2] || order[0] || null };
}

export function canSpeak() { return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; }

// Spielt alle Zeilen nacheinander. Gibt eine Funktion zum Stoppen zurück.
export function speak(lines, { onLine, onEnd, rate = 0.92 } = {}) {
  if (!canSpeak()) { onEnd && onEnd(false); return () => {}; }
  speechSynthesis.cancel();
  const vs = pickVoices();
  let stopped = false;
  let i = 0;
  const pitch = { A: 1, B: 0.85, C: 1.15 };
  const next = () => {
    if (stopped) return;
    if (i >= lines.length) { onEnd && onEnd(true); return; }
    const line = lines[i];
    const u = new SpeechSynthesisUtterance(line.t);
    const voice = vs[line.v] || vs.A;
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-GB';
    u.rate = rate;
    u.pitch = voice && vs.A && voice !== vs.A ? 1 : (pitch[line.v] || 1);
    u.onend = () => { i++; setTimeout(next, 350); };
    u.onerror = () => { i++; next(); };
    onLine && onLine(i);
    speechSynthesis.speak(u);
  };
  next();
  return () => { stopped = true; speechSynthesis.cancel(); };
}

// Player-Karte für eine einzelne Höraufgabe.
export function audioCard(audio, id) {
  const card = h('div', 'audio-card');
  card.append(h('p', 'eyebrow', audio.context || 'Listening'));
  card.append(h('h3', null, audio.title));
  const row = h('div', 'row');
  const play = h('button', 'btn primary', 'Anhören');
  // Hinweis zur Prüfung nur, wenn er für den Hörtext belegt ist (ZP10-Hörtexte haben kein eigenes Feld, Paket-Hörtexte schon)
  // und in der eigenen Prüfung jeder Text zweimal läuft (Feld „zweimal“ in der Länderdatei)
  const p = store.state.profile, zweimal = eigenePruefungen(p).some(e => e.klasse === p.grade && (e.x.faecher.en || {}).zweimal);
  const info = h('span', 'muted small', audio.hint !== undefined ? audio.hint : (audio.fromPack || !zweimal ? 'Du kannst den Text beliebig oft abspielen.' : 'In der Prüfung hörst du jeden Text zweimal.'));
  if (hatAufnahme(id)) { const ton = spieler(id); card.append(ton, info); card.cleanup = ton.cleanup; return card; }
  row.append(play, info);
  card.append(row);
  let plays = 0, stop = null;
  if (!canSpeak()) { play.disabled = true; info.textContent = 'Dieser Browser kann keine Sprache ausgeben. Den Hörtext siehst du nach der Antwort.'; }
  // Fehlt die englische Stimme, gleich sagen und nicht erst nach dem Abspielen. Manche Browser kennen ihre Stimmen erst nach einem Moment.
  const ohneStimme = () => voices().length > 0 && !pickVoices().A, FEHLT = 'Auf diesem Gerät fehlt eine englische Stimme. iPhone: Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen → Englisch.';
  const nachsehen = () => { if (!plays && canSpeak() && ohneStimme()) info.textContent = FEHLT; };
  nachsehen(); setTimeout(nachsehen, 800);
  play.onclick = () => {
    if (stop) { stop(); stop = null; bildschirmAus('hoeren'); play.textContent = 'Nochmal anhören'; return; }
    plays++;
    play.textContent = 'Stopp';
    info.textContent = `Läuft … (${plays}. Mal)`;
    const noEnglish = ohneStimme();
    bildschirmAn('hoeren'); // geht er aus, bricht die Sprachausgabe ab
    stop = speak(audio.lines, {
      onEnd: () => {
        bildschirmAus('hoeren');
        stop = null; play.textContent = 'Nochmal anhören';
        info.textContent = noEnglish
          ? FEHLT
          : `${plays}× gehört`;
      },
    });
  };
  card.cleanup = () => { if (stop) stop(); bildschirmAus('hoeren'); };
  return card;
}

export function transcript(audio) {
  const d = h('details', 'transcript');
  d.append(h('summary', null, 'Hörtext anzeigen'));
  for (const l of audio.lines) {
    const p = h('p');
    if (audio.lines.some(x => x.v !== audio.lines[0].v)) p.append(h('b', null, (audio.names && audio.names[l.v] || l.v) + ': '));
    p.append(document.createTextNode(l.t));
    d.append(p);
  }
  return d;
}
