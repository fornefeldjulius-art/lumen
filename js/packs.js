// Lernpakete (content/packs/*.json) in das interne Format der App umwandeln.
// Wird von der App (content.js) und vom Prüf-Skript (scripts/check-content.js) benutzt.
// Format: siehe content/FORMAT.md

export const STUFEN = ['grundschule', 'sek1', 'abschluss10', 'abitur', 'studium'];
export const NIVEAUS = ['grundlegend', 'erhoeht', 'beide'];
export const EBENEN = { grundlagen: 1, aufbau: 2, pruefung: 3 };
export const TYPEN = ['mc', 'luecke', 'zuordnen', 'reihenfolge', 'zahl', 'rf_begruendung', 'fehler_antippen', 'lesetext', 'schreiben_selbstcheck'];
export const HILFSMITTEL = ['ohne', 'mit'];

// Fach im Paket → Bereich auf der Karte und Fach-Kürzel im Profil
export const FAECHER = {
  deutsch: ['de', 'de'], mathe: ['ma', 'ma'], englisch: ['en', 'en'],
  biologie: ['nw', 'bio'], chemie: ['nw', 'ch'], physik: ['nw', 'ph'],
  geschichte: ['ges', 'gesch'], politik: ['ges', 'pol'], erdkunde: ['ges', 'erd'], wirtschaft: ['wi', 'wi'],
  // Studium: eigener Bereich auf der Karte, ohne Schulfach-Gewichtung
  'wissenschaftliches-arbeiten': ['stu', null], statistik: ['stu', null], bwl: ['stu', null], vwl: ['stu', null], informatik: ['stu', null],
};
export const SCHULFORMEN = {
  hauptschule: 'Hauptschule', realschule: 'Realschule', gesamtschule: 'Gesamtschule', sekundarschule: 'Sekundarschule',
  gymnasium: 'Gymnasium', berufskolleg: 'Berufskolleg', sonstige: 'Sonstige', alle: 'all',
};

const isStr = x => typeof x === 'string' && x.trim() !== '';

// Gibt { topics, tasks, texts, errors } zurück. Fehlerhafte Aufgaben werden übersprungen und in errors gemeldet.
export function convertPack(pack) {
  const errors = [];
  const out = { topics: [], tasks: [], texts: {}, audios: {}, errors };
  const err = (where, msg) => errors.push(`${pack && pack.id || '?'}${where ? ' / ' + where : ''}: ${msg}`);
  if (!pack || typeof pack !== 'object') { err('', 'kein Objekt'); return out; }
  for (const k of ['id', 'titel', 'stufe', 'fach', 'grundlage']) if (!isStr(pack[k])) err('', `Feld „${k}“ fehlt`);
  if (!STUFEN.includes(pack.stufe)) err('', `unbekannte Stufe „${pack.stufe}“`);
  if (pack.niveau !== undefined && !NIVEAUS.includes(pack.niveau)) err('', `unbekanntes Niveau „${pack.niveau}“`);
  const fach = FAECHER[pack.fach];
  if (!fach) err('', `unbekanntes Fach „${pack.fach}“ (in js/packs.js bei FAECHER eintragen)`);
  const klassen = Array.isArray(pack.klassen) ? pack.klassen.filter(Number.isInteger) : [];
  if (pack.stufe !== 'studium' && !klassen.length) err('', 'Feld „klassen“ fehlt');
  const schools = (pack.schulformen || ['alle']).map(s => SCHULFORMEN[s]);
  if (schools.some(s => !s)) err('', `unbekannte Schulform in ${JSON.stringify(pack.schulformen)}`);
  if (!Array.isArray(pack.knoten) || !pack.knoten.length) { err('', 'keine Knoten'); return out; }

  // Lesetexte des Pakets: { id: { titel, art, zeilen: [] } }
  for (const [id, t] of Object.entries(pack.texte || {})) {
    if (!t || !isStr(t.titel) || !Array.isArray(t.zeilen) || !t.zeilen.every(z => typeof z === 'string')) { err('texte', `Text „${id}“ unvollständig`); continue; }
    out.texts[id] = { title: t.titel, kind: t.art || 'Text', lines: t.zeilen };
  }

  // Hörtexte (Sprachausgabe des Geräts): { id: { titel, kontext, stimmen: { A: 'Name' }, zeilen: [[stimme, text], …] } }
  for (const [id, a] of Object.entries(pack.hoertexte || {})) {
    const ok = a && isStr(a.titel) && Array.isArray(a.zeilen) && a.zeilen.length
      && a.zeilen.every(z => Array.isArray(z) && z.length === 2 && /^[A-C]$/.test(z[0]) && isStr(z[1]));
    if (!ok) { err('hoertexte', `Hörtext „${id}“ unvollständig (zeilen: [["A", "Text"], …], Stimmen A–C)`); continue; }
    out.audios[id] = { title: a.titel, context: a.kontext || '', names: a.stimmen || {}, lines: a.zeilen.map(([v, t]) => ({ v, t })), fromPack: true };
    if (isStr(a.hinweis)) out.audios[id].hint = a.hinweis;
  }

  for (const k of pack.knoten) {
    if (!k || !isStr(k.id) || !isStr(k.titel)) { err('', 'Knoten ohne id oder titel'); continue; }
    if (!(k.ebene in EBENEN)) err(k.id, `unbekannte Ebene „${k.ebene}“`);
    const topic = {
      id: k.id, subject: fach ? fach[0] : 'aw', fach: fach ? fach[1] : null, name: k.titel,
      requires: Array.isArray(k.voraussetzungen) ? k.voraussetzungen.filter(isStr) : [],
      grades: (kk => kk.length ? [Math.min(...kk), Math.max(...kk)] : null)(Array.isArray(k.klassen) && k.klassen.length ? k.klassen.filter(Number.isInteger) : klassen),
      schools: schools.filter(Boolean), level: EBENEN[k.ebene] || 1, skills: Array.isArray(k.skills) ? k.skills : [],
      pack: pack.id, stufe: pack.stufe, niveau: k.niveau || pack.niveau || 'beide',
    };
    if (isStr(k.leitidee)) topic.leitidee = k.leitidee; // für die Gewichtung im Prüfungsmodus
    out.topics.push(topic);
    if (!Array.isArray(k.aufgaben)) { err(k.id, 'keine Aufgaben'); continue; }
    for (const a of k.aufgaben) {
      const where = `${k.id} / ${a && a.id || '?'}`;
      try {
        const t = convertTask(a, out.texts, out.audios);
        t.topic = k.id;
        out.tasks.push(t);
      } catch (e) { err(where, e.message); }
    }
  }
  return out;
}

