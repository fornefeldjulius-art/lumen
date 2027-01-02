// Rückmeldung zu einem eigenen Text: teilen, als fertigen Auftrag für einen KI-Chat kopieren und drei Notizen fürs nächste Mal.
// Lumen schickt nichts ab. Der Text verlässt das Gerät nur, wenn der Mensch ihn selbst teilt oder irgendwo einfügt.
// Im Text stehen nur Klasse, Schulform, Aufgabe, Checkliste und der eigene Text, nie Name, Schule oder Lernstand. Der Aufgabentext einer
// Probe kommt nie mit, dort steht nur die Nummer.
import { store } from './store.js';
import { h, toast, copyText, openSheet, closeSheet } from './ui.js';
import { teileText } from './meldung.js';
import { LANDS, schulen, schulZeile, inSchule, stageName } from './schule.js';

// ---------- Text ----------
// „Gesamtschule, Klasse 10“. Steht in einem alten Profil etwas anderes als eine Schulform, könnte es der Name der Schule sein: weglassen.
export function klasseUndForm(p) {
  if (!p) return '';
  if (!inSchule(p)) return p.stage === 'grundschule' ? `Grundschule, Klasse ${p.grade}` : stageName(p.stage);
  const bekannt = LANDS.some(l => schulen(l).some(s => s.name === p.school));
  return schulZeile(bekannt ? p : { ...p, school: '' });
}
// Ein Stück je Teil, der geschrieben ist: { name, kurz, task, length, checklist, text }. offen: Teile ohne Text
function stuecke(p, d) {
  if (!p.parts) return { da: [{ name: '', kurz: '', task: p.task, length: p.length, checklist: p.checklist, text: d.text.trim() }], offen: [] };
  const wort = p.subject === 'en' ? 'Part' : 'Teil', da = [], offen = [];
  p.parts.forEach((q, i) => {
    const x = q.wahl ? q.wahl[d.pick] : q, text = (d.parts[i] || '').trim();
    if (!x || !text) { offen.push(`${wort} ${i + 1}`); return; }
    const nr = q.wahl ? ` (${i + 1}${'abc'[d.pick]})` : '';
    da.push({ name: `${wort} ${i + 1}${q.title ? ' · ' + q.title : ''}${nr}`, kurz: `${wort} ${i + 1}${nr}`, task: x.task, length: x.length, checklist: x.checklist, text });
  });
  return { da, offen };
}
const unter = (name, text) => (name ? name + '\n' : '') + text;
const umfang = x => (x.length ? `\nUmfang: ${x.length}` : '');
// Die Aufgabe: Titel und Text. Bei einer Probe nur die Nummer
function aufgabe(p, da, probe, mitUmfang) {
  if (probe) return [`Nummer ${p.id} aus einer Übungsprobe in Lumen${da[0].kurz ? ': ' + da.map(x => x.kurz).join(', ') : ''}`];
  return [p.title + (p.parts ? '' : '\n' + p.task + (mitUmfang ? umfang(p) : '')), ...(p.parts ? da.map(x => unter(x.name, x.task + (mitUmfang ? umfang(x) : ''))) : [])];
}

// Für Menschen: Aufgabe und Text
export function teilText(p, d, { probe = false } = {}) {
  const { da } = stuecke(p, d);
  return ['Aufgabe: ' + aufgabe(p, da, probe, false).join('\n\n'), 'Mein Text:\n' + da.map(x => unter(x.name, x.text)).join('\n\n')].join('\n\n');
}
// Für einen KI-Chat: fertiger Auftrag mit fester Form der Antwort
export function auftragText(p, d, { probe = false, profil = store.state.profile } = {}) {
  const { da, offen } = stuecke(p, d), en = p.subject === 'en', wer = klasseUndForm(profil);
  const wichtig = [
    'Schreib meinen Text nicht neu, auch keine ganzen Absätze. Ich will ihn selbst verbessern.',
    `Antworte auf Deutsch, in kurzen, einfachen Sätzen${wer && inSchule(profil) ? ', passend zu meiner Klasse' : ''}.${en ? ' Beispiele aus meinem Text bleiben auf Englisch.' : ''}`,
    probe ? 'Den Text der Aufgabe hast du nicht, weil er aus einer Übungsprobe ist. Sag dazu, was du deshalb nicht prüfen kannst.'
      : (p.material || []).length ? 'Das Material zur Aufgabe hast du nicht. Sag dazu, was du deshalb nicht prüfen kannst.' : '',
  ].filter(Boolean);
  return [
    'Bitte gib mir eine Rückmeldung zu meinem Text.',
    [wer && `${/Klasse/.test(wer) ? 'Klasse und Schulform' : 'Stufe'}: ${wer}`, `Fach: ${en ? 'Englisch' : 'Deutsch'}`, `Textart: ${p.label}`].filter(Boolean).join('\n'),
    'AUFGABE\n' + aufgabe(p, da, probe, true).join('\n\n'),
    'CHECKLISTE\n' + da.map(x => unter(x.name, x.checklist.map((c, i) => `${i + 1}. ${c}`).join('\n'))).join('\n\n'),
    'MEIN TEXT\n' + da.map(x => unter(x.name, x.text)).join('\n\n') + '\nENDE MEINES TEXTES',
    offen.length ? `Noch nicht geschrieben: ${offen.join(', ')}. Dazu brauche ich keine Rückmeldung.` : '',
    'SO SOLL DEINE RÜCKMELDUNG AUSSEHEN\n1. Drei Stärken: Was ist mir gut gelungen?\n2. Die drei wichtigsten Verbesserungen: jede mit einem Beispiel aus meinem Text und einem Tipp.\n'
      + '3. Rechtschreibung und Grammatik: eine Liste mit dem Fehler, der richtigen Form und einem kurzen Grund.\n4. Checkliste: Geh jeden Punkt durch und schreib dazu, ob er erfüllt ist.',
    'WICHTIG\n' + wichtig.map(x => '- ' + x).join('\n'),
  ].filter(Boolean).join('\n\n');
}

