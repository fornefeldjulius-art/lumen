// Stimmt eine eingetippte Antwort? Gleicht aus, was kein Fehler ist: Anführungszeichen, ein Artikel vorne, „to“ vor Verben, Leerzeichen vor Einheiten.
// Gilt für die Lücken zum Tippen und für „Freie Antwort“. Eigene Karten prüft pruefer() in vokabel.js, dort zählt jeder Buchstabe.
// Geprüft in tools/antworten.test.mjs.
import { content } from './content.js';
import { gleich, wortart, zerlegen } from './vokabel.js';

// ---------- Wo jeder Buchstabe und jeder Artikel zählt: Rechtschreibung, Grammatik, Zeitformen, Artikel, Fremdwörter ----------
// Neues Thema dazu: hier eintragen. Der Test meckert, wenn eines nach Grammatik klingt und fehlt.
export const GENAU = new Set(('de-dassdas de-komma de-gross de-zeiten de-zusammen de-satzglieder de-passiv de-konjunktiv en-grammar '
  + 'md-komma md-dassdas md-gross md-getrennt md-fremdwoerter md-wortarten md-satzglieder md-satzarten md-zeitformen md-passiv md-konjunktiv '
  + 'me-tenses me-if me-passive me-reported me-relative me-gerund '
  + 'gs-buchstaben gs-silben gs-woerter gs-gross gs-wortarten gs-mehrzahl gs-artikel gs-satzzeichen gs-strategien gs-wortfamilien gs-zeitformen').split(' '));
const GENAU_FRAGE = /zeitform|präteritum|konjunktiv|wortart|mehrzahl|einzahl|rechtschreib|schreibt man .* richtig|\btenses?\b|past participle|simple past|der, die oder das|begleiter|welcher artikel/i;
export const genau = task => !!task.cs || GENAU.has(task.topic) || GENAU_FRAGE.test(task.q);

// Ein Buchstabe anders, und es ist ein anderes Wort: Das ist kein Tippfehler (auch wenn es nicht zur Auswahl steht)
const ANDERES_WORT = new Map();
for (const paar of ('bewerbung/bewertung headline/deadline allusion/illusion schützen/schätzen verschwenden/verschwinden ausgeben/aufgeben ausgeben/ausgehen ausgeben/angeben '
  + 'protonendonator/photonendonator protection/projection confident/confidant romantik/romanik aufzählung/auszählung handtuch/handbuch landkarte/wandkarte depression/repression '
  + 'besichtigen/berichtigen besichtigungen/berichtigungen milliarden/billiarden aufgeregt/aufgelegt president/resident nachsitzen/nachsetzen flooding/flooring hyperbole/hyperbola '
  + 'affect/effect').split(' ')) {
  const [a, b] = paar.split('/');
  for (const [x, y] of [[a, b], [b, a]]) ANDERES_WORT.set(x, [...(ANDERES_WORT.get(x) || []), y]);
}

