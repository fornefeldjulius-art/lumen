// Lädt die Themen (data/topics.json), alle Aufgaben-Dateien (data/tasks/*.json), die Lernpakete (content/packs/*.json)
// und die Prüfungen der Bundesländer (content/laender/*.json).
import { convertPack } from './packs.js';
import { setLaender } from './schule.js';
import { baueModule } from './pruefung.js';
export const content = {
  subjects: [],
  topics: [],
  byTopic: {},   // topicId -> Topic
  bySubject: {}, // subjectId -> Subject
  tasks: {},     // taskId -> Task (mit .topic)
  taskList: {},  // topicId -> [Task]
  alias: {},     // Thema, das in einem anderen aufgeht -> dieses Thema (Feld „auch“ in data/topics.json), z. B. md-komma -> de-komma
  gleich: {},    // Aufgabe, die es im anderen Thema wortgleich gibt -> diese Aufgabe (Feld „gleich“). Sie steht nicht noch einmal in der Liste.
  klasse: () => 10, // Klasse, für die die Aufgabenlisten gelten (setzt learn.js)
  texts: {},     // Lesetexte: id -> { title, kind, lines }
  audios: {},    // Hörtexte: id -> { title, context, lines: [{ v, t }] }
  writing: [],   // Schreibaufgaben (data/writing.json)
  modules: [],   // Prüfungstrainer-Module (data/modules/*.json), dazu eines je Prüfung aus content/laender (pruefung.js)
  mini: [],      // kleine Schreibaufgaben für die Tagesrunde
  packs: [],     // geladene Lernpakete: { id, titel, stufe, fach, grundlage }
  laenderHinweis: '',
  stoff: {},     // was in welchem Abschluss nicht drankommt (data/stoff.json)
};

export async function loadContent() {
  const meta = await getJSON('data/topics.json');
  content.subjects = meta.subjects;
  content.topics = meta.topics;
  for (const s of meta.subjects) content.bySubject[s.id] = s;
  for (const t of meta.topics) {
    content.byTopic[t.id] = t; content.taskList[t.id] = [];
    if (t.auch) { content.alias[t.auch] = t.id; Object.assign(content.gleich, t.gleich); }
  }
  const files = await Promise.all(meta.topics.map(t =>
    getJSON('data/tasks/' + t.file).catch(err => { console.warn('Lumen: fehlt', t.file, err); return { tasks: [] }; })
  ));
  meta.topics.forEach((t, k) => {
    Object.assign(content.texts, files[k].texts || {});
    Object.assign(content.audios, files[k].audios || {});
    for (const task of files[k].tasks || []) {
      if (!task.id) continue;
      task.topic = t.id;
      task.lv = task.lv || 1;
      content.tasks[task.id] = task;
      content.taskList[t.id].push(task);
    }
  });
  // Lernpakete: fehlerhafte Aufgaben werden übersprungen (das Prüf-Skript meldet sie vorher)
  try {
    const idx = await getJSON('content/packs/index.json');
    const packs = await Promise.all((idx.pakete || []).map(f => getJSON('content/packs/' + f).catch(() => null)));
    for (const p of packs) if (p) addPack(p);
  } catch { /* noch keine Pakete */ }
  nachKlasse();
  // Prüfungen aller Bundesländer. Ohne die Datei eines Landes bleiben Ziel und Termine dort unangetastet.
  let laender = [];
  try {
    const idx = await getJSON('content/laender/index.json');
    content.laenderHinweis = idx.hinweis || '';
    laender = (await Promise.all(Object.keys(idx.laender || {}).map(k => getJSON('content/laender/' + k + '.json').catch(() => null)))).filter(l => l && l.quellen);
    setLaender(laender);
  } catch { /* noch keine Länder */ }
  content.stoff = await getJSON('data/stoff.json').catch(() => ({}));
  // Prüfungsmodule: jede Datei aus data/modules/index.json, fehlerhafte werden übersprungen
  try {
    const idx = await getJSON('data/modules/index.json');
    const mods = await Promise.all((idx.modules || []).map(f => getJSON('data/modules/' + f).catch(() => null)));
    content.modules = mods.filter(m => m && typeof m.id === 'string' && Array.isArray(m.sections));
  } catch { content.modules = []; }
  try { const w = await getJSON('data/writing.json'); content.writing = w.prompts || []; Object.assign(content.texts, w.texts || {}); }
  catch { content.writing = []; }
  baueModule(content, laender);
  return content;
}

