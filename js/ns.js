// Eigener Namensraum: Auf GitHub Pages teilen sich alle Seiten eines Kontos denselben Speicher.
// Liegt die App in einem Ordner wie /lumen-test/, heißen Datenbank, localStorage, Cache und Sperren dort „lumen-test“.
const ordner = (globalThis.location ? location.pathname : '/').split('/')[1] || '';
export const NS = /^lumen-[a-z0-9]{1,20}$/.test(ordner) ? ordner : 'lumen';
export const TEST = NS !== 'lumen'; // Testversion: nur der Testlauf lässt sich starten
