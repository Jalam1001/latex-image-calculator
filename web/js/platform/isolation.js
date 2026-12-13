// Cross-origin isolation for the multithreaded engine.
//
// GitHub Pages cannot send COOP/COEP headers, so web/coi-sw.js adds them.
// On the first visit the service worker installs and the page reloads once;
// after that the page is crossOriginIsolated and SharedArrayBuffer works.
// If anything fails the app simply runs the single-threaded engine.

const FLAG = 'lic-coi-reload';

/** Returns true when the page is about to reload (caller should stop). */
export async function ensureIsolation(swUrl) {
  if (self.crossOriginIsolated) { sessionStorage.removeItem(FLAG); return false; }
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return false;
  if (new URLSearchParams(location.search).has('nocoi')) return false;
  try {
    const reg = await navigator.serviceWorker.register(swUrl);
    if (sessionStorage.getItem(FLAG)) return false; // already tried once this session
    if (navigator.serviceWorker.controller) {
      // Controlled but not isolated: the worker is new or was updated.
      sessionStorage.setItem(FLAG, '1');
      location.reload();
      return true;
    }
    await new Promise((resolve) => {
      const sw = reg.installing || reg.waiting || reg.active;
      if (!sw || sw.state === 'activated') return resolve();
      sw.addEventListener('statechange', () => sw.state === 'activated' && resolve());
      setTimeout(resolve, 4000);
    });
    sessionStorage.setItem(FLAG, '1');
    location.reload();
    return true;
  } catch (_) {
    return false;
  }
}
