// Upgrade check: installs an older release APK, opens it, then installs the
// new APK over it the way the phone's installer does (adb install -r keeps
// the app's data) and checks which app opens afterwards.
//
// Usage: node tests/android/webview-upgrade.mjs <old.apk> <new.apk> <expect>
//   expect = "upgrade": the new APK must install over the old one and the
//            app must then show the new version's screen.
//   expect = "refused": Android must refuse the new APK (different signing
//            key), which leaves the old app in place.
// Prints UPGRADE lines and exits 1 when the expectation is not met.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const [OLD, NEW, EXPECT] = process.argv.slice(2);
const keepAlive = setInterval(() => {}, 1000); // the checks below wait on the emulator
const PKG = 'io.github.jalam1001.latexcalculator';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8' }).trim();
const label = `${OLD.split('/').pop()} -> ${NEW.split('/').pop()}`;

async function openAndRead(tag) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return await openAndReadOnce(tag); } catch (e) { lastError = e; console.log(`UPGRADE ${label}: attempt ${attempt} to read the screen failed: ${e.message}`); }
  }
  throw lastError;
}

async function openAndReadOnce(tag) {
  adb('shell', 'am', 'force-stop', PKG);
  adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);
  let socket = null;
  for (let i = 0; i < 60 && !socket; i++) {
    const m = adb('shell', 'cat', '/proc/net/unix').match(/@(webview_devtools_remote_\d+)/);
    if (m) socket = m[1]; else await sleep(1000);
  }
  if (!socket) throw new Error('WebView DevTools socket not found');
  adb('forward', '--remove-all');
  adb('forward', 'tcp:9336', `localabstract:${socket}`);
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9336/json/list')).json();
      target = list.find((t) => t.type === 'page' && /index\.html/.test(t.url));
    } catch (_) { /* not up yet */ }
    if (!target) await sleep(1000);
  }
  if (!target) throw new Error('App page not found over DevTools');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  ws.onclose = () => { for (const [, f] of pending) f({ closed: true }); pending.clear(); };
  // Every call gives up after 40 s, so a page that reloads cannot hang the check.
  const call = (method, params) => new Promise((res, rej) => {
    const n = id++;
    const t = setTimeout(() => { pending.delete(n); rej(new Error(`${method} timed out`)); }, 40000);
    pending.set(n, (m) => { clearTimeout(t); m.closed ? rej(new Error('DevTools connection closed')) : res(m); });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  // Give the page time to boot (old versions have no window.__lic).
  await evaluate(`new Promise((res) => { const t0 = Date.now(); const t = setInterval(() => { if ((document.readyState === 'complete' && window.__lic) || Date.now() - t0 > 20000) { clearInterval(t); res(true); } }, 250); })`);
  await sleep(3000);
  const seen = await evaluate(`({
    version: document.getElementById('app-version')?.textContent || null,
    heading: document.querySelector('h1')?.textContent.trim().replace(/\\s+/g, ' '),
    tabs: [...document.querySelectorAll('.mode-label')].map((e) => e.textContent),
    oldScreen: document.body.textContent.includes('paste a screenshot or drop an image here'),
    serviceWorker: Boolean(navigator.serviceWorker?.controller),
  })`);
  const shot = await call('Page.captureScreenshot', { format: 'png' }).then((m) => m.result?.data).catch(() => null);
  fs.mkdirSync('android-upgrade', { recursive: true });
  if (shot) fs.writeFileSync(`android-upgrade/${tag}.png`, Buffer.from(shot, 'base64'));
  ws.close();
  return seen;
}

const pkgVersion = () => (adb('shell', 'dumpsys', 'package', PKG).match(/versionName=(\S+)/) || [])[1];

spawnSync('adb', ['uninstall', PKG]);
adb('install', OLD);
const before = await openAndRead(`${EXPECT}-before`);
console.log(`UPGRADE ${label}: old app installed, versionName ${pkgVersion()}, screen ${JSON.stringify(before)}`);

const r = spawnSync('adb', ['install', '-r', NEW], { encoding: 'utf8' });
const installOut = `${r.stdout}${r.stderr}`.replace(/\s+/g, ' ').trim();
console.log(`UPGRADE ${label}: install over it -> ${installOut}`);
const after = await openAndRead(`${EXPECT}-after`);
console.log(`UPGRADE ${label}: now versionName ${pkgVersion()}, screen ${JSON.stringify(after)}`);

let ok;
if (EXPECT === 'upgrade') {
  ok = r.status === 0 && /Success/.test(installOut) && after.version === 'v0.5.1' && !after.oldScreen
    && ['Camera', 'Image', 'Keys', 'Graph', 'Examples'].every((t) => after.tabs.includes(t));
} else {
  ok = r.status !== 0 && /INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(installOut) && after.oldScreen;
}
console.log(`UPGRADE ${label}: ${ok ? 'PASS' : 'FAIL'} (expected ${EXPECT})`);
spawnSync('adb', ['uninstall', PKG]);
clearInterval(keepAlive);
process.exit(ok ? 0 : 1);
