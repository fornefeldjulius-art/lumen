// „Alle durchgehen“: jedes Wort eines eigenen Themas kommt dran, bis es einmal richtig getippt ist.
// Gelernt wird in Portionen. Falsche kommen nach ein paar anderen Wörtern wieder. Der Stand steht nach jeder Antwort in
// store.state.gang (Thema → Durchgang), deshalb geht es nach einer Pause genau dort weiter.
import { store, dayNum, keyToNum } from './store.js';
import { content } from './content.js';
import { recall, examTopics } from './learn.js';
import { runSession } from './session.js';
import { h, row, openSheet, closeSheet, toast } from './ui.js';

const PORTION = 17;  // so viele Wörter höchstens auf einmal: 40 Wörter werden 14 + 13 + 13
const ABSTAND = 4;   // so viele andere kommen, bis ein falsches Wort wieder dran ist (am Ende einer Portion mindestens drei, wenn es sie gibt)
const TAGE_DAVOR = 7; // so lange vor einer Prüfung bietet der Start den Durchgang an

const gaenge = () => store.state.gang || (store.state.gang = {});
const karteVon = id => id.slice(0, id.lastIndexOf('-'));
const mischen = l => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Aufgabe, bei der man die Karte tippt. ri: ab = links gefragt, rechts getippt, ba = andersherum. Sie zählt nur bei Vokabeln.
const aufgabeZu = (t, c, ri) => c.id + (t.kind === 'vocab' ? '-' + ri : t.kind === 'term' ? '-name' : '-q');

// ---------- Ein Durchgang ----------
// { ri: Richtung, ok: sitzt, offen: diese Portion der Reihe nach, rest: noch nicht begonnen, teil: Portion, zeit, fertig: Tag oder 0 }
export function neuerGang(t, ri = 'ab') {
  // gemischt: beide Richtungen gleich oft
  const seite = mischen(t.cards.map((_, i) => (i % 2 ? 'ba' : 'ab')));
  const g = { ri, ok: [], offen: [], rest: t.cards.map((c, i) => aufgabeZu(t, c, ri === 'mix' ? seite[i] : ri)), teil: 0, zeit: Date.now(), fertig: 0 };
  naechstePortion(g);
  return g;
}
const portionen = n => Math.ceil(n / PORTION);
export function naechstePortion(g) {
  if (g.offen.length || !g.rest.length) return;
  g.offen = mischen(g.rest.splice(0, Math.ceil(g.rest.length / portionen(g.rest.length))));
  g.teil++;
}
export const stand = g => ({ ok: g.ok.length, n: new Set([...g.ok, ...g.offen, ...g.rest]).size, teil: g.teil, teile: g.teil + portionen(g.rest.length) });
export function antwort(g, id, ok) {
  g.offen = g.offen.filter((x, i) => i !== g.offen.indexOf(id));
  g.zeit = Date.now();
  if (!g.ok.includes(id)) { if (ok) g.ok.push(id); else wieder(g, id); }
  if (g.offen.every(x => g.ok.includes(x))) g.offen = []; // nur noch Wörter, die schon sitzen: Portion geschafft
  if (!g.offen.length && !g.rest.length) g.fertig = dayNum();
}
function wieder(g, id) {
  // Sind kaum noch andere da, kommen welche dazwischen, die schon sitzen. Sonst wäre es nur Abschreiben.
  if (g.offen.length < 3) g.offen.push(...g.ok.slice(-PORTION).filter(x => !g.offen.includes(x)).slice(0, 3 - g.offen.length));
  g.offen.splice(Math.min(ABSTAND, g.offen.length), 0, id);
}
// Richtig getippt, aber „Nicht gewusst“ gewählt: Das Wort sitzt doch nicht
export function zurueck(g, id) {
  if (!g.ok.includes(id)) return;
  g.ok = g.ok.filter(x => x !== id); g.fertig = 0;
  wieder(g, id);
}
// Offener Durchgang eines Themas, angepasst an die Karten von heute: Gelöschte fallen weg, neue kommen dazu. Sonst null.
export function offenerGang(t) {
  const g = gaenge()[t.id];
  if (!g || g.fertig) return null;
  const karten = new Map(t.cards.map(c => [c.id, c])), da = new Set();
  const pruefe = l => l.filter(x => karten.has(karteVon(x))).map(x => (content.tasks[x] ? x : aufgabeZu(t, karten.get(karteVon(x)), 'ab')));
  for (const k of ['ok', 'offen', 'rest']) { g[k] = pruefe(g[k]); g[k].forEach(x => da.add(karteVon(x))); }
  g.rest.push(...t.cards.filter(c => !da.has(c.id)).map((c, i) => aufgabeZu(t, c, g.ri === 'mix' ? (i % 2 ? 'ba' : 'ab') : g.ri)));
  // Was von der Portion übrig ist, sitzt schon alles: gleich weiter
  if (g.offen.every(x => g.ok.includes(x))) { g.offen = []; naechstePortion(g); }
  if (!g.offen.length) { delete gaenge()[t.id]; return null; }
  return g;
}
export const vergiss = id => { delete gaenge()[id]; };
export const standText = g => { const s = stand(g); return `${s.ok} von ${s.n} sitzen`; };

