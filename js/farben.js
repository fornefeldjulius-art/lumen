// Farben für alles, was auf ein Canvas gezeichnet wird (Karte und ihre Zeichen). Hier steht das blaue Lumen.
// Ein anderes Design setzt sie in css/design.css als --k-grund, --k-licht … Werte ohne # sind Rot, Grün, Blau.
const BLAU = {
  grund: '#0F1E3D', licht: '110,168,255', matt: '62,94,148', mitte: '169,201,255', leer: '#26375B', rand: '169,180,200',
  grau: '138,148,166', grau1: '72,84,108', grau2: '150,160,178', faellig: '201,211,230',
  text: '#E9EEF7', text2: '#B9C4D8', text3: '#9AA5B8', marke: '#A9C9FF', fahne: '#D5DCE8', markengrund: '#1B2D55',
  muster: '', // 1: hinter der Karte liegt ein Muster (css/design.css), sie malt dann keinen eigenen Grund
};
export function farben() {
  const s = getComputedStyle(document.documentElement), f = {};
  for (const k in BLAU) f[k] = s.getPropertyValue('--k-' + k).trim() || BLAU[k];
  return f;
}
export const rgb = t => t.split(',').map(Number);
