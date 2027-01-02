// Alle Regeln zu Stufe, Schulform, Klasse, Bundesland und Prüfung. Sie stehen nur hier, ohne Oberfläche und ohne Speicher.
// Der Test tools/schule.test.mjs geht jede Kombination durch.
// Welche zentralen Prüfungen es gibt, steht mit Quelle in content/laender/*.json (Aufbau: content/FORMAT.md). content.js reicht
// die Dateien beim Start über setLaender herein. Kein Land hat hier oder anderswo im Code einen Sonderfall.
//
// Quellen zu Schulformen und Klassen (geprüft am 29.12.2026):
// - Schulformen: KMK, „Vereinbarung über die Schularten und Bildungsgänge im Sekundarbereich I“, Anlage 1
// - Klassen, G8 und G9: KMK, „Wochenpflichtstunden der Schülerinnen und Schüler 2025/2026“
// - Berufliche Bildungsgänge: KMK, „Definitionenkatalog zur Schulstatistik 2024“
// - Dazu BayEUG Art. 14 (Wirtschaftsschule), SächsSchulG § 7a, ThürSchulG, bildung-mv.de, Kultusministerium
//   Baden-Württemberg (G9)

export const NRW = 'Nordrhein-Westfalen';
// Ziele. Alle anderen heißen wie ihre Prüfung (z. B. „bw-rsa“). FRUEHER stand bis v31 für jeden Abschluss nach Klasse 9 oder 10.
const ABITUR = 'Abitur', FRUEHER = 'Abschluss Klasse 9/10';

// ---------- Fächer ----------
export const FAECHER = [
  ['de', 'Deutsch'], ['ma', 'Mathe'], ['en', 'Englisch'], ['bio', 'Biologie'], ['ch', 'Chemie'], ['ph', 'Physik'],
  ['gesch', 'Geschichte'], ['pol', 'Politik'], ['erd', 'Erdkunde'], ['wi', 'Wirtschaft'],
];

export const satzAnfang = s => s[0].toUpperCase() + s.slice(1);

// ---------- Stufen ----------
export const STAGES = [['grundschule', 'Klasse 1 bis 4'], ['sek1', 'Klasse 5 bis 10'], ['oberstufe', 'Klasse 11 bis 13'], ['studium', 'Studium'], ['beruf', 'Ausbildung oder Beruf']];
export const stageName = id => (STAGES.find(s => s[0] === id) || [id, id])[1];
// Nur Klasse 5 bis 13 hat Bundesland und Schulform. Klasse 10 gehört immer zu „Klasse 5 bis 10“, auch mit G8.
export const inSchule = p => p.stage === 'sek1' || p.stage === 'oberstufe';
const stufeVon = grade => (grade <= 10 ? 'sek1' : 'oberstufe');

