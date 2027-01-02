// Vokabel-Karten verstehen: drei Verbformen, Klammern und Alternativen, Wortart, und ob eine getippte Antwort stimmt.
// Nur reiner Text, ohne Seite und ohne Speicher. Geprüft in tools/eigener-stoff.test.mjs.

// ---------- Unregelmäßige englische Verben: Grundform Vergangenheit Partizip, mehrere Formen mit / ----------
const VERBEN = Object.fromEntries((`be was/were been|bear bore born/borne|beat beat beaten|become became become|begin began begun|bend bent bent|bet bet bet|bind bound bound|bite bit bitten|`
  + `bleed bled bled|blow blew blown|break broke broken|breed bred bred|bring brought brought|broadcast broadcast broadcast|build built built|burn burnt/burned burnt/burned|burst burst burst|`
  + `buy bought bought|catch caught caught|choose chose chosen|come came come|cost cost cost|creep crept crept|cut cut cut|deal dealt dealt|dig dug dug|dive dived/dove dived|do did done|`
  + `draw drew drawn|dream dreamt/dreamed dreamt/dreamed|drink drank drunk|drive drove driven|eat ate eaten|fall fell fallen|feed fed fed|feel felt felt|fight fought fought|find found found|`
  + `fit fit/fitted fit/fitted|flee fled fled|fly flew flown|forbid forbade forbidden|forget forgot forgotten|forgive forgave forgiven|freeze froze frozen|get got got/gotten|give gave given|go went gone/been|`
  + `grind ground ground|grow grew grown|hang hung/hanged hung/hanged|have had had|hear heard heard|hide hid hidden|hit hit hit|hold held held|hurt hurt hurt|keep kept kept|kneel knelt/kneeled knelt/kneeled|`
  + `know knew known|lay laid laid|lead led led|lean leant/leaned leant/leaned|leap leapt/leaped leapt/leaped|learn learnt/learned learnt/learned|leave left left|lend lent lent|let let let|lie lay/lied lain/lied|`
  + `light lit/lighted lit/lighted|lose lost lost|make made made|mean meant meant|meet met met|mistake mistook mistaken|mow mowed mown/mowed|pay paid paid|prove proved proven/proved|put put put|quit quit quit|`
  + `read read read|ride rode ridden|ring rang rung|rise rose risen|run ran run|say said said|see saw seen|seek sought sought|sell sold sold|send sent sent|set set set|sew sewed sewn/sewed|shake shook shaken|`
  + `shine shone/shined shone/shined|shoot shot shot|show showed shown/showed|shrink shrank/shrunk shrunk|shut shut shut|sing sang sung|sink sank/sunk sunk|sit sat sat|sleep slept slept|slide slid slid|`
  + `smell smelt/smelled smelt/smelled|sow sowed sown/sowed|speak spoke spoken|speed sped/speeded sped/speeded|spell spelt/spelled spelt/spelled|spend spent spent|spill spilt/spilled spilt/spilled|`
  + `spin spun spun|spit spat/spit spat/spit|split split split|spoil spoilt/spoiled spoilt/spoiled|spread spread spread|spring sprang/sprung sprung|stand stood stood|steal stole stolen|stick stuck stuck|`
  + `sting stung stung|stink stank/stunk stunk|strike struck struck/stricken|swear swore sworn|sweep swept swept|swell swelled swollen/swelled|swim swam swum|swing swung swung|take took taken|teach taught taught|`
  + `tear tore torn|tell told told|think thought thought|throw threw thrown|tread trod trodden/trod|understand understood understood|upset upset upset|wake woke/waked woken/waked|wear wore worn|`
  + `weave wove/weaved woven/weaved|weep wept wept|win won won|wind wound wound|write wrote written`).split('|').map(z => { const [a, b, c] = z.split(' '); return [a, [b.split('/'), c.split('/')]]; }));
const PARTIZIPIEN = new Set(Object.values(VERBEN).flatMap(v => v[1]));
const VORSILBE = /^(?:under|over|re|mis|out|un|with|for|up|fore)(?=.{2})/;
const verbDaten = v => (Object.hasOwn(VERBEN, v) ? VERBEN[v] : null);
const stamm = v => { const m = VORSILBE.exec(v), r = m && v.slice(m[0].length); return r && verbDaten(r) ? [m[0], verbDaten(r)] : ['', verbDaten(v)]; };

