// Generalprobe: die laufende Prüfung im Vollbild (#session). Tafel mit Zeiten, Reiter, Aufgaben, Uhr-Ansicht, Menü, Pause.
// Die Uhr wird immer neu aus den festen Zeitpunkten im Versuch berechnet (gp-uhr.js). setInterval dient nur der Anzeige.
import { h, syncInert, moveFocus } from './ui.js';
import { overlay } from './nav.js';
import { NS } from './ns.js';
import * as U from './gp-uhr.js';
import { speichern, setzeAktiv, aktiver, ladeVersuch } from './gp-versuch.js';
import { eintragFuer, profilFuer, ladeAufgaben, gutschreiben, dateiUrl, dateiBlob } from './gp-daten.js';
import { Aufnahme, tonLaden, tonFreigeben, signal, bildschirmAn, bildschirmAus } from './gp-ton.js';
import { extern, merk, uhr, rest, minuten, liste, knopf, absatz, dialog, teileFuer, reiterFuer, wahlFehlt, brauchtUebertragung, hoertZu, aufgabeEl, gruppenKopf, materialEl, heftKnopf } from './gp-bausteine.js';

const STUFEN = 5; // Schriftgrößen gp-fs-0 bis gp-fs-4
export const SPERRE_AUS = 'Schalte die automatische Sperre aus: Einstellungen → Anzeige & Helligkeit → Automatische Sperre → Nie.';
let offen = false; // es läuft immer nur eine Probe

// Spielbare Adresse der Aufnahme: zuerst über den Service Worker, sonst direkt aus dem Speicher. '' = lädt nicht
export async function aufnahmeUrl(eintrag, datei, version) {
  for (const weg of [() => dateiUrl(eintrag, datei), async () => URL.createObjectURL(await dateiBlob(eintrag, datei))]) {
    let u = '';
    try { u = await weg(); if (await tonLaden(u, { version })) return u; } catch { /* nächster Weg */ }
    if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  }
  return '';
}

// Nach dem Ende: Lernzeit gutschreiben, nächsten Stand setzen, Probe freigeben. Darf mehrmals laufen.
export async function nachDemEnde(v, probe, P) {
  if (!v.gutschrift) { gutschreiben(v, U.lernMinuten(v, P)); v.gutschrift = true; }
  U.naechsterStand(v, brauchtUebertragung(v, probe));
  const ok = await speichern(v), a = await aktiver();
  if (a && a.id === v.id) await setzeAktiv(null);
  return ok;
}