// ---------- Schulformen ----------
const bis10 = (name, von = 5, bis = 10) => ({ name, von, bis, abi: false });
const abi = (name, bis = 13, von = 5) => ({ name, von, bis, abi: true });
const GYMNASIUM = abi('Gymnasium'), ANDERE = abi('Sonstige'), BERUFLICH = { name: 'Berufskolleg', von: 11, bis: 13, abi: false };
// gym: Abitur am Gymnasium nach Klasse 12 ('g8'), nach Klasse 13 ('g9'), je nach Schule ('beide') oder gerade im Umbau ('saar')
const LAENDER = {
  'Baden-Württemberg': { gym: 'beide', schulen: [bis10('Haupt- oder Werkrealschule'), bis10('Realschule'), abi('Gemeinschaftsschule')] },
  Bayern: { gym: 'g9', schulen: [bis10('Mittelschule'), bis10('Realschule'), bis10('Wirtschaftsschule', 5, 11)] },
  Berlin: { gym: 'g8', schulen: [bis10('Grundschule', 5, 6), abi('Integrierte Sekundarschule', 13, 7), abi('Gemeinschaftsschule')] },
  Brandenburg: { gym: 'g8', schulen: [bis10('Grundschule', 5, 6), bis10('Oberschule', 7), abi('Gesamtschule', 13, 7)] },
  Bremen: { gym: 'g8', schulen: [abi('Oberschule')] },
  Hamburg: { gym: 'g8', schulen: [abi('Stadtteilschule')] },
  Hessen: { gym: 'beide', schulen: [bis10('Hauptschule'), bis10('Realschule'), bis10('Mittelstufenschule'), abi('Gesamtschule')] },
  'Mecklenburg-Vorpommern': { gym: 'g8', schulen: [bis10('Regionale Schule'), abi('Gesamtschule', 12)] },
  Niedersachsen: { gym: 'g9', schulen: [bis10('Hauptschule'), bis10('Realschule'), bis10('Oberschule'), abi('Gesamtschule')] },
  [NRW]: { gym: 'beide', schulen: [bis10('Hauptschule'), bis10('Realschule'), bis10('Sekundarschule'), abi('Gesamtschule')] },
  'Rheinland-Pfalz': { gym: 'beide', schulen: [bis10('Realschule plus'), abi('Gesamtschule')] },
  Saarland: { gym: 'saar', schulen: [abi('Gemeinschaftsschule')] },
  Sachsen: { gym: 'g8', schulen: [bis10('Oberschule'), abi('Gemeinschaftsschule', 12)] },
  'Sachsen-Anhalt': { gym: 'g8', schulen: [bis10('Sekundarschule'), abi('Gemeinschaftsschule'), abi('Gesamtschule')] },
  'Schleswig-Holstein': { gym: 'beide', schulen: [abi('Gemeinschaftsschule')] },
  Thüringen: { gym: 'g8', schulen: [bis10('Regelschule'), abi('Gemeinschaftsschule'), abi('Gesamtschule')] },
};
export const LANDS = Object.keys(LAENDER);
export const inLand = land => (land === 'Saarland' ? 'im Saarland' : 'in ' + land);
export const fuerLand = land => (land === 'Saarland' ? 'für das Saarland' : 'für ' + land);

// Schulformen zur Auswahl: alle, in denen es Klassen der Stufe gibt (ohne Stufe wirklich alle), dazu immer „Andere Schule“
export function schulen(land, stage = '') {
  const alle = [...(LAENDER[land] || LAENDER[NRW]).schulen, GYMNASIUM, BERUFLICH, ANDERE];
  return stage ? alle.filter(s => (stage === 'oberstufe' ? s.bis >= 11 : s.von <= 10)) : alle;
}
// Angaben zur Schulform eines Profils. Alte Profile können eine haben, die in ihrem Land nicht zur Auswahl steht.
function schule(p) {
  const da = l => l.schulen.find(s => s.name === p.school);
  return [GYMNASIUM, BERUFLICH].find(s => s.name === p.school) || da(LAENDER[p.land] || LAENDER[NRW]) || Object.values(LAENDER).map(da).find(Boolean) || ANDERE;
}
export function schulName(name, land) {
  if (name === 'Berufskolleg') return !land || land === NRW ? 'Berufskolleg' : 'Berufliche Schule';
  return name === 'Sonstige' ? 'Andere Schule' : name;
}
// Kurz in einer Zeile: „Gymnasium (G9), Klasse 8“, „Berufskolleg, Fachoberschule“, ohne Schulform nur die Klasse
export function schulZeile(p) {
  const name = schulName(p.school, p.land);
  if (p.school === 'Berufskolleg') return [name, trackName(p.track, p.land), p.track === 'bg' ? `Klasse ${p.grade}` : ''].filter(Boolean).join(', ');
  return [p.school === 'Gymnasium' ? `${name} (${p.g8 ? 'G8' : 'G9'})` : name, `Klasse ${p.grade}`].filter(Boolean).join(', ');
}

// ---------- G8 oder G9 ----------
// Jahr, in dem das laufende Schuljahr begonnen hat (August bis Juli)
export const schuljahr = (d = new Date()) => d.getFullYear() - (d.getMonth() < 7 ? 1 : 0);
// G9 wächst jedes Jahr um eine Klasse nach oben. 2026/27: Saarland bis Klasse 10, Baden-Württemberg bis Klasse 7.
const saarG9 = sj => sj - 2016, bwG9 = sj => sj - 2019;
// Nur wo es beides gibt, wird gefragt (oder das Bundesland noch fehlt)
export const fragtG8 = p => p.school === 'Gymnasium' && (!LAENDER[p.land] || LAENDER[p.land].gym === 'beide');
// Steht G8 oder G9 schon fest? null = kommt auf die Schule an
function g8Fest(land, grade, sj) {
  const g = (LAENDER[land] || {}).gym;
  return g === 'g8' ? true : g === 'g9' ? false : g === 'saar' ? grade > saarG9(sj) : null;
}
// Warum danach gefragt wird
export function g8Hinweis({ land, stage }, sj = schuljahr()) {
  if (land === NRW && stage === 'sek1') return 'Mit G9 schreibst du in Klasse 10 die ZP10, mit G8 nicht. Unsicher? Nimm G9.';
  if (land === 'Baden-Württemberg' && bwG9(sj) < 12) return `In Baden-Württemberg haben Klasse 5 bis ${bwG9(sj)} G9, darüber ist es meist G8.`;
  return 'Davon hängt nur ab, ob es an deiner Schule Klasse 13 gibt. Unsicher? Nimm G9.';
}

