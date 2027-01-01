// Gemeldete Fehler: merken, als kurzen Text aufschreiben und über das Teilen-Menü des Handys verschicken.
// Lumen verschickt nichts selbst. Im Text stehen nur Fassung, Nummer der Aufgabe, Thema, Art und der eigene Kommentar, nie Name, Schule,
// Klasse oder Lernstand. Von eigenen Karten und aus der Generalprobe steht nur die Nummer da.
import { content } from './content.js';
import { store, dayNum } from './store.js';
import { h, toast, copyText } from './ui.js';

// Nummer dieser Fassung. werkstatt/paket.mjs trägt sie beim Packen aus sw.js ein, beim Entwickeln bleibt die 0.
export const FASSUNG = 39;
const PROBE = 'Generalprobe'; // steht als Thema bei Meldungen aus der Generalprobe (js/app.js)

export function merkeMeldung({ id, topic = '', q = '', kind, note = '' }) {
  const st = store.state; if (!Array.isArray(st.reports)) st.reports = [];
  const r = { id, topic, q, kind, note, day: dayNum(), v: FASSUNG };
  st.reports.push(r);
  if (st.reports.length > 200) st.reports.splice(0, st.reports.length - 200);
  store.save();
  return r;
}
export const meldeProbe = id => probeMeldung(id) || merkeMeldung({ id, topic: PROBE, kind: 'Lösung angezweifelt' });
const probeMeldung = id => (store.state.reports || []).find(r => r.id === id && r.topic === PROBE && r.kind === 'Lösung angezweifelt');

// Der Name des Themas kommt immer aus dem Stoff von Lumen, nie aus der Meldung selbst. Sonst stünde bei einer inzwischen gelöschten eigenen
// Karte der Name des eigenen Themas im Text.
function woher(r) {
  if (r.topic === PROBE) return PROBE;
  const task = content.tasks[r.id], topic = task && content.byTopic[task.topic];
  return !topic ? '' : topic.own ? 'eigene Karte' : topic.name;
}
// Eine Meldung ist immer eine Zeile: Umbrüche und Steuerzeichen werden zu Leerzeichen, halbe Emojis fallen weg
const zeile = s => String(s || '').replace(/[\s\p{Cc}]+/gu, ' ').replace(/\p{Cs}/gu, '').trim();
export function meldungsText(r) {
  const wo = zeile(woher(r));
  return ['Lumen-Meldung', r.v ? `Fassung ${r.v}` : 'Fassung unbekannt', `Aufgabe ${r.id}${wo ? ` (${wo})` : ''}`, zeile(r.kind), zeile(r.note)].filter(Boolean).join(' · ');
}

// Teilen-Menü öffnen, sonst kopieren. Ergebnis: geteilt, abgebrochen, kopiert oder nichts
export async function teileText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return 'geteilt'; }
    catch (e) { if (e.name === 'AbortError') return 'abgebrochen'; } // Menü wieder zugemacht: kein Fehler
  }
  return await copyText(text) ? 'kopiert' : 'nichts';
}

// Knopf, der Meldungen verschickt. holen: welche · danach: läuft, wenn sie geteilt sind. Nur dann steht „geschickt“ dabei, beim Kopieren
// weiß Lumen nicht, ob der Text wirklich irgendwo ankommt.
export function schickKnopf(label, cls, holen, danach = () => {}) {
  const b = h('button', cls, label);
  b.onclick = async () => {
    const l = holen(), text = l.map(meldungsText).join('\n');
    if (!l.length) return;
    b.disabled = true; // ein zweiter Tipp, während das Menü offen ist, würde den Text kopieren
    const wie = await teileText(text);
    b.disabled = false;
    if (wie === 'geteilt') {
      // Ein anderes Fenster kann den Stand inzwischen ausgetauscht haben
      const da = store.state.reports || [], gleich = (a, r) => a.id === r.id && a.kind === r.kind && a.note === r.note && a.day === r.day;
      for (const r of l) { const x = da.includes(r) ? r : da.find(a => gleich(a, r)); if (x) x.sent = true; }
      store.save(); danach();
    } else if (wie === 'kopiert') toast('Text kopiert. Jetzt in einer Nachricht einfügen.');
    else if (wie === 'nichts' && !(b.nextElementSibling && b.nextElementSibling.matches('.report-text'))) {
      // Kopieren geht auch nicht: Text zum Markieren zeigen
      const ta = h('textarea', 'answer-input report-note report-text'); ta.readOnly = true; ta.rows = 4; ta.value = text; ta.setAttribute('aria-label', 'Text der Meldung');
      b.after(ta); ta.select(); toast('Kopieren geht hier nicht. Markiere den Text und kopiere ihn selbst.');
    }
  };
  return b;
}
