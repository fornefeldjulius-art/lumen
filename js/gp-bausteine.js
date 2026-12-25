// Generalprobe: gemeinsame Bausteine der Oberfläche. Anzeige von Texten, Materialien und Aufgaben, Eingaben, Vollbild-Seiten.
import { h, syncInert, moveFocus, shareFile, toast } from './ui.js';
import { overlay, navigate, currentPath } from './nav.js';
import { NS } from './ns.js';
import { textStuecke, mitBelegen, dateiUrl, dateiBlob } from './gp-daten.js';
import { klar, zusammen, innen } from './gp-text.js';

// Verbindungen nach außen. Der Haupt-Agent setzt sie über anschluss() in gp-start.js.
export const extern = {
  melde: () => {}, backup: async () => {}, navigate,
  neuZeichnen: () => navigate(currentPath() || '/pruefen', { replace: true }),
};

// Kleine Einstellungen der Generalprobe, nur für dieses Gerät (Schriftgröße, Hinweise, die nur einmal kommen)
export function merk(name, wert) {
  const key = `${NS}.gp.${name}`;
  try {
    if (wert === undefined) return JSON.parse(localStorage.getItem(key));
    if (wert === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(wert));
  } catch { /* ohne Speicher gelten die Vorgaben */ }
  return wert === undefined ? null : wert;
}

// ---------- Texte und Zahlen ----------
export const FACHNAME = { deutsch: 'Deutsch', mathe: 'Mathe', englisch: 'Englisch', testlauf: 'Testlauf' };
export const FACHFOLGE = ['deutsch', 'englisch', 'mathe'];
export const UMFANG = { komplett: 'Komplett', teil1: 'Nur Teil 1', teil2: 'Nur Teil 2' };
export const uhr = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const rest = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000)), st = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, z = x => String(x).padStart(2, '0');
  return st ? `${st}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`;
};
export const punkte = n => (n === 1 ? '1 Punkt' : `${n} Punkte`);
export const vonPunkten = n => (n === 1 ? '1 Punkt' : `${n} Punkten`); // nach „von“ und „ab“
export const minuten = n => (n === 1 ? '1 Minute' : `${n} Minuten`);
export const tag = ms => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
export const liste = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1]);
export const istEn = probe => probe.fach === 'englisch';

export const knopf = (text, cls, onClick) => { const b = h('button', cls, text); b.type = 'button'; b.onclick = onClick; return b; };
export const absatz = (text, cls = null) => reich(h('p', cls), text);
// Text mit „**fett**“ und „*kursiv*“ anhängen
// Kleine hochgestellte Buchstaben wie in 2ⁿ sind am Handy kaum zu lesen: als echtes Hochzeichen setzen
const HOCHBUCHSTABEN = { ⁿ: 'n', ˣ: 'x', ᵗ: 't', ʸ: 'y', ᵃ: 'a', ᵏ: 'k' };
const hochgestellt = t => t.split(/([ⁿˣᵗʸᵃᵏ])/).filter(Boolean).map(x => (HOCHBUCHSTABEN[x] ? h('sup', null, HOCHBUCHSTABEN[x]) : x));
export function reich(el, roh) {
  const { text, stile } = klar(zusammen(roh == null ? '' : roh));
  let p = 0;
  for (const s of [...stile].sort((a, b) => a.von - b.von)) { el.append(...hochgestellt(text.slice(p, s.von)), h(s.stil, null, text.slice(s.von, s.bis))); p = s.bis; }
  el.append(...hochgestellt(text.slice(p)));
  return el;
}
export const mitZeilen = (text, probe, cls = null) => absatz(mitBelegen(text, probe), cls);

// ---------- Welche Aufgaben gehören zu diesem Versuch ----------
// Teile mit ihren Gruppen, nur was der Umfang erlaubt. nachher: Die nicht gewählte Schreibaufgabe in Deutsch bleibt verschlossen.
export function teileFuer(v, probe, nachher = false) {
  const nr = v.umfang === 'teil1' ? 1 : v.umfang === 'teil2' ? 2 : 0, zu = nachher && !istEn(probe);
  return probe.teile.filter(t => !nr || t.nr === nr).map(t => ({
    ...t, gruppen: t.gruppen.map(g => (!g.wahl ? g : { ...g, wahl: g.wahl.filter(w => (!v.nurWahl || w.id === v.nurWahl) && (!zu || v.wahl[g.id] === w.id)) })).filter(g => !g.wahl || g.wahl.length),
  }));
}
export const wahlen = teile => teile.flatMap(t => t.gruppen.filter(g => g.wahl));
export const aufgabenIn = (teile, v = null) => teile.flatMap(t => t.gruppen.flatMap(g => (g.wahl ? g.wahl.filter(w => !v || v.wahl[g.id] === w.id).flatMap(w => w.aufgaben) : g.aufgaben)));
// Was man nach der Prüfung einträgt: alles, was die App auswertet und was noch nicht in der App steht
export const zuUebertragen = (v, probe) => aufgabenIn(teileFuer(v, probe), null).filter(a => (v.arbeitsweise === 'druck' || a.eingabe === 'papier')
  && (a.auswertung === 'automatisch' || (a.format === 'rechnung' && (a.felder || []).length)));
