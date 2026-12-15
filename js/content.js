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