// ---------- Berufliche Bildungsgänge ----------
const GAENGE = [
  { id: 'berufsschule', name: 'Berufsschule (Ausbildung)', grade: 11 },
  { id: 'berufsfachschule', name: 'Berufsfachschule', grade: 11 },
  { id: 'hhs', name: 'Höhere Handelsschule', grade: 11, nur: [NRW, 'Bremen', 'Hamburg'] },
  { id: 'fos', name: 'Fachoberschule', grade: 12, anders: { 'Baden-Württemberg': 'Berufskolleg' } },
  { id: 'bg', name: 'Berufliches Gymnasium', grade: 11, nicht: ['Bayern'] },
  { id: 'sonstiger', name: 'Anderer Bildungsgang', grade: 11 },
];
export const bildungsgaenge = land => GAENGE.filter(g => !(g.nur && LAENDER[land] && !g.nur.includes(land)) && !(g.nicht && g.nicht.includes(land)));
export function trackName(id, land) { const g = GAENGE.find(x => x.id === id); return g ? (g.anders && g.anders[land]) || g.name : ''; }

// ---------- Klassen ----------
const reihe = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
// Klassen zur Auswahl. alle: über „Klasse 5 bis 10“ und „Klasse 11 bis 13“ hinweg (die Stufe zieht dann mit)
export function klassen(p, { alle = false, sj = schuljahr() } = {}) {
  if (p.stage === 'grundschule') return reihe(1, 4);
  if (p.school === 'Berufskolleg') return p.track === 'bg' ? reihe(11, 13) : []; // sonst zählt der Bildungsgang
  const s = schule(p), saar = (LAENDER[p.land] || {}).gym === 'saar';
  const bis = s !== GYMNASIUM ? s.bis : saar ? (saarG9(sj) >= 13 ? 13 : 12) : (g8Fest(p.land, 13, sj) ?? p.g8) ? 12 : 13;
  return reihe(s.von, bis).filter(g => alle || stufeVon(g) === p.stage);
}
// Ein Satz dazu, warum Klassen fehlen. Leer, wenn es nichts zu erklären gibt.
export function klassenHinweis(p, { alle = false, sj = schuljahr() } = {}) {
  if (!inSchule(p) || p.school === 'Berufskolleg' || !p.school || !LAENDER[p.land]) return '';
  const liste = klassen(p, { alle, sj }), von = liste[0], bis = liste[liste.length - 1], wo = satzAnfang(inLand(p.land)), out = [];
  const name = p.school === 'Gymnasium' ? 'das Gymnasium' : p.school === 'Sonstige' ? '' : 'die ' + p.school;
  if (!name) return '';
  if (p.school === 'Gymnasium' && von === 5 && ['Berlin', 'Brandenburg', 'Mecklenburg-Vorpommern'].includes(p.land)) out.push(`Klasse 5 und 6 gibt es am Gymnasium ${inLand(p.land)} nur an einzelnen Schulen.`);
  if (von === 7) out.push(`${wo} beginnt ${name} mit Klasse 7.`);
  if (bis < (alle || p.stage === 'oberstufe' ? 13 : 10)) out.push(p.school === 'Gymnasium' && p.land === 'Saarland' ? 'Klasse 13 gibt es am Gymnasium im Saarland erst ab dem Schuljahr 2029/30.'
    : fragtG8(p) ? `Mit G8 geht das Gymnasium bis Klasse ${bis}.` : `${wo} geht ${name} bis Klasse ${bis}.`);
  return out.join(' ');
}