export const wahlFehlt = (v, probe) => wahlen(teileFuer(v, probe)).some(g => !v.wahl[g.id]);
export const brauchtUebertragung = (v, probe) => v.arbeitsweise === 'druck' || probe.fach === 'mathe' || zuUebertragen(v, probe).length > 0 || wahlFehlt(v, probe);
export const hoertZu = (v, probe) => !!probe.ton && v.umfang !== 'teil2';

// ---------- Hefte ----------
const HEFT = { 'heft-teil-1.pdf': 'Heft Teil 1', 'heft-teil-2.pdf': 'Heft Teil 2' };
export const bogenName = (v, eintrag) => { const w = Object.values(v.wahl)[0]; return [w && `korrekturbogen-${w.toLowerCase()}.pdf`, 'korrekturbogen.pdf'].find(n => n && eintrag.dateien.includes(n)) || ''; };
export function heftKnopf(eintrag, datei, name = HEFT[datei]) {
  const b = knopf(`${name} (PDF)`, 'btn wide', async () => {
    b.disabled = true;
    try {
      const blob = await dateiBlob(eintrag, datei), titel = `${eintrag.titel} ${name}`;
      await shareFile(blob, titel + '.pdf', titel);
    } catch { toast('Das PDF lädt gerade nicht. Prüf deine Verbindung.'); }
    b.disabled = false;
  });
  return b;
}

