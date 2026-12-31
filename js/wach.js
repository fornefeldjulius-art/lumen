// Bildschirm anlassen: solange eine Uhr läuft, eine Papier-Aufgabe offen ist oder ein Hörtext spielt, und in der Generalprobe.
// Jeder Grund meldet sich einzeln an und ab ('uhr', 'papier', 'hoeren', 'probe'). Erst wenn keiner mehr da ist, darf der Bildschirm ausgehen.
export const SPERRE_AUS = 'Schalte die automatische Sperre aus: Einstellungen → Anzeige & Helligkeit → Automatische Sperre → Nie.';
let sperre = null;
const gruende = new Map(); // Grund → Funktion, die erfährt, wenn es später doch nicht mehr klappt

// Vom Home-Bildschirm aus klappt es auf dem iPhone erst seit iOS 18.4. Ältere melden wohl nicht, dass es nicht wirkt (WebKit-Fehler 254545).
function zuAlt() {
  const m = /(?:iPhone|iPad|iPod).* OS (\d+)_(\d+)/.exec(navigator.userAgent);
  return !!m && navigator.standalone === true && (+m[1] < 18 || (+m[1] === 18 && +m[2] < 4));
}
// Ergebnis: { ok, grund }. beiAblehnung (freiwillig) meldet, wenn es später beim Zurückkehren nicht mehr klappt.
export async function bildschirmAn(wer, beiAblehnung = () => {}) {
  gruende.set(wer, beiAblehnung);
  return anfordern();
}
export async function bildschirmAus(wer) {
  gruende.delete(wer);
  if (gruende.size) return;
  const s = sperre; sperre = null;
  try { if (s) await s.release(); } catch { /* war schon frei */ }
}
const absagen = e => { for (const nein of [...gruende.values()]) nein(e); };
async function anfordern() {
  if (sperre && !sperre.released) return { ok: true, grund: '' };
  if (!('wakeLock' in navigator) || zuAlt()) return { ok: false, grund: 'fehlt' };
  try {
    const s = await navigator.wakeLock.request('screen');
    if (!gruende.size || (sperre && !sperre.released)) { s.release().catch(() => {}); return { ok: !!gruende.size, grund: gruende.size ? '' : 'beendet' }; }
    sperre = s;
    // Beim Verbergen gibt das System die Sperre selbst frei. Passiert es sichtbar (zum Beispiel Stromsparen), Bescheid sagen.
    s.addEventListener('release', () => { if (sperre === s && document.visibilityState === 'visible') absagen({ ok: false, grund: 'entzogen' }); });
    return { ok: true, grund: '' };
  } catch (e) { return { ok: false, grund: e && e.name === 'NotAllowedError' ? 'abgelehnt' : 'fehler' }; }
}
document.addEventListener('visibilitychange', async () => {
  if (!gruende.size || document.visibilityState !== 'visible') return;
  const e = await anfordern();
  if (!e.ok) absagen(e);
});
