// Lumen: Start, Navigation und Bildschirme.
import { store, dayKey } from './store.js';
import { isUnlocked as lockOpen, showLock } from './lock.js';
import { loadContent, content, syncOwn } from './content.js';
import { migrateToFsrs, migrateThemen, refreshUnlocks, kidMode } from './learn.js';
import { startRouter, navigate, currentPath, overlayOpen, onOverlaysClosed } from './nav.js';
import { h, openSheet, closeSheet, backBar, toast } from './ui.js';
import { parseDuel, receiveDuel, renderDuel, appHinweis } from './duel.js';
import { renderHome, renderResult } from './home.js';
import { renderKennen } from './kennen.js';
import { renderMap, destroyMap } from './mapview.js';
import { renderRepeat } from './repeat.js';
import { renderFlame } from './flame.js';
import { renderTrainer, renderModule } from './trainer.js';
import { renderExamEdit, migrateExamDate } from './exams.js';
import { renderSpick } from './spick.js';
import { renderProbe, setNeu } from './probe.js';
import { anschluss, renderGeneralprobe } from './gp-start.js';
import { oeffneLauf } from './gp-lauf.js';
import { aktiver, ladeVersuch, gebraucht, bereit, offeneArbeit, liste as versuche } from './gp-versuch.js';
import { probenListe, aufraeumen } from './gp-daten.js';
import { renderPlan } from './fahrplan.js';
import { renderAlbum } from './album.js';
import { renderHub, renderSettings, renderAdvanced, renderHelp, applyLook, exportProgress } from './hub.js';
import { renderSetup, renderProfile, needsSetup, migrateProfile, FAECHER } from './profile.js';
import { vorDerErstenFrage, renderHinweis } from './homescreen.js';
import { renderFocus } from './focus.js';
import { renderMistakes, renderSearch, renderWeek, updateSnap, helpOnce } from './review.js';
import { renderOwn, renderOwnTopic } from './own.js';
import { renderParents } from './kids.js';
import { initHoeren } from './hoeren.js';
import { meldeProbe, schickKnopf } from './meldung.js';
const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
const ui = { go: (...a) => go(...a), openSheet: (...a) => openSheet(...a), closeSheet: after => closeSheet(after) };

// ---------- Start ----------
applyLook();
setInterval(applyLook, 60000);
if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyLook);
// Auf localhost nur mit ?sw, damit beim Entwickeln immer die neuesten Dateien laden.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && (!['localhost', '127.0.0.1'].includes(location.hostname) || location.search.includes('sw'))) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Lumen: Service Worker', e));
}
// sw.js hat eine neue Fassung vollständig geladen und umgeschaltet. Diese Seite behält ihre alten Dateien, bis sie neu lädt:
// beim nächsten Start oder beim Zurückkehren (checkFresh). Beim allerersten Besuch gab es vorher keine Fassung, da ist nichts zu tun.
let neueFassung = false;
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { neueFassung = true; });
lockOpen().then(open => {
  if (open) return start();
  // Duell-Link auf dem iPhone im Browser: Wer die App hat, braucht den Code hier gar nicht erst einzugeben
  const hinweis = location.hash.startsWith('#duell=') && appHinweis(() => location.href);
  if (hinweis) { const sperre = document.getElementById('lock'); sperre.classList.add('mit-hinweis'); sperre.prepend(hinweis); }
  showLock(start);
});

async function start() {
  addEventListener('lumen-nicht-gespeichert', () => toast('Dein Fortschritt konnte gerade nicht gespeichert werden. Sichere ihn unter „Profil → Einstellungen“.'));
  await store.load();
  applyLook(); // Schriftgröße und Darstellung aus dem Profil
  if (['localhost', '127.0.0.1'].includes(location.hostname)) window.__lumen = { store, content }; // nur für Tests
  try { await loadContent(); }
  catch (e) { view.textContent = 'Inhalte konnten nicht geladen werden.'; console.error(e); document.getElementById('app').hidden = false; return; }
  await initHoeren();
  syncOwn(store.state.own);
  migrateExamDate();
  migrateProfile((await versuche().catch(() => [])).length > 0); // Angaben aus älteren Fassungen, neue Prüfungen und Termine
  migrateToFsrs(); // alter Fortschritt → FSRS-Karten (einmalig)
  migrateThemen(); // Lernstand doppelter Themen zusammenführen (einmalig)
  refreshUnlocks();
  updateSnap();
  const laeuft = await generalprobe();
  document.getElementById('app').hidden = false;
  tabbar.querySelectorAll('.tab').forEach(b => b.onclick = () => go(b.dataset.tab));
  // Duell-Links (#duell=…) zuerst auswerten, dann normale Seiten (#/heute …)
  const duelHash = () => {
    if (!location.hash.startsWith('#duell=')) return false;
    const d = parseDuel(location.hash.slice(1));
    history.replaceState(null, '', '#/heute'); // gezeichnet wird vom Router
    if (d) receiveDuel(d, ui); else toast('Der Duell-Link ist unvollständig. Lass ihn dir nochmal schicken.');
    return true;
  };
  window.addEventListener('hashchange', duelHash);
  watch();
  if (laeuft) { startRouter(render); laeuft(); return; } // eine laufende Generalprobe geht vor
  if (duelHash()) { startRouter(render); return; }
  if (needsSetup() && !(location.hash || '').startsWith('#/einrichtung')) history.replaceState(null, '', '#/einrichtung');
  startRouter(render);
}