// ---------- Material ----------
export function bild(eintrag, name, alt) {
  const w = h('div', 'gp-bild'), rahmen = h('div', 'gp-bild-rahmen'), gross = knopf('Größer zeigen', 'link gp-bild-knopf', () => { const an = w.classList.toggle('gp-gross'); gross.textContent = an ? 'Kleiner zeigen' : 'Größer zeigen'; });
  async function lade() {
    const img = h('img', 'gp-img'); img.alt = alt || '';
    let adresse = '';
    const weg = () => { if (adresse.startsWith('blob:')) URL.revokeObjectURL(adresse); };
    img.onload = weg;
    img.onerror = () => { weg(); fehler(); };
    rahmen.replaceChildren(img); w.replaceChildren(rahmen, wischHinweis(rahmen), gross);
    try { adresse = await dateiUrl(eintrag, name); img.src = adresse; } catch { fehler(); }
  }
  function fehler() {
    const c = h('div', 'gp-fehlt stack-s');
    c.append(h('p', null, 'Diese Grafik lädt nicht.'), knopf('Noch mal laden', 'btn small-btn', lade));
    w.replaceChildren(c);
  }
  lade();
  return w;
}
// Hinweis, solange rechts noch etwas versteckt ist
function wischHinweis(rahmen) {
  const p = h('p', 'muted small gp-wischen', 'Wisch nach links, dann siehst du den Rest.'); p.hidden = true;
  const zeig = () => { p.hidden = rahmen.scrollWidth <= rahmen.clientWidth + 4; };
  if (globalThis.ResizeObserver) { const o = new ResizeObserver(zeig); o.observe(rahmen); if (rahmen.firstElementChild) o.observe(rahmen.firstElementChild); }
  rahmen.addEventListener('scroll', () => p.classList.toggle('gp-am-ende', rahmen.scrollLeft + rahmen.clientWidth >= rahmen.scrollWidth - 4), { passive: true });
  return p;
}
export function tabelle(t) {
  const w = h('div', 'gp-tab-rahmen'), tab = h('table', 'gp-tab'), kopf = h('tr');
  w.tabIndex = 0;
  for (const x of t.kopf || []) { const th = h('th'); th.scope = 'col'; kopf.append(reich(th, x)); }
  const k = h('thead'), b = h('tbody'); k.append(kopf);
  for (const z of t.zeilenDaten) { const r = h('tr'); for (const x of z) r.append(reich(h('td'), x)); b.append(r); }
  if ((t.kopf || []).length) tab.append(k);
  tab.append(b); w.append(tab);
  const d = h('div', 'stack-s'); d.append(w, wischHinweis(w));
  return d;
}
// Fließtext mit Zeilennummern. Jede fünfte Nummer steht am Rand in der Höhe, in der diese Zeile beginnt.
// Beginnt sie mitten in einer Bildschirmzeile, zeigt ein dünner Strich die Stelle.
export function textMitZeilen(material) {
  const box = h('div', 'gp-text'), marken = [];
  for (const stuecke of textStuecke(material)) {
    const p = h('p'), verse = stuecke.some(s => s.neu); // feste Zeilen, zum Beispiel im Gedicht
    let ziel = p;
    for (const [i, s] of stuecke.entries()) {
      if (verse && (!i || s.neu)) { ziel = h('span', 'gp-vers'); p.append(ziel); }
      const knoten = document.createTextNode(s.text);
      if (s.stil) { const e = h(s.stil); e.append(knoten); ziel.append(e); } else ziel.append(knoten);
      if (s.zeile && s.zeile % 5 === 0 && s.text) marken.push({ knoten, nr: h('span', 'gp-nr', String(s.zeile)), strich: h('span', 'gp-strich') });
    }
    box.append(p);
  }
  for (const m of marken) { m.nr.setAttribute('aria-hidden', 'true'); m.strich.setAttribute('aria-hidden', 'true'); box.append(m.nr, m.strich); }
  const ordnen = () => {
    if (!box.isConnected || !box.clientWidth) return;
    const oben = box.getBoundingClientRect(), links = parseFloat(getComputedStyle(box).paddingLeft) || 0, r = document.createRange();
    for (const m of marken) {
      r.setStart(m.knoten, 0); r.setEnd(m.knoten, 1);
      const alle = r.getClientRects(), q = alle[alle.length - 1];
      if (!q) continue;
      const x = q.left - oben.left, y = q.top - oben.top;
      m.nr.style.top = `${y}px`; m.nr.style.height = `${q.height}px`; m.nr.style.lineHeight = `${q.height}px`;
      m.strich.hidden = x < links + 4;
      m.strich.style.top = `${y}px`; m.strich.style.left = `${x - 2}px`; m.strich.style.height = `${q.height}px`;
    }
  };
  if (globalThis.ResizeObserver) new ResizeObserver(ordnen).observe(box); else { requestAnimationFrame(ordnen); }
  return box;
}
export function materialEl(m, eintrag, probe) {
  const s = h('section', 'gp-material'), en = istEn(probe);
  if (en) s.lang = 'en';
  s.append(h('h2', null, (m.reiter && m.reiter !== 'Text' ? m.reiter + ': ' : '') + m.titel));
  if (m.autor) s.append(h('p', 'muted small', m.autor + (m.jahr ? ` (${m.jahr})` : '')));
  if (m.vorspann) s.append(absatz(m.vorspann, 'gp-vorspann'));
  if (m.art === 'text') {
    s.append(textMitZeilen(m));
    if (!en) s.append(h('p', 'muted small', 'Die Zahlen am Rand sind Zeilennummern.' + ((m.absaetze || []).every(x => x.includes('\n')) ? '' : ' Ein Strich im Text zeigt, wo diese Zeile beginnt.')));
    if ((m.worte || []).length) {
      const d = h('dl', 'gp-worte');
      for (const [w, e] of m.worte) d.append(h('dt', null, w), h('dd', null, e));
      s.append(d);
    }
  } else if (m.art === 'grafik') s.append(bild(eintrag, m.datei, m.alt));
  else s.append(tabelle(m));
  if (m.quelle) s.append(h('p', 'muted gp-quelle', `${en ? 'Source' : 'Quelle'}: ${m.quelle}`));
  return s;
}
// Reiter für alle Materialien einer Reihe von Gruppen: [{ id, name, material }]
export function reiterFuer(teile, probe) {
  const out = [];
  for (const t of teile) for (const g of t.gruppen) for (const w of g.wahl || [g]) for (const mid of w.materialien || []) {
    if (!probe.materialien[mid] || out.some(x => x.id === mid)) continue;
    const m = probe.materialien[mid];
    out.push({ id: mid, name: m.reiter || 'Material', material: m, wahl: g.wahl ? w.id : '' });
  }
  // gleiche Namen unterscheiden
  for (const x of out) { const gleich = out.filter(y => y.material.reiter === x.material.reiter); if (gleich.length > 1) x.name = `${x.material.reiter} ${x.wahl || gleich.indexOf(x) + 1}`; }
  return out;
}