export async function oeffneLauf(v) {
  if (offen) return;
  offen = true;
  const root = document.getElementById('session'), lauf = h('div', 'gp-lauf');
  let eintrag, probe, P, zu = false, takter = 0, freigabe = null, dlg = null;
  let aufnahme = null, tonAdresse = '', tonStand = '', tonText = '', tonKarte = null, uhrAnsicht = false, uhrEl = null, pauseEl = null, haupt = null, posTimer = 0;
  const gezeigt = new Set(); // Hinweise, die schon da waren
  const jetzt = () => Date.now();

  root.className = 'session gp-session'; root.replaceChildren(lauf); root.hidden = false;
  document.body.style.overflow = 'hidden';
  const fokusZurueck = moveFocus(root); syncInert();
  // Die Zurück-Geste öffnet nur das Menü. Ist es schon offen, schließt sie es wieder.
  const ov = overlay(() => { root.hidden = true; root.replaceChildren(); root.className = 'session'; document.body.style.overflow = ''; syncInert(); fokusZurueck(); offen = false; }, {
    confirm: () => { if (!zu) { if (dlg && dlg.offen) dlg.zu(); else menue(); } return false; },
  });
  const verlassen = pfad => { aufraeumen(); ov.close(() => extern.navigate(pfad, { replace: true })); };
  const sichern = () => speichern(v).then(ok => { if (!ok && !zu) melden('speicher', 'Speichern klappt gerade nicht. Lass die App offen.'); return ok; });

  // ---------- Laden ----------
  schrift(); voll('Die Prüfung lädt …');
  const sichtbar = () => { if (zu) return; if (document.hidden) { if (P && U.laeuft(v)) sichern(); merkePosition(); } else if (takter) takt(); };
  document.addEventListener('visibilitychange', sichtbar);
  lauf.addEventListener('click', tonFreigeben, { capture: true }); // sonst bleibt das leise Signal auf dem iPhone still
  window.addEventListener('pageshow', sichtbar);

  // Nur ein Fenster führt die Probe
  function sperre(nehmen) {
    if (!navigator.locks) return Promise.resolve(true);
    const einmal = opt => new Promise(res => {
      navigator.locks.request(NS + '-probe', opt, lock => { if (!lock) { res(false); return undefined; } res(true); return new Promise(r => { freigabe = r; }); })
        .catch(() => { res(false); if (!zu && P) { anhalten(); anderswo(); } });
    });
    if (nehmen) return einmal({ steal: true });
    // Ein gerade geschlossenes Fenster gibt die Sperre manchmal erst nach ein, zwei Sekunden frei. So lange noch mal fragen.
    const versuch = n => einmal({ ifAvailable: true }).then(ok => ok || (n <= 0 || zu ? false : new Promise(r => setTimeout(r, 300)).then(() => versuch(n - 1))));
    return versuch(10);
  }
  function anderswo() {
    voll('Die Probe läuft in einem anderen Fenster.', knopf('Hier weitermachen', 'btn primary wide', async () => {
      await sperre(true); const neu = await ladeVersuch(v.id);
      if (neu) v = neu;
      laden();
    }));
  }
  async function laden() {
    voll('Die Prüfung lädt …');
    try {
      eintrag = await eintragFuer(v);
      [probe, P] = await Promise.all([ladeAufgaben(eintrag), profilFuer(eintrag)]);
      if (!P) throw new Error('Profil fehlt');
    } catch {
      P = null;
      voll('Eine Datei fehlt. Die Uhr läuft weiter. Stell eine Verbindung her und versuch es noch mal.', knopf('Noch mal laden', 'btn primary wide', laden), knopf('Probe abbrechen', 'link danger', abbrechen1));
      return;
    }
    // Erst die Ton-Pause nachholen, dann die Fristen: Ohne Ton läuft keine Uhr
    U.tonUnterbrochen(v, jetzt());
    U.fortschreiben(v, P, jetzt());
    sichern();
    if (!U.laeuft(v)) { ende(); return; }
    if (v.nurWahl) for (const t of teileFuer(v, probe)) for (const g of t.gruppen) if (g.wahl) v.wahl[g.id] = v.nurWahl;
    zeichne();
    takter = setInterval(takt, 1000);
    if (hoertZu(v, probe)) tonVorbereiten();
    const dunkel = () => { if (zu || merk('schirm') === v.id) return; merk('schirm', v.id); melden('bildschirm', 'Der Bildschirm kann ausgehen. ' + SPERRE_AUS); };
    const an = await bildschirmAn(dunkel);
    if (!an.ok) dunkel();
  }
  function voll(text, ...knoepfe) {
    const d = h('div', 'gp-leer stack'); d.append(h('p', null, text), ...knoepfe);
    lauf.replaceChildren(d);
  }
  function anhalten() { clearInterval(takter); takter = 0; clearTimeout(posTimer); tonZu(); }
  function tonZu() { if (aufnahme) { const a = aufnahme; aufnahme = null; a.schliessen(); } if (tonAdresse.startsWith('blob:')) URL.revokeObjectURL(tonAdresse); tonAdresse = ''; }
  function aufraeumen() {
    zu = true; anhalten(); if (dlg) dlg.zu();
    document.removeEventListener('visibilitychange', sichtbar); window.removeEventListener('pageshow', sichtbar);
    breit.removeEventListener('change', reiterStand);
    bildschirmAus(); if (freigabe) freigabe();
  }
  async function ende() {
    anhalten(); zu = true; if (dlg) dlg.zu();
    voll('Die Prüfung ist zu Ende. Deine Antworten werden gespeichert.');
    merk('pos', null);
    await nachDemEnde(v, probe, P);
    verlassen('/generalprobe/versuch/' + v.id);
  }

  // ---------- Zeichnen ----------
  function zeichne() {
    lauf.replaceChildren();
    uhrEl = null; pauseEl = null;
    if (v.arbeitsweise === 'druck') uhrAnsicht = true;
    else { lauf.append(tafel()); haupt = h('div', 'gp-haupt'); lauf.append(haupt); teilSeite(); }
    if (uhrAnsicht) zeigeUhr();
    if (v.pause) zeigePause();
    zeiten();
  }
  const feld = {}; // Stellen, an denen die Uhr nur den Text austauscht
  function tafel() {
    const t = h('div', 'gp-tafel'), z = h('div', 'gp-tafel-zeiten'), k = h('div', 'gp-tafel-knoepfe');
    feld.teil1 = h('p'); feld.ende = h('p'); feld.rest = knopf('', 'gp-rest', restUmschalten); feld.rest.setAttribute('role', 'timer');
    z.append(feld.teil1, feld.ende);
    k.append(feld.rest, knopf('Uhr', 'gp-tafel-knopf', () => { uhrAnsicht = true; zeigeUhr(); zeiten(); }), knopf('Menü', 'gp-tafel-knopf', menue));
    t.append(z, k);
    return t;
  }
  const setz = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  function zeiten() {
    const n = jetzt(), t = U.tafel(v, P, n), r = U.restMs(v, n), aus = !!merk('restAus');
    const abgabe = t.teil1Bis != null ? `Teil 1 abgeben bis ${uhr(t.teil1Bis)}` : v.stand === 'teil1' && P.teil1Ende === 'ton' ? 'Teil 1 endet mit der Aufnahme' : '';
    const schluss = `Ende ${t.etwa ? 'etwa ' : ''}${uhr(t.ende)}`, zeit = r == null ? '' : aus ? 'Rest zeigen' : rest(r);
    for (const f of [feld, uhrFeld]) { setz(f.teil1, abgabe); setz(f.ende, schluss); if (f.teil1) f.teil1.hidden = !abgabe; }
    if (feld.rest) { setz(feld.rest, zeit); feld.rest.hidden = !zeit; feld.rest.setAttribute('aria-label', aus ? 'Restzeit zeigen' : `Restzeit ${zeit}, tippen blendet sie aus`); }
    if (uhrFeld.gross) { setz(uhrFeld.gross, r == null ? '' : aus ? '' : rest(r)); uhrFeld.gross.hidden = r == null || aus; uhrFeld.knopf.hidden = r == null; setz(uhrFeld.knopf, aus ? 'Restzeit zeigen' : 'Restzeit ausblenden'); setz(uhrFeld.jetzt, `Es ist ${uhr(n)} Uhr`); }
    if (v.pause) setz(uhrFeld.pause, schluss.replace('Ende', 'Neues Ende'));
  }
  function restUmschalten() { merk('restAus', merk('restAus') ? null : true); zeiten(); }
  function schrift(neu) {
    const s = Math.min(STUFEN - 1, Math.max(0, neu ?? merk('schrift') ?? 1));
    if (neu != null) merk('schrift', s);
    for (let i = 0; i < STUFEN; i++) lauf.classList.toggle('gp-fs-' + i, i === s);
    return s;
  }

  // ---------- Takt ----------
  function takt() {
    if (zu || !P) return;
    const n = jetzt(), davor = v.stand, frist = davor === 'teil1' && v.fristen.teil1 != null ? v.fristen.teil1 : v.fristen.ende;
    if (U.fortschreiben(v, P, n)) { if (n - frist < 5000) klang(); sichern(); wechsel(); return; }
    zeiten();
    if (!v.pause) hinweise(n);
  }
  const klang = () => { if (!merk('tonAus')) signal(); };
  // Ein Teil ist zu: nächsten Teil zeigen oder die Prüfung beenden
  function wechsel() {
    if (v.stand !== 'teil1') tonZu();
    if (dlg) dlg.zu();
    if (!U.laeuft(v)) { ende(); return; }
    merk('pos', null);
    zeichne();
    root.focus({ preventScroll: true });
  }
  function hinweise(n) {
    const vor = probe.fach === 'testlauf' ? 1 : 10, r = U.restMs(v, n);
    const von = v.stand === 'teil2' && v.abgaben.teil1 != null ? v.abgaben.teil1 : v.start, frist = v.stand === 'teil1' && v.fristen.teil1 != null ? v.fristen.teil1 : v.fristen.ende;
    if (r != null && r > 0 && r <= vor * U.MIN && frist - von > vor * U.MIN) melden('frist-' + v.stand, `Noch ${minuten(Math.ceil(r / U.MIN))} bis ${v.stand === 'teil1' && v.umfang === 'komplett' ? 'zur Abgabe von Teil 1' : 'zum Ende'}.`);
    // Deutsch: nach der Auswahlzeit ohne Wahl
    if (probe.fach === 'deutsch' && v.stand === 'teil2' && !v.nurWahl && wahlFehlt(v, probe)) {
      const pause = v.pausen.reduce((s, p) => s + Math.max(0, p.bis - Math.max(p.von, von)), 0);
      if (n - von - pause >= P.minuten.auswahl * U.MIN) melden('wahl', v.arbeitsweise === 'druck' ? `Die ${P.minuten.auswahl} Minuten Auswahlzeit sind um.` : `${P.minuten.auswahl} Minuten sind um. Entscheide dich jetzt für eine Schreibaufgabe.`);
    }
  }
  function melden(id, text) {
    if (gezeigt.has(id)) return;
    gezeigt.add(id);
    lauf.querySelectorAll(':scope > .gp-meldung').forEach(e => e.remove());
    const m = h('div', 'gp-meldung'), x = knopf('×', 's-close', () => m.remove());
    m.setAttribute('role', 'status'); x.setAttribute('aria-label', 'Hinweis schließen');
    m.append(h('p', null, text), x); lauf.append(m);
  }

  // ---------- Aufgaben und Material ----------
  const breit = matchMedia('(min-width: 900px)');
  let teil = null, reiter = [], tafeln = {}, tabs = {}, pos = null;
  breit.addEventListener('change', reiterStand);
  const mitTonStart = () => P.teil1Ende === 'ton' && v.stand === 'teil1' && !(v.ton && v.ton.gestartet);

  function teilSeite() {
    const nr = v.stand === 'teil1' ? 1 : 2;
    teil = teileFuer(v, probe).find(t => t.nr === nr);
    // In Englisch beginnt alles mit der Aufnahme. Vorher bleiben die Aufgaben zu.
    if (mitTonStart()) { const d = h('div', 'gp-leer stack'); tonKarte = h('div', 'gp-ton'); d.append(h('h2', null, `Teil 1: ${teil.titel}`), h('p', null, 'Die Aufgaben erscheinen, sobald die Aufnahme läuft.'), tonKarte); haupt.replaceChildren(d); zeigeTon(); return; }
    reiter = reiterFuer([teil], probe); tafeln = {}; tabs = {};
    const alt = merk('pos');
    pos = alt && alt.v === v.id && alt.teil === nr ? alt : { v: v.id, teil: nr, tab: 'aufgaben', mat: reiter.length ? reiter[0].id : '', y: {} };
    const leiste = h('div', 'gp-reiter'), flaeche = h('div', 'gp-flaeche' + (reiter.length ? ' gp-mit-material' : ''));
    leiste.setAttribute('role', 'tablist'); leiste.setAttribute('aria-label', 'Aufgaben und Materialien');
    for (const r of [{ id: 'aufgaben', name: 'Aufgaben' }, ...reiter]) {
      const b = knopf(r.name, 'gp-reiter-knopf' + (r.id === 'aufgaben' ? ' gp-nur-schmal' : ''), () => oeffne(r.id)), p = h('div', 'gp-tafelbild' + (r.id === 'aufgaben' ? ' gp-aufgaben' : ''));
      b.setAttribute('role', 'tab'); b.id = 'gp-tab-' + r.id; b.setAttribute('aria-controls', 'gp-feld-' + r.id);
      b.onkeydown = e => { const alle = [...leiste.children].filter(x => x.offsetWidth), i = alle.indexOf(b) + ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] || 0); if (alle[i] && alle[i] !== b) { e.preventDefault(); alle[i].focus(); alle[i].click(); } };
      p.setAttribute('role', 'tabpanel'); p.id = 'gp-feld-' + r.id; p.setAttribute('aria-labelledby', b.id); p.tabIndex = -1;
      p.append(...(r.id === 'aufgaben' ? aufgabenSeite() : [materialEl(r.material, eintrag, probe)]));
      p.addEventListener('scroll', () => { pos.y[r.id] = Math.round(p.scrollTop); clearTimeout(posTimer); posTimer = setTimeout(merkePosition, 400); }, { passive: true });
      tabs[r.id] = b; tafeln[r.id] = p; leiste.append(b); flaeche.append(p);
    }
    leiste.hidden = !reiter.length;
    haupt.replaceChildren(leiste, flaeche);
    reiterStand();
    for (const id of Object.keys(tafeln)) if (pos.y[id]) tafeln[id].scrollTop = pos.y[id];
  }
  function oeffne(id) { pos.tab = id; if (id !== 'aufgaben') pos.mat = id; reiterStand(); merkePosition(); }
  function reiterStand() {
    if (!pos) return;
    for (const id of Object.keys(tafeln)) {
      const an = breit.matches ? id === pos.mat || id === 'aufgaben' : id === pos.tab;
      tafeln[id].classList.toggle('gp-an', an);
      tabs[id].setAttribute('aria-selected', String(breit.matches ? id === pos.mat : id === pos.tab)); tabs[id].tabIndex = an ? 0 : -1;
    }
    const b = tabs[breit.matches ? pos.mat : pos.tab]; if (b) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function merkePosition() { if (pos && !zu) merk('pos', pos); }

  const eingabe = a => ({
    lies: () => v.antworten[a.id],
    schreib: x => {
      if (U.fortschreiben(v, P, jetzt())) { sichern(); wechsel(); return; } // Frist war gerade um
      v.antworten[a.id] = x; sichern();
    },
  });
  const spaeter = () => P.hilfsmittel.teil2.filter(x => !P.hilfsmittel.teil1.includes(x));
  function abgegebenText() {
    if (v.stand !== 'teil2' || v.umfang !== 'komplett') return '';
    return spaeter().length ? `Teil 1 ist abgegeben. Jetzt darfst du ${liste(spaeter())} holen.` : 'Teil 1 ist abgegeben.';
  }
  function aufgabenSeite() {
    const out = [];
    const text = abgegebenText();
    if (text) out.push(h('p', 'gp-kasten', text));
    if (v.stand === 'teil1' && hoertZu(v, probe)) { tonKarte = h('div', 'gp-ton'); out.push(tonKarte); zeigeTon(); } else tonKarte = null;
    out.push(h('h2', null, `Teil ${teil.nr}: ${teil.titel}`));
    // In der Mathe-Probe steht das schon im Kasten darüber
    if (teil.hinweis && !text.includes('Jetzt darfst')) out.push(absatz(teil.hinweis, 'muted'));
    for (const g of teil.gruppen) out.push(...(g.wahl ? wahlGruppe(g) : gruppe(g)));
    out.push(knopf(v.stand === 'teil1' ? 'Teil 1 abgeben' : 'Prüfung abgeben', 'btn wide gp-abgabe', abgeben));
    if (P.teil1Ende === 'ton' && v.stand === 'teil1') out.pop(); // schließt mit der Aufnahme
    return out;
  }
  function gruppe(g) {
    const k = gruppenKopf(g), m = (g.materialien || []).map(id => reiter.find(r => r.id === id)).filter(Boolean);
    if (probe.fach === 'englisch') k.lang = 'en';
    if (m.length) { const w = h('div', 'gp-springen'); w.append(...m.map(r => { const b = knopf(r.name, 'gp-taste', () => oeffne(r.id)); b.setAttribute('aria-label', `${r.name} öffnen`); return b; })); k.append(w); }
    return [k, ...g.aufgaben.map(a => aufgabeEl(a, probe, eintrag, a.eingabe === 'app' && a.format !== 'text' ? eingabe(a) : null))];
  }
  function wahlGruppe(g) {
    const kopf = h('div', 'gp-gruppe-kopf'), out = [kopf], tasten = [];
    kopf.append(h('h3', null, g.titel));
    if (v.nurWahl) return [kopf, ...gruppe(g.wahl[0])];
    if (g.hinweis) kopf.append(absatz(g.hinweis));
    const zeig = () => tasten.forEach(([b, w]) => { const an = v.wahl[g.id] === w.id; b.setAttribute('aria-pressed', String(an)); b.textContent = an ? 'Diese Aufgabe ist gewählt' : 'Diese Aufgabe wählen'; b.setAttribute('aria-label', `${w.titel}: ${b.textContent}`); });
    for (const w of g.wahl) {
      const s = h('section', 'gp-wahl'), b = knopf('', 'gp-opt gp-wahl-knopf', () => { v.wahl[g.id] = w.id; sichern(); zeig(); });
      tasten.push([b, w]);
      const [k, ...rest_] = gruppe(w);
      s.append(k, b, ...rest_); out.push(s);
    }
    zeig();
    return out;
  }

  // ---------- Uhr-Ansicht ----------
  const uhrFeld = {};
  function zeigeUhr() {
    if (uhrEl) uhrEl.remove();
    const druck = v.arbeitsweise === 'druck', teil1 = v.stand === 'teil1', nurTon = teil1 && P.teil1Ende === 'ton';
    uhrEl = h('div', 'gp-uhr');
    const oben = h('div', 'gp-uhr-oben'), mitte = h('div', 'gp-uhr-mitte'), unten = h('div', 'gp-uhr-unten');
    oben.append(h('p', null, `${eintrag.titel} · Teil ${teil1 ? 1 : 2}`), knopf('Menü', 'gp-tafel-knopf', menue));
    uhrFeld.gross = h('p', 'gp-uhr-gross'); uhrFeld.gross.setAttribute('role', 'timer'); uhrFeld.teil1 = h('p', 'gp-uhr-zeit'); uhrFeld.ende = h('p', 'gp-uhr-zeit'); uhrFeld.jetzt = h('p', 'gp-uhr-klein');
    uhrFeld.knopf = knopf('', 'link gp-uhr-klein', restUmschalten);
    mitte.append(uhrFeld.gross, uhrFeld.teil1, uhrFeld.ende, uhrFeld.jetzt, uhrFeld.knopf);
    const text = druck ? abgegebenText() : '';
    if (text) mitte.append(h('p', 'gp-uhr-hinweis', text));
    if (druck && teil1 && hoertZu(v, probe)) { tonKarte = h('div', 'gp-ton'); mitte.append(tonKarte); zeigeTon(); }
    if (!druck) unten.append(knopf('Zu den Aufgaben', 'btn wide', () => { uhrAnsicht = false; uhrEl.remove(); uhrEl = null; for (const k of Object.keys(uhrFeld)) delete uhrFeld[k]; if (haupt) haupt.inert = false; }));
    if (!nurTon) unten.append(knopf(teil1 ? 'Teil 1 abgeben' : 'Prüfung abgeben', 'btn wide', abgeben));
    uhrEl.append(oben, mitte, unten); lauf.append(uhrEl);
    if (haupt && !druck) haupt.inert = true;
    lauf.querySelectorAll(':scope > .gp-meldung').forEach(e => lauf.append(e)); // Hinweis bleibt oben
  }

  // ---------- Abgeben, Menü, Abbrechen ----------
  function frage(titel, inhalt, ja, tun, nein = 'Weiterarbeiten', extra = []) {
    if (dlg) dlg.zu();
    dlg = dialog(lauf, titel, inhalt, [knopf(ja, 'btn primary wide', () => { dlg.zu(); tun(); }), knopf(nein, 'btn wide', () => dlg.zu()), ...extra]);
  }
  function abgeben() {
    if (v.pause) return;
    if (v.stand === 'teil1') {
      frage('Teil 1 abgeben?', v.umfang === 'komplett' ? 'Danach kommst du nicht mehr zurück. Die übrige Zeit bekommst du für Teil 2.' : 'Danach ist die Probe zu Ende.', 'Teil 1 abgeben', () => { if (U.teil1Abgeben(v, P, jetzt())) { klang(); sichern(); wechsel(); } });
    } else frage('Prüfung abgeben?', (probe.teile.some(t => t.gruppen.some(g => g.wahl && !v.nurWahl && !v.wahl[g.id])) ? 'Du hast noch keine Schreibaufgabe gewählt. ' : '') + 'Danach kannst du nichts mehr ändern.', 'Prüfung abgeben', () => { if (U.pruefungAbgeben(v, P, jetzt())) { klang(); sichern(); wechsel(); } });
  }
  function abbrechen1() {
    if (dlg) dlg.zu();
    dlg = dialog(lauf, 'Probe abbrechen?', 'Dann gibt es keine Note. Beim nächsten Mal steht dort „Aufgaben schon gesehen“.', [
      knopf('Weitermachen', 'btn primary wide', () => dlg.zu()),
      knopf('Abbrechen', 'btn wide', () => {
        dlg.zu();
        dlg = dialog(lauf, 'Wirklich abbrechen?', 'Diese Probe lässt sich danach nicht fortsetzen.', [
          knopf('Nein, weitermachen', 'btn primary wide', () => dlg.zu()),
          knopf('Ja, Probe abbrechen', 'btn wide gp-gefahr', async () => {
            dlg.zu(); U.abbrechen(v, jetzt()); merk('pos', null);
            anhalten(); zu = true;
            if (U.laeuft(v)) v.stand = 'abgebrochen';
            // Ist inzwischen die Frist abgelaufen, gilt die Abgabe
            if (v.stand !== 'abgebrochen' && P) { ende(); return; }
            await speichern(v); await setzeAktiv(null);
            verlassen('/generalprobe');
          }),
        ]);
      }),
    ]);
  }
  function menue() {
    if (zu) return;
    if (!P) { abbrechen1(); return; }
    if (dlg) dlg.zu();
    const ansicht = h('div', 'gp-menue-ansicht'), gr = h('div', 'gp-schrift'), wert = h('span', 'small');
    const zeig = s => { wert.textContent = `Schriftgröße ${s + 1} von ${STUFEN}`; kleiner.disabled = s === 0; groesser.disabled = s === STUFEN - 1; };
    const kleiner = knopf('A−', 'gp-taste', () => zeig(schrift(schrift() - 1))), groesser = knopf('A+', 'gp-taste', () => zeig(schrift(schrift() + 1)));
    kleiner.setAttribute('aria-label', 'Schrift kleiner'); groesser.setAttribute('aria-label', 'Schrift größer');
    gr.append(kleiner, wert, groesser); zeig(schrift());
    const haken = (text, an, tun) => { const l = h('label', 'gp-haken'), i = h('input'); i.type = 'checkbox'; i.checked = an; i.onchange = () => tun(i.checked); l.append(i, h('span', null, text)); return l; };
    if (v.arbeitsweise !== 'druck') ansicht.append(gr);
    ansicht.append(haken('Restzeit zeigen', !merk('restAus'), an => { merk('restAus', an ? null : true); zeiten(); }), haken('Leiser Ton bei Abgabe und Ende', !merk('tonAus'), an => merk('tonAus', an ? null : true)));
    const heft = v.stand === 'teil1' ? 'heft-teil-1.pdf' : 'heft-teil-2.pdf';
    if (eintrag.dateien.includes(heft)) ansicht.append(heftKnopf(eintrag, heft));
    dlg = dialog(lauf, 'Menü', [], [
      knopf('Weiter', 'btn primary wide', () => dlg.zu()),
      ...(v.pause ? [] : [knopf('Notfall-Pause', 'btn wide', () => { dlg.zu(); pausieren(); })]),
      knopf('Abbrechen', 'btn wide gp-gefahr', abbrechen1), ansicht,
    ]);
  }

  // ---------- Pause ----------
  function pausieren() {
    if (aufnahme) aufnahme.halt();
    U.pauseBeginnen(v, 'notfall', jetzt());
    sichern();
    if (!U.laeuft(v)) { wechsel(); return; }
    zeigePause();
  }
  function zeigePause() {
    if (!v.pause) return;
    if (pauseEl) pauseEl.remove();
    pauseEl = h('div', 'gp-pause');
    const ton = U.tonOffen(v), d = h('div', 'gp-pause-innen stack');
    d.append(h('h2', null, v.pause.art === 'ton' ? 'Die Aufnahme ist angehalten' : 'Notfall-Pause'), h('p', null, `Seit ${uhr(v.pause.von)} Uhr. Die Zeit steht, alle Fristen verschieben sich.`));
    uhrFeld.pause = h('p', 'strong'); d.append(uhrFeld.pause);
    if (ton) { pauseEl.tonKnopf = knopf('Aufnahme fortsetzen', 'btn primary wide', weiterMitTon); pauseEl.tonText = h('p', 'small'); d.append(pauseEl.tonText, pauseEl.tonKnopf); } else d.append(knopf('Weiter', 'btn primary wide', weiter));
    d.append(h('p', 'muted small', 'An der Probe steht danach „mit Pause“.'), knopf('Probe abbrechen', 'link danger', abbrechen1));
    pauseEl.append(d);
    lauf.classList.add('gp-verdeckt'); lauf.append(pauseEl);
    zeigeTon(); zeiten();
  }
  function pauseWeg() { lauf.classList.remove('gp-verdeckt'); if (pauseEl) pauseEl.remove(); pauseEl = null; delete uhrFeld.pause; zeiten(); }
  function weiter() { U.pauseBeenden(v, jetzt()); sichern(); pauseWeg(); takt(); }

  // ---------- Aufnahme ----------
  async function tonVorbereiten() {
    if (zu || v.stand !== 'teil1' || (v.ton && v.ton.fertig != null)) { zeigeTon(); return; }
    tonZu(); tonStand = 'laedt'; tonText = ''; zeigeTon();
    try {
      const adresse = await aufnahmeUrl(eintrag, probe.ton.datei, v.inhalt);
      if (!adresse) throw new Error('Ton lädt nicht');
      tonAdresse = adresse;
      if (zu || v.stand !== 'teil1') { tonZu(); return; }
      aufnahme = new Aufnahme({ url: adresse, stelle: v.ton ? v.ton.stelle : 0, beiStelle, beiEnde, beiStopp });
      tonStand = 'bereit';
    } catch { tonStand = 'fehler'; }
    zeigeTon();
  }
  // start() und weiter() hängen direkt am Fingertipp
  async function abspielen(art) {
    const a = aufnahme, e = await a[art]();
    if (zu || a !== aufnahme) return false;
    if (e.ok) { tonText = ''; return true; }
    if (['erlaubnis', 'unterbrochen'].includes(e.grund)) tonText = 'Das hat nicht geklappt. Tippe noch mal.'; else tonStand = 'fehler';
    zeigeTon();
    return false;
  }
  async function tonStart() {
    if (!aufnahme) return;
    const verdeckt = mitTonStart();
    if (!await abspielen('start')) return;
    U.tonStelle(v, aufnahme.stelle, jetzt()); if (aufnahme.dauer) v.ton.dauer = aufnahme.dauer;
    sichern();
    if (verdeckt && v.arbeitsweise !== 'druck') teilSeite(); // jetzt erscheinen die Aufgaben
    zeigeTon(); zeiten();
  }
  async function weiterMitTon() {
    if (!aufnahme) { tonVorbereiten(); return; }
    if (tonStand === 'fehler') { await tonVorbereiten(); return; }
    if (await abspielen('weiter')) { weiter(); zeigeTon(); }
  }
  function beiStelle(s) {
    if (zu || v.pause || v.stand !== 'teil1') return;
    U.tonStelle(v, s, jetzt()); if (aufnahme && aufnahme.dauer) v.ton.dauer = aufnahme.dauer;
    sichern(); zeigeTon();
  }
  function beiStopp() {
    if (zu || !U.tonOffen(v) || v.pause) return;
    U.pauseBeginnen(v, 'ton', jetzt()); sichern();
    if (!U.laeuft(v)) wechsel(); else zeigePause();
  }
  function beiEnde() {
    if (zu) return;
    const davor = v.stand, verdeckt = !!v.pause;
    if (!U.tonFertig(v, P, jetzt())) return;
    tonZu();
    if (verdeckt) pauseWeg();
    sichern();
    if (v.stand !== davor) { klang(); wechsel(); } else zeigeTon();
  }
  function zeigeTon() {
    if (pauseEl && pauseEl.tonKnopf) {
      const fehler = tonStand === 'fehler';
      pauseEl.tonKnopf.disabled = tonStand === 'laedt' || !tonStand;
      setz(pauseEl.tonKnopf, fehler ? 'Aufnahme noch mal laden' : 'Aufnahme fortsetzen');
      setz(pauseEl.tonText, fehler ? 'Die Aufnahme lädt nicht. Prüf deine Verbindung.' : tonStand === 'bereit' ? tonText || 'Die Aufnahme läuft an derselben Stelle weiter.' : 'Die Aufnahme lädt …');
    }
    if (!tonKarte) return;
    const t = v.ton || {}, laeuft = t.gestartet && t.fertig == null, art = t.fertig != null ? 'fertig' : laeuft ? 'laeuft' : tonStand;
    if (tonKarte.dataset.art !== art) {
      tonKarte.dataset.art = art; tonKarte.replaceChildren();
      if (art === 'fertig') tonKarte.append(h('p', null, 'Die Aufnahme ist zu Ende.'));
      else if (art === 'laeuft') { const p = h('p', 'strong', 'Die Aufnahme läuft'); tonKarte.stand = h('p', 'small gp-ton-zeit'); tonKarte.append(p, tonKarte.stand); }
      else if (art === 'bereit') tonKarte.append(h('p', 'small', 'Über Lautsprecher hören. Kopfhörer sind in der Prüfung verboten.'), knopf('Aufnahme starten', 'btn primary wide', tonStart), h('p', 'small gp-ton-text'));
      else if (art === 'fehler') tonKarte.append(h('p', null, 'Die Aufnahme lädt nicht. Prüf deine Verbindung.'), knopf('Noch mal laden', 'btn wide', tonVorbereiten));
      else tonKarte.append(h('p', null, 'Die Aufnahme lädt …'));
    }
    if (art === 'bereit') setz(tonKarte.querySelector('.gp-ton-text'), tonText);
    if (art === 'laeuft' && tonKarte.stand) setz(tonKarte.stand, t.dauer ? `Noch ${rest(Math.max(0, t.dauer - t.stelle) * 1000)}` : '');
  }

  // Erst hier starten: Alles oben muss schon angelegt sein
  if (await sperre(false)) await laden(); else anderswo();
}
