// Profil-Tab: Angaben, Profile auf dem Gerät, Lesbarkeit, Kalender, Backup, gemeldete Fehler, Hilfe.
import { store, dayNum, dayKey, keyToNum } from './store.js';
import { content } from './content.js';
import { h, backBar, toast, shareFile } from './ui.js';
import { navigate } from './nav.js';
import { profile, schoolLine } from './profile.js';
import { duelList, duelStatus, startNewDuel } from './duel.js';
import { mistakes } from './learn.js';

const st = () => store.state;
const fmtDay = key => new Date(key + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

// ---------- Lesbarkeit ----------
// Schriftgröße in drei Stufen, Darstellung Automatisch (System, abends dunkel), Hell oder Dunkel.
export function applyLook() {
  const s = (st() && st().settings) || {};
  const root = document.documentElement;
  const sys = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const hr = new Date().getHours();
  const dark = s.theme === 'dark' || (s.theme !== 'light' && (sys || hr >= 20 || hr < 6));
  root.classList.toggle('dark', dark);
  root.classList.toggle('fs-s', s.fontSize === 's');
  root.classList.toggle('fs-l', s.fontSize === 'l');
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', dark ? '#0B1630' : '#F5F7FA');
}

function seg(label, opts, cur, onPick) {
  const wrap = h('div', 'stack-s');
  wrap.append(h('span', 'muted small', label));
  const g = h('div', 'seg seg3'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', label);
  for (const [v, l] of opts) {
    const b = h('button', 'seg-btn' + (v === cur ? ' on' : ''));
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(v === cur));
    b.append(h('b', null, l));
    b.onclick = () => { g.querySelectorAll('.seg-btn').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); onPick(v); };
    g.append(b);
  }
  wrap.append(g);
  return wrap;
}

