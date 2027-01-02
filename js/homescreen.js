// Hinweis „Leg Lumen auf deinen Home-Bildschirm“ für iPhone und iPad im Browser-Tab: vor der ersten Frage, nach der ersten fertigen
// Tagesrunde und danach höchstens einmal pro Woche. Dazu die Anleitung mit dem Umzug per Backup, auch für die Hilfe und die Vorbereitung
// der Generalprobe (gp-start.js).
//
// Quellen, gelesen am 31.12.2026:
// - Safari löscht den Speicher einer Website, wenn man sie eine Zeit lang nicht benutzt. Eine App vom Home-Bildschirm ist ausgenommen und hat
//   einen eigenen Speicher: https://webkit.org/tracking-prevention/ Dort stehen 7 Tage. Im Quelltext sind es seit 2024 meist 30 Tage, an denen
//   Safari benutzt wurde (ResourceLoadStatisticsStore.cpp). Deshalb nennt der Text keine Zahl.
// - Schritte für iOS 27 und 26: https://support.apple.com/de-de/guide/iphone/iphea86e5236/ios (iPad: …/guide/ipad/ipad8f1f7a29/ipados)
//   Der Knopf heißt in Apples Bildern „Zum Home-Bildschirm“. iOS 26 zeigt drei Punkte, iOS 27 drei Striche, ältere gleich das Teilen-Zeichen.
//   Die Kennung des Browsers nennt die iOS-Nummer nicht verlässlich, darum stehen immer alle Zeichen da.
// - Android: Chrome löscht nichts nach Tagen, und Tab und App haben denselben Speicher. Dort gibt es keinen Hinweis, nur die Schritte in der
//   Hilfe: https://support.google.com/chrome/answer/9658361?hl=de&co=GENIE.Platform%3DAndroid und https://web.dev/articles/webapks
import { store, dayNum } from './store.js';
import { NS } from './ns.js';
import { h, openSheet, pageHead } from './ui.js';

