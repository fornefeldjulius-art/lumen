// Lädt die Themen (data/topics.json) und alle Aufgaben-Dateien (data/tasks/*.json).
export const content = {
  subjects: [],
  topics: [],
  byTopic: {},   // topicId -> Topic
  bySubject: {}, // subjectId -> Subject
  tasks: {},     // taskId -> Task (mit .topic)
  taskList: {},  // topicId -> [Task]
  texts: {},     // Lesetexte: id -> { title, kind, lines }
  audios: {},    // Hörtexte: id -> { title, context, lines: [{ v, t }] }
  writing: [],   // Schreibaufgaben (data/writing.json)
  modules: [],   // Prüfungstrainer-Module (data/modules/*.json)
  mini: [],      // kleine Schreibaufgaben für die Tagesrunde
};

export async function loadContent() {
  const meta = await getJSON('data/topics.json');
  content.subjects = meta.subjects;
  content.topics = meta.topics;
  for (const s of meta.subjects) content.bySubject[s.id] = s;
  for (const t of meta.topics) { content.byTopic[t.id] = t; content.taskList[t.id] = []; }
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
  // Prüfungsmodule: jede Datei aus data/modules/index.json, fehlerhafte werden übersprungen
  try {
    const idx = await getJSON('data/modules/index.json');
    const mods = await Promise.all((idx.modules || []).map(f => getJSON('data/modules/' + f).catch(() => null)));
    content.modules = mods.filter(m => m && typeof m.id === 'string' && Array.isArray(m.sections));
  } catch { content.modules = []; }
  try { const w = await getJSON('data/writing.json'); content.writing = w.prompts || []; Object.assign(content.texts, w.texts || {}); }
  catch { content.writing = []; }
  return content;
}

async function getJSON(url) {
  const res = await fetch(new URL('../' + url, import.meta.url), { cache: 'no-cache' });
  if (!res.ok) throw new Error(url + ' ' + res.status);
  return res.json();
}

export function subjectOf(topicId) {
  const t = content.byTopic[topicId];
  return t ? content.bySubject[t.subject] : null;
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