// ---------- Zwei Knöpfe unter dem Text ----------
const HINWEIS = 'schreib-ki'; // steht in settings.help, sobald der Hinweis gelesen ist
export function textKnoepfe(p, d, { probe = false } = {}) {
  const box = h('div', 'stack-s text-raus'), reihe = h('div', 'choices'), teilen = h('button', 'btn small-btn', 'Text teilen'), kopieren = h('button', 'btn small-btn', 'Für Feedback kopieren');
  // Kopieren geht nicht: Text zum Markieren zeigen
  const zeigText = text => {
    const alt = box.querySelector('textarea'); if (alt) alt.remove();
    const ta = h('textarea', 'answer-input report-note'); ta.readOnly = true; ta.rows = 6; ta.value = text; ta.setAttribute('aria-label', 'Text zum Kopieren');
    box.append(ta); ta.select(); toast('Kopieren geht hier nicht. Markiere den Text und kopiere ihn selbst.');
  };
  teilen.onclick = async () => {
    const text = teilText(p, d, { probe });
    teilen.disabled = true; // ein zweiter Tipp, während das Menü offen ist, würde den Text kopieren
    const wie = await teileText(text);
    teilen.disabled = false;
    if (wie === 'kopiert') toast('Text kopiert. Jetzt in einer Nachricht einfügen.'); else if (wie === 'nichts') zeigText(text);
  };
  const fertig = async (text, kopiert) => {
    if (await kopiert) toast('Kopiert. Füg es jetzt in einen KI-Chat ein.'); else zeigText(text);
  };
  kopieren.onclick = () => {
    const gelesen = store.state.settings.help || (store.state.settings.help = []);
    if (gelesen.includes(HINWEIS)) { const text = auftragText(p, d, { probe }); fertig(text, copyText(text)); return; }
    const c = h('div', 'stack'), ok = h('button', 'btn primary wide', 'Verstanden, kopieren'), l = h('ul', 'merk-liste');
    l.append(h('li', null, 'Nimm keine echten Namen und Adressen in den Text.'), h('li', null, 'Frag im Unterricht nach, ob ein KI-Helfer erlaubt ist.'));
    c.append(h('h2', null, 'Bevor du kopierst'), l, ok);
    ok.onclick = () => {
      const text = auftragText(p, d, { probe }), kopiert = copyText(text); // gleich beim Tippen, später erlaubt es das iPhone nicht mehr
      gelesen.push(HINWEIS); store.save(); closeSheet(() => fertig(text, kopiert));
    };
    openSheet(c);
  };
  reihe.append(teilen, kopieren); box.append(reihe);
  return box;
}

// ---------- Drei Notizen fürs nächste Mal, je Art von Text ----------
const artKey = p => `${p.subject}-${p.art}`, MAX = 3;
const notizen = p => (store.state.notizen || {})[artKey(p)] || [];
export function notizFelder(p) {
  const c = h('div', 'card stack-s notizen'), alt = notizen(p);
  c.append(h('p', 'eyebrow', 'Darauf achte ich beim nächsten Mal'), h('p', 'muted small', 'Bis zu drei kurze Notizen. Du siehst sie, wenn du wieder so einen Text schreibst.'));
  const felder = Array.from({ length: MAX }, (_, i) => {
    const f = h('input', 'answer-input'); f.type = 'text'; f.maxLength = 100; f.value = alt[i] || ''; f.enterKeyHint = 'done'; f.setAttribute('aria-label', `Notiz ${i + 1}`);
    c.append(f); return f;
  });
  const b = h('button', 'btn small-btn', 'Notizen speichern');
  b.onclick = () => {
    const l = felder.map(f => f.value.trim()).filter(Boolean), alle = store.state.notizen || (store.state.notizen = {});
    if (l.length) alle[artKey(p)] = l; else delete alle[artKey(p)];
    store.save(); toast(l.length ? 'Gespeichert. Du siehst sie beim nächsten Text.' : 'Deine Notizen sind gelöscht.');
  };
  c.append(b);
  return c;
}
// Karte über dem Schreibfeld, null ohne Notizen
export function notizKarte(p) {
  const l = notizen(p); if (!l.length) return null;
  const c = h('div', 'card stack-s notizen'), ul = h('ul', 'merk-liste');
  ul.append(...l.map(x => h('li', null, x)));
  c.append(h('p', 'eyebrow', 'Darauf wolltest du achten'), ul);
  return c;
}
