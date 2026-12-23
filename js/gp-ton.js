// Generalprobe, Ton: Aufnahme abspielen, anhalten und an derselben Stelle fortsetzen, leises Signal, Bildschirm anlassen.
// Es gibt genau ein <audio>-Element für die ganze App. Einmal angetippt, darf es auf dem iPhone auch ohne neuen Tipp weiterlaufen.
let el = null, chef = null;  // chef: die Aufnahme oder der Tontest, dem das Element gerade gehört
function element() {
  if (el) return el;
  el = document.createElement('audio');
  el.preload = 'auto';
  el.setAttribute('playsinline', '');
  document.body.append(el);
  return el;
}
const TESTTON = new URL('../content/generalprobe/tontest.mp3', import.meta.url).href;
const NAH = 0.3;       // Sekunden: so viel Abweichung ist noch kein Sprung, und so nah am Ende gilt die Aufnahme als fertig
const STEHT = 3000;    // Millisekunden ohne Bewegung: Der Ton ist stehen geblieben
const LADEN = 12000;   // Millisekunden, die der Start höchstens warten darf
const GRUND = { NotAllowedError: 'erlaubnis', NotSupportedError: 'format', AbortError: 'unterbrochen' };

// Liegt die Aufnahme vollständig im Speicher? url darf die Fassung (?v=…) schon enthalten oder eine Blob-Adresse sein.
export async function tonLaden(url, { version } = {}) {
  try {
    const u = new URL(url, document.baseURI);
    if (u.protocol === 'blob:') return (await (await fetch(u.href)).blob()).size > 0;
    if (version && !u.searchParams.has('v')) u.searchParams.set('v', version);
    const r = await caches.match(u.href);
    return !!r && r.status === 200 && (await r.blob()).size > 0;
  } catch { return false; }
}

// Kurzer Satz zum Einstellen der Lautstärke. Direkt im Fingertipp aufrufen. Ergebnis wie bei start(): { ok, grund }
export function tonTest() {
  tonFreigeben();
  if (chef && chef !== 'test') return Promise.resolve({ ok: false, grund: 'belegt' });
  const a = element();
  chef = 'test';
  a.muted = false;
  if (a.src !== TESTTON || a.error) a.src = TESTTON; else a.currentTime = 0;
  return mitFrist(a.play()).then(e => { if (!e.ok && chef === 'test') a.pause(); return e; });
}

// play() auswerten: { ok: true, grund: '' } oder { ok: false, grund: 'erlaubnis' | 'format' | 'unterbrochen' | 'zeit' | 'fehler' }
function mitFrist(versprechen) {
  let uhr;
  const zeit = new Promise(gut => { uhr = setTimeout(() => gut({ ok: false, grund: 'zeit' }), LADEN); });
  return Promise.race([Promise.resolve(versprechen).then(() => ({ ok: true, grund: '' }), e => ({ ok: false, grund: GRUND[e && e.name] || 'fehler' })), zeit]).finally(() => clearTimeout(uhr));
}

