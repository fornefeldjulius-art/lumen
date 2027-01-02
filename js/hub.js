// Profil-Tab, Einstellungen, Erweitert (Profile auf dem Gerät, Kalender, gemeldete Fehler …) und Hilfe.
import { NS } from './ns.js';
import { alleVersuche, uebernehmen, aktiver, ladeVersuch } from './gp-versuch.js';
import { store, dayNum, dayKey, keyToNum } from './store.js';
import { content } from './content.js';
import { h, pageHead, row, group, fold, toast, shareFile } from './ui.js';
import { navigate } from './nav.js';
import { profile, schoolLine, placementTest } from './profile.js';
import { openDuels } from './duel.js';
import { mistakes, kidMode, onMap } from './learn.js';
import { inSchule, mitGeneralprobe, modulPasst, pruefungen } from './schule.js';
import { zielModul } from './plan.js';
import { hilfeText } from './homescreen.js';
import { schickKnopf } from './meldung.js';
import { runSession, deskList, pausedSessions, resumePaused, dropPaused } from './session.js';

const st = () => store.state;
// Solange eine Generalprobe läuft (auch in einem anderen Fenster), bleiben Profile und Fortschritt, wie sie sind
async function probeLaeuft() {
  const a = await aktiver();
  if (!a || !await ladeVersuch(a.id, a.pid)) return false;
  toast('Gerade läuft eine Generalprobe. Gib sie zuerst ab.');
  return true;
}
const fmtDay = key => new Date(key + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });

// ---------- Lesbarkeit ----------
// Schriftgröße in drei Stufen, Darstellung Automatisch (System, abends dunkel), Hell oder Dunkel.
// Designs: Kennung (steht als data-design am <html>) und Name. Blau ist das ursprüngliche Lumen und setzt nichts.
const DESIGNS = [['leopink', 'Leo Pink'], ['pink', 'Pink'], ['leo', 'Leo'], ['blau', 'Blau']];
const START_DESIGN = 'blau'; // sehen alle, die noch nichts gewählt haben
function design() {
  const s = (st() && st().settings) || {}, ok = d => DESIGNS.some(x => x[0] === d);
  let zuletzt = '';
  // zuletzt auf diesem Gerät gewählt: gilt schon, bevor das Profil geladen ist
  try { if (ok(s.design)) localStorage.setItem(NS + '.design', s.design); zuletzt = localStorage.getItem(NS + '.design'); } catch { /* geht auch ohne */ }
  return ok(s.design) ? s.design : ok(zuletzt) ? zuletzt : START_DESIGN;
}
export function applyLook() {
  const s = (st() && st().settings) || {};
  const root = document.documentElement;
  const sys = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const hr = new Date().getHours();
  const dark = s.theme === 'dark' || (s.theme !== 'light' && (sys || hr >= 20 || hr < 6));
  root.classList.toggle('dark', dark);
  const d = design();
  if (d === 'blau') delete root.dataset.design; else root.dataset.design = d;
  root.classList.toggle('fs-s', s.fontSize === 's');
  root.classList.toggle('fs-l', s.fontSize === 'l');
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', d !== 'blau' ? getComputedStyle(root).getPropertyValue('--stoff').trim() : dark ? '#0B1630' : '#F5F7FA');
}

function seg(label, opts, cur, onPick) {
  const wrap = h('div', 'stack-s');
  wrap.append(h('span', 'group-title', label));
  const g = h('div', 'seg' + (opts.length === 3 ? ' seg3' : '')); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', label);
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

// Vier Designs als kleine Bilder. Jede Kachel trägt ihr data-design und zeigt darum ihre eigenen Farben.
function designCard() {
  const c = h('div', 'card stack'), g = h('div', 'design-wahl');
  g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Design');
  for (const [id, name] of DESIGNS) {
    const b = h('button', 'design-knopf'), bild = h('span', 'design-bild');
    bild.dataset.design = id; bild.append(h('i'));
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(design() === id));
    b.append(bild, name);
    b.onclick = () => {
      st().settings.design = id; store.save(); applyLook();
      for (const x of g.children) x.setAttribute('aria-checked', String(x === b));
    };
    g.append(b);
  }
  c.append(h('h2', null, 'Design'), g);
  return c;
}