// ---------- Generalprobe ----------
const FACH = { deutsch: 'de', mathe: 'ma', englisch: 'en' };
// Anschlüsse setzen und nachsehen, ob gerade eine Probe läuft. Ergebnis: Funktion, die sie öffnet, oder null
async function generalprobe() {
  anschluss({
    navigate, backup: exportProgress, neuZeichnen: () => render(currentPath() || '/heute'),
    // „Lösung anzweifeln“: nur die Nummer, nie der Text der Aufgabe
    melde: meldeProbe, schickKnopf: id => schickKnopf('Meldung schicken', 'btn small-btn', () => [meldeProbe(id)], () => toast('Geschickt. Danke!')),
  });
  try {
    const proben = await probenListe();
    setNeu(proben.map(p => FACH[p.fach]).filter(Boolean));
    await bereit();
    setTimeout(putzen, 8000);
    const a = await aktiver();
    if (!a) return null;
    if (a.pid === store.pid) { const v = await ladeVersuch(a.id); return v ? () => oeffneLauf(v) : null; }
    const p = store.meta.list.find(x => x.id === a.pid);
    return p ? () => andereProbe(p) : null;
  } catch (e) { console.warn('Lumen: Generalprobe', e); return null; }
}
function andereProbe(p) {
  const el = h('div', 'stack');
  const b = h('button', 'btn primary wide', 'Zu diesem Profil wechseln');
  b.onclick = async () => { await store.switchTo(p.id); location.reload(); };
  el.append(h('h2', null, 'Hier läuft eine Generalprobe'), h('p', 'muted', `Sie gehört zum Profil ${p.name ? `„${p.name}“` : 'einer anderen Person'}. Die Uhr läuft weiter.`), b);
  openSheet(el);
}
// Alte Proben-Dateien löschen, die kein laufender oder offener Versuch mehr braucht
async function putzen() {
  try {
    await aufraeumen(await gebraucht());
  } catch (e) { console.warn('Lumen: Aufräumen', e); }
}

// ---------- Aktuell bleiben ----------
// Die App bleibt oft tagelang offen. Beim Zurückkehren: neuer Tag → Seite neu zeichnen, anderes Fenster hat gespeichert oder neue Fassung → neu laden.
let drawnDay = '';
// Nicht stören: offene Übung oder Blatt, Einrichtung, angefangene Eingaben
const busy = () => overlayOpen() || !document.getElementById('session').hidden || (currentPath() || '').startsWith('/einrichtung')
  || [...view.querySelectorAll('input, textarea')].some(i => !['checkbox', 'radio', 'file'].includes(i.type) && i.value !== i.defaultValue);
function checkDay() {
  if (document.hidden || drawnDay === dayKey() || busy() || (currentPath() || '').startsWith('/generalprobe/')) return;
  refreshUnlocks(); updateSnap();
  render(currentPath() || '/heute');
}
// Auf die neue Fassung wechseln: nur beim Zurückkehren in die App und nur auf einer Hauptseite. Auf allen anderen Seiten kann etwas
// angefangen sein, das man der Seite nicht ansieht (Prüfung anlegen, Angaben ändern, Foto auswählen, Generalprobe vorbereiten).
const wechseln = e => neueFassung && !!e && e.type !== 'focus' && TABS.includes((currentPath() || '').split('/')[1]);
async function checkFresh(e) {
  checkDay();
  // Solange eine Generalprobe läuft oder eine Korrektur offen ist, lädt die App nie von selbst neu
  if (document.hidden || busy() || offeneArbeit() || !(wechseln(e) || await store.outdated()) || busy() || offeneArbeit()) return;
  await store.flushChanged(); // eigene Änderungen kommen dazu, nichts geht verloren
  location.reload();
}
function watch() {
  for (const [target, name] of [[document, 'visibilitychange'], [window, 'pageshow'], [window, 'focus']]) target.addEventListener(name, checkFresh);
  onOverlaysClosed(checkFresh); // war beim Zurückkehren etwas offen, wird es jetzt nachgeholt
  setInterval(checkDay, 60000);
  addEventListener('lumen-abgeglichen', e => {
    if (e.detail === 'ersetzt' && !overlayOpen() && !offeneArbeit()) location.reload(); // der echte Stand ist wieder da
    else syncOwn(store.state.own);
  });
  // Dauerhaften Speicher anfragen, damit der Browser den Fortschritt nicht von selbst löscht
  try { navigator.storage?.persist?.().then(ok => { store.persisted = ok; }).catch(() => {}); } catch { /* geht auch ohne */ }
}

