// Läuft auch dann, wenn js/app.js nicht startet. Deshalb ein einfaches Skript ohne Module.
// Ist hier noch nichts zu sehen und sw.js schaltet auf eine neue Fassung um, startet die Seite damit neu.
// So repariert sich Lumen selbst, wenn eine Fassung kaputt auf dem Gerät liegt.
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', () => {
  if (document.getElementById('lock').hidden && document.getElementById('app').hidden) location.reload();
});