// Kennung des Themas, unter der es jetzt läuft (alte Kennungen stehen in Lernständen, Generalproben und Paketen)
export const themaId = id => content.alias[id] || id;

// Ein Lernpaket einhängen: Knoten werden Themen auf der Karte, Aufgaben laufen wie alle anderen
export function addPack(pack) {
  const r = convertPack(pack), ab = {};
  if (r.errors.length) console.warn('Lumen: Paket', pack.id, r.errors);
  for (const t of r.topics) {
    // Dasselbe Thema gibt es schon in data/topics.json: Seine Aufgaben kommen dort dazu, für die Klassen aus dem Paket und höher
    const main = content.byTopic[content.alias[t.id]];
    if (main) {
      ab[t.id] = t.grades[0];
      main.grades = [Math.min(main.grades[0], t.grades[0]), Math.max(main.grades[1], t.grades[1])];
      continue;
    }
    if (content.byTopic[t.id]) continue;
    t.requires = [...new Set(t.requires.map(themaId))];
    content.topics.push(t); content.byTopic[t.id] = t; content.taskList[t.id] = [];
  }
  Object.assign(content.texts, r.texts);
  Object.assign(content.audios, r.audios);
  for (const task of r.tasks) {
    if (content.tasks[task.id]) continue;
    if (ab[task.topic]) { task.aus = task.topic; task.ab = ab[task.topic]; task.topic = themaId(task.topic); }
    if (!content.taskList[task.topic]) continue;
    content.tasks[task.id] = task;
    if (!content.gleich[task.id]) content.taskList[task.topic].push(task);
  }
  content.packs.push({ id: pack.id, titel: pack.titel, stufe: pack.stufe, fach: pack.fach, grundlage: pack.grundlage });
  return r;
}

// Zusammengelegte Themen: Aufgaben aus dem Paket sieht man erst ab ihrer Klasse. Die Liste passt sich von selbst an, wenn sich die Klasse ändert.
function nachKlasse() {
  for (const id of Object.values(content.alias)) {
    const alle = content.taskList[id], fertig = {};
    Object.defineProperty(content.taskList, id, { enumerable: true, configurable: true, get() { const k = content.klasse(); return fertig[k] || (fertig[k] = alle.filter(t => !(t.ab > k))); },
      set(l) { Object.defineProperty(content.taskList, id, { value: l, writable: true, enumerable: true, configurable: true }); } });
  }
}

async function getJSON(url) {
  const res = await fetch(new URL('../' + url, import.meta.url), { cache: 'no-cache' });
  if (!res.ok) throw new Error(url + ' ' + res.status);
  return res.json();
}

// ---------- Eigener Stoff: Themen und Aufgaben aus eigenen Karten erzeugen ----------
const ARTICLE = /^(der|die|das|ein|eine|the|a|an|to)\s+/i;
function alts(s) {
  const out = new Set([s]);
  for (const part of s.split(/\s*[,;/]\s*/)) {
    const p = part.replace(/\(.*?\)/g, '').trim();
    if (p) { out.add(p); out.add(p.replace(ARTICLE, '')); }
  }
  return [...out].filter(Boolean);
}
function keywordsFrom(s) { return s.split(/[^A-Za-zÄÖÜäöüß0-9]+/).filter(w => w.length > 4).slice(0, 6); }

