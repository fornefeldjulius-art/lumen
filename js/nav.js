// Navigation mit Hash-Routing (#/karte, #/album …). Jede Seite ist ein Eintrag im Verlauf,
// darum funktioniert die Zurück-Geste auf iPhone und Android. Overlays (Blatt, Runde, Schreiben)
// bekommen ebenfalls einen Verlaufseintrag: Zurück schließt zuerst das Overlay.
let renderFn = null;
const visited = [];       // gerenderte Pfade, um "zurück" zu erkennen
const stack = [];         // offene Overlays

export function startRouter(fn, fallback = '/heute') {
  renderFn = fn;
  window.addEventListener('hashchange', () => { const p = currentPath(); if (p) render(p); });
  window.addEventListener('popstate', onPop);
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) history.back(); });
  const p = currentPath();
  if (p) render(p); else { history.replaceState(null, '', '#' + fallback); render(fallback); }
}

export function currentPath() {
  const h = location.hash;
  return h.startsWith('#/') ? h.slice(1) : null;
}

function render(p) {
  if (visited.length >= 2 && visited[visited.length - 2] === p) visited.pop();
  else if (visited[visited.length - 1] !== p) visited.push(p);
  if (visited.length > 50) visited.splice(0, visited.length - 50);
  renderFn(p);
}

export function navigate(p, { replace = false } = {}) {
  if (!p.startsWith('/')) p = '/' + p;
  if (location.hash === '#' + p) { renderFn(p); return; }
  if (replace) {
    // Ziel ist genau die Seite davor: zurückgehen, sonst stünde sie zweimal im Verlauf (toter Zurück-Tipp)
    if (visited.length >= 2 && visited[visited.length - 2] === p && !overlayOpen()) { history.back(); return; }
    history.replaceState(null, '', '#' + p);
    visited.pop(); visited.push(p);
    renderFn(p);
  }
  else location.hash = p; // löst hashchange → render aus
}

// Zurück zur übergeordneten Seite: per Verlauf, wenn wir von dort kamen, sonst direkt.
export function goBack(parent) {
  if (visited.length >= 2 && visited[visited.length - 2] === parent) history.back();
  else navigate(parent);
}

// ---------- Overlays ----------
export function overlay(onClose) {
  const entry = { onClose, open: true, after: null };
  stack.push(entry);
  history.pushState({ lumenOverlay: stack.length }, '', location.href);
  return {
    get open() { return entry.open; },
    // Schließen über den Verlauf; `after` läuft, sobald das Overlay wirklich zu ist.
    close(after) {
      if (!entry.open) { after && after(); return; }
      entry.after = after || null;
      history.back();
      // Sicherheitsnetz, falls der Browser kein popstate schickt
      setTimeout(() => { if (entry.open) finish(entry); }, 700);
    },
  };
}

function finish(entry) {
  const i = stack.indexOf(entry);
  if (i >= 0) stack.splice(i, 1);
  entry.open = false;
  try { entry.onClose(); } finally { if (entry.after) entry.after(); }
}

function onPop() {
  const top = stack[stack.length - 1];
  if (top && top.open) finish(top);
}

export function overlayOpen() { return stack.some(e => e.open); }
