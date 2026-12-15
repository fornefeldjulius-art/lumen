// Speicherung im localStorage plus Export/Import als Datei.
const KEY = 'lumen.state.v1';

function fresh() {
  return {
    v: 1,
    created: Date.now(),
    tasks: {},     // id -> { i: Stufe 0..4, due: Tag, last: Tag, n, c, r: letztes Ergebnis 1/0, g: Album 0..4 }
    topics: {},    // id -> { R: Wert wie beim Schach, last: Tag, n }
    unlocked: [],  // freigeschaltete Unterpunkte
    days: {},      // "JJJJ-MM-TT" -> Tagesbilanz
    round: null,   // heutige Tagesrunde
    settings: { examDate: '' },
    writing: {},   // Schreibaufgaben: id -> { text, checks, done, updated }
    duels: {},     // Duelle: id -> { ids, a, b, role }
  };
}

export const store = {
  state: fresh(),
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.state = Object.assign(fresh(), JSON.parse(raw));
    } catch (e) { console.warn('Lumen: Speicher nicht lesbar', e); }
    return this.state;
  },
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); }
    catch (e) { console.warn('Lumen: Speichern fehlgeschlagen', e); }
  },
  exportBlob() {
    const data = { app: 'lumen', exported: new Date().toISOString(), state: this.state };
    return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  },
  importText(text) {
    const data = JSON.parse(text);
    const st = data && data.app === 'lumen' ? data.state : null;
    if (!st || typeof st !== 'object' || !st.tasks || !st.topics) throw new Error('Keine Lumen-Datei');
    this.state = Object.assign(fresh(), st);
    this.save();
  },
};

// Kalender: lokale Tage als Zahl, damit Abstände einfach zu rechnen sind.
export function dayNum(d = new Date()) {
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
}
export function dayKey(n = dayNum()) {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}
export function keyToNum(key) {
  return Math.floor(Date.parse(key + 'T00:00:00Z') / 86400000);
}
export function weekday(n = dayNum()) {
  return new Date(n * 86400000).getUTCDay(); // 0 = Sonntag
}