export function syncOwn(own) {
  for (const t of content.topics.filter(x => x.own)) {
    for (const task of content.taskList[t.id] || []) delete content.tasks[task.id];
    delete content.taskList[t.id]; delete content.byTopic[t.id];
  }
  content.topics = content.topics.filter(t => !t.own);
  if (!content.bySubject.own) { const s = { id: 'own', name: 'Eigene Fächer', priority: 1 }; content.subjects.push(s); content.bySubject.own = s; }
  for (const t of own.topics) {
    const subj = own.subjects.find(s => s.id === t.subject);
    const topic = { id: t.id, subject: 'own', name: subj ? `${subj.name} · ${t.name}` : t.name, requires: [], own: true, grades: [5, 13], schools: ['all'], skills: [], level: 1, fach: subj ? subj.name : '' };
    content.topics.push(topic); content.byTopic[t.id] = topic; content.taskList[t.id] = [];
    const add = task => { task.topic = t.id; content.tasks[task.id] = task; content.taskList[t.id].push(task); };
    const cards = t.cards;
    const A = t.langA || '', B = t.langB || '';
    const others = (k, field) => {
      const seen = new Set([cards[k][field].toLowerCase()]); const out = [];
      for (let j = 1; j < cards.length && out.length < 3; j++) { const v = cards[(k + j * 3) % cards.length][field]; if (!seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); } }
      return out;
    };
    cards.forEach((c, k) => {
      const more = c.ex ? '\n' + c.ex : '';
      if (t.kind === 'vocab') {
        add({ id: c.id + '-ab', lv: 1, type: 'gap', q: `${c.a} → ___`, hint: A && B ? `${A} → ${B}` : '', accept: alts(c.b), explain: `${c.a} = ${c.b}${more}` });
        add({ id: c.id + '-ba', lv: 2, type: 'gap', q: `${c.b} → ___`, hint: A && B ? `${B} → ${A}` : '', accept: alts(c.a), explain: `${c.b} = ${c.a}${more}` });
        const wrong = others(k, 'b');
        if (wrong.length === 3) add({ id: c.id + '-mc', lv: 1, type: 'mc', q: `Was heißt „${c.a}“?`, options: [c.b, ...wrong], answer: 0, explain: `${c.a} = ${c.b}` });
        const i = c.ex ? c.ex.toLowerCase().indexOf(c.a.toLowerCase()) : -1;
        if (i >= 0) add({ id: c.id + '-gap', lv: 2, type: 'gap', q: c.ex.slice(0, i) + '___' + c.ex.slice(i + c.a.length), hint: `(${c.b})`, accept: [c.ex.slice(i, i + c.a.length)], explain: c.ex });
      } else if (t.kind === 'term') {
        // Begriff und Definition: Definition auswählen, Begriff zur Definition finden, Definition frei erklären
        const wrongDef = others(k, 'b'), wrongTerm = others(k, 'a');
        if (wrongDef.length === 3) add({ id: c.id + '-def', lv: 1, type: 'mc', q: `Was bedeutet „${c.a}“?`, options: [c.b, ...wrongDef], answer: 0, explain: `${c.a}: ${c.b}${more}` });
        if (wrongTerm.length === 3) add({ id: c.id + '-term', lv: 2, type: 'mc', q: `Welcher Begriff passt? ${c.b}`, options: [c.a, ...wrongTerm], answer: 0, explain: `${c.a}: ${c.b}${more}` });
        add({ id: c.id + '-name', lv: 2, type: 'gap', q: `${c.b} → Begriff: ___`, accept: alts(c.a), explain: `${c.a}: ${c.b}${more}` });
        add({ id: c.id + '-q', lv: 3, type: 'short', q: `Erkläre den Begriff „${c.a}“.`, sample: c.b, keywords: keywordsFrom(c.b), explain: c.ex || 'Vergleiche mit deiner Erklärung.' });
      } else {
        add({ id: c.id + '-q', lv: 1, type: 'short', q: c.a, sample: c.b, keywords: keywordsFrom(c.b), explain: c.ex || 'Vergleiche mit deiner Antwort.' });
        const wrong = others(k, 'b');
        if (wrong.length === 3) add({ id: c.id + '-mc', lv: 2, type: 'mc', q: c.a, options: [c.b, ...wrong], answer: 0, explain: c.ex || c.b });
      }
    });
    for (let k = 0; k + 4 <= cards.length; k += 4) {
      const group = cards.slice(k, k + 4);
      if (new Set(group.map(c => c.b.toLowerCase())).size === 4) add({ id: `${t.id}-m${k / 4}`, lv: 2, type: 'match', q: 'Ordne zu.', pairs: group.map(c => [c.a, c.b]), explain: group.map(c => `${c.a} = ${c.b}`).join(', ') });
    }
  }
}