function need(c, msg) { if (!c) throw new Error(msg); }

export function convertTask(a, texts = {}, audios = {}) {
  need(a && typeof a === 'object', 'keine Aufgabe');
  need(isStr(a.id), 'id fehlt');
  need(TYPEN.includes(a.typ), `unbekannter Typ „${a.typ}“`);
  need([1, 2, 3].includes(a.schwierigkeit), 'schwierigkeit muss 1, 2 oder 3 sein');
  need(a.hilfsmittel === undefined || HILFSMITTEL.includes(a.hilfsmittel), 'hilfsmittel muss „ohne“ oder „mit“ sein');
  need(isStr(a.frage), 'frage fehlt');
  need(a.loesung !== undefined && a.loesung !== null && a.loesung !== '', 'loesung fehlt');
  need(isStr(a.erklaerung), 'erklaerung fehlt');
  const t = { id: a.id, lv: a.schwierigkeit, q: a.frage, explain: a.erklaerung, aid: a.hilfsmittel || 'mit', tags: Array.isArray(a.tags) ? a.tags : [] };
  if (isStr(a.hinweis)) t.hint = a.hinweis;
  if (a.loesungsweg !== undefined) { need(Array.isArray(a.loesungsweg) && a.loesungsweg.length && a.loesungsweg.every(isStr), 'loesungsweg muss eine Liste von Schritten sein'); t.steps = a.loesungsweg; }
  if (a.modus !== undefined) { need(['kopf', 'papier'].includes(a.modus), 'modus muss „kopf“ oder „papier“ sein'); t.modus = a.modus; }
  if (a.code !== undefined) {
    need(isStr(a.code) && a.code.length <= 800, 'code muss Text mit höchstens 800 Zeichen sein');
    need(!['fehler_antippen', 'lesetext', 'schreiben_selbstcheck'].includes(a.typ), 'code passt nicht zu diesem Typ');
    t.code = a.code;
  }
  if (a.hoertext !== undefined) {
    need(isStr(a.hoertext) && audios[a.hoertext], `Hörtext „${a.hoertext}“ fehlt im Paket (Feld hoertexte)`);
    need(a.typ !== 'schreiben_selbstcheck' && a.typ !== 'lesetext', 'hoertext passt nicht zu diesem Typ');
    t.listen = a.hoertext;
  }
  // Lesetext über der Aufgabe: bei jedem Typ möglich, beim Typ lesetext Pflicht
  if (a.text !== undefined || a.typ === 'lesetext') {
    need(isStr(a.text) && Object.hasOwn(texts, a.text), `Text „${a.text}“ fehlt im Paket (Feld texte)`);
    need(a.hoertext === undefined, 'text und hoertext gehen nicht zusammen');
    t.text = a.text;
  }
  const opts = () => {
    need(Array.isArray(a.optionen) && a.optionen.length >= 2 && a.optionen.every(isStr), 'optionen: mindestens zwei Texte');
    need(new Set(a.optionen.map(o => String(o).replace(/\s+/g, ' ').trim())).size === a.optionen.length, 'optionen doppelt (auch Unterschiede nur in Leerzeichen zählen als doppelt)');
    return a.optionen;
  };
  switch (a.typ) {
    case 'mc':
    case 'lesetext': {
      t.type = 'mc'; t.options = opts(); t.answer = t.options.indexOf(a.loesung);
      need(t.answer >= 0, 'loesung steht nicht in optionen');
      break;
    }
    case 'luecke': {
      t.type = 'gap';
      need(t.q.includes('___'), 'frage braucht eine Lücke ___');
      if (a.optionen) {
        t.options = opts(); t.answer = t.options.indexOf(a.loesung); need(t.answer >= 0, 'loesung steht nicht in optionen');
        // einsetzen: was nach der Antwort in die Lücke kommt (z. B. Optionen „Komma“ / „kein Komma“ → „,“ / „“)
        if (a.einsetzen !== undefined) {
          need(Array.isArray(a.einsetzen) && a.einsetzen.length === t.options.length && a.einsetzen.every(x => typeof x === 'string'), 'einsetzen: ein Text pro Option');
          t.fills = a.einsetzen;
        }
      }
      else { need(isStr(a.loesung), 'loesung muss Text sein'); t.accept = [a.loesung, ...(Array.isArray(a.alternativen) ? a.alternativen.filter(isStr) : [])]; }
      break;
    }
    case 'zuordnen': {
      t.type = 'match';
      need(Array.isArray(a.loesung) && a.loesung.length >= 3 && a.loesung.length <= 6, 'loesung: 3 bis 6 Paare [links, rechts]');
      need(a.loesung.every(p => Array.isArray(p) && p.length === 2 && p.every(isStr)), 'loesung: jedes Paar braucht zwei Texte');
      need(new Set(a.loesung.map(p => p[0])).size === a.loesung.length && new Set(a.loesung.map(p => p[1])).size === a.loesung.length, 'Paare doppelt');
      t.pairs = a.loesung;
      break;
    }
    case 'reihenfolge': {
      t.type = 'order';
      need(Array.isArray(a.loesung) && a.loesung.length >= 3 && a.loesung.length <= 7 && a.loesung.every(isStr), 'loesung: 3 bis 7 Texte in richtiger Reihenfolge');
      need(new Set(a.loesung).size === a.loesung.length, 'Einträge doppelt');
      t.items = a.loesung;
      break;
    }
    case 'zahl': {
      t.type = 'number';
      need(typeof a.loesung === 'number' && Number.isFinite(a.loesung), 'loesung muss eine Zahl sein');
      t.answer = a.loesung;
      if (a.toleranz !== undefined) { need(typeof a.toleranz === 'number' && a.toleranz >= 0, 'toleranz muss eine Zahl ≥ 0 sein'); t.tol = a.toleranz; }
      if (isStr(a.einheit)) t.unit = a.einheit;
      break;
    }
    case 'rf_begruendung': {
      t.type = 'tf';
      need(typeof a.loesung === 'boolean', 'loesung muss true oder false sein');
      t.answer = a.loesung; t.reasons = opts(); t.reason = t.reasons.indexOf(a.begruendung);
      need(t.reason >= 0, 'begruendung steht nicht in optionen');
      break;
    }
    case 'fehler_antippen': {
      t.type = 'error';
      const m = t.q.match(/\*([^*]+)\*/g);
      need(m && m.length === 1, 'frage braucht genau ein falsches Wort in *Sternchen*');
      need(!/\s/.test(m[0]), 'das falsche Wort in *Sternchen* darf keine Leerzeichen enthalten');
      need(isStr(a.loesung), 'loesung muss das richtige Wort sein');
      need(m[0].slice(1, -1) !== a.loesung, 'loesung ist gleich dem falschen Wort');
      t.fix = a.loesung;
      break;
    }
    case 'schreiben_selbstcheck': {
      t.type = 'write';
      need(isStr(a.loesung) && a.loesung.length >= 80, 'loesung: Musterlösung mit mindestens 80 Zeichen');
      need(Array.isArray(a.checkliste) && a.checkliste.length >= 3 && a.checkliste.every(isStr), 'checkliste: mindestens drei Punkte');
      t.sample = a.loesung; t.checklist = a.checkliste;
      if (isStr(a.umfang)) t.words = a.umfang;
      break;
    }
  }
  return t;
}