// ---------- Aufgaben ----------
const BUCHSTABE = i => String.fromCharCode(65 + i);
const wort = en => (en ? { ja: 'true', nein: 'false', beleg: 'Evidence from the text (quote)', punkt: n => (n === 1 ? '1 point' : `${n} points`) } : { ja: 'richtig', nein: 'falsch', beleg: 'Beleg aus dem Text (Zitat)', punkt: punkte });

export function aufgabeKopf(a, probe) {
  const k = h('div', 'gp-kopf');
  if (istEn(probe)) k.lang = 'en'; // sonst trennt das iPhone englische Wörter falsch
  k.append(h('span', 'gp-nummer', a.nr), reich(h('div', 'gp-auftrag'), a.auftrag), h('span', 'gp-punkte', wort(istEn(probe)).punkt(a.punkte)));
  return k;
}
// Was genau aufs Papier gehört, wenn es in der App nichts anzutippen gibt
function papierHinweis(a, w) {
  const was = { text: 'deinen Text', auswahl: 'den Buchstaben', mehrfach: 'die Buchstaben', ordnen: 'die Buchstaben in der richtigen Reihenfolge', zuordnen: 'zu jedem Punkt den Buchstaben', richtigfalsch: `zu jeder Aussage „${w.ja}“ oder „${w.nein}“` }[a.format] || 'deine Lösung';
  return `Schreib ${was}${a.beleg ? ' und den Beleg' : ''} auf Papier.`;
}
// Eine Aufgabe. eingabe: Objekt { lies(), schreib(antwort) } oder null (dann steht alles nur zum Lesen da)
export function aufgabeEl(a, probe, eintrag, eingabe, { hinweis = true } = {}) {
  const d = h('div', 'gp-aufgabe');
  d.dataset.aufgabe = a.id;
  if (istEn(probe)) d.lang = 'en';
  d.append(aufgabeKopf(a, probe));
  if (a.grafik) d.append(bild(eintrag, a.grafik, a.alt));
  if (a.tabelle) d.append(tabelle(a.tabelle));
  const f = eingabe ? felder(a, probe, eingabe) : statisch(a, probe);
  if (f) d.append(f);
  if (!eingabe && hinweis) { const p = h('p', 'gp-papier', papierHinweis(a, wort(istEn(probe)))); p.lang = 'de'; d.append(p); }
  return d;
}
// Aufgabe nur zum Lesen: Antworten, Aussagen und Lücken ohne Eingabe
function statisch(a, probe) {
  const w = wort(istEn(probe)), punktliste = (l, vor) => { const u = h('ul', 'gp-liste'); l.forEach((x, i) => { const li = h('li'); li.append(h('b', null, vor(i))); li.append(reich(h('span'), x.text)); u.append(li); }); return u; };
  switch (a.format) {
    case 'auswahl': case 'mehrfach': return punktliste(a.optionen, BUCHSTABE);
    case 'richtigfalsch': { const d = h('div', 'stack-s'); d.append(punktliste(a.aussagen, i => String(i + 1)), h('p', 'muted small', `${w.ja} / ${w.nein}`)); return d; }
    case 'zuordnen': { const d = h('div', 'gp-zwei'); d.append(punktliste(a.links, i => String(i + 1)), punktliste(a.rechts, BUCHSTABE)); return d; }
    case 'ordnen': return punktliste(a.elemente, BUCHSTABE);
    case 'einsetzen': { const d = h('div', 'stack-s'); if (a.woerter) d.append(h('p', 'gp-woerter', a.woerter.join(' · '))); const p = h('p', 'gp-luecken'); lueckentext(p, a.text, n => h('span', 'gp-luecke', `(${n})`)); d.append(p); return d; }
    default: return null;
  }
}
function lueckentext(p, text, luecke) {
  text.split(/\{\{(\d+)\}\}/).forEach((t, i) => { if (i % 2) p.append(luecke(t)); else reich(p, t); });
}
const ruhig = (el, label) => {
  for (const [k, w] of [['autocorrect', 'off'], ['autocapitalize', 'off'], ['autocomplete', 'off'], ['spellcheck', 'false']]) el.setAttribute(k, w);
  if (label) el.setAttribute('aria-label', label);
  return el;
};
export function textfeld(wert, label, aendern, { zeilen = 1, einzeilig = false, max = 1000, zahl = false } = {}) {
  const t = ruhig(h(einzeilig ? 'input' : 'textarea', 'gp-feld'), label);
  if (einzeilig) { t.type = 'text'; t.enterKeyHint = 'done'; } else t.rows = Math.max(2, zeilen);
  if (zahl) t.inputMode = 'decimal';
  t.maxLength = max; t.value = wert || '';
  t.addEventListener('input', () => aendern(t.value));
  return t;
}
// Zahlenfeld mit Tasten für Minus und Bruchstrich, die auf der Zahlentastatur des iPhones fehlen
export function zahlfeld(feld, wert, aendern) {
  const z = h('div', 'gp-zahl'), oben = h('span', 'gp-zahl-name', feld.label), zeile = h('div', 'gp-zahl-zeile');
  const inp = textfeld(wert, `${feld.label}${feld.einheit ? ' in ' + feld.einheit : ''}`, aendern, { einzeilig: true, max: 40, zahl: true });
  zeile.append(inp);
  if (feld.einheit) zeile.append(h('span', 'gp-einheit', feld.einheit));
  for (const [zeichen, name] of [['−', 'Minus'], ['/', 'Bruchstrich']]) {
    const b = knopf(zeichen, 'icon-btn', () => {
      const s = zeichen === '−' ? '-' : '/', p = inp.selectionStart ?? inp.value.length;
      inp.setRangeText(s, p, inp.selectionEnd ?? p, 'end'); inp.focus({ preventScroll: true });
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    b.setAttribute('aria-label', name);
    b.onpointerdown = b.onmousedown = e => e.preventDefault(); // das Feld behält den Fokus
    zeile.append(b);
  }
  z.append(oben, zeile);
  return z;
}
function felder(a, probe, ein) {
  const w = wort(istEn(probe)), d = h('div', 'gp-felder'), jetzt = () => ein.lies() || {}, setz = teil => ein.schreib({ ...jetzt(), ...teil });
  const kreuz = (text, buchstabe, an) => {
    const b = knopf('', 'gp-opt'); b.setAttribute('aria-pressed', String(an));
    b.append(h('span', 'gp-kreuz'), h('b', 'gp-buchstabe', buchstabe), reich(h('span', 'gp-opt-text'), text));
    return b;
  };
  const beleg = () => { if (!a.beleg) return; const l = h('label', 'gp-beleg'); l.append(h('span', 'small', w.beleg), textfeld(jetzt().beleg, w.beleg, x => setz({ beleg: x }), { zeilen: 2 })); d.append(l); };
  switch (a.format) {
    case 'auswahl': {
      const kn = a.optionen.map((o, i) => { const b = kreuz(o.text, BUCHSTABE(i), jetzt().w === o.id); b.onclick = () => { setz({ w: jetzt().w === o.id ? '' : o.id }); kn.forEach((x, n) => x.setAttribute('aria-pressed', String(jetzt().w === a.optionen[n].id))); }; return b; });
      d.append(...kn); beleg(); break;
    }
    case 'mehrfach': {
      const stand = h('p', 'muted small'), gewaehlt = () => jetzt().w || [], zaehl = () => { stand.textContent = `${gewaehlt().length} von ${a.anzahl} angekreuzt${gewaehlt().length > a.anzahl ? '. Zu viele Kreuze geben 0 Punkte.' : ''}`; }; stand.lang = 'de';
      d.append(...a.optionen.map((o, i) => { const b = kreuz(o.text, BUCHSTABE(i), gewaehlt().includes(o.id)); b.onclick = () => { const an = !gewaehlt().includes(o.id); setz({ w: an ? [...gewaehlt(), o.id] : gewaehlt().filter(x => x !== o.id) }); b.setAttribute('aria-pressed', String(an)); zaehl(); }; return b; }), stand);
      zaehl(); break;
    }
    case 'richtigfalsch':
      for (const s of a.aussagen) {
        const z = h('div', 'gp-rf'), kn = [true, false].map(x => {
          const b = knopf(x ? w.ja : w.nein, 'gp-taste', () => { const alt = jetzt().w || {}, neu = { ...alt }; if (alt[s.id] === x) delete neu[s.id]; else neu[s.id] = x; setz({ w: neu }); zeig(); });
          b.setAttribute('aria-label', `${s.text} ${x ? w.ja : w.nein}`); return b;
        }), zeig = () => kn.forEach((b, i) => b.setAttribute('aria-pressed', String((jetzt().w || {})[s.id] === !i)));
        const paar = h('div', 'gp-rf-tasten'); paar.append(...kn); z.append(reich(h('span'), (a.aussagen.length > 1 ? `${a.aussagen.indexOf(s) + 1}. ` : '') + s.text), paar); zeig(); d.append(z);
      }
      beleg(); break;
    case 'zuordnen': {
      const u = h('ul', 'gp-liste'); a.rechts.forEach((x, i) => { const li = h('li'); li.append(h('b', null, BUCHSTABE(i)), reich(h('span'), x.text)); u.append(li); }); d.append(u);
      for (const l of a.links) {
        const z = h('div', 'gp-zu'), reihe = h('div', 'gp-tasten'), kn = a.rechts.map((x, i) => { const b = knopf(BUCHSTABE(i), 'gp-taste', () => { const neu = { ...(jetzt().w || {}) }; if (neu[l.id] === x.id) delete neu[l.id]; else neu[l.id] = x.id; setz({ w: neu }); zeig(); }); b.setAttribute('aria-label', `${l.text}: ${BUCHSTABE(i)}, ${x.text}`); return b; });
        const zeig = () => kn.forEach((b, i) => b.setAttribute('aria-pressed', String((jetzt().w || {})[l.id] === a.rechts[i].id)));
        reihe.append(...kn); z.append(reich(h('span', 'strong'), l.text), reihe); zeig(); d.append(z);
      }
      break;
    }
    case 'ordnen': {
      const reihe = () => jetzt().w || [], kn = a.elemente.map((x, n) => { const b = knopf('', 'gp-opt', () => { setz({ w: reihe().includes(x.id) ? reihe().filter(i => i !== x.id) : [...reihe(), x.id] }); zeig(); }); b.append(h('span', 'gp-platz'), h('b', 'gp-buchstabe', BUCHSTABE(n)), reich(h('span', 'gp-opt-text'), x.text)); return b; });
      const zeig = () => kn.forEach((b, i) => { const p = reihe().indexOf(a.elemente[i].id); b.firstChild.textContent = p < 0 ? '' : String(p + 1); b.setAttribute('aria-pressed', String(p >= 0)); b.setAttribute('aria-label', `${BUCHSTABE(i)}: ${a.elemente[i].text}${p < 0 ? '' : `, Platz ${p + 1}`}`); });
      const t = h('p', 'muted small', 'Tippe in der richtigen Reihenfolge. Noch mal tippen nimmt die Nummer weg.'); t.lang = 'de';
      zeig(); d.append(...kn, t); break;
    }
    case 'zahl': case 'rechnung':
      for (const f of a.felder || []) d.append(zahlfeld(f, (jetzt().w || {})[f.id], x => setz({ w: { ...(jetzt().w || {}), [f.id]: x } })));
      break;
    case 'einsetzen': {
      if (a.woerter) d.append(h('p', 'gp-woerter', a.woerter.join(' · ')));
      const p = h('p', 'gp-luecken');
      lueckentext(p, a.text, n => {
        const wert = (jetzt().w || {})[n] || '', schreib = x => setz({ w: { ...(jetzt().w || {}), [n]: x } });
        if (!a.woerter) { const t = textfeld(wert, `Lücke ${n}`, schreib, { einzeilig: true, max: 80 }); t.classList.add('gp-feld-luecke'); return t; }
        const s = h('select', 'gp-feld gp-feld-luecke'); s.setAttribute('aria-label', `Lücke ${n}`);
        for (const x of ['', ...a.woerter]) { const o = h('option', null, x || '…'); o.value = x; s.append(o); }
        s.value = wert; s.onchange = () => schreib(s.value);
        return s;
      });
      d.append(p); break;
    }
    case 'kurz': d.append(textfeld(jetzt().t, `Antwort zu Aufgabe ${a.nr}`, x => setz({ t: x }), { zeilen: a.zeilen || 2, max: 2000 })); break;
    default: return null;
  }
  return d;
}

// ---------- Antworten und Lösungen als Text (nach der Prüfung) ----------
// Einheit hinter der Zahl, außer sie ist schon mit eingetippt
const ohneLuft = s => String(s).replace(/\s/g, '').toLowerCase();
const mitEinheit = (f, wert = '') => (f.einheit && !/[a-zäöü%€°²³]\s*$/i.test(wert) ? (f.einheit === '°' ? '' : '\u00a0') + f.einheit : '');
// Zeilen einer Antwort. w: Antwort oder richtige Lösung im gleichen Aufbau
export function antwortZeilen(a, w, probe) {
  const s = wort(istEn(probe)), opt = (l, id) => { const i = l.findIndex(x => x.id === id); return i < 0 ? '' : `${BUCHSTABE(i)}: ${l[i].text}`; };
  if (w == null || w === '') return [];
  switch (a.format) {
    case 'auswahl': return [opt(a.optionen, w)].filter(Boolean);
    case 'mehrfach': return w.map(id => opt(a.optionen, id));
    case 'richtigfalsch': return a.aussagen.map((x, i) => [x, a.aussagen.length > 1 ? `${i + 1}. ` : '']).filter(([x]) => x.id in w).map(([x, nr]) => `${nr}${x.text} → ${w[x.id] ? s.ja : s.nein}`);
    case 'zuordnen': return a.links.filter(x => w[x.id]).map(x => `${x.text} → ${opt(a.rechts, w[x.id])}`);
    case 'ordnen': return w.map((id, i) => `${i + 1}. ${opt(a.elemente, id)}`);
    case 'zahl': case 'rechnung': return (a.felder || []).filter(f => w[f.id]).map(f => `${f.label}: ${w[f.id]}${mitEinheit(f, w[f.id])}`);
    case 'einsetzen': return Object.keys(w).filter(k => w[k] && w[k].length).map(k => `(${k}) ${[].concat(w[k]).join(' oder ')}`);
    default: return [];
  }
}
export function antwortEl(a, ant, probe, druck = false) {
  const d = h('div', 'gp-meine'), z = a.format === 'kurz' ? [ant && ant.t].filter(Boolean) : antwortZeilen(a, ant && ant.w, probe);
  d.append(h('p', 'eyebrow', 'Deine Antwort'));
  z.forEach(x => d.append(h('p', 'gp-antwort', x)));
  if (ant && ant.beleg) d.append(h('p', 'gp-antwort', `Beleg: ${ant.beleg}`));
  if (!z.length && !(ant && ant.beleg)) d.append(h('p', 'muted', a.eingabe === 'papier' || (druck && (a.format === 'kurz' || a.beleg)) ? ((a.felder || []).length ? 'Kein Ergebnis eingetragen. Schau auf dein Papier.' : 'Steht auf deinem Papier.') : 'Keine Antwort.'));
  return d;
}
const komma = (n, einheit = '') => (einheit === '€' && !Number.isInteger(n) ? n.toFixed(2) : String(n)).replace('.', ',').replace('-', '−');
// Ein Bruch als Lösung steht vor der Dezimalzahl
const bruchVon = x => { const b = (x.gleich || []).find(g => /^\d+\/\d+$/.test(g)); return b && !Number.isInteger(x.wert) ? `${b}, das sind etwa ` : ''; };
export function loesungEl(a, l, probe) {
  const d = h('div', 'gp-loesung');
  d.append(h('p', 'eyebrow', 'Lösung'));
  if (a.format === 'zahl') for (const f of a.felder) { const x = l.felder[f.id]; d.append(h('p', 'strong', `${f.label}: ${bruchVon(x)}${komma(x.wert, f.einheit)}${mitEinheit(f)}${x.von !== x.bis ? ` (erlaubt ${komma(x.von)} bis ${komma(x.bis)})` : ''}`)); }
  else if (a.format === 'rechnung') { const o = h('ol', 'gp-weg'); for (const s of l.weg || []) o.append(reich(h('li'), mitBelegen(s, probe))); d.append(o); }
  else if (a.format === 'kurz') { if (l.muster) d.append(mitZeilen(l.muster, probe, 'strong')); }
  else antwortZeilen(a, l.richtig, probe).forEach(x => d.append(h('p', 'strong', x)));
  if (l.beleg) d.append(h('p', null, 'Beleg: ' + l.beleg.map(z => mitZitat(z, probe)).join(' oder ')));
  if (l.erklaerung) d.append(mitZeilen(l.erklaerung, probe));
  return d;
}
// Warum andere Antworten falsch sind
export function warumEl(a, l, probe) {
  const paare = Object.entries(l.warum || {});
  if (!paare.length) return null;
  const u = h('ul', 'gp-liste'), einzig = !a.optionen && (a.aussagen || []).length === 1;
  for (const [id, text] of paare) {
    const i = (a.optionen || a.aussagen || []).findIndex(x => x.id === id), li = h('li');
    li.append(...(einzig ? [] : [h('b', null, i < 0 ? id : a.optionen ? BUCHSTABE(i) : String(i + 1))]), reich(h('span'), mitBelegen(text, probe)));
    u.append(li);
  }
  return u;
}
// Wörtlicher Beleg ohne Material-Angabe: im passenden Text suchen
export function mitZitat(zitat, probe) {
  for (const [mid, m] of Object.entries(probe.materialien || {})) if (m.art === 'text') { const t = mitBelegen(`{{Z:${mid}|${zitat}}}`, probe); if (t.endsWith(')')) return t; }
  return istEn(probe) ? `“${innen(zitat, true)}”` : `„${innen(zitat, false)}“`;
}

// ---------- Vollbild-Seite (für Korrektur, zweite Person, Nachlesen) ----------
// Zurück und × schließen sie. frage() → false hält sie offen.
export function vollbild(titel, { beimSchliessen = () => {}, frage = null, breit = false } = {}) {
  const root = document.getElementById('session');
  const kopf = h('div', 'gp-voll-kopf'), name = h('h1', 'gp-voll-titel', titel), body = h('div', 'gp-voll-inhalt' + (breit ? ' gp-breit' : '')), fuss = h('div', 'gp-voll-fuss');
  const x = knopf('×', 's-close', () => { if (!frage || frage()) ov.close(); }); x.setAttribute('aria-label', 'Schließen');
  kopf.append(x, name);
  root.className = 'session gp-voll'; root.replaceChildren(kopf, body, fuss); root.hidden = false;
  document.body.style.overflow = 'hidden';
  const zurueck = moveFocus(root); syncInert();
  const ov = overlay(() => { root.hidden = true; root.replaceChildren(); root.className = 'session'; document.body.style.overflow = ''; syncInert(); zurueck(); beimSchliessen(); }, { confirm: frage });
  return {
    body, zu: nach => ov.close(nach), get offen() { return ov.open; },
    zeig(inhalt, knoepfe = [], neuerTitel = null) {
      if (neuerTitel != null) name.textContent = neuerTitel;
      body.replaceChildren(...[].concat(inhalt).filter(Boolean)); fuss.replaceChildren(...[].concat(knoepfe).filter(Boolean)); fuss.hidden = !fuss.children.length; body.scrollTop = 0;
    },
  };
}
// Frage mit zwei Knöpfen im Vollbild. Ohne Blatt und ohne Verlaufseintrag: Die Zurück-Geste bleibt beim Menü.
export function dialog(eltern, titel, inhalt, knoepfe) {
  const wand = h('div', 'gp-wand'), d = h('div', 'gp-dialog');
  d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', titel); d.tabIndex = -1;
  d.append(h('h2', null, titel), ...[].concat(inhalt).filter(Boolean).map(x => (typeof x === 'string' ? h('p', null, x) : x)));
  const k = h('div', 'gp-dialog-knoepfe'); k.append(...knoepfe); d.append(k);
  wand.append(d);
  const davor = document.activeElement, andere = [...eltern.children].filter(e => !e.inert);
  andere.forEach(e => { e.inert = true; });
  eltern.append(wand); d.focus({ preventScroll: true });
  return { zu() { if (!wand.isConnected) return; wand.remove(); andere.forEach(e => { e.inert = false; }); if (davor && davor.isConnected && !davor.matches('input, textarea, select')) davor.focus({ preventScroll: true }); }, get offen() { return wand.isConnected; } };
}

// Aufgaben und Materialien nachlesen, ohne Eingabe (nach der Prüfung)
export function nachlesen(v, probe, eintrag) {
  const seite = vollbild('Aufgaben und Texte', { breit: true }), teile = teileFuer(v, probe, true), inhalt = [];
  for (const t of teile) {
    inhalt.push(h('h2', null, `Teil ${t.nr}: ${t.titel}`));
    for (const g of t.gruppen) for (const w of g.wahl || [g]) inhalt.push(gruppenKopf(w), ...w.aufgaben.map(a => aufgabeEl(a, probe, eintrag, null, { hinweis: false })));
  }
  for (const r of reiterFuer(teile, probe)) inhalt.push(materialEl(r.material, eintrag, probe));
  if (wahlen(teileFuer(v, probe)).length && !istEn(probe)) inhalt.push(h('p', 'muted small', 'Die andere Schreibaufgabe bleibt verschlossen. So kannst du sie später noch üben.'));
  seite.zeig(inhalt);
}
export function gruppenKopf(g) {
  const k = h('div', 'gp-gruppe-kopf');
  k.append(h('h3', null, g.titel));
  if (g.einleitung) k.append(absatz(g.einleitung, 'gp-einleitung'));
  return k;
}
