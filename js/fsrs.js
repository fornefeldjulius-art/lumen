// FSRS (Free Spaced Repetition Scheduler) über die lokal eingebundene Bibliothek ts-fsrs 6.0.1 (MIT, vendor/ts-fsrs).
// Die UMD-Datei setzt im Browser globalThis.FSRS; in Node (Tests) liefert sie ihre Exporte als default.
import * as umd from '../vendor/ts-fsrs/ts-fsrs.umd.js';
export const F = globalThis.FSRS || umd.default || umd;
export const { Rating, State } = F;