// ---------- Neues Schuljahr ----------
// p.sj: das Schuljahr, für das die Klasse im Profil stimmt. Ergebnis: { klasse, stufen } für das laufende Schuljahr oder null, wenn nichts zu
// fragen ist. klasse: so viele Klassen weiter, wie Schuljahre vergangen sind. stufen ist leer, wenn es sie an dieser Schule gibt. Sonst stehen
// dort die Stufen, in denen es weitergeht, nach der letzten Klasse bis zum Abitur nur noch Studium und Ausbildung.
export function naechsteKlasse(p, sj = schuljahr()) {
  if (!p || !p.sj || sj <= p.sj || !(inSchule(p) || p.stage === 'grundschule') || (p.school === 'Berufskolleg' && p.track !== 'bg')) return null;
  const klasse = p.grade + sj - p.sj, da = klassen(p, { alle: true, sj });
  if (da.includes(klasse)) return { klasse, stufen: [] };
  const fertig = klasse > 13 || (p.stage !== 'grundschule' && schule(p).abi);
  return { klasse, stufen: fertig ? ['studium', 'beruf'] : klasse <= 10 ? ['sek1'] : ['oberstufe', 'studium', 'beruf'] };
}
// Reihenfolge der Klassen, Studium und Ausbildung kommen nach der Schule
export const rang = p => (inSchule(p) || p.stage === 'grundschule' ? p.grade : 14);

// ---------- Was gehört zu diesem Profil? ----------
// Klasse, nach der Themen und Module gewählt werden. Beruf und Bildungsgänge bis zum mittleren Abschluss zählen als Klasse 10.
export function stoffKlasse(p) {
  if (!p || p.stage === 'beruf') return 10;
  if (!inSchule(p)) return p.grade;
  if (p.school === 'Berufskolleg') return ['hhs', 'fos', 'bg'].includes(p.track) ? p.grade : 10;
  return schule(p).abi ? p.grade : Math.min(p.grade, 10);
}
// Schulform, wie sie in den Lernpaketen steht. Dort kommen nur die Namen aus NRW vor.
export function stoffSchule(p) {
  if (['Gymnasium', 'Berufskolleg', 'Hauptschule', 'Realschule'].includes(p.school)) return p.school;
  return schule(p).abi ? 'Gesamtschule' : 'Sekundarschule';
}

// ---------- Zentrale Prüfungen ----------
const PRUEF = {}; // Name des Bundeslands -> seine Datei aus content/laender
export function setLaender(liste) { for (const l of liste) if (l && LAENDER[l.name] && l.quellen && Array.isArray(l.pruefungen)) PRUEF[l.name] = l; }
export const landDaten = land => PRUEF[land] || null;
// Ohne Bundesland (oder ohne seine Datei) weiß Lumen nur: Wo die Schule bis zum Abitur führt, ist das Abitur das Ziel
const NUR_ABITUR = [{ id: '', ziel: ABITUR, name: ABITUR, kurz: ABITUR, bis: 'zum Abitur', abschluss: ABITUR, jahre: {}, faecher: {}, fuer: null }];
// Schulform, wie sie in den Länderdateien steht
const schulKey = p => (p.school !== 'Berufskolleg' ? p.school : p.track === 'bg' ? 'Berufliches Gymnasium' : 'Berufliche Schule');
const giltFuer = (f, p) => f.schulen.includes(schulKey(p)) && (f.g8 === undefined || f.g8 === !!p.g8);
const endklasse = p => (p.school === 'Berufskolleg' ? 13 : p.school === 'Gymnasium' ? (p.g8 ? 12 : 13) : schule(p).bis);