const glatt = s => String(s).replace(/[’‘`´ʼ]/g, "'").replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const klein = s => glatt(s).toLowerCase();
const KURZ = /(?:^|\s)(?:sth|sb|s\.\s?o|smth|smb|sbdy|etw|jmdn|jmdm|jmds|jmd|jdn|jdm|jds|jd)\.?(?=\s|$|['’])/gi; // Platzhalter: etwas, jemand
const ohneKlammer = s => glatt(s.replace(/\([^()]*\)|\[[^\]]*\]/g, ' '));

// ---------- Drei Verbformen ----------
const mehrere = s => s.split(/\s*\/\s*|\s+(?:or|oder)\s+/).map(x => x.trim()).filter(Boolean);
const HILFSVERB = /^(?:(?:has|have|had|hat|habe|haben|ist|bin|sein|he|she|it|er|sie|es|i|ich)(?:\/(?:has|have|had|hat|ist))?\s+)+(?=\S)/i;
const ohneTo = s => klein(s).replace(/^\(?to\)?\s+/, '');
function englisch(a, b, c) {
  const [v, ...rest] = a.split(' '), [vor, daten] = stamm(v), zusatz = rest.join(' ');
  // „get up, got up, got up“ und auch „get up, got, got“
  const passt = (l, erlaubt) => l.every(x => { const [w, ...r] = x.split(' '); return erlaubt(w) && (!r.length || r.join(' ') === zusatz); });
  if (daten && passt(b, w => w.startsWith(vor) && daten[0].includes(w.slice(vor.length))) && passt(c, w => w.startsWith(vor) && daten[1].includes(w.slice(vor.length)))) return true;
  const ed = new Set([v + 'ed', ...(/e$/.test(v) ? [v + 'd'] : []), ...(/[^aeiou]y$/.test(v) ? [v.slice(0, -1) + 'ied'] : []), v + v.slice(-1) + 'ed']);
  return v.length > 1 && passt(b, w => ed.has(w)) && passt(c, w => ed.has(w));
}
function deutsch(a, b, c) {
  const v = a.replace(/^sich /, '');
  if (b.length !== 1 || c.length !== 1 || !/^\S*(?:en|ern|eln|n)$/.test(v) || v.length < 3) return false;
  const [past, ab] = b[0].replace(/ sich\b/, '').split(' '), part = c[0].replace(/^sich /, '');
  if (/en$/.test(past) || !/(?:en|t|an)$/.test(part) || / /.test(part)) return false;
  if (v === 'sein') return past === 'war' && part === 'gewesen';
  const kern = ab && v.startsWith(ab) ? v.slice(ab.length) : v, p = ab && part.startsWith(ab) ? part.slice(ab.length) : part;
  const gleich = kern[0] === past[0] || (/^[aeiouäöü]/.test(kern) && /^[aeiouäöü]/.test(past));
  return gleich && (/^ge/.test(p) || /^(?:be|ver|er|ent|emp|zer|miss|über|unter|wider|hinter|voll)/.test(kern)) && (/^ge/.test(p) || p.slice(0, 2) === kern.slice(0, 2));
}
function drei(teile) {
  if (teile.length !== 3) return null;
  const f = teile.map(x => mehrere(klein(ohneKlammer(x)).replace(KURZ, ' ').replace(/[.!]+$/, '').replace(/\s+/g, ' ').trim()));
  if (f.some(l => !l.length) || /[,;]/.test(teile[0])) return null;
  f[0] = f[0].map(ohneTo); f[1] = f[1].map(x => x.replace(HILFSVERB, '')); f[2] = f[2].map(x => x.replace(HILFSVERB, ''));
  return f[0].length === 1 && (englisch(f[0][0], f[1], f[2]) || deutsch(f[0][0], f[1], f[2])) ? f : null;
}
const teile = s => s.split(/\s*[,;|→>]\s*|\s+[–—-]\s+|\s*[–—]\s*/).map(x => x.trim()).filter(Boolean);
const TRENNER = [teile, s => s.split(/\s*\/\s*/), s => s.split(/\s*-\s*/), s => s.split(' ')];
// „buy, bought, bought“, „buy – bought – bought“ oder „to buy (bought, bought)“ → [['buy'], ['bought'], ['bought']], sonst null.
// Drei Wörter sind nur dann Formen, wenn sie zusammengehören: „big, large, huge“ bleiben drei Bedeutungen.
const gemerkt = new Map();
export function formen(text) {
  const s = glatt(text);
  if (!gemerkt.has(s)) { if (gemerkt.size > 4000) gemerkt.clear(); gemerkt.set(s, sucheFormen(s)); }
  return gemerkt.get(s);
}
function sucheFormen(s) {
  const frei = ohneKlammer(s);
  for (const [, innen] of s.matchAll(/\(([^()]*)\)/g)) for (const t of TRENNER) {
    const l = t(innen.replace(/^\s*(?:irr|unr|unreg|irreg)\w*[.:]?\s*/i, '')), f = drei([frei, ...l]) || drei(l);
    if (f) return f;
  }
  for (const t of TRENNER) { const f = drei(t(frei)); if (f) return f; }
  return null;
}
export const formenText = f => f.map(l => l.join('/')).join(' – ');
// Eine der drei Formen: „was/were“ gilt ganz oder einzeln
export function formOk(getippt, form) {
  const l = mehrere(ohneTo(getippt).replace(/[.!,;]+$/, '').replace(/,\s*/g, '/')).map(x => x.replace(HILFSVERB, ''));
  return l.length > 0 && l.every(x => form.includes(x) || form.includes(x.replace(KURZ, '').trim()));
}
// Alle drei auf einmal in ein Feld getippt
export function dreiTeile(getippt) {
  const s = ohneTo(getippt).replace(/[()]/g, ','), l = teile(s);
  return l.length === 3 ? l : s.split(' ').length === 3 && l.length === 1 ? s.split(' ') : null;
}

// ---------- Sprachen der beiden Seiten ----------
const NAMEN = [[/^engl/i, 'en'], [/^deut/i, 'de'], [/^franz/i, 'fr'], [/^span/i, 'es'], [/^ital/i, 'it'], [/^(?:niederl|holl)/i, 'nl'], [/^lat/i, 'la']];
const nameZu = n => (NAMEN.find(([re]) => re.test(n || '')) || [])[1] || '';
const DEUTSCH = /[äöüß]|^(?:der|die|das|ein|eine|sich|etw|jdn|jdm)\b.|^[A-Z][a-z]+$|^[a-z]+(?:en|eln|ern)$/, ENGLISCH = /^(?:to|the|an?) \S|\b(?:sth|sb|the|is|are|you|he|she|it|don't|i'm)\b/i;
// [links, rechts] als Kürzel, '' = unbekannt. Stehen die Seiten offensichtlich andersherum, als die Angaben sagen, gelten die Karten.
export function sprachen(t) {
  const punkte = f => t.cards.reduce((n, c) => { const s = glatt(c[f]); return n + (ENGLISCH.test(s) || formen(s) ? -1 : DEUTSCH.test(s) ? 1 : 0); }, 0);
  const da = [nameZu(t.langA), nameZu(t.langB)], a = punkte('a'), b = punkte('b'), klar = Math.max(2, t.cards.length * 0.4);
  if (da[0] !== 'de' && a - b >= klar) return ['de', da[0] || (b < 0 ? 'en' : '')];
  if (da[1] !== 'de' && b - a >= klar) return [da[1] || (a < 0 ? 'en' : ''), 'de'];
  return da;
}

// ---------- Wortart: Verb, Nomen, ganzer Satz oder etwas anderes ----------
const KEIN_VERB = new Set('gestern morgen zwischen oben unten neben gegen wegen sieben zehn selten trocken offen eben außen innen hinten vorn vorne golden zufrieden erwachsen betrunken verschieden willkommen draußen drinnen drüben zusammen inzwischen ihnen ihren meinen deinen seinen einen den denn wenn dann wann kein mein dein ein von in an schon bescheiden bestanden gern modern extern intern fern nun hin'.split(' '));
const SATZANFANG = /^(?:i|you|he|she|it|we|they|there|this|that|what|where|who|how|why|when|if|let's|ich|du|er|sie|es|wir|ihr|man|was|wo|wer|wie|warum|wann|wenn|woher|das ist|hier)\b/i;
function satz(s) {
  const t = ohneKlammer(s);
  if (/[.!?…]["“”']?$/.test(t) && !/(?:^|\s)(?:sth|sb|etw|jdn|jdm|jds|jmd|etc|usw)\.$/i.test(t)) return true;
  return SATZANFANG.test(t) && teile(t).some(x => x.split(' ').length >= 3);
}
const ARTIKEL_DE = /^(?:der|die|das|den|dem|ein|eine|einen)\s+(?=\S)/i;
export function wortart(c, spr) {
  const seiten = [[glatt(c.a), spr[0]], [glatt(c.b), spr[1]]];
  if (seiten.some(([s]) => satz(s))) return 'satz';
  if (seiten.some(([s, l]) => formen(s) || (l !== 'de' && /^to\s+(?!(?:the|my|your|his|her|our|their|me|him|us|them|you)\b)/i.test(s) && !seiten.some(([x, y]) => y === 'de' && PRAEP.test(x))))) return 'verb';
  const d = seiten.find(x => x[1] === 'de'), e = seiten.find(x => x !== d)[0];
  if (!d) return seiten.some(([s]) => /^(?:the|an?)\s/i.test(s)) ? 'nomen' : ''; // ohne deutsche Seite nicht zu erkennen
  const alle = ohneKlammer(d[0]).replace(/^(?:der|die|das)(?:\/(?:der|die|das))+ /, 'die ').split(/\s*[,;/]\s*/).map(x => glatt(x.replace(KURZ, ' '))).filter(Boolean), erste = alle[0] || '';
  const partizipDa = partizip(e.split(/[ ,;/]/)[0].toLowerCase()) && !verbDaten(e.toLowerCase()); // „geschlossen = closed“ ist kein Verb
  if (/^\p{Lu}\S*$/u.test(erste) || (ARTIKEL_DE.test(erste) && /\s\p{Lu}\S*$/u.test(erste))) return 'nomen';
  if (!partizipDa && alle.some(istVerb)) return 'verb';
  return /^\p{Lu}/u.test(erste) && erste.split(' ').length <= 2 ? 'nomen' : erste.split(' ').length > 2 ? 'ausdruck' : 'wort';
}
// Deutsche Verben erkennt man an der Endung des letzten Worts: „gehen“, „Rad fahren“, „sich ärgern“
const GE_VERB = /^ge(?:h|b|nieß|winn|hör|fall|steh|scheh|ling|horch|bär|währ|wöhn|nüg|lang|rat|denk|stalt|brauch|fährd|nehmig|nes)/;
function istVerb(s) {
  const l = s.split(' '); while (l.length > 1 && FUNKTION.has(l[l.length - 1])) l.pop(); // „sprechen über“
  const w = l.pop();
  return l[0] !== 'am' && /^\p{Ll}\S*(?:en|ern|eln|un|ein)$/u.test(w) && !KEIN_VERB.has(w) && !(/^ge\S+en$/.test(w) && !GE_VERB.test(w));
}

// ---------- Bedeutungen einer Seite ----------
const FUNKTION = new Set('he she it they we you i him her his hers their its my your our us them a an the in on at to of for from with by about into off up down out as and or der die das den dem des ein eine einen einem einer mein dein sein ihr ihre ihm ihn er sie es wir im am um auf an zu zum zur von vom mit bei nach für über unter vor'.split(' '));
// Klammern: „Lehrer(in)“, „(sich) freuen“ und „colo(u)r“ gelten mit und ohne, Lautschrift in [ ] fällt weg
function klammern(s) {
  let l = [s.replace(/\[[^\]]*\]/g, ' ')];
  for (let n = 0; n < 4 && l.some(x => /\([^()]*\)/.test(x)); n++) l = l.flatMap(x => { const m = /\(([^()]*)\)/.exec(x); return !m ? [x] : [x.replace(m[0], ''), ...(/[,;/]/.test(m[1]) ? [] : [x.replace(m[0], m[1])])]; });
  return l.map(x => glatt(x.replace(/[()]/g, ' ')));
}
// Schrägstrich: „street / road“ sind zwei Antworten, „his/her book“ sind „his book“ und „her book“, „Lehrer/in“ ist auch „Lehrerin“
function schraeg(s, ganz) {
  const m = /(\S+?)\/(\S+)/.exec(s);
  if (!m || /\s\/|\/\s|[.!?]\//.test(s)) return s.split(/\s*\/\s*/);
  if (/^-?(?:in|innen)$/.test(m[2])) return [s.replace(m[0], m[1]), s.replace(m[0], m[1] + m[2].replace('-', ''))];
  const w = m[0].split('/');
  return s.includes(' ') && (ganz || w.every(x => FUNKTION.has(x.toLowerCase()))) ? w.flatMap(x => schraeg(s.replace(m[0], x), ganz)) : s.split('/');
}
// Alle Antworten, die auf der Karte stehen. Erste Stelle: die ganze Seite, so zeigt die App die Lösung.
export function antworten(s) {
  const out = new Set([s]), f = formen(s);
  if (f) { f[0].forEach(x => out.add(x)); return [...out]; }
  for (const x of klammern(s)) {
    // Ein Satz mit Komma ist eine Antwort. „Hi! / Hello!“ und „Hi!, Hello!“ sind zwei.
    const l = !satz(x) ? x.split(/\s*[,;]\s*/) : /[.!?]\s*[,;]/.test(x) ? x.replace(/([.!?])\s*[,;]\s*/g, '$1\n').split('\n') : [x];
    for (const y of l) for (const z of schraeg(y, satz(x))) if (z.trim()) out.add(z.trim());
  }
  return [...out].filter(Boolean);
}

// ---------- Schreibweisen, die dasselbe bedeuten ----------
// „Masse“ und „Maße“ sind zwei Wörter. Bei allen anderen ist es egal, ob ß oder ss.
const MIT_SS = /\b(?:massen?|bussen?)\b/g;
const scharf = s => s.replace(MIT_SS, w => w.replace('ss', '\u0001')).replace(/ß/g, 'ss');
const IS = /\b(it|he|she|that|there|here|what|where|who|how|when|why)'s\b(?:\s+([a-z]+))?/g;
const partizip = w => !!w && (PARTIZIPIEN.has(w) || /[a-z]{2}ed$/.test(w));
// Kurzformen ausschreiben. „'s“ und „'d“ können zweierlei heißen, deshalb eine Liste.
function ausschreiben(s) {
  let t = s.replace(/\bcan't\b|\bcannot\b/g, 'can not').replace(/\bwon't\b/g, 'will not').replace(/\bshan't\b/g, 'shall not').replace(/\b([a-z]+)n't\b/g, '$1 not').replace(/\blet's\b/g, 'let us')
    .replace(/\b(i)'m\b/g, '$1 am').replace(/\b(you|we|they|there|who|what)'re\b/g, '$1 are').replace(/\b([a-z]+)'ve\b/g, '$1 have').replace(/\b([a-z]+)'ll\b/g, '$1 will')
    .replace(/\b(geht|gibt|ist|hat|war|hab|habe|wird|tut|macht)'s\b/g, (m, w) => (w === 'hab' ? 'habe' : w) + ' es');
  // „Don't you …?“ und „Do you not …?“ sind selten in Listen, die Wortstellung bleibt deshalb, wie sie ist
  let out = [t];
  const weiter = (re, fn) => { out = out.flatMap(x => { re.lastIndex = 0; const m = re.exec(x); return m ? fn(m).map(y => x.slice(0, m.index) + y + x.slice(m.index + m[0].length)) : [x]; }); };
  weiter(new RegExp(IS.source), m => { const r = m[2] ? ' ' + m[2] : ''; return (/^(?:got|been)$/.test(m[2]) ? ['has'] : partizip(m[2]) ? ['is', 'has'] : ['is']).map(v => `${m[1]} ${v}${r}`); });
  weiter(/\b(i|you|he|she|it|we|they|there|who)'d\b(?:\s+([a-z]+))?/, m => { const r = m[2] ? ' ' + m[2] : ''; return (m[2] === 'better' || partizip(m[2]) ? ['had'] : ['would']).map(v => `${m[1]} ${v}${r}`); });
  return out;
}
const LANG = [[/\bs(?:mth|th)\b\.?/g, 'something'], [/\b(?:sbdy|smb|sb|someone)\b\.?|\bs\.\s?o\.?/g, 'somebody'], [/\betw\b\.?/g, 'etwas'], [/\bj(?:m)?dn\b\.?/g, 'jemanden'], [/\bj(?:m)?dm\b\.?/g, 'jemandem'], [/\bjm?ds\b\.?/g, 'jemandes'], [/\bjm?d\b\.?/g, 'jemand']];
const zeichen = s => glatt(s.replace(/[.!?…,;:¿¡"„“”«»()]+/g, ' '));
// Alle gleichwertigen Schreibweisen: klein, ohne Satzzeichen, Kurzformen ausgeschrieben
function lesarten(s) {
  let t = scharf(klein(s));
  const kurz = [t]; // „to buy sth.“: der Platzhalter darf fehlen
  KURZ.lastIndex = 0;
  if (KURZ.test(t)) { const o = glatt(t.replace(KURZ, ' ')); if (zeichen(o) && !/^(?:to|a|the)$/.test(zeichen(o))) kurz.push(o); }
  return { voll: ausschreiben(kurz[0]).map(lang).map(zeichen).filter(Boolean), ohne: kurz.slice(1).flatMap(ausschreiben).map(zeichen).filter(Boolean) };
}
const lang = s => LANG.reduce((x, [re, w]) => x.replace(re, w), s);

// ---------- Vergleichen ----------
const ARTIKEL = {
  en: 'the|an|a', de: 'der|die|das|den|dem|ein|eine|einen|einem|einer', fr: "le |la |les |un |une |des |l'", es: 'el|la|los|las|un|una|unos|unas', it: "il |lo |la |i |gli |le |un |uno |una |l'|un'", nl: 'de|het|een', la: '', '': 'the|an|a|der|die|das|ein|eine',
};
const artikelRe = Object.fromEntries(Object.entries(ARTIKEL).map(([k, v]) => [k, v ? new RegExp(k === 'fr' || k === 'it' ? `^(${v})(?=\\S)` : `^(${v})\\s+(?=\\S)`) : /^(?!)/]));
const PRAEP = /^(?:zu|zum|zur|nach|an|ans|bis|in|ins|gegenüber)\b/i;
// Hier ändert der Artikel die Bedeutung: „a few“ (ein paar) und „few“ (wenige), „ein paar“ und „Paar“
const MENGE = /^(?:few|little|bit|lot|while|paar|wenig)\b/;
// Gleiches Wort, anderer Artikel, andere Bedeutung: „der See“ und „die See“
const DOPPELT = new Set('see band leiter kiefer steuer tor gehalt kunde schild erbe tau verdienst hut heide moment mangel bauer bund flur ekel gefallen junge marsch mast messer pony otter weise golf single laster livre tour mode poste capital orden cura cometa frente'.split(' '));
const GENUS = { der: 'm', die: 'f', das: 'n', ein: 'mn', eine: 'f', le: 'm', la: 'f', un: 'm', une: 'f', el: 'm', una: 'f' };
const unbestimmt = x => (x.art ? /^(?:an?|ein.*)$/.test(x.art) : null); // „a few“ true, „the few“ false, „few“ null
const anderesGenus = (a, b) => !!GENUS[a] && !!GENUS[b] && ![...GENUS[a]].some(x => GENUS[b].includes(x));

export function zerlegen(s, spr) {
  const to = (spr === 'en' || spr === '') && /^to (?=\S)/.exec(s);
  if (to) return { vorn: 'to', art: '', rest: s.slice(3) };
  const m = artikelRe[spr].exec(s);
  return m ? { vorn: 'artikel', art: m[1].trim(), rest: s.slice(m[0].length) } : { vorn: '', art: '', rest: s };
}
export function gleich(getippt, soll, { spr, art, praep }) {
  if (getippt === soll) return true;
  if (art === 'satz') return false; // im Satz gehört der Artikel dazu
  const a = zerlegen(getippt, spr), b = zerlegen(soll, spr);
  if (a.rest !== b.rest || (praep && (a.vorn === 'to') !== (b.vorn === 'to'))) return false; // „to school“ ist nicht „school“
  if (MENGE.test(b.rest) && unbestimmt(a) !== unbestimmt(b)) return false;
  if (a.vorn === 'to' && b.vorn !== 'to' && art && art !== 'verb') return false; // „to book“ ist nicht „das Buch“
  if (a.vorn === 'artikel' && b.vorn !== 'artikel' && art === 'verb') return false; // „a drink“ ist nicht „trinken“
  return !(DOPPELT.has(b.rest) && anderesGenus(a.art, b.art));
}
// Prüft getippte Antworten zu einer Seite einer Karte. spr: Sprache der Antwort, art: Wortart, frage: die andere Seite
export function pruefer(antwort, { spr = '', art = 'wort', frage = '' } = {}) {
  const ctx = { spr, art, praep: art !== 'verb' && PRAEP.test(glatt(frage)) && /^to\s/i.test(glatt(antwort)) };
  const alle = antworten(antwort), ganz = klein(antwort);
  let soll = null; // erst beim Prüfen gerechnet, damit lange Listen die App nicht bremsen
  const holen = () => soll || (soll = (alle.length > 1 ? alle.slice(1) : alle).flatMap(x => { const l = lesarten(x); return [...l.voll, ...l.ohne]; }));
  const ok = x => { const l = lesarten(x).voll; return l.some(i => holen().some(s => gleich(i, s, ctx))); };
  return getippt => {
    const x = glatt(getippt);
    if (!zeichen(x)) return false;
    if (klein(x) === ganz || ok(x)) return true;
    // Mehrere Antworten auf einmal („road, street“): dann muss jede stimmen
    const l = x.split(/\s*[,;/]\s*/).filter(Boolean);
    return art !== 'satz' && l.length > 1 && l.every(ok);
  };
}

// ---------- Falsche Antworten zum Ankreuzen ----------
// Wie eine Antwort aussieht: Verrät die Form die Lösung, ist die Aufgabe geschenkt
const form = s => [/^to\s/i.test(s), /^(?:the|an?|der|die|das|eine?)\s/i.test(s), /[,;/]/.test(s), /\(/.test(s), /[.!?]$/.test(s), /^\p{Lu}/u.test(s)];
// So steht eine Antwort zum Ankreuzen da: von drei Formen nur die erste, mit „to“
export function anzeige(s) { const f = formen(s); return f ? (/^to\s|\(to\)\s/i.test(glatt(s)) ? 'to ' : '') + f[0][0] : s; }
// Drei andere Karten für die Karte k: zuerst dieselbe Art, darin ähnliche Form und Länge. Ohne Zufall, damit eine Aufgabe gleich bleibt.
// Ergebnis: Funktion (k, feld) → Texte. Was selbst richtig wäre, ist nicht dabei.
export function falscheAntworten(cards, arten) {
  const vor = { a: null, b: null }, kerne = new Map();
  const kern = (j, feld) => { const id = j + feld; if (!kerne.has(id)) kerne.set(id, antworten(cards[j][feld]).flatMap(x => lesarten(x).voll).map(x => zerlegen(x, '').rest)); return kerne.get(id); };
  return (k, feld) => {
    const l = vor[feld] || (vor[feld] = cards.map(c => { const s = anzeige(c[feld]); return { s, f: form(s), n: s.split(' ').length }; }));
    const ich = l[k], neben = feld === 'b' ? 'a' : 'b', gut = new Set(kern(k, feld)), frage = new Set(kern(k, neben)), da = new Set([klein(ich.s)]), out = [];
    const punkte = (x, j) => (arten[j] === arten[k] ? 100 : 0) - 6 * x.f.filter((y, i) => y !== ich.f[i]).length - 2 * Math.min(4, Math.abs(x.n - ich.n))
      - Math.min(3, Math.abs(x.s.length - ich.s.length) / 6) + ((j - k + cards.length) * 7 % cards.length) / cards.length;
    const folge = l.map((x, j) => [j, punkte(x, j)]).filter(x => x[0] !== k).sort((a, b) => b[1] - a[1]);
    for (const [j] of folge) {
      if (out.length === 3) break;
      if (da.has(klein(l[j].s)) || kern(j, feld).some(y => gut.has(y)) || kern(j, neben).some(y => frage.has(y))) continue;
      da.add(klein(l[j].s)); out.push(l[j].s);
    }
    return out;
  };
}