const TABS = ['heute', 'karte', 'pruefen', 'album', 'profil', 'eltern'];
// Seiten ohne eigenen Tab: welcher Tab leuchtet
const TAB_OF = { ergebnis: 'heute', kennenlernen: 'heute', flamme: 'heute', fokus: 'heute', wiederholen: 'karte', pruefung: 'pruefen', modul: 'pruefen', fahrplan: 'pruefen', generalprobe: 'pruefen', spickzettel: 'pruefen', angaben: 'profil', einstellungen: 'profil', erweitert: 'profil', rueckblick: 'profil', stoff: 'profil', hilfe: 'profil', duell: 'profil', fehler: 'profil', suche: 'profil' };
// Alte Adressen
const ALIAS = { zap: 'pruefen', mehr: 'profil' };
// Alle Seiten: Name in der Adresse (#/name/arg/sub) → zeichnet in view
const PAGES = {
  heute: a => renderHome(view, a), ergebnis: () => renderResult(view), kennenlernen: () => renderKennen(view), flamme: () => renderFlame(view), fokus: () => renderFocus(view),
  karte: () => renderMap(view), wiederholen: a => renderRepeat(view, a),
  pruefen: () => { renderTrainer(view); addHelp('pruefen', 1); }, pruefung: a => { renderExamEdit(view, a); addHelp('arbeit', 1); }, modul: (a, sub) => renderModule(view, a, sub), fahrplan: () => renderPlan(view), generalprobe: (a, sub) => (FAECHER.some(f => f[0] === a) ? renderProbe(view, a, sub) : renderGeneralprobe(view, a, sub)), spickzettel: a => renderSpick(view, a),
  album: () => { renderAlbum(view, { openSheet }); addHelp('album', 1); },
  profil: () => renderHub(view, ui), angaben: () => renderProfile(view), einstellungen: a => renderSettings(view, a), erweitert: a => renderAdvanced(view, a),
  rueckblick: () => renderWeek(view), stoff: (a, sub) => (a ? renderOwnTopic(view, a, sub) : renderOwn(view)), fehler: () => renderMistakes(view), suche: a => renderSearch(view, a || ''),
  hilfe: () => renderHelp(view), duell: a => renderDuel(view, a, ui), einrichtung: a => (needsSetup() && vorDerErstenFrage() ? renderHinweis(view, () => render(currentPath())) : renderSetup(view, a)), eltern: () => renderParents(view),
};
function go(tab, arg) { navigate('/' + tab + (arg ? '/' + encodeURIComponent(arg) : '')); }

function render(path) {
  const [, tabRaw, argRaw, sub] = path.split('/');
  const name = ALIAS[tabRaw] || tabRaw;
  const tab = Object.hasOwn(PAGES, name) ? name : 'heute';
  // Ohne Einrichtung gibt es nur Duell und Einrichtung (z. B. nach einem Duell-Link beim allerersten Start)
  if (needsSetup() && tab !== 'einrichtung' && tab !== 'duell') { navigate('/einrichtung', { replace: true }); return; }
  drawnDay = dayKey();
  let arg; try { arg = argRaw ? decodeURIComponent(argRaw) : undefined; } catch { arg = undefined; }
  document.body.classList.toggle('kid', kidMode());
  destroyMap();
  // Kinder haben „Eltern“ statt „Profil“
  let lit = TAB_OF[tab] || tab;
  if (kidMode() && lit === 'profil') lit = 'eltern'; else if (!kidMode() && lit === 'eltern') lit = 'profil';
  tabbar.querySelectorAll('.tab').forEach(b => { const on = b.dataset.tab === lit; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  tabbar.classList.toggle('on-dark', tab === 'karte');
  view.className = 'view' + (tab === 'karte' ? ' full' : '');
  view.innerHTML = '';
  window.scrollTo(0, 0);
  const ohneLeiste = tab === 'einrichtung' || tab === 'kennenlernen';
  tabbar.hidden = ohneLeiste;
  PAGES[tab](arg, sub);
  if (!TABS.includes(tab) && !ohneLeiste && !view.querySelector('.back')) view.prepend(backBar('/heute', 'Start'));
}

// Kurze Hilfe beim ersten Öffnen (erscheint nur einmal)
function addHelp(key, pos = 0) {
  const tip = helpOnce(key);
  if (!tip) return;
  const box = view.firstElementChild || view;
  box.insertBefore(tip, box.children[pos] || null);
}