// Alle zentralen Prüfungen, die dieses Profil schreiben kann, die übliche zuerst: { x: Eintrag aus der Länderdatei, ziel, klasse, jahr, ueblich, kann }.
// kann: Hier schreibt sie nur, wer sie ausnahmsweise braucht (am Gymnasium ohne Versetzung). Sie zählt erst, wenn sie als Ziel gewählt ist.
// klasse: in welcher Klasse man sie schreibt. jahr: das eigene Prüfungsjahr. Ziele gibt es ab Klasse 9, das Abitur ab Klasse 11.
// Wer in einem alten Profil eine Klasse hat, die es dort nicht gibt (Klasse 13 mit G8), schreibt das Abitur in diesem Schuljahr.
export function pruefungen(p, sj = schuljahr()) {
  if (!p || !inSchule(p)) return [];
  const land = PRUEF[p.land], bisAbi = p.school === 'Berufskolleg' ? p.track === 'bg' : schule(p).abi;
  return (land ? land.pruefungen : bisAbi ? NUR_ABITUR : []).map(x => {
    const f = x.fuer ? x.fuer.find(f => giltFuer(f, p)) : { klassen: 'ende', ueblich: true };
    if (!f || p.grade < (x.abschluss === ABITUR ? 11 : 9)) return null;
    const klasse = (f.klassen === 'ende' ? [Math.max(endklasse(p), p.grade)] : f.klassen).find(k => k >= p.grade);
    return klasse && !(f.kann && klasse > p.grade) ? { x, ziel: x.ziel || x.id, klasse, jahr: sj + 1 + klasse - p.grade, ueblich: f.ueblich === true || (f.ueblich || []).includes(p.grade), kann: !!f.kann } : null;
  }).filter(Boolean).sort((a, b) => b.ueblich - a.ueblich);
}
// Die Prüfung zum gewählten Ziel
export const zielPruefung = (p, sj) => pruefungen(p, sj).find(e => (p.examTypes || []).includes(e.ziel)) || null;
// Die Prüfungen, die wirklich zählen: ohne die Ausnahmen, die niemand gewählt hat
export const eigenePruefungen = p => pruefungen(p).filter(e => !e.kann || (p.examTypes || []).includes(e.ziel));
// Satz mit Quelle, wenn es für dieses Profil keine zentrale Prüfung gibt: { satz, quellen, doch: Prüfung für Ausnahmen oder null }. Ohne
// Bundesland und vor Klasse 9 leer.
export function keinePruefung(p) {
  const land = p && inSchule(p) && p.grade >= 9 ? PRUEF[p.land] : null;
  if (!land || eigenePruefungen(p).length) return null;
  if (schulKey(p) === 'Berufliche Schule') return { satz: 'Für deinen Bildungsgang stehen in Lumen keine zentralen Prüfungen. Welche du schreibst und wann, sagt dir deine Schule.', quellen: [], doch: null };
  const k = (land.keine || []).find(k => giltFuer(k, p) && k.klassen.includes(p.grade));
  return k ? { satz: k.satz, quellen: [].concat(k.quelle).map(q => land.quellen[q]).filter(Boolean), doch: pruefungen(p)[0] || null } : null;
}
// Schreibt dieses Profil in diesem Schuljahr die ZP10? Davon hängen Namen wie „Aufgabentyp 4a“ ab.
export const schreibtZP10 = p => pruefungen(p).some(e => e.x.generalprobe && e.klasse === p.grade);
// Echte Generalproben (content/generalprobe) gibt es nur zur ZP10 mit mittlerem Abschluss. Wer ein anderes Ziel hat, bekommt Übungsproben.
export const mitGeneralprobe = p => { const z = zielPruefung(p); return schreibtZP10(p) && (!z || !!z.x.generalprobe); };

// Abschluss-Ziele, die für dieses Profil möglich sind. Das übliche steht vorn.
export const ziele = p => [...new Set(pruefungen(p).map(e => e.ziel))];
export const standardZiel = p => pruefungen(p).filter(e => e.ueblich).slice(0, 1).map(e => e.ziel);
// Nachfragen lohnt sich nur, wo es wirklich eine Wahl gibt
export const fragtZiel = p => ziele(p).length > 1;
export function zielName(z, p) { const e = pruefungen(p).find(e => e.ziel === z); return e ? `${e.x.lang || e.x.name} ${e.jahr}` : z; }