function lookCard() {
  const s = st().settings;
  const c = h('div', 'card stack');
  c.append(h('h2', null, 'Lesbarkeit'));
  c.append(seg('Schriftgröße', [['s', 'Klein'], ['m', 'Normal'], ['l', 'Groß']], s.fontSize || 'm', v => { s.fontSize = v; store.save(); applyLook(); }));
  c.append(seg('Darstellung', [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']], s.theme || 'auto', v => { s.theme = v; store.save(); applyLook(); }));
  c.append(h('p', 'muted small', 'Automatisch: wie dein Handy eingestellt ist, und abends ab 20 Uhr dunkel.'));
  return c;
}

// ---------- Mehrere Profile ----------
function profilesCard() {
  const c = h('div', 'card stack-s');
  c.append(h('h2', null, 'Profile auf diesem Gerät'), h('p', 'muted small', 'Jede Person hat ihr eigenes Profil mit eigenem Fortschritt.'));
  const list = h('div', 'list');
  const all = store.profiles();
  all.forEach((p, k) => {
    const me = p.id === store.pid;
    const it = h('div', 'list-item profile-row' + (me ? ' me' : ''));
    const name = p.name || (me && st().profile && st().profile.name) || `Profil ${k + 1}`;
    const pick = h('button', 'plain profile-pick');
    pick.append(h('span', 'avatar', name.slice(0, 1).toUpperCase()), h('span', null, name + (me ? ' · aktiv' : '')));
    pick.onclick = async () => { if (me) return; await store.switchTo(p.id); location.hash = '#/heute'; location.reload(); };
    it.append(pick);
    if (!me) {
      const del = h('button', 'btn icon-btn', '×'); del.setAttribute('aria-label', name + ' löschen');
      del.onclick = async () => {
        if (!confirm(`Profil „${name}“ mit allem Fortschritt löschen? Das lässt sich nicht rückgängig machen.`)) return;
        await store.deleteProfile(p.id); toast('Profil gelöscht.'); navigate('/profil', { replace: true });
      };
      it.append(del);
    }
    list.append(it);
  });
  c.append(list);
  const add = h('button', 'btn wide', '+ Neues Profil');
  add.onclick = async () => {
    const n = (prompt('Name für das neue Profil') || '').trim().slice(0, 30);
    if (!n) return;
    try { await store.createProfile(n); } catch (e) { toast(e.message); return; }
    location.hash = '#/einrichtung'; location.reload();
  };
  c.append(add);
  return c;
}

// ---------- Fortschritt sichern ----------
export async function exportProgress() {
  const r = await shareFile(store.exportBlob(), `lumen-fortschritt-${dayKey()}.json`, 'Lumen-Fortschritt');
  if (r !== 'aborted') { st().settings.lastBackup = dayKey(); store.save(); }
}
function backupCard() {
  const s = st().settings;
  const c = h('div', 'card stack');
  c.append(h('h2', null, 'Fortschritt sichern'));
  c.append(h('p', 'muted small', 'Dein Fortschritt liegt nur auf diesem Gerät. Exportiere ihn ab und zu als Datei, dann geht nichts verloren.'));
  c.append(h('p', 'small', s.lastBackup ? `Letztes Backup: ${fmtDay(s.lastBackup)}` : 'Noch kein Backup gemacht.'));
  const ex = h('button', 'btn primary wide', 'Backup exportieren');
  ex.onclick = async () => { await exportProgress(); navigate('/profil', { replace: true }); };
  const im = h('button', 'btn wide', 'Backup importieren');
  const file = h('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  im.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const text = await f.text();
      if (!confirm('Den Fortschritt dieses Profils durch die Datei ersetzen?')) return;
      store.importText(text);
      await store.flush();
      store.saveLayout({});
      alert('Fortschritt importiert.');
      location.reload();
    } catch (e) { alert('Diese Datei konnte nicht gelesen werden.'); }
    file.value = '';
  };
  c.append(ex, im, file);
  return c;
}

// Dezenter Hinweis alle 7 Tage auf der Startseite
export function backupReminder(today = dayNum()) {
  const s = st().settings;
  const created = dayNum(new Date(st().created || Date.now()));
  const last = Math.max(created, s.lastBackup ? keyToNum(s.lastBackup) : 0, s.backupSnooze ? keyToNum(s.backupSnooze) : 0);
  if (today - last < 7) return null;
  if (!Object.values(st().days).some(d => d.done)) return null;
  const c = h('div', 'backup-note');
  const t = h('div', 'stack-s'); t.style.gap = '2px';
  t.append(h('b', null, 'Backup exportieren'), h('span', 'muted small', s.lastBackup ? `Letztes Backup: ${fmtDay(s.lastBackup)}` : 'Noch kein Backup. Dein Fortschritt liegt nur auf diesem Handy.'));
  const row = h('div', 'row');
  const b = h('button', 'btn small-btn primary', 'Exportieren');
  b.onclick = async () => { await exportProgress(); c.remove(); };
  const later = h('button', 'btn small-btn', 'Später');
  later.onclick = () => { s.backupSnooze = dayKey(today); store.save(); c.remove(); };
  row.append(b, later);
  c.append(t, row);
  return c;
}

// ---------- Kalender (.ics) ----------
const DAYS = [['MO', 'Mo', 1], ['TU', 'Di', 2], ['WE', 'Mi', 3], ['TH', 'Do', 4], ['FR', 'Fr', 5], ['SA', 'Sa', 6], ['SU', 'So', 0]];
const esc = t => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
// Zeilen über 75 Zeichen falten (Vorgabe von RFC 5545)
const fold = line => { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };

export function buildIcs(now = new Date()) {
  const s = st().settings, p = profile();
  const days = DAYS.filter(d => (s.calDays || []).includes(d[2]));
  const [hh, mm] = (s.calTime || '17:00').split(':').map(Number);
  const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lumen//Lernzeiten//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Lumen'];
  if (days.length) {
    // erster passender Tag ab morgen
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hh, mm);
    while (!days.some(d => d[2] === start.getDay())) start.setDate(start.getDate() + 1);
    const local = `${ymd(new Date(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())))}T${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}00`;
    L.push('BEGIN:VEVENT', `UID:lumen-lernzeit-${store.pid}@lumen.app`, `DTSTAMP:${stamp}`, `DTSTART:${local}`, `DURATION:PT${p.minutes || 20}M`,
      `RRULE:FREQ=WEEKLY;BYDAY=${days.map(d => d[0]).join(',')}`, `SUMMARY:${esc(`Lumen: Tagesrunde (${p.minutes || 20} Minuten)`)}`,
      `DESCRIPTION:${esc('Zeit für deine Lernrunde in Lumen.')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${esc('Zeit für Lumen')}`, 'END:VALARM', 'END:VEVENT');
  }
  for (const e of st().exams.filter(x => x.date && keyToNum(x.date) >= dayNum(now))) {
    const d = new Date(e.date + 'T00:00:00Z'); const d2 = new Date(d.getTime() + 86400000);
    L.push('BEGIN:VEVENT', `UID:lumen-pruefung-${e.id}-${store.pid}@lumen.app`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ymd(d)}`, `DTEND;VALUE=DATE:${ymd(d2)}`,
      `SUMMARY:${esc(e.name)}`, `DESCRIPTION:${esc('Eingetragen in Lumen.')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', `DESCRIPTION:${esc('Morgen: ' + e.name)}`, 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

function calendarCard() {
  const s = st().settings;
  const c = h('div', 'card stack');
  c.append(h('h2', null, 'Kalender-Erinnerung'), h('p', 'muted small', 'Lumen erstellt eine Kalenderdatei mit deinen Lernzeiten und Prüfungsterminen. Öffne sie auf dem Handy, dann landet alles in deinem Kalender. Ganz ohne Server.'));
  const time = h('input', 'date-input'); time.type = 'time'; time.value = s.calTime || '17:00'; time.setAttribute('aria-label', 'Uhrzeit');
  time.onchange = () => { if (/^\d{2}:\d{2}$/.test(time.value)) { s.calTime = time.value; store.save(); } };
  const tl = h('label', 'stack-s'); tl.append(h('span', 'muted small', 'Uhrzeit'), time);
  const chips = h('div', 'choices row-choices day-chips');
  for (const [, label, num] of DAYS) {
    const b = h('button', 'choice small-choice' + ((s.calDays || []).includes(num) ? ' sel' : ''), label);
    b.setAttribute('aria-pressed', String((s.calDays || []).includes(num)));
    b.onclick = () => { const set = new Set(s.calDays || []); if (set.has(num)) set.delete(num); else set.add(num); s.calDays = [...set]; store.save(); b.classList.toggle('sel'); b.setAttribute('aria-pressed', String(set.has(num))); };
    chips.append(b);
  }
  const n = st().exams.filter(x => x.date && keyToNum(x.date) >= dayNum()).length;
  const b = h('button', 'btn primary wide', 'Kalenderdatei erstellen');
  b.onclick = async () => {
    if (!(s.calDays || []).length && !n) { toast('Wähle mindestens einen Tag.'); return; }
    await shareFile(new Blob([buildIcs()], { type: 'text/calendar' }), 'lumen-kalender.ics', 'Lumen-Kalender');
  };
  c.append(tl, h('span', 'muted small', 'Tage'), chips, h('p', 'muted small', n ? `Dazu ${n === 1 ? 'eine Prüfung' : n + ' Prüfungen'} mit Erinnerung am Vortag.` : 'Prüfungen mit Datum kommen automatisch dazu.'), b);
  return c;
}

// ---------- Gemeldete Fehler ----------
function reportsCard() {
  const reps = st().reports || [];
  const c = h('div', 'card stack-s');
  const top = h('div', 'spread'); top.append(h('h2', null, 'Gemeldete Fehler'), h('span', 'pill', String(reps.length)));
  c.append(top);
  if (!reps.length) { c.append(h('p', 'muted small', 'Noch nichts gemeldet. Bei jeder Aufgabe gibt es unten „Fehler melden“.')); return c; }
  const list = h('div', 'list');
  reps.slice().reverse().slice(0, 30).forEach(r => {
    const it = h('div', 'list-item');
    const left = h('div', 'stack-s'); left.style.gap = '2px';
    left.append(h('span', 'muted small', `${r.kind} · ${r.topic} · ${dayKey(r.day)}`), h('span', 'small', r.q.slice(0, 120)));
    if (r.note) left.append(h('span', 'muted small', '„' + r.note + '“'));
    const del = h('button', 'btn icon-btn', '×'); del.setAttribute('aria-label', 'Meldung löschen');
    del.onclick = () => { const i = st().reports.indexOf(r); if (i >= 0) st().reports.splice(i, 1); store.save(); navigate('/profil', { replace: true }); };
    it.append(left, del); list.append(it);
  });
  c.append(list);
  const ex = h('button', 'btn wide', 'Als Datei exportieren');
  ex.onclick = () => {
    const data = { app: 'lumen', kind: 'fehlermeldungen', version: 1, exported: new Date().toISOString(), reports: reps.map(r => ({ ...r, day: dayKey(r.day) })) };
    shareFile(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `lumen-fehlermeldungen-${dayKey()}.json`, 'Lumen: gemeldete Fehler');
  };
  c.append(ex);
  return c;
}

// ---------- Profil-Seite ----------
function rowBtn(title, sub, onClick) {
  const b = h('button', 'card list-item plain');
  const l = h('div', 'stack-s'); l.style.gap = '2px';
  l.append(h('h3', null, title), h('span', 'muted small', sub));
  b.append(l, h('span', 'pct', '›')); b.onclick = onClick;
  return b;
}

export function renderHub(view, ui) {
  const s = st();
  const pp = profile();
  const box = h('div', 'stack fade-in');
  box.append(h('h1', null, pp.name ? pp.name : 'Profil'));
  box.append(rowBtn('Meine Angaben', `${pp.stage === 'studium' ? 'Studium' : pp.stage === 'beruf' ? 'Ausbildung oder Beruf' : pp.stage === 'grundschule' ? `Grundschule · Klasse ${pp.grade}` : schoolLine(pp).replace(', ', ' · ')} · ${pp.minutes} Minuten am Tag`, () => navigate('/angaben')));
  const nm = mistakes().length;
  box.append(rowBtn('Fehlerheft', nm ? `${nm} offene Fehler` : 'Keine offenen Fehler', () => navigate('/fehler')));
  box.append(rowBtn('Suche', 'Themen und Aufgaben finden und direkt üben', () => navigate('/suche')));
  box.append(rowBtn('Eigener Stoff', `${s.own.topics.length} Themen · ${s.own.topics.reduce((a, t) => a + t.cards.length, 0)} Karten · teilen und per Foto`, () => navigate('/stoff')));
  box.append(profilesCard());
  box.append(lookCard());

  // Duell (früher auf der Startseite)
  const dc = h('div', 'card stack-s');
  const dt = h('div', 'spread'); dt.append(h('h2', null, 'Duell'), h('span', 'pill', '8 Aufgaben'));
  dc.append(dt);
  const open = duelList().filter(d => d.role === 'b' && !d.b);
  for (const d of open.slice(0, 2)) { const b = h('button', 'btn primary wide', `${d.a.n} wartet auf dich`); b.onclick = () => navigate('/duell/' + d.id); dc.append(b); }
  if (!open.length) dc.append(h('p', 'muted small', 'Fordere eine Freundin oder einen Freund heraus: dieselben Aufgaben, wer hat mehr richtig?'));
  const nb = h('button', 'btn wide', 'Duell starten'); nb.onclick = () => startNewDuel(ui); dc.append(nb);
  const dl = duelList();
  if (dl.length) {
    const list = h('div', 'list');
    for (const d of dl.slice(0, 6)) { const it = h('button', 'list-item plain'); it.append(h('span', 'small', duelStatus(d)), h('span', 'pct', '›')); it.onclick = () => navigate('/duell/' + d.id); list.append(it); }
    dc.append(list);
  }
  box.append(dc);

  box.append(calendarCard(), backupCard(), reportsCard());
  box.append(rowBtn('Hilfe', 'Kurze Erklärungen zu allem in Lumen', () => navigate('/hilfe')));

  const seen = Object.keys(s.tasks).length;
  const answers = Object.values(s.tasks).reduce((a, r) => a + r.n, 0);
  const daysDone = Object.values(s.days).filter(d => d.done).length;
  const info = h('div', 'card stack-s');
  info.append(h('h2', null, 'Bisher'), h('p', 'muted', `${daysDone} Tagesrunden · ${answers} Antworten · ${seen} von ${Object.keys(content.tasks).length} Aufgaben gesehen`));
  box.append(info);
  view.append(box);
}

// ---------- Hilfe ----------
const HELP_ALL = [
  ['Weiter lernen', 'Der große Knopf auf der Startseite startet deine Tagesrunde oder macht genau dort weiter, wo du aufgehört hast. Der Ring zeigt, wie viel vom Tagesziel geschafft ist.'],
  ['Pause', 'Oben links in jeder Runde steht „Pause“. Lumen merkt sich die Stelle. Auf der Startseite geht es mit einem Tipp genau dort weiter.'],
  ['Unterwegs oder am Schreibtisch', 'Unterwegs bekommst du nur Kopf-Aufgaben. Am Schreibtisch kommen auch Aufgaben mit Stift und Papier. Papier-Aufgaben kannst du mit „Später am Schreibtisch“ aufheben.'],
  ['Selbstbewertung', 'Nach einer richtigen Antwort sagst du, wie gut du es wusstest: „Sofort gewusst“, „Mit Mühe“ oder „Nicht gewusst“. Danach plant Lumen, wann die Aufgabe wiederkommt.'],
  ['Tipp', 'Bei schweren Aufgaben gibt es zuerst einen Tipp. Mit Tipp gelöst zählt als „Mit Mühe“. Danach kannst du dir auch die Lösung zeigen lassen, das zählt als „Nicht gewusst“.'],
  ['Ich habe mich vertippt', 'Nach einer falschen Antwort kannst du sagen, dass du es eigentlich wusstest. Die Aufgabe zählt dann als „Mit Mühe“.'],
  ['Fehlerheft', 'Alle Aufgaben, die du zuletzt falsch hattest. „Fehler wiederholen“ übt bis zu 15 davon. Richtig beantwortet verschwinden sie.'],
  ['Themen mischen', 'Jede Runde wechselt zwischen Themen ab. Das ist anstrengender als Blöcke, aber du merkst es dir viel besser.'],
  ['Karte', 'Jeder Punkt ist ein Thema. Hell heißt: Du weißt es morgen noch. Grau heißt: Es verblasst. Tippe auf einen Punkt zum Üben.'],
  ['Album „Eingebrannt“', 'Jede Aufgabe steigt auf: Gelernt, Gefestigt (nach 30 Tagen), Sicher (90 Tage), Eingebrannt (180 Tage und frei eingetippt).'],
  ['Prüfungen und Arbeits-Modus', 'Trag Klassenarbeiten, Tests und Prüfungen mit Datum ein. Im Arbeits-Modus übst du täglich in 5-Minuten-Sprints. „Bereit“ zeigt deinen Stand, am Vortag kommt ein Abschluss-Test.'],
  ['Lernmodus und Prüfungsmodus', 'Im Lernmodus gibt es Tipps und Erklärungen. Der Prüfungsmodus hat einen Timer, keine Hilfen und eine Auswertung am Ende. Du startest ihn an jedem Thema auf der Karte, in der Suche und bei deinen Prüfungen.'],
  ['Fokus', 'Mit „Fokus wählen“ kommt die Tagesrunde zu 80 % aus einem Fach, der Rest sind fällige Wiederholungen.'],
  ['Suche', 'Die Suche findet Themen und Aufgaben. Aus jedem Treffer kannst du direkt üben.'],
  ['Wochenrückblick', 'Sonntags zeigt die Startseite, was du in der Woche gelernt hast, was neu eingebrannt ist, deine Schwachstellen und deine Lernzeit.'],
  ['Kalender', 'Unter Profil erstellt Lumen eine Kalenderdatei mit Lernzeiten und Prüfungen. Öffnen, in den Kalender übernehmen, fertig.'],
  ['Backup', 'Alles liegt nur auf deinem Handy. Exportiere regelmäßig ein Backup. Lumen erinnert dich alle 7 Tage.'],
  ['Eigener Stoff teilen', 'Eigene Themen kannst du über das Teilen-Menü des Handys verschicken. Wer die Datei importiert, bekommt deine Karten, nicht deinen Fortschritt.'],
  ['Mehrere Profile', 'Unter Profil kann jede Person auf diesem Gerät ein eigenes Profil anlegen. Wechseln mit einem Tipp.'],
  ['Lesbarkeit', 'Schriftgröße und Darstellung (Automatisch, Hell, Dunkel) stellst du unter Profil ein.'],
  ['Fehler melden', 'Stimmt bei einer Aufgabe etwas nicht? Tippe auf „Fehler melden“. Die Meldungen stehen unter Profil und lassen sich als Datei exportieren.'],
  ['Datenschutz', 'Lumen hat keine Konten, keine Werbung und keine Tracker. Daten verlassen das Handy nur, wenn du selbst etwas exportierst oder teilst.'],
];
export function renderHelp(view) {
  const box = h('div', 'stack fade-in');
  box.append(backBar('/profil', 'Profil'), h('h1', null, 'Hilfe'));
  const c = h('div', 'card help-list');
  for (const [t, d] of HELP_ALL) {
    const det = h('details', 'help-item');
    det.append(h('summary', null, t), h('p', 'muted small', d));
    c.append(det);
  }
  box.append(c);
  const reset = h('button', 'btn wide', 'Erste-Schritte-Hinweise wieder zeigen');
  reset.onclick = () => { st().settings.help = []; store.save(); toast('Die Hinweise erscheinen wieder beim nächsten Öffnen.'); };
  box.append(reset);
  view.append(box);
}