function lookCard() {
  const s = st().settings;
  const c = h('div', 'card stack');
  c.append(h('h2', null, 'Lesbarkeit'));
  c.append(seg('Schriftgröße', [['s', 'Klein'], ['m', 'Normal'], ['l', 'Groß']], s.fontSize || 'm', v => { s.fontSize = v; store.save(); applyLook(); }));
  c.append(seg('Darstellung', [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']], s.theme || 'auto', v => { s.theme = v; store.save(); applyLook(); }));
  c.append(h('p', 'muted small', 'Automatisch: wie dein Handy, abends ab 20 Uhr dunkel.'));
  return c;
}

// ---------- Mehrere Profile ----------
function profilesFold() {
  const c = h('div', 'stack-s');
  c.append(h('p', 'muted small', 'Jede Person hat ihr eigenes Profil mit eigenem Fortschritt.'));
  const list = h('div', 'list');
  const all = store.profiles();
  all.forEach((p, k) => {
    const me = p.id === store.pid;
    const it = h('div', 'list-item profile-row' + (me ? ' me' : ''));
    const name = p.name || (me && st().profile && st().profile.name) || `Profil ${k + 1}`;
    const pick = h('button', 'plain profile-pick');
    pick.append(h('span', 'avatar', name.slice(0, 1).toUpperCase()), h('span', null, name + (me ? ' · aktiv' : '')));
    pick.onclick = async () => { if (me || await probeLaeuft()) return; await store.switchTo(p.id); location.hash = '#/heute'; location.reload(); };
    it.append(pick);
    if (!me) {
      const del = h('button', 'btn icon-btn', '×'); del.setAttribute('aria-label', name + ' löschen');
      del.onclick = async () => {
        if (await probeLaeuft()) return;
        if (!confirm(`Profil „${name}“ mit allem Fortschritt löschen? Das lässt sich nicht rückgängig machen.`)) return;
        await store.deleteProfile(p.id); toast('Profil gelöscht.'); navigate('/erweitert', { replace: true });
      };
      it.append(del);
    }
    list.append(it);
  });
  c.append(list);
  const add = h('button', 'btn wide', '+ Neues Profil');
  add.onclick = async () => {
    if (await probeLaeuft()) return;
    const n = (prompt('Name für das neue Profil') || '').trim().slice(0, 30);
    if (!n) return;
    try { sessionStorage.setItem(NS + '.vorherigesProfil', store.pid); } catch { /* egal */ } // für „Zurück“ auf der ersten Frage
    try { await store.createProfile(n); } catch (e) { toast(e.message); return; }
    location.hash = '#/einrichtung'; location.reload();
  };
  c.append(add);
  return keepFold('Profile auf diesem Gerät', c, all.length === 1 ? 'Ein Profil' : `${all.length} Profile`);
}

// ---------- Fortschritt sichern ----------
export async function exportProgress() {
  const r = await shareFile(store.exportBlob(await alleVersuche(store.pid)), `lumen-fortschritt-${dayKey()}.json`, 'Lumen-Fortschritt');
  if (r !== 'aborted') { st().settings.lastBackup = dayKey(); store.save(); }
}
function backupCard() {
  const s = st().settings;
  const c = h('div', 'card stack');
  c.append(h('h2', null, 'Fortschritt sichern'));
  c.append(h('p', 'muted small', 'Dein Fortschritt liegt nur auf diesem Gerät. Mit einem Backup geht nichts verloren.'));
  c.append(h('p', 'small', s.lastBackup ? `Letztes Backup: ${fmtDay(s.lastBackup)}` : 'Noch kein Backup gemacht.'));
  const ex = h('button', 'btn primary wide', 'Backup exportieren');
  ex.onclick = async () => { await exportProgress(); navigate('/einstellungen', { replace: true }); };
  const im = h('button', 'btn wide', 'Backup importieren');
  const file = h('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  im.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    file.value = ''; // sonst meldet der Browser dieselbe Datei beim zweiten Versuch nicht mehr
    if (await probeLaeuft()) return;
    try {
      const text = await f.text();
      if (!confirm('Den Fortschritt dieses Profils durch die Datei ersetzen?')) return;
      store.importText(text);
      await store.flush();
      await uebernehmen(store.pid, store.importVersuche);
      store.saveLayout({});
      alert('Fortschritt importiert.');
      location.reload();
    } catch (e) { alert('Diese Datei konnte nicht gelesen werden.'); }
  };
  c.append(ex, im, file);
  return c;
}

// Dezenter Hinweis alle 7 Tage, oben im Profil
export function backupReminder(today = dayNum()) {
  const s = st().settings;
  const created = dayNum(new Date(st().created || Date.now()));
  const last = Math.max(created, s.lastBackup ? keyToNum(s.lastBackup) : 0, s.backupSnooze ? keyToNum(s.backupSnooze) : 0);
  if (today - last < 7) return null;
  if (!Object.values(st().days).some(d => d.done)) return null;
  const c = h('div', 'backup-note');
  const t = h('div', 'row-text');
  t.append(h('b', null, 'Backup exportieren'), h('span', 'muted small', s.lastBackup ? `Letztes Backup: ${fmtDay(s.lastBackup)}` : 'Noch kein Backup. Dein Fortschritt liegt nur auf diesem Gerät.'));
  const acts = h('div', 'row');
  const b = h('button', 'btn small-btn', 'Exportieren');
  b.onclick = async () => { await exportProgress(); c.remove(); };
  const later = h('button', 'link', 'Später');
  later.onclick = () => { s.backupSnooze = dayKey(today); store.save(); c.remove(); };
  acts.append(b, later);
  c.append(t, acts);
  return c;
}

// ---------- Kalender (.ics) ----------
const DAYS = [['MO', 'Mo', 1], ['TU', 'Di', 2], ['WE', 'Mi', 3], ['TH', 'Do', 4], ['FR', 'Fr', 5], ['SA', 'Sa', 6], ['SU', 'So', 0]];
const esc = t => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
// Zeilen über 75 Bytes falten (Vorgabe von RFC 5545). Umlaute zählen doppelt und werden nie zerteilt.
const bytes = s => new TextEncoder().encode(s).length;
function foldLine(line) {
  const out = [''];
  for (const z of line) { if (bytes(out[out.length - 1] + z) > 74) out.push(' '); out[out.length - 1] += z; }
  return out.join('\r\n');
}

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
  return L.map(foldLine).join('\r\n') + '\r\n';
}

function calendarFold() {
  const s = st().settings;
  const c = h('div', 'stack');
  c.append(h('p', 'muted small', 'Lumen erstellt eine Kalenderdatei mit Lernzeiten und Prüfungen. Öffne sie auf dem Handy, dann steht alles in deinem Kalender.'));
  const time = h('input', 'date-input'); time.type = 'time'; time.value = s.calTime || '17:00'; time.setAttribute('aria-label', 'Uhrzeit');
  time.onchange = () => { if (/^\d{2}:\d{2}$/.test(time.value)) { s.calTime = time.value; store.save(); } };
  const tl = h('label', 'field'); tl.append(h('span', 'group-title', 'Uhrzeit'), time);
  const chips = h('div', 'choices day-chips');
  for (const [, label, num] of DAYS) {
    const b = h('button', 'choice small-choice' + ((s.calDays || []).includes(num) ? ' sel' : ''), label);
    b.setAttribute('aria-pressed', String((s.calDays || []).includes(num)));
    b.onclick = () => { const set = new Set(s.calDays || []); if (set.has(num)) set.delete(num); else set.add(num); s.calDays = [...set]; store.save(); b.classList.toggle('sel'); b.setAttribute('aria-pressed', String(set.has(num))); };
    chips.append(b);
  }
  const n = st().exams.filter(x => x.date && keyToNum(x.date) >= dayNum()).length;
  const b = h('button', 'btn wide', 'Kalenderdatei erstellen');
  b.onclick = async () => {
    if (!(s.calDays || []).length && !n) { toast('Wähle mindestens einen Tag.'); return; }
    await shareFile(new Blob([buildIcs()], { type: 'text/calendar' }), 'lumen-kalender.ics', 'Lumen-Kalender');
  };
  const cl = h('div', 'field'); cl.append(h('span', 'group-title', 'Tage'), chips);
  c.append(tl, cl, h('p', 'muted small', n ? `Dazu ${n === 1 ? 'eine Prüfung' : n + ' Prüfungen'} mit Erinnerung am Vortag.` : 'Prüfungen mit Datum kommen automatisch dazu.'), b);
  return keepFold('Kalender-Erinnerung', c, 'Lernzeiten und Prüfungen im Kalender');
}

// ---------- Gemeldete Fehler ----------
function reportsFold() {
  const reps = st().reports || [];
  const c = h('div', 'stack-s');
  const wrap = () => keepFold('Gemeldete Fehler', c, reps.length === 0 ? 'Nichts gemeldet' : reps.length === 1 ? 'Eine Meldung' : `${reps.length} Meldungen`);
  if (!reps.length) { c.append(h('p', 'muted small', 'Noch nichts gemeldet. Bei jeder Aufgabe gibt es unten „Fehler melden“.')); return wrap(); }
  const list = h('div', 'list');
  reps.slice().reverse().slice(0, 30).forEach(r => {
    const it = h('div', 'list-item');
    const left = h('div', 'row-text');
    left.append(h('span', 'muted small', [r.kind, r.topic, fmtDay(dayKey(r.day))].filter(Boolean).join(' · ')));
    if (r.q) left.append(h('span', 'small', r.q.slice(0, 120)));
    if (r.note) left.append(h('span', 'muted small', '„' + r.note + '“'));
    if (r.sent) left.append(h('span', 'report-sent', '✓ geschickt'));
    const del = h('button', 'btn icon-btn', '×'); del.setAttribute('aria-label', 'Meldung löschen');
    del.onclick = () => { const i = st().reports.indexOf(r); if (i >= 0) st().reports.splice(i, 1); store.save(); navigate('/erweitert', { replace: true }); };
    it.append(left, del); list.append(it);
  });
  c.append(list, schickKnopf('Alle schicken', 'btn wide', () => reps, () => { toast('Geschickt. Danke!'); navigate('/erweitert', { replace: true }); }));
  const ex = h('button', 'btn wide', 'Als Datei exportieren');
  ex.onclick = () => {
    const data = { app: 'lumen', kind: 'fehlermeldungen', version: 1, exported: new Date().toISOString(), reports: reps.map(r => ({ ...r, day: dayKey(r.day) })) };
    shareFile(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `lumen-fehlermeldungen-${dayKey()}.json`, 'Lumen: gemeldete Fehler');
  };
  c.append(ex);
  return wrap();
}

// ---------- Profil-Seite ----------
export function renderHub(view) {
  const s = st();
  const p = profile();
  openFolds.clear();
  const again = () => navigate('/profil', { replace: true });
  const box = h('div', 'stack fade-in');
  const line = p.stage === 'studium' ? `Studium${p.studyField ? ' · ' + p.studyField : ''}` : p.stage === 'beruf' ? 'Ausbildung oder Beruf' : p.stage === 'grundschule' ? `Grundschule · Klasse ${p.grade}` : schoolLine(p).replace(', ', ' · ');
  box.append(pageHead(p.name || 'Profil', { sub: line }));
  const bk = backupReminder(); if (bk) box.append(bk);

  const nm = mistakes().length;
  const nt = s.own.topics.length;
  const nd = openDuels().length;
  const desk = deskList().filter(id => content.tasks[id]);
  box.append(group('Üben', [
    ...pausedSessions().map(pz => pausedRow(pz, again)),
    row({ title: 'Fehlerheft', value: nm || '', onClick: () => navigate('/fehler') }),
    desk.length ? row({ title: 'Für den Schreibtisch', sub: 'Stift und Papier bereitlegen', value: desk.length, onClick: () => runSession({ items: desk.map(id => ({ id, kind: 'desk' })), desk: true, onEnd: again }) }) : null,
    row({ title: 'Suche', onClick: () => navigate('/suche') }),
    row({ title: 'Eigener Stoff', value: nt ? (nt === 1 ? '1 Thema' : `${nt} Themen`) : '', onClick: () => navigate('/stoff') }),
    row({ title: 'Duell', value: nd ? `${nd} offen` : '', onClick: () => navigate('/duell') }),
  ]));
  box.append(group('Ich', [
    row({ title: 'Meine Angaben', onClick: () => navigate('/angaben') }),
    !kidMode() && (st().profile || {}).grade <= 4 ? row({ title: 'Eltern-Bereich', sub: 'Kindermodus, Klasse, Lernzeit', onClick: () => navigate('/eltern') }) : null,
    row({ title: 'Wochenrückblick', onClick: () => navigate('/rueckblick') }),
    row({ title: 'Einstellungen', onClick: () => navigate('/einstellungen') }),
    row({ title: 'Hilfe', onClick: () => navigate('/hilfe') }),
  ]));
  view.append(box);
}

// Pausierte Übung: antippen macht genau dort weiter, daneben klein „Verwerfen“
function pausedRow(pz, again) {
  const w = h('div', 'row-pair');
  const x = h('button', 'link', 'Verwerfen');
  x.setAttribute('aria-label', `Pausierte Übung „${pz.label}“ verwerfen`);
  x.onclick = () => { dropPaused(pz); again(); };
  w.append(row({ title: 'Pausierte Übung', sub: `${pz.label} · ${pz.idx} von ${pz.items.length} geschafft`, onClick: () => resumePaused(pz, again) }), x);
  return w;
}

// ---------- Einstellungen (#/einstellungen) ----------
// stelle: Aus der Suche springt die Seite gleich zu „schrift“ oder „sicherung“, auf „Erweitert“ zum aufgeklappten „kalender“
const zeige = el => { if (!el) return; el.style.scrollMarginTop = 'calc(env(safe-area-inset-top, 0px) + 12px)'; requestAnimationFrame(() => el.scrollIntoView({ block: 'start' })); }; // nicht unter die Uhrzeit des iPhones
export function renderSettings(view, stelle = '') {
  openFolds.clear();
  const schrift = lookCard(), sicherung = backupCard();
  const box = h('div', 'stack fade-in');
  box.append(pageHead('Einstellungen', { back: ['/profil', 'Profil'] }), designCard(), schrift, sicherung,
    group('', [row({ title: 'Erweitert', sub: 'Profile, Kalender, gemeldete Fehler', onClick: () => navigate('/erweitert') })]));
  view.append(box);
  zeige({ schrift, sicherung }[stelle]);
}

// ---------- Erweitert (#/erweitert) ----------
// Merkt sich, was aufgeklappt ist, damit die Seite nach einer Änderung nicht zuklappt
const openFolds = new Set();
function keepFold(title, body, sub) {
  const f = fold(title, body, sub);
  f.open = openFolds.has(title);
  f.addEventListener('toggle', () => { if (f.isConnected) openFolds[f.open ? 'add' : 'delete'](title); });
  return f;
}
export function renderAdvanced(view, stelle = '') {
  if (stelle === 'kalender') openFolds.add('Kalender-Erinnerung');
  const kalender = calendarFold();
  const box = h('div', 'stack fade-in');
  const text = t => h('p', 'muted small', t);
  const button = (label, onClick) => { const b = h('button', 'btn wide', label); b.onclick = onClick; return b; };
  const s = st();
  // Aufgaben auf der eigenen Karte, dazu alle, die schon dran waren
  const alle = Object.values(content.tasks).filter(t => s.tasks[t.id] || (onMap(content.byTopic[t.topic]) && content.taskList[t.topic].includes(t)));
  const seen = alle.filter(t => s.tasks[t.id]).length;
  const answers = Object.values(s.tasks).reduce((a, r) => a + r.n, 0);
  const daysDone = Object.values(s.days).filter(d => d.done).length;
  const list = h('div', 'list');
  for (const [l, v] of [['Tagesrunden', daysDone], ['Antworten', answers], ['Aufgaben gesehen', `${seen} von ${alle.length}`]]) { const it = h('div', 'list-item'); it.append(h('span', null, l), h('span', 'pct', String(v))); list.append(it); }
  box.append(pageHead('Erweitert', { back: ['/einstellungen', 'Einstellungen'] }),
    profilesFold(), kalender, reportsFold(),
    keepFold(`Einstufungstest ${profile().placed ? 'wiederholen' : 'machen'}`, [text(`10 Aufgaben aus deinen Fächern. Danach startet Lumen ${profile().placed ? 'wieder ' : ''}auf deinem Niveau. Dein Fortschritt bleibt erhalten.`),
      button('Test starten', () => placementTest(ok => { if (ok) toast('Startniveau aktualisiert.'); navigate('/erweitert', { replace: true }); }))], profile().placed ? 'Startniveau neu bestimmen' : 'Startniveau bestimmen'),
    keepFold('Erste-Schritte-Hinweise', [text('Die kurzen Erklärungen beim ersten Öffnen einer Seite.'),
      button('Hinweise wieder zeigen', () => { s.settings.help = []; store.save(); toast('Die Hinweise erscheinen beim nächsten Öffnen wieder.'); })], 'Kurze Erklärungen wieder zeigen'),
    keepFold('Bisher', list, 'Deine Zahlen seit dem Start'));
  view.append(box);
  if (stelle === 'kalender') zeige(kalender);
}

// Kurzer Überblick über alle Tests, je Zeile: Name, wozu, für wen
const TESTS = [
  ['Einstufungstest', '10 Aufgaben, danach passt die Schwierigkeit zu dir.'],
  ['Wochen-Check', 'die Tagesrunde am Sonntag, mit dem Stoff deiner Woche.'],
  ['Prüfungsmodus', 'ein paar Aufgaben zu einem Thema oder einer Prüfung, mit Timer und ohne Hilfen.'],
  ['Abschluss-Test', '20 Aufgaben am Tag vor einer Prüfung, aus allen ihren Themen.'],
  ['Gesamt-Test', 'einmal quer durch alle deine Fächer.'],
  ['Generalprobe', 'die ganze ZP10 mit echter Zeit und eigenen Aufgaben, die du sonst nirgends in Lumen siehst.', () => mitGeneralprobe(profile())],
  ['Übungsprobe', 'deine Abschlussprüfung mit den echten Teilen, Zeiten und Hilfsmitteln, aus Aufgaben, die es in Lumen schon gibt.', () => PROBE()],
];
const testListe = () => TESTS.filter(([, , wann]) => !wann || wann()).map(([n, t]) => { const p = h('p', 'muted small'); p.append(h('b', null, n), `: ${t}`); return p; });

// ---------- Hilfe ----------
// Jeder sieht nur Hilfe zu dem, was es bei ihm gibt. Der dritte Wert sagt, wann ein Eintrag erscheint (ohne: immer).
const KIND = () => kidMode(), GROSS = () => !kidMode(), ZP10 = () => mitGeneralprobe(profile());
// Zentrale Prüfung mit amtlichen Terminen, die noch kommen. PROBE: noch in diesem Schuljahr und ohne echte Generalprobe
const PRUEF = () => !kidMode() && pruefungen(profile()).some(e => e.x.id) && zielModul(), PROBE = () => { const m = PRUEF(); return !!m && m.klasse === profile().grade && !m.pruefung.x.generalprobe; };
const terminName = () => { const k = PRUEF().pruefung.x.kurz; return /prüfung/i.test(k) ? 'Prüfungstermine' : k + '-Termine'; };
const HELP_ALL = [
  ['Los geht’s', 'Der große Knopf auf der Startseite startet die Tagesrunde oder macht genau dort weiter, wo dein Kind aufgehört hat. Der Ring zeigt, wie viel vom Tagesziel geschafft ist. Ist er voll, gibt es noch eine freiwillige Bonusrunde.', KIND],
  ['Eltern-Bereich', 'Hier siehst du den Fortschritt und stellst Klasse, Lernzeit und Vorlesen ein. „Zum Profil“ führt zu Fehlerheft, Suche und Einstellungen. Prüfungen, Fokus und Tagesrätsel gibt es in der Ansicht „Normal“.', KIND],
  ['Weiter lernen', 'Der große Knopf auf der Startseite startet deine Tagesrunde oder macht genau dort weiter, wo du aufgehört hast. Der Ring zeigt, wie viel vom Tagesziel geschafft ist. Ist er voll, gibt es noch eine freiwillige Bonusrunde. Wie lange die Tagesrunde dauert, stellst du unter „Profil → Meine Angaben“ ein.', GROSS],
  ['Klasse, Schulform und Bundesland', 'Die Klasse bestimmt deinen Stoff. Bis Klasse 10 ist er in allen Bundesländern und Schulformen gleich, danach zählt auch die Schulform. Bundesland und Schulform bestimmen, welche Klassen es gibt, welche Prüfung du schreibst und was dafür im Prüfungstrainer steht. Du änderst alles unter „Profil → Meine Angaben“, dein Fortschritt bleibt erhalten.', () => !kidMode() && inSchule(profile())],
  ['Tagesrätsel', 'Am Ende der Tagesrunde wartet jeden Tag ein Rätsel, ganz ohne Uhr. Es gehört zum Tagesziel und kommt, wenn du das Training „Logik“ gewählt hast.', GROSS],
  ['Wochen-Check', 'Sonntags fragt die Tagesrunde vor allem ab, was du in der Woche geübt hast und was noch wackelt. Dafür brauchst du mindestens 8 geübte Aufgaben. Mit einem Fokus fällt er aus.', GROSS],
  ['Wochen-Check', 'Sonntags fragt die Tagesrunde vor allem ab, was in der Woche dran war und was noch wackelt. Dafür braucht es mindestens 8 geübte Aufgaben.', KIND],
  ['Flamme', 'Sie wächst mit jedem Tagesziel um 1. Einmal pro Woche darfst du aussetzen, der Ruhetag-Joker springt automatisch ein. Bei besonderen Zahlen erreichst du einen Meilenstein. Tippe auf die Flamme, um mehr zu sehen.'],
  ['Karte', 'Jeder Punkt ist ein Thema aus deinem eigenen Stoff. Hell heißt: Du weißt es morgen noch. Grau heißt: Es verblasst. Tippe auf einen Punkt zum Üben.'],
  ['Themen zum Wiederholen', 'Auf der Karte holst du mit „Themen zum Wiederholen hinzufügen“ Stoff aus früheren Klassen dazu. Langes Drücken auf so einen Punkt entfernt ihn wieder. Themen aus deinem Fokus, deinem Fahrplan und deinen Prüfungen erscheinen automatisch.', GROSS],
  ['Themen zum Wiederholen', 'Auf der Karte holst du mit „Themen zum Wiederholen hinzufügen“ Stoff aus früheren Klassen dazu. Langes Drücken auf so einen Punkt entfernt ihn wieder.', KIND],
  ['Unterwegs oder am Schreibtisch', 'Unterwegs bekommst du nur Kopf-Aufgaben. Am Schreibtisch kommen auch Aufgaben mit Stift und Papier. Mit „Später am Schreibtisch“ hebst du sie auf, sie liegen dann unter Profil.', GROSS],
  ['Fokus', 'Mit „Fokus wählen“ kommen etwa 80 % der Tagesrunde aus einem Fach. Der Rest sind fällige Wiederholungen. Dort findest du auch den Gesamt-Test.', GROSS],
  ['Pause', 'In der Tagesrunde und beim Üben eines Themas steht oben links „Pause“. Die Tagesrunde setzt du mit „Weiter lernen“ fort, andere Übungen unter Profil. Sprints, Tests und Duelle haben ein ×: Brichst du ab, fängst du neu an.', GROSS],
  ['Pause', 'In der Tagesrunde steht oben links „Pause“. Mit „Los geht’s“ geht es genau dort weiter. Andere Übungen haben ein ×: Danach beginnen sie von vorn.', KIND],
  ['Selbstbewertung', 'Nach einer richtigen Antwort sagst du, wie gut du es wusstest: „Sofort gewusst“, „Mit Mühe“ oder „Nicht gewusst“. Danach plant Lumen, wann die Aufgabe wiederkommt.', GROSS],
  ['Tipp', 'Bei schweren Aufgaben gibt es zuerst einen Tipp. Mit Tipp gelöst zählt als „Mit Mühe“. Danach kannst du dir auch die Lösung zeigen lassen, das zählt als „Nicht gewusst“.', GROSS],
  ['Meine Antwort war auch richtig', 'Du hast dich vertippt oder ein Wort genommen, das dasselbe bedeutet? Tipp nach der Antwort auf diesen Knopf. Die Aufgabe zählt dann als „Mit Mühe“.', GROSS],
  ['Themen mischen', 'Jede Tagesrunde wechselt zwischen Themen ab. Das ist anstrengender als Blöcke, aber du merkst es dir viel besser.'],
  ['Fehlerheft', 'Unter Profil liegen alle Aufgaben, die du zuletzt falsch oder nicht gewusst hast. „Fehler wiederholen“ übt bis zu 15 davon. Richtig beantwortet verschwinden sie.'],
  ['Album', 'Jede Aufgabe steigt auf: Gelernt, Gefestigt (nach 30 Tagen noch gewusst), Sicher (90 Tage) und Eingebrannt (180 Tage und frei eingetippt).'],
  ['Prüfungen und Sprints', 'Trag Klassenarbeiten, Tests und Prüfungen mit Datum ein. Bis dahin übst du jeden Tag in Sprints von 5 Minuten. „Bereit“ zeigt deinen Stand, am Vortag kommt ein Abschluss-Test.', GROSS],
  [() => `${terminName()} und Fahrplan`, () => [h('p', 'muted small', `Unter „Prüfungen“ trägst du ${PRUEF().termine.liste.some(t => t.datum) ? `die amtlichen ${terminName()} mit einem Tipp ein` : 'ein, wann du schreibst'}. Im Schuljahr der Prüfung verteilt der Fahrplan die Themen auf die Wochen bis dahin. Ein Thema ist geschafft, wenn du 10 Aufgaben daraus richtig hast.`)], () => !!PRUEF()],
  ['ZP10-Generalprobe', 'Ein eigener Bereich unter „Prüfungen“. Du schreibst beide Prüfungsteile mit echter Zeit. Die Uhr läuft weiter, auch wenn du die App schließt. Nur für Notfälle gibt es im Menü eine Pause, dann steht „mit Pause“ an der Probe. Die Lösungen kommen nach dem Abgeben.', ZP10],
  ['Übungsprobe', 'Unter „Prüfungen“ schreibst du deine Abschlussprüfung zur Probe, mit den echten Teilen, Zeiten und Hilfsmitteln deines Bundeslands. Die Aufgaben kommen aus Lumen. Mit „Pause“ hältst du die Uhr an. Verlässt du die App ohne Pause, läuft sie weiter.', () => PROBE()],
  ['Nach einer Klassenarbeit', 'Unter „Prüfungen“ fragt Lumen, was schwierig war. Diese Themen kommen dann vier Wochen lang öfter dran.', GROSS],
  ['Woran lag’s?', 'Nach einer falschen Antwort kannst du antippen, ob du es nicht wusstest, dich vertan oder die Frage falsch gelesen hast. Ab drei Angaben zeigt dir das Fehlerheft, was am häufigsten vorkommt.', GROSS],
  ['Spickzettel', 'Ab drei Tagen vor einer Prüfung findest du ihn auf ihrer Seite: deine letzten Fehler mit Lösung und die wichtigsten Regeln.', GROSS],
  ['Vokabeln als Liste', 'Profil → Eigener Stoff → „Liste“. Füg eine Zeile pro Karte ein, zum Beispiel „Haus = house“, und prüf die Vorschau.', GROSS],
  ['Welcher Test ist was?', testListe, GROSS],
  ['Prüfungstrainer', 'Unter „Prüfungen“ findest du fertige Übungen, nach Bereichen sortiert und passend zu deinen Angaben. Weiter unten fügst du welche hinzu oder entfernst sie.', () => !kidMode() && content.modules.some(m => modulPasst(m, profile()))],
  ['Prüfungsmodus', 'Mit Timer, ohne Hilfen und mit einer Auswertung am Ende. Du startest ihn bei deinen Prüfungen, an jedem Thema auf der Karte und in der Suche.', GROSS],
  ['Einstufungstest', 'Unter „Einstellungen → Erweitert“ zeigst du mit 10 Aufgaben, wo du gerade stehst. Danach wählt Lumen passend schwere Aufgaben. Dein Fortschritt bleibt erhalten.'],
  ['Suche', 'Unter Profil findest du Themen und Aufgaben. Aus jedem Treffer kannst du direkt üben.'],
  ['Eigener Stoff', 'Unter Profil legst du eigene Themen und Karten an, auch per Foto. Du kannst sie als Datei verschicken. Wer sie importiert, bekommt deine Karten, nicht deinen Fortschritt.'],
  ['Für einen Vokabeltest lernen', 'Öffne dein Thema unter „Eigener Stoff“ und tippe auf „Alle durchgehen“. Jedes Wort kommt dran, bis du es einmal richtig getippt hast. Du kannst jederzeit aufhören und später weitermachen. Trägst du den Test unter „Prüfungen“ ein, steht der Knopf in der Woche davor auch auf dem Start.', GROSS],
  ['Duell', 'Unter Profil spielst du bis zu 8 Aufgaben und schickst sie als Link weiter. Wer mehr richtig hat, gewinnt, bei Gleichstand zählt die Zeit. Zum Öffnen braucht man den Lumen-Code. Liegt Lumen auf dem Home-Bildschirm deines iPhones, öffnet sich ein Link dort nicht von selbst. Kopiere ihn und tippe unter Duell auf „Link einfügen“.'],
  ['Wochenrückblick', 'Unter Profil siehst du jederzeit deine letzten 7 Tage und übst deine Schwachstellen.'],
  ['Backup', 'Alles liegt nur auf diesem Gerät. Unter „Einstellungen“ sicherst du deinen Fortschritt als Datei. Lumen erinnert dich alle 7 Tage im Profil.'],
  ['Lumen auf den Home-Bildschirm', () => hilfeText(exportProgress)],
  ['Design und Lesbarkeit', 'Unter „Einstellungen“ wählst du das Design, die Schriftgröße und ob Lumen hell oder dunkel ist.'],
  ['Kalender', 'Unter „Einstellungen → Erweitert“ erstellt Lumen eine Kalenderdatei mit Lernzeiten und Prüfungen. Öffnen, in den Kalender übernehmen, fertig.'],
  ['Mehrere Profile', 'Unter „Einstellungen → Erweitert“ kann jede Person auf diesem Gerät ein eigenes Profil anlegen.'],
  ['Fehler melden', 'Stimmt bei einer Aufgabe etwas nicht? Tippe auf „Fehler melden“ und danach auf „Meldung schicken“. Alle Meldungen stehen unter „Einstellungen → Erweitert“, bis du sie löschst.', GROSS],
  ['Datenschutz', 'Lumen hat keine Konten, keine Werbung und keine Tracker. Daten verlassen das Gerät nur, wenn du selbst etwas exportierst oder teilst.'],
];
export function renderHelp(view) {
  const box = h('div', 'stack fade-in');
  const c = h('div', 'card help-list');
  for (const [t, d, wann] of HELP_ALL) {
    if (wann && !wann()) continue;
    const det = h('details', 'help-item');
    const s = h('summary', 'fold-head'); s.append(h('span', 'row-title grow', typeof t === 'function' ? t() : t), h('span', 'fold-arrow', '›'));
    det.append(s, ...(typeof d === 'function' ? d() : [h('p', 'muted small', d)]));
    c.append(det);
  }
  box.append(pageHead('Hilfe', { back: ['/profil', 'Profil'] }), c);
  view.append(box);
}