// ---------- Prüfungstrainer ----------
// Module gibt es in zwei Arten: Zu jeder Prüfung aus content/laender gehört eines (Feld „pruefung“, siehe pruefung.js). Dazu kommt der
// Baukasten aus data/modules („baukasten“: mittel oder abitur), aus dem diese Module ihre Themen haben. Für sich allein passt er nur,
// wo es keine zentrale Prüfung gibt oder die Länderdatei ihn ausdrücklich dazunimmt („zusatz“).
export function modulPasst(m, p) {
  const s = m.suggest || {}, k = stoffKlasse(p);
  if (m.pruefung) return pruefungen(p).some(e => e.x.id === m.pruefung.id);
  // In Ausbildung oder Beruf holen manche den Abschluss nach: hinzufügen geht, vorgeschlagen wird nichts
  if (s.stages ? !s.stages.includes(p.stage) : !inSchule(p) && p.stage !== 'beruf') return false;
  if (s.lands && !s.lands.includes(p.land)) return false;
  if (s.grades && (k < s.grades[0] || k > s.grades[1])) return false;
  if (!m.baukasten || p.stage === 'beruf') return true;
  const da = eigenePruefungen(p).filter(e => e.x.id);
  return !da.length || da.some(e => (e.x.zusatz || []).includes(m.id));
}
// Module, die Lumen von sich aus in den Prüfungstrainer legt: das zur Prüfung, dazu der Baukasten, wo er gebraucht wird
export function modulVorschlag(module, p) {
  const z = zielPruefung(p), baukasten = m => !!m.baukasten && !!z && (z.x.id ? (z.x.zusatz || []).includes(m.id) : m.baukasten === 'abitur');
  return module.filter(m => modulPasst(m, p) && (m.pruefung ? !!z && m.pruefung.id === z.x.id : m.baukasten ? baukasten(m) : true)).map(m => m.id);
}
// Module nach einer Änderung: neue Vorschläge kommen dazu, alte fallen weg. Selbst Hinzugefügtes und Entferntes bleibt so.
export function moduleDanach(module, p, vorher = null) {
  const alt = vorher ? modulVorschlag(module, vorher) : [], neu = modulVorschlag(module, p);
  return [...new Set([...(p.modules || []).filter(m => !alt.includes(m) || neu.includes(m)), ...neu.filter(m => !alt.includes(m))])];
}

// ---------- Angaben ändern ----------
// Reihenfolge der Fragen. Eine Antwort kann nur Fragen ungültig machen, die weiter hinten stehen.
export const FRAGEN = ['stage', 'land', 'school', 'track', 'g8', 'grade'];
// Fragen, deren Antwort fehlt oder nicht (mehr) passt. alle: Klasse und Schulform dürfen auch in der anderen Stufe liegen.
export function offeneAngaben(p, { alle = false, sj = schuljahr() } = {}) {
  if (p.stage === 'grundschule') return klassen(p).includes(p.grade) ? [] : ['grade'];
  if (!inSchule(p)) return [];
  const out = LAENDER[p.land] ? [] : ['land'], beruflich = p.school === 'Berufskolleg';
  if (!schulen(p.land, alle ? '' : p.stage).some(s => s.name === p.school)) out.push('school');
  if (beruflich && !bildungsgaenge(p.land).some(g => g.id === p.track)) out.push('track');
  if (fragtG8(p) && typeof p.g8 !== 'boolean') out.push('g8');
  if ((!beruflich || p.track === 'bg') && !klassen(p, { alle, sj }).includes(p.grade)) out.push('grade');
  return out;
}
// Was nach einer Antwort noch gefragt werden muss: nur, was dahinter steht. Was davor schon offen war, bleibt offen.
// Fragen wie Vorname oder Lernzeit ziehen nie etwas nach sich.
export const folgeFragen = (p, frage, opt) => (FRAGEN.includes(frage) ? offeneAngaben(p, opt).filter(k => FRAGEN.indexOf(k) > FRAGEN.indexOf(frage)) : []);
// Eine Antwort eintragen. Was von ihr abhängt und nie gefragt wurde, wird geleert und damit offen.
export function antworte(p, frage, wert) {
  const g8Gefragt = fragtG8(p), warSchule = inSchule(p);
  p[frage] = wert;
  if (frage === 'stage') {
    if (inSchule(p) && !warSchule) Object.assign(p, { school: '', track: '', grade: 0 });
    if (!inSchule(p) && wert !== 'grundschule') angleichen(p);
  }
  if (frage === 'school' && wert !== 'Berufskolleg') p.track = '';
  if (fragtG8(p) && !g8Gefragt) p.g8 = null;
  return p;
}
// Warum eine Frage dazukommt. vorher: Angaben vor der Änderung
export function warumNeu(frage, p, vorher) {
  if (!inSchule(p) || !inSchule(vorher)) return '';
  const nicht = name => `${satzAnfang(inLand(p.land))} steht „${name}“ nicht zur Auswahl.`;
  if (frage === 'school' && vorher.school) {
    if (!schulen(p.land).some(s => s.name === vorher.school)) return nicht(schulName(vorher.school, vorher.land));
    return p.stage === 'oberstufe' && vorher.stage === 'sek1' ? `Die ${vorher.school} geht bis Klasse ${schule({ ...p, school: vorher.school }).bis}.` : '';
  }
  if (frage === 'track' && vorher.track && p.school === vorher.school) return nicht(trackName(vorher.track, vorher.land));
  return frage === 'grade' && vorher.grade && p.stage === vorher.stage ? `Klasse ${vorher.grade} gibt es dort nicht.` : '';
}

