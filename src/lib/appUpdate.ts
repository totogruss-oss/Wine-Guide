/**
 * Neue App-Versionen automatisch laden.
 *
 * Die App ist offline-fähig (Service Worker) und bleibt auf dem Handy oft tagelang
 * im Hintergrund geöffnet. Ohne diese Datei prüft sie dann nie, ob es eine neue
 * Version gibt, und zeigt weiter die alte.
 *
 *  - Beim Zurückkehren in die App und stündlich wird nach einer neuen Version gesucht.
 *  - Ist eine da, lädt die App neu – aber nie mitten in der Eingabe eines Weins,
 *    sondern erst, wenn das Formular verlassen wurde. So geht nichts verloren.
 */

const imFormular = () => /^#\/(new|edit\/)/.test(window.location.hash);

export function startAppUpdates() {
  if (!('serviceWorker' in navigator)) return;

  // Beim allerersten Besuch übernimmt der Service Worker die Seite – das ist kein Update.
  const hatteVersion = !!navigator.serviceWorker.controller;
  let wartet = false;
  let laedt = false;

  const neuLaden = () => {
    if (laedt) return;
    laedt = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hatteVersion) return;
    if (imFormular()) wartet = true;
    else neuLaden();
  });

  window.addEventListener('hashchange', () => {
    if (wartet && !imFormular()) neuLaden();
  });

  const pruefen = () => {
    if (!navigator.onLine) return;
    navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pruefen();
  });
  setInterval(pruefen, 60 * 60 * 1000);
}