// ---------- Gerät ----------
const kennung = () => navigator.userAgent;
const istIPad = () => /iPad/.test(kennung()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // ein iPad meldet sich als Mac
const istIOS = () => /iPhone|iPod/.test(kennung()) || istIPad();
const alsApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const inSafari = () => /Version\/[\d.]+.* Safari\//.test(kennung()) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\//.test(kennung());
export const imTab = () => istIOS() && !alsApp(); // iPhone oder iPad, nicht vom Home-Bildschirm geöffnet

// ---------- Zeichen, wie man sie in Safari und Chrome sieht ----------
const PFADE = {
  teilen: ['Teilen', 'M8 9H6v11h12V9h-2M12 15V3M8.5 6.5 12 3l3.5 3.5'],
  striche: ['Drei Striche', 'M4 7h16M4 12h16M4 17h10'],
  punkte: ['Drei Punkte', 'M6 12h.01M12 12h.01M18 12h.01', 3],
  plus: ['Plus', 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM12 8v8M8 12h8'],
  hoch: ['Drei Punkte', 'M12 6h.01M12 12h.01M12 18h.01', 3],
};
function zeichen(name) {
  const [label, d, dicke = 1.8] = PFADE[name], ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'zeichen'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', label);
  p.setAttribute('d', d); p.setAttribute('stroke-width', dicke); s.append(p);
  return s;
}
// 'Tippe auf {teilen}.' → Listenpunkt mit Zeichen
const punkt = text => { const e = h('li'); e.append(...text.split(/\{(\w+)\}/).map((x, i) => (i % 2 ? zeichen(x) : x))); return e; };

// ---------- Anleitung ----------
const WEB_APP = 'Lass „Als Web-App öffnen“ an, falls es da steht. Tippe auf „Hinzufügen“.';
const IPHONE = ['Tippe auf {teilen}. Siehst du es nicht, tippe zuerst auf {striche} oder {punkte}, dann auf „Teilen“.',
  'Tippe auf „Zum Home-Bildschirm“ {plus}. Siehst du es nicht, scroll nach unten oder tippe auf „Mehr anzeigen“.', WEB_APP];
const IPAD = ['Tippe auf {teilen}.', 'Tippe auf „Mehr“ oder „Mehr anzeigen“, dann auf „Zum Home-Bildschirm“ {plus}.', WEB_APP];
const ANDROID = ['Tippe neben der Adresse auf {hoch}.', 'Tippe auf „Installieren und Verknüpfung erstellen“.', 'Tippe auf „Installieren“.'];
const liste = punkte => { const l = h('ol', 'weg'); l.append(...punkte); return l; };

// Lumen auf den Home-Bildschirm legen. umzug: Es gibt schon Fortschritt zum Mitnehmen, sichern exportiert dafür das Backup.
function anleitung({ umzug = false, sichern = null } = {}) {
  const auflegen = [...(imTab() && !inSafari() ? ['Öffne Lumen in Safari.'] : []), ...(istIPad() ? IPAD : IPHONE)].map(punkt);
  if (!umzug) return [liste([...auflegen, punkt('Öffne Lumen ab jetzt immer dort. Den Code brauchst du dabei noch einmal.')])];
  const backup = punkt('Exportiere ein Backup und sichere es in „Dateien“.'), b = h('button', 'btn wide', 'Backup exportieren');
  b.type = 'button'; b.onclick = sichern; backup.append(b);
  return [
    h('p', 'small', 'Lumen fängt auf dem Home-Bildschirm bei null an. So nimmst du deinen Fortschritt mit:'),
    liste([backup, ...auflegen, punkt('Öffne Lumen dort. Gib den Code ein und tippe auf „Einrichtung überspringen“.'),
      punkt('Tippe unter „Profil → Einstellungen“ auf „Backup importieren“ und wähle die Datei.')]),
    ...(store.meta.list.length > 1 ? [h('p', 'small', 'Du hast hier mehrere Profile. Jedes braucht ein eigenes Backup.')] : []),
  ];
}

// ---------- Hinweis ----------
const TITEL = 'Leg Lumen auf deinen Home-Bildschirm', SCHON_DA = 'Liegt Lumen schon dort? Dann lerne nur noch da.';
const gefahr = () => (inSafari() ? 'Hier im Safari-Tab kann er gelöscht werden, wenn du Lumen länger nicht öffnest.' : 'Dort ist er am sichersten.');
const warum = () => 'Dann bleibt dein Fortschritt erhalten. ' + gefahr();

// Für die Vorbereitung der Generalprobe: [Überschrift, Inhalt …]
export const umzugKarte = sichern => [inSafari() ? 'Du bist im Safari-Tab' : 'Du bist im Browser', h('p', 'small', `${TITEL}. ${warum()}`), ...anleitung({ umzug: true, sichern })];

// Gemerkt wird je Gerät, nicht je Profil: tag = zuletzt gezeigt, ort = wo ('erst', 'start' oder 'ergebnis'), weg = „Später“ getippt,
// runde = der Hinweis nach der ersten fertigen Tagesrunde war schon da
const KEY = NS + '.homescreen';
let ohneSpeicher = null;
const lesen = () => { try { return JSON.parse(localStorage.getItem(KEY)) || ohneSpeicher; } catch { return ohneSpeicher; } };
const merken = m => { ohneSpeicher = m; try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* gilt dann bis zum Neuladen */ } };

// Vor der ersten Frage der Einrichtung, nur beim allerersten Profil auf diesem Gerät
export const vorDerErstenFrage = () => imTab() && !lesen() && store.meta.list.length === 1;
// Was Lumen ist, in zwei Sätzen: ganz oben auf der allerersten Seite, also hier oder über der ersten Frage (profile.js)
export function willkommen() {
  const w = h('div', 'willkommen');
  w.append(h('h2', null, 'Willkommen bei Lumen'), h('p', null, 'Hier lernst du jeden Tag eine kurze Runde. Die Aufgaben passen zu deiner Klasse und deiner Prüfung.'));
  return w;
}
export const begruesst = () => { const m = lesen(); return !!m && m.ort === 'erst' && store.meta.list.length === 1; }; // stand schon über dem Hinweis
export function renderHinweis(view, weiter) {
  view.className = 'view setup';
  const box = h('div', 'stack fade-in'), c = h('div', 'card'), b = h('button', 'btn wide', 'Später');
  c.append(...anleitung());
  b.onclick = () => { merken({ tag: dayNum(), ort: 'erst', weg: true, runde: false }); weiter(); };
  box.append(willkommen(), pageHead(TITEL, { sub: warum() }), c, h('p', 'muted small', SCHON_DA), b);
  view.append(box);
}

// Karte auf dem Start (ort 'start') und auf dem Ergebnis der Tagesrunde (ort 'ergebnis'). null: gerade nicht dran
export function hinweisKarte(ort, sichern) {
  if (!imTab()) return null;
  const m = lesen(), heute = dayNum();
  const dran = !m ? true // hat schon vor diesem Hinweis mit Lumen gelernt
    : m.tag === heute && m.ort === ort ? !m.weg // steht heute schon da
    : ort === 'ergebnis' ? !m.runde
    : m.runde && heute - m.tag >= 7;
  if (!dran) return null;
  const neu = { tag: heute, ort, weg: false, runde: !!(m && m.runde) || Object.values(store.state.days).some(d => d.done && d.total) };
  merken(neu);
  const c = h('div', 'backup-note'), t = h('div', 'row-text'), acts = h('div', 'row');
  t.append(h('b', null, TITEL), h('span', 'muted small', warum()));
  const so = h('button', 'btn small-btn', 'So geht’s'), nein = h('button', 'link', 'Später');
  so.onclick = () => { const el = h('div', 'stack'); el.append(h('h2', null, TITEL), ...anleitung({ umzug: true, sichern }), h('p', 'muted small', SCHON_DA)); openSheet(el); };
  nein.onclick = () => { merken({ ...neu, weg: true }); c.remove(); };
  acts.append(so, nein); c.append(t, acts);
  return c;
}

// ---------- Hilfe ----------
export function hilfeText(sichern) {
  const p = t => h('p', 'muted small', t);
  const android = [p('Tippe in Chrome so, dann startet Lumen wie eine App. Dein Fortschritt ist dort derselbe:'), liste(ANDROID.map(punkt))];
  if (alsApp()) return [p('Du nutzt Lumen gerade als App. Lerne immer hier.'), ...(istIOS() ? [p('Fehlt hier dein Fortschritt aus Safari? Exportiere dort unter „Profil → Einstellungen“ ein Backup. Importiere es dann hier an derselben Stelle.')] : [])];
  if (imTab()) return [p(warum()), ...anleitung({ umzug: true, sichern })];
  if (/Android/.test(kennung())) return android;
  return [p('Auf iPhone und iPad bleibt dein Fortschritt so erhalten. Öffne Lumen dort in Safari:'), ...anleitung(), p('Auf Android-Handys:'), ...android];
}