// Macht ein Profil in sich stimmig: Stufe aus der Klasse, G8 oder G9 aus dem Bundesland, nur mögliche Ziele.
// Hat sich gegenüber „vorher“ geändert, welche Ziele möglich oder üblich sind, gilt wieder das übliche. Ein bewusstes „Keins“
// bleibt, solange es um denselben Abschluss geht. Ändert p und gibt es zurück.
export function angleichen(p, vorher = null, sj = schuljahr()) {
  if (inSchule(p)) {
    if (p.school === 'Berufskolleg') {
      const g = GAENGE.find(x => x.id === p.track);
      if (p.track !== 'bg') p.grade = g ? g.grade : 11; else if (p.grade < 11) p.grade = 11;
      p.stage = 'oberstufe';
    } else { p.track = ''; if (p.grade < 5) p.grade = 5; p.stage = stufeVon(p.grade); }
    p.g8 = p.school === 'Gymnasium' ? g8Fest(p.land, p.grade, sj) ?? !!p.g8 : false;
  } else {
    p.track = ''; p.g8 = false;
    if (p.stage === 'grundschule') { p.school = 'Grundschule'; p.grade = Math.min(4, Math.max(1, p.grade)); } else p.school = 'Sonstige';
    if (p.stage === 'studium') p.grade = 13;
    if (p.stage === 'beruf') p.grade = 10;
  }
  // Fehlt die Datei des Bundeslands (kein Netz), bleibt das Ziel, wie es ist
  if (inSchule(p) && LAENDER[p.land] && !PRUEF[p.land]) return p;
  const moeglich = ziele(p), vorhin = ziele(vorher || p), ueblich = standardZiel(p), ueblichVorher = standardZiel(vorher || p);
  const keins = ueblichVorher.length && !((vorher || p).examTypes || []).length && vorhin.some(z => moeglich.includes(z));
  const anders = vorhin.join() !== moeglich.join() || ueblichVorher.join() !== ueblich.join();
  p.examTypes = anders && !keins ? ueblich : moeglich.filter(z => (p.examTypes || []).includes(z)).slice(0, 1);
  return p;
}

// ---------- Profile aus Fassungen bis v30 ----------
// Dort war NRW nur vorbelegt, solange „land“ noch in den späteren Fragen stand. In Klasse 1 bis 4, Studium und Beruf wurde nie
// danach gefragt. nrwBelegt: Es gibt einen Beleg, dass NRW stimmt (eingetragene ZP10 oder ein Fahrplan).
export function ausAlterFassung(p, nrwBelegt, sj = schuljahr()) {
  if (p.v >= 3) return false;
  const offen = (p.later || []).includes('land');
  if (!LAENDER[p.land] || (p.land === NRW && !nrwBelegt && (offen || !inSchule(p)))) p.land = '';
  p.later = (p.later || []).filter(k => k !== 'land');
  if (inSchule(p) && !p.land) p.later.unshift('land');
  // Vorher war Klasse 10 mit G8 „Oberstufe“ mit Ziel Abitur, und „ZP10“ stand in jedem Bundesland
  const alt = [...(p.examTypes || [])];
  angleichen(p, null, sj);
  if (!p.examTypes.length && (alt.length || p.later.includes('exams'))) p.examTypes = standardZiel(p);
  p.v = 3;
  return true;
}
// Bis v31 gab es für alle Abschlüsse nach Klasse 9 und 10 nur ein gemeinsames Ziel. Es wird zu der Prüfung, die üblich ist. Wer es
// gewählt hat, obwohl ein anderes üblich war (in NRW neben der ZP10), hat jetzt kein Ziel und wird noch einmal gefragt.
export function zielNachziehen(p) {
  if (!(p.examTypes || []).includes(FRUEHER) || (inSchule(p) && LAENDER[p.land] && !PRUEF[p.land])) return false;
  const e = pruefungen(p);
  p.examTypes = e.some(x => x.x.generalprobe) ? [] : standardZiel(p);
  if (!p.examTypes.length && fragtZiel(p) && !(p.later || []).includes('exams')) p.later = [...(p.later || []), 'exams'];
  return true;
}
