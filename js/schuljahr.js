// „Neues Schuljahr!“ auf dem Start: fragt ab dem 1. August einmal nach der neuen Klasse und sagt danach, was sich geändert hat.
// Welche Klasse kommt, steht in schule.js (naechsteKlasse), was die Antworten tun, in profile.js.
import { store, dayNum } from './store.js';
import { h } from './ui.js';
import { kidMode } from './learn.js';
import { naechsteKlasse } from './schule.js';
import { neueKlasse, andereKlasse, nochNicht, schuljahrMeldung } from './profile.js';

const knopf = (cls, text, fn) => { const b = h('button', cls, text); b.onclick = fn; return b; };

// Karte für den Start oder null. neu: Start neu zeichnen
export function schuljahrKarte(neu) {
  const p = store.state.profile, heute = dayNum(), c = h('div', 'card stack-s sj-karte'), knoepfe = h('div', 'sj-knoepfe');
  const meldung = schuljahrMeldung();
  if (meldung.length) {
    knoepfe.append(knopf('btn small-btn', 'Alles klar', () => { schuljahrMeldung(true); neu(); }));
    c.append(h('h2', null, meldung[0]), ...meldung.slice(1).map(s => h('p', null, s)), knoepfe);
    return c;
  }
  const n = naechsteKlasse(p);
  if (!n || heute < p.sjAb) return null;
  const eltern = p.stage === 'grundschule', schule = n.stufen[0] !== 'studium';
  c.append(h('p', 'eyebrow', eltern ? 'Neues Schuljahr! Für die Eltern' : 'Neues Schuljahr!'),
    h('h2', null, !schule ? 'Bist du jetzt im Studium oder in der Ausbildung?' : eltern ? `Kommt Ihr Kind jetzt in Klasse ${n.klasse}?` : `Bist du jetzt in Klasse ${n.klasse}?`));
  if (kidMode() && n.klasse > 4) c.append(h('p', 'muted small', 'Ab Klasse 5 sieht Lumen anders aus: Die Schrift ist kleiner, und statt „Eltern“ gibt es „Prüfungen“ und „Profil“.'));
  knoepfe.append(knopf('btn small-btn', 'Ja', () => neueKlasse(n)), knopf('btn small-btn', 'Andere Klasse', andereKlasse), knopf('link', 'Noch nicht', () => { nochNicht(heute); neu(); }));
  c.append(knoepfe);
  return c;
}
