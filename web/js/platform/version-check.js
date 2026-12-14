// Keeps the web app on one version.
//
// The service worker stores a copy of the app for offline use, and the
// browser has its own cache too. If either still holds files from an older
// version, a page could start with one version and then show another after
// a reload. At start-up the page reads version.json straight from the
// network (the service worker never touches it). When the server has a
// newer version than the code that is running, the page deletes the stored
// copies, asks the browser to update the service worker and reloads once.
// It also asks the service worker for its own version and updates it when
// it is older than the page. The Android app carries its files inside the
// APK and is updated by installing a new APK, so it skips all of this.

const FLAG = 'lic-version-reload';

/** True when version a (like "0.5.1") is newer than version b. */
export function isNewer(a, b) {
  const pa = String(a).split(/[.-]/).map((n) => Number(n) || 0);
  const pb = String(b).split(/[.-]/).map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

function swVersion(timeout = 3000) {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), timeout);
    channel.port1.onmessage = ({ data }) => { clearTimeout(timer); resolve(data?.version || null); };
    sw.postMessage({ cmd: 'version' }, [channel.port2]);
  });
}

/**
 * Checks the running version against the server and the service worker.
 * Returns { state, remote, worker } where state is 'android', 'offline',
 * 'current', 'reloading' (an older copy was running; the page reloads now) or
 * 'stale' (still older after one reload, so it does not loop).
 */
export async function checkVersion(appVersion, base) {
  if (location.hostname === 'appassets.androidplatform.net') return { state: 'android' };
  let remote = null;
  try {
    const resp = await fetch(new URL('version.json', base), { cache: 'no-store' });
    if (resp.ok) remote = (await resp.json())?.version || null;
  } catch (_) { /* offline: keep the stored copy */ }
  const worker = await swVersion();
  const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
  if (worker && isNewer(appVersion, worker)) reg?.update().catch(() => {});
  if (!remote) return { state: 'offline', worker };
  if (!isNewer(remote, appVersion)) { sessionStorage.removeItem(FLAG); return { state: 'current', remote, worker }; }
  if (sessionStorage.getItem(FLAG) === remote) return { state: 'stale', remote, worker };
  sessionStorage.setItem(FLAG, remote);
  try {
    for (const name of await caches.keys()) if (name.startsWith('lic-app-')) await caches.delete(name);
  } catch (_) { /* no cache storage */ }
  try { await reg?.update(); } catch (_) { /* reload still fetches from the network */ }
  location.reload();
  return { state: 'reloading', remote, worker };
}