// ---------- Schreibweise glätten ----------
const ZITAT = /["„“”«»‹›]/g, RAND = /^['‚‘’`´]+(?=.*['‘’`´]$)|['‘’`´]+$/g;
const putz = s => String(s).trim().replace(/\s+/g, ' ').replace(/[.!]$/, '').trim();
function glatt(s, cs) {
  let t = putz(putz(String(s).replace(ZITAT, '')).replace(RAND, '')).replace(/[’‘`]/g, "'");
  t = t.replace(/(\d) (?=\p{L}|[%€°])/gu, '$1'); // „25 %“ und „25%“
  return cs ? t : t.toLowerCase();
}

// ---------- Artikel und „to“ ----------
// Ergebnis: null = bleibt, wie es ist, sonst die Angaben für gleich() in vokabel.js
function vorne(task) {
  if (genau(task)) return null;
  const luecke = /^(.*?)_{3,}/s.exec(task.q);
  if (luecke && !/[→:]$/.test(luecke[1].trim())) return null; // Lücke mitten im Satz oder Ausdruck: „endangered ___“
  const thema = content.byTopic[task.topic], en = !!thema && thema.subject === 'en' && !/heißt …|(?:ist|sind) …$|in German/.test(task.q);
  if (!en) return task.accept.some(a => /(?:^|[\s-])\p{Lu}|^\d/u.test(a)) ? { spr: 'de', art: 'nomen' } : null; // „der Merkur“, aber nicht „das nachhaltig“
  // Steht das deutsche Wort in der Frage, sagt es die Wortart: „the homework“, aber nicht „a patient“ für „geduldig“
  const wort = /^(.+?)\s*→/.exec(task.q) || /„(.+?)“/.exec(task.q);
  const art = wort ? wortart({ a: wort[1], b: task.accept[0] }, ['de', 'en']) : 'nomen';
  return art === 'nomen' || art === 'verb' ? { spr: 'en', art } : null;
}

// ---------- Einheit vergessen ----------
const NAMEN = { km: 'km|Kilometern?', m: 'm|Metern?', cm: 'cm|Zentimetern?', V: 'V|Volt', A: 'A|Ampere', '%': '%|Prozent', '€': '€|Euro' };
const ZAHL_EINHEIT = /^(?:etwa |ca\. |rund )?(−?\d[\d.,:/]*) ?(\p{L}+|[%€])$/u;
function einheitKlar(q, zahl, einheit) {
  const n = NAMEN[einheit];
  if (!n) return false;
  if (new RegExp(`(?:wie viele?|angaben? in|in) (?:${n})(?![\\p{L}])`, 'iu').test(q) || q.includes(`${zahl} ${einheit}`)) return true;
  // „Wie lang ist ein Marathon?“: 42,195 kann nur in Kilometern gemeint sein
  return /^k?m$/.test(einheit) && zahl.includes(',') && /\bwie (?:lang|hoch|breit|weit|tief) (?:ist|sind)\b|\b(?:länge|höhe|breite)\b/i.test(q);
}
// „42,195“ statt „42,195 km“: die vollständige Lösung, sonst null
function ohneEinheit(task, getippt) {
  const m = ZAHL_EINHEIT.exec(task.accept[0]);
  if (!m || /[\p{L}%€]/u.test(getippt) || getippt.replace(/\.(?=\d{3}(?!\d))/g, '') !== m[1].replace(/\.(?=\d{3}(?!\d))/g, '')) return null;
  return m;
}

// ---------- Tippfehler ----------
// Genau ein Buchstabe: falsch, fehlt, doppelt oder zwei nebeneinander vertauscht. Ab acht Buchstaben.
function einBuchstabe(x, soll) {
  const s = soll.replace(/ß/g, 'ss');
  if (x.replace(/ß/g, 'ss') === s) return true; // „Milchstrasse“
  const d = x.length - soll.length;
  let i = 0;
  while (i < x.length && x[i] === soll[i]) i++;
  if (d === 0) return x.slice(i + 1) === soll.slice(i + 1) || (x[i] === soll[i + 1] && x[i + 1] === soll[i] && x.slice(i + 2) === soll.slice(i + 2));
  if (d === -1) return x.slice(i) === soll.slice(i + 1);
  return d === 1 && x[i] === x[i - 1] && x.slice(i + 1) === soll.slice(i);
}
const WORT = /^\p{L}[\p{L}-]*$/u;
function fast(getippt, soll) {
  const a = getippt.split(' '), b = soll.split(' '), k = b.findIndex((w, i) => w !== a[i]);
  if (a.length !== b.length || k < 0 || b.some((w, i) => i !== k && w !== a[i])) return false;
  return WORT.test(a[k]) && WORT.test(b[k]) && b[k].replace(/-/g, '').length >= 8 && !(ANDERES_WORT.get(b[k]) || []).includes(a[k]) && einBuchstabe(a[k], b[k]);
}

// Ergebnis: ok = zählt als richtig, fast = nur ein Tippfehler, voll = vollständige Lösung, wenn die Einheit fehlte
// task.andere: die falschen Auswahlmöglichkeiten bei „Freie Antwort“
export function bewerte(task, text) {
  const x = glatt(text, task.cs), soll = task.accept.map(a => glatt(a, task.cs)), ctx = vorne(task);
  const passt = (y, l) => l.includes(y) || (!!ctx && l.some(s => gleich(y, s, ctx)));
  const falsch = { ok: false, fast: false, voll: null };
  if (!x) return falsch;
  const m = ohneEinheit(task, x);
  if (soll.includes(x)) return { ok: true, fast: false, voll: m ? task.accept[0] : null };
  const andere = (task.andere || []).map(a => glatt(a, task.cs));
  if (passt(x, andere)) return falsch;
  if (passt(x, soll)) return { ok: true, fast: false, voll: null };
  if (m && einheitKlar(task.q, m[1], m[2])) return { ok: true, fast: false, voll: task.accept[0] };
  if (genau(task)) return falsch;
  // Artikel vorne abnehmen, wo er egal ist. Passt der Tippfehler auch zu einer anderen Auswahlmöglichkeit, ist er keiner.
  const kern = s => (ctx ? zerlegen(s, ctx.spr) : { vorn: '', rest: s }), ich = kern(x);
  const nah = l => l.some(s => { const k = kern(s); return fast(x, s) || (ich.vorn !== 'to' && k.vorn !== 'to' && fast(ich.rest, k.rest)); });
  return nah(soll) && !nah(andere) ? { ok: true, fast: true, voll: null } : falsch;
}