// ---------- Aufnahme ----------
// Stand: bereit → startet → laeuft → halt → startet … → ende, am Schluss zu.
export class Aufnahme {
  constructor({ url, stelle = 0, beiStelle = () => {}, beiEnde = () => {}, beiStopp = () => {} }) {
    if (chef instanceof Aufnahme) chef.schliessen();
    chef = this;
    this.url = new URL(url, document.baseURI).href;
    this.ruf = { beiStelle, beiEnde, beiStopp };
    this.stand = 'bereit';
    this.s = Math.max(0, Number(stelle) || 0);  // letzte sichere Stelle in Sekunden
    this.t = performance.now();                 // wann sie gemessen wurde
    this.ziel = null; this.mal = 0;             // eigener Sprung unterwegs: dorthin, und wie oft schon versucht
    this.gemeldet = -1; this.ruhig = 0; this.schonzeit = 0; this.warte = [];
    this.weg = new AbortController();
    const a = this.a = element(), hoer = (wo, was, fn) => wo.addEventListener(was, fn, { signal: this.weg.signal });
    a.pause();
    hoer(a, 'loadedmetadata', () => this.#platzieren());
    hoer(a, 'seeking', () => this.#sprung());
    hoer(a, 'seeked', () => this.#sprung(true));
    hoer(a, 'timeupdate', () => this.#takt());
    hoer(a, 'play', () => this.#fremderStart());
    hoer(a, 'playing', () => this.#fremderStart());
    hoer(a, 'pause', () => this.#pause());
    hoer(a, 'ended', () => this.#ended());
    hoer(a, 'error', () => { if (this.stand === 'laeuft') this.#stopp(); });
    hoer(a, 'ratechange', () => { if (a.playbackRate !== 1) a.playbackRate = 1; });
    hoer(document, 'visibilitychange', () => { if (this.stand !== 'laeuft') return; this.#merken(); if (a.paused && !a.ended) this.#stopp(); else this.#melden(true); });
    hoer(window, 'pagehide', () => { if (this.stand !== 'laeuft') return; this.#merken(); this.#melden(true); });
    this.wache = setInterval(() => this.#wachen(), 500);
    this.#laden();
    knoepfe(true);
  }

  get stelle() { this.#merken(); return this.s; }
  get dauer() { return chef === this && Number.isFinite(this.a.duration) ? this.a.duration : 0; }

  // Beide direkt im Fingertipp aufrufen. Klappt es nicht, meldet nur das Ergebnis den Grund, beiStopp kommt dann nicht.
  start() { return this.#spielen(); }
  weiter() { return this.#spielen(); }

  // Gewollter Halt, zum Beispiel für die Notfall-Pause
  halt() {
    if (this.stand !== 'laeuft' && this.stand !== 'startet') return this.s;
    this.#merken();
    this.stand = 'halt';
    this.a.pause();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    this.#melden(true);
    return this.s;
  }

  schliessen() {
    if (this.stand === 'zu') return;
    this.halt();
    this.stand = 'zu';
    clearInterval(this.wache); clearTimeout(this.neu);
    this.weg.abort();
    this.warte.splice(0).forEach(gut => gut());
    if (chef !== this) return;
    chef = null;
    this.a.removeAttribute('src'); this.a.load(); this.a.muted = false;
    knoepfe(false);
  }

  #laden() {
    this.platziert = false; this.ziel = null;
    this.a.defaultPlaybackRate = 1;
    this.a.src = this.url;
    this.a.load();
  }

  #spielen() {
    const a = this.a;
    if (this.stand === 'zu' || chef !== this) return Promise.resolve({ ok: false, grund: 'geschlossen' });
    if (this.stand === 'ende' || this.stand === 'laeuft') return Promise.resolve({ ok: true, grund: '' });
    if (this.stand === 'startet') return this.lauf;
    if (this.#amEnde()) { this.#fertig(); return Promise.resolve({ ok: true, grund: '' }); }
    this.stand = 'startet';
    if (a.error || a.networkState === 3 || (!this.platziert && a.readyState > 0)) this.#laden();
    // Nach einem Anruf kann das Element woanders stehen als gemerkt
    if (this.platziert && this.ziel === null && Math.abs(a.currentTime - this.s) > 0.05) this.#setzen(this.s);
    // Das iPhone lädt oft erst nach dem Tipp. Bis die Stelle stimmt, bleibt es stumm, sonst hört man kurz den Anfang.
    a.muted = !this.platziert || this.ziel !== null;
    const los = a.play(), bereit = new Promise(gut => { if (a.muted) this.warte.push(gut); else gut(); });
    this.lauf = mitFrist(Promise.all([los, bereit])).then(e => {
      if (this.stand !== 'startet') return this.stand === 'ende' ? { ok: true, grund: '' } : { ok: false, grund: 'unterbrochen' };
      if (e.ok && a.paused && !a.ended) e = { ok: false, grund: 'unterbrochen' };
      if (!e.ok) { this.stand = 'halt'; a.pause(); if (e.grund === 'zeit') this.#laden(); return e; }
      this.stand = 'laeuft';
      if (!a.seeking && a.currentTime < this.s + 2) this.s = Math.max(this.s, a.currentTime);
      this.t = performance.now(); this.ruhig = 0;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      this.#melden(true);
      return e;
    });
    return this.lauf;
  }

  // Erst wenn die Länge bekannt ist, darf gesprungen werden
  #platzieren() {
    if (this.platziert) return;
    this.platziert = true;
    if (this.#amEnde() && this.stand === 'startet') { this.#fertig(); return; }
    if (this.s > 0.05) this.#setzen(this.s); else this.#angekommen();
  }
  #setzen(s) {
    // Kann der Browser hier nicht springen, nicht endlos versuchen
    if (++this.mal > 6) { this.ziel = null; this.mal = 0; if (this.stand === 'laeuft') this.#stopp(); else { this.platziert = false; this.a.pause(); } return; }
    this.ziel = this.dauer ? Math.min(s, this.dauer) : s;
    this.a.currentTime = this.ziel;
  }
  #angekommen() {
    this.ziel = null; this.mal = 0; this.t = performance.now(); this.ruhig = 0;
    this.a.muted = false;
    this.warte.splice(0).forEach(gut => gut());
  }

  // Wo müsste der Ton jetzt ungefähr sein? Mehr als 1,5 Sekunden ohne Meldung rechnen wir nicht mit.
  #soll() { return this.s + (this.stand === 'laeuft' ? Math.min(1.5, (performance.now() - this.t) / 1000) : 0); }
  // Jeder Sprung, den die App nicht selbst gesetzt hat, geht zurück auf die alte Stelle
  #sprung(fertig) {
    if (this.stand === 'ende' || !this.platziert) return;
    const ist = this.a.currentTime;
    if (this.ziel !== null) {
      if (Math.abs(ist - this.ziel) > NAH) this.#setzen(this.ziel);
      else if (fertig) { this.s = Math.min(this.s, this.ziel); this.#angekommen(); }
      return;
    }
    if (ist < this.s - NAH || ist > this.#soll() + NAH) { if (this.dauer && ist >= this.dauer - NAH) this.schonzeit = performance.now() + 1500; this.#setzen(this.s); }
  }

  // Stelle übernehmen, wenn sie zum bisherigen Lauf passt. false: Der Ton ist gesprungen
  #merken() {
    const a = this.a, jetzt = performance.now();
    if (this.stand !== 'laeuft' || chef !== this || a.seeking || this.ziel !== null || a.error) return true;
    const ist = a.currentTime;
    if (ist < this.s - NAH || ist > this.s + (jetzt - this.t) / 1000 + 1.5) return false;
    if (ist > this.s + 0.01) { this.t = jetzt; this.ruhig = 0; }
    this.s = Math.max(this.s, ist);
    return true;
  }
  #takt() {
    if (this.stand !== 'laeuft') return;
    if (!this.#merken()) { this.#setzen(this.s); return; }
    this.#melden();
  }
  #melden(sofort) {
    if (!sofort && Math.floor(this.s) === Math.floor(this.gemeldet)) return;
    if (this.s === this.gemeldet) return;
    this.gemeldet = this.s;
    this.ruf.beiStelle(Math.round(this.s * 100) / 100);
  }

  // Bleibt der Ton stehen, ohne dass der Browser eine Pause meldet? Mehrere Blicke, damit ein kurzes Einfrieren der Seite nicht zählt.
  #wachen() {
    if (this.stand !== 'laeuft') return;
    this.#takt();
    if (this.stand !== 'laeuft') return;
    this.ruhig++;
    if (this.a.paused && !this.a.ended) this.#pause();
    else if (this.ruhig >= 3 && performance.now() - this.t > STEHT) this.#stopp();
  }
  #pause() {
    // Am Ende kommt erst „pause“ und dann „ended“
    if (this.stand !== 'laeuft' || this.a.ended) return;
    this.#merken();
    // Nach einem Sprung ans Ende hält Safari an, obwohl wir schon zurückgesprungen sind
    if (performance.now() < this.schonzeit) this.#nochmal(); else this.#stopp();
  }
  #nochmal() {
    clearTimeout(this.neu);
    this.neu = setTimeout(() => {
      if (this.stand === 'laeuft' && this.a.paused) this.a.play().catch(() => this.#stopp());
    }, 120);
  }
  // Nach einem Anruf startet das iPhone manchmal von selbst wieder. Weiter geht es nur mit „Aufnahme fortsetzen“.
  #fremderStart() { if (this.stand !== 'laeuft' && this.stand !== 'startet') this.a.pause(); }

  #amEnde() { return this.dauer > 0 && this.s >= this.dauer - NAH; }
  #ended() {
    if (this.stand !== 'laeuft' && this.stand !== 'startet') return;
    // Echtes Ende nur, wenn der Ton wirklich bis hierher gelaufen ist, sonst war es ein Sprung ans Ende
    if (this.dauer - this.s - (performance.now() - this.t) / 1000 <= NAH + 0.2) { this.#fertig(); return; }
    this.schonzeit = performance.now() + 1500;
    this.#setzen(this.s);
    this.#nochmal();
  }
  #fertig() {
    if (this.stand === 'ende') return;
    this.stand = 'ende';
    this.a.pause();
    if (this.dauer) this.s = this.dauer;
    this.warte.splice(0).forEach(gut => gut());
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
    this.#melden(true);
    this.ruf.beiEnde();
  }
  #stopp() {
    if (this.stand !== 'laeuft') return;
    if (this.#amEnde()) { this.#fertig(); return; }
    this.stand = 'halt';
    this.a.pause();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    this.#melden(true);
    this.ruf.beiStopp();
  }
}

// Knöpfe auf dem Sperrbildschirm und am Kopfhörer: belegt, aber ohne Wirkung. Ohne eigene Belegung würde der Browser selbst springen.
function knoepfe(an) {
  if (!('mediaSession' in navigator)) return;
  const m = navigator.mediaSession;
  try { m.metadata = an ? new MediaMetadata({ title: 'Aufnahme' }) : null; } catch { /* dann ohne Titel */ }
  for (const k of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack']) {
    try { m.setActionHandler(k, an ? () => {} : null); } catch { /* kennt dieser Browser nicht */ }
  }
  if (!an) m.playbackState = 'none';
}

// ---------- Leises Signal für Abgabe und Ende ----------
let klang = null;
// Im ersten Fingertipp aufrufen, sonst bleibt signal() still
export function tonFreigeben() {
  try {
    const K = window.AudioContext || window.webkitAudioContext;
    if (!K) return false;
    if (!klang || klang.state === 'closed') klang = new K();
    if (klang.state !== 'running') klang.resume().catch(() => {});
    return true;
  } catch { return false; }
}
// Zwei weiche Töne, zusammen etwa eine Sekunde. Ergebnis: true, wenn sie gespielt wurden
export async function signal() {
  try {
    if (!klang) return false;
    if (klang.state !== 'running') await Promise.race([klang.resume(), new Promise(gut => setTimeout(gut, 400))]);
    if (klang.state !== 'running') return false;
    const t0 = klang.currentTime + 0.03;
    [[587.33, 0], [440, 0.28]].forEach(([hz, ab]) => {
      const ton = klang.createOscillator(), laut = klang.createGain(), t = t0 + ab;
      ton.type = 'sine'; ton.frequency.value = hz;
      laut.gain.setValueAtTime(0, t);
      laut.gain.linearRampToValueAtTime(0.09, t + 0.03);
      laut.gain.setTargetAtTime(0, t + 0.06, 0.14);
      ton.connect(laut).connect(klang.destination);
      ton.start(t); ton.stop(t + 0.9);
    });
    return true;
  } catch { return false; }
}

// ---------- Bildschirm anlassen ----------
let sperre = null, wunsch = false, nein = () => {};
// Ergebnis: { ok, grund }. beiAblehnung (freiwillig) meldet, wenn es später beim Zurückkehren nicht mehr klappt.
export async function bildschirmAn(beiAblehnung = () => {}) {
  wunsch = true; nein = beiAblehnung;
  return anfordern();
}
export async function bildschirmAus() {
  wunsch = false; nein = () => {};
  const s = sperre; sperre = null;
  try { if (s) await s.release(); } catch { /* war schon frei */ }
  return { ok: true, grund: '' };
}
async function anfordern() {
  if (sperre && !sperre.released) return { ok: true, grund: '' };
  if (!('wakeLock' in navigator)) return { ok: false, grund: 'fehlt' };
  try {
    const s = await navigator.wakeLock.request('screen');
    if (!wunsch || (sperre && !sperre.released)) { s.release().catch(() => {}); return { ok: wunsch, grund: wunsch ? '' : 'beendet' }; }
    sperre = s;
    // Beim Verbergen gibt das System die Sperre selbst frei. Passiert es sichtbar (zum Beispiel Stromsparen), Bescheid sagen.
    s.addEventListener('release', () => { if (wunsch && sperre === s && document.visibilityState === 'visible') nein({ ok: false, grund: 'entzogen' }); });
    return { ok: true, grund: '' };
  } catch (e) { return { ok: false, grund: e && e.name === 'NotAllowedError' ? 'abgelehnt' : 'fehler' }; }
}
document.addEventListener('visibilitychange', async () => {
  if (!wunsch || document.visibilityState !== 'visible') return;
  const e = await anfordern();
  if (!e.ok && wunsch) nein(e);
});