// ---------- Sitzt, wackelt oder neu ----------
const GETIPPT = { vocab: ['ab', 'ba', 'gap'], term: ['name'], qa: ['q'] };
const rec = id => { const r = store.state.tasks[id]; return r && r.n ? r : null; };
// Wackelt: zuletzt falsch, wahrscheinlich schon wieder vergessen (wie „verblasst“ auf der Karte) oder bisher nur angekreuzt
const wackelt = r => !r.r || recall(r) < 0.8;
export function zustand(t, c) {
  const getippt = GETIPPT[t.kind].map(x => rec(`${c.id}-${x}`)).filter(Boolean);
  if (getippt.length) return getippt.some(wackelt) ? 'wackelt' : 'sitzt';
  return ['mc', 'def', 'term', 'q'].some(x => rec(`${c.id}-${x}`)) ? 'wackelt' : 'neu';
}
export const wackelige = t => t.cards.filter(c => zustand(t, c) === 'wackelt');
// Durchgang nur mit den wackeligen, in der Richtung, in der sie wackeln. Er wird nicht gemerkt: Was danach sitzt, ist beim nächsten Mal nicht mehr dabei.
export function wackelGang(t) {
  const ids = wackelige(t).flatMap(c => {
    const l = GETIPPT[t.kind].map(x => `${c.id}-${x}`).filter(id => content.tasks[id] && rec(id) && wackelt(rec(id)));
    return l.length ? l : [aufgabeZu(t, c, 'ab')];
  });
  const g = { ri: 'ab', ok: [], offen: [], rest: ids, teil: 0, zeit: Date.now(), fertig: 0 };
  naechstePortion(g);
  return g;
}

// ---------- Ablauf ----------
function spiele(t, g, zu, merken) {
  if (merken) { gaenge()[t.id] = g; store.save(); }
  runSession({
    items: [],
    gang: {
      dran: () => g.offen[0] || null,
      weiter: () => { naechstePortion(g); store.save(); },
      antwort: (id, ok) => { antwort(g, id, ok); store.save(); },
      zurueck: id => { zurueck(g, id); store.save(); },
      fertig: () => !!g.fertig,
      anteil: () => { const s = stand(g); return s.n ? s.ok / s.n : 1; },
      text: () => standText(g),
      portion: () => { const s = stand(g); return s.teile > 1 ? `Portion ${s.teil} von ${s.teile}` : ''; },
      lob: t.kind === 'vocab' ? 'Du hast jedes Wort einmal richtig getippt.' : 'Du hast jede Karte einmal richtig beantwortet.',
    },
    onEnd: ({ aborted }) => {
      if (aborted && merken && !g.fertig) toast('Pausiert. Mit „Alle durchgehen“ geht es genau hier weiter.');
      zu();
    },
  });
}
const mitPfeil = (a, b) => `${a} → ${b}`;
// Startet den Durchgang oder macht dort weiter, wo man aufgehört hat. Bei Vokabeln wählt man vorher die Richtung.
export function durchgehen(t, zu, { neu = false } = {}) {
  const alt = neu ? null : offenerGang(t);
  if (alt) return spiele(t, alt, zu, true);
  const los = ri => spiele(t, neuerGang(t, ri), zu, true);
  if (t.kind !== 'vocab') return los('ab');
  const namen = t.langA && t.langB ? [t.langA, t.langB] : ['Linke Seite', 'rechte Seite'], c = t.cards.find(x => x.a.length + x.b.length < 32) || t.cards[0];
  const el = h('div', 'stack'), liste = h('div', 'card rows');
  for (const [ri, title, sub] of [['ab', mitPfeil(...namen), `Du liest „${c.a}“ und tippst „${c.b}“.`], ['ba', t.langA && t.langB ? mitPfeil(namen[1], namen[0]) : 'Rechte Seite → linke Seite', `Du liest „${c.b}“ und tippst „${c.a}“.`], ['mix', 'Gemischt', 'Mal so, mal so.']]) {
    const b = row({ title, sub, onClick: () => closeSheet(() => los(ri)) }); b.dataset.ri = ri; liste.append(b);
  }
  el.append(h('h2', null, 'In welche Richtung?'), liste);
  openSheet(el);
}
export const uebeWackelige = (t, zu) => { const g = wackelGang(t); if (g.offen.length) spiele(t, g, zu, false); };

// ---------- Vor einer Prüfung auf dem Start ----------
// Nächste Prüfung mit einem eigenen Thema: { e, t, sub } oder null. Ist ein Thema heute schon geschafft, kommt das nächste.
export function vorPruefung(heute = dayNum()) {
  const tage = e => keyToNum(e.date) - heute;
  for (const e of store.state.exams.filter(x => x.date && tage(x) >= 1 && tage(x) <= TAGE_DAVOR).sort((a, b) => a.date.localeCompare(b.date))) {
    for (const x of examTopics(e)) {
      const t = x.own && store.state.own.topics.find(y => y.id === x.id), g = t && gaenge()[t.id];
      if (!t || !t.cards.length || (g && g.fertig === heute)) continue;
      const d = tage(e), offen = offenerGang(t);
      return { e, t, sub: `${e.name} ${d === 1 ? 'morgen' : `in\u00a0${d}\u00a0Tagen`}\u00a0· ${offen ? standText(offen) : t.cards.length === 1 ? 'eine Karte' : `${t.cards.length} ${t.kind === 'vocab' ? 'Wörter' : 'Karten'}`}` };
    }
  }
  return null;
}
