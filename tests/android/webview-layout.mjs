// Layout check of the installed APK inside an Android emulator.
//
// For each system font size it restarts the app, loads a wide formula image
// through the real file input, opens the settings, puts a long formula in
// the LaTeX box and measures whether anything is wider than the screen.
// Android WebView scales all text by the system font size, which is how a
// page that fits in Chrome can run off the side in an app.
//
// Usage: node tests/android/webview-layout.mjs [outDir]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PKG = 'io.github.jalam1001.latexcalculator';
const OUT = process.argv[2] || 'android-smoke';
const SCALES = ['1.0', '1.3', '2.0'];
fs.mkdirSync(OUT, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The DevTools socket is named after the app's process id. After a restart
// the old process's socket can linger for a moment, so wait for a new one.
let lastSocket = null;
async function connect() {
  let socket = null;
  for (let i = 0; i < 60 && !socket; i++) {
    const names = [...adb('shell', 'cat', '/proc/net/unix').matchAll(/@(webview_devtools_remote_\d+)/g)].map((m) => m[1]);
    socket = names.find((n) => n !== lastSocket) || null;
    if (!socket) await sleep(1000);
  }
  lastSocket = socket;
  if (!socket) throw new Error('WebView DevTools socket not found');
  adb('forward', 'tcp:9333', `localabstract:${socket}`);
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9333/json/list')).json();
      target = list.find((t) => t.type === 'page' && /index\.html/.test(t.url));
    } catch (_) { /* not up yet */ }
    if (!target) await sleep(1000);
  }
  if (!target) throw new Error('App page not found over DevTools');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let nextId = 1;
  const pending = new Map();
  ws.onclose = () => {
    for (const done of pending.values()) done({ result: { exceptionDetails: { exception: { description: 'DevTools connection closed' } } } });
    pending.clear();
  };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  // A call can go unanswered when the page reloads under it; give up after
  // a while so the caller retries instead of waiting for ever.
  const evaluate = (expression, ms = 120000) => new Promise((res, rej) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); rej(new Error('evaluate timed out')); }, ms);
    pending.set(id, (r) => {
      clearTimeout(timer);
      // A DevTools error reply (for example while the page reloads) has no result.
      if (r.error || !r.result) return rej(new Error(r.error?.message || 'evaluate failed: no result'));
      if (r.result.exceptionDetails) return rej(new Error(r.result.exceptionDetails.exception?.description || 'evaluate failed'));
      res(r.result.result?.value);
    });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  return { ws, evaluate };
}

const results = [];
try {
  for (const scale of SCALES) {
   for (let attempt = 1; ; attempt++) {
   try {
    adb('shell', 'settings', 'put', 'system', 'font_scale', scale);
    adb('shell', 'am', 'force-stop', PKG);
    await sleep(1000);
    adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);
    const { ws, evaluate } = await connect();
    // The page can still be loading or reloading right after a restart
    // ("Execution context was destroyed"); keep asking until it settles.
    for (let tries = 1; ; tries++) {
      try {
        await evaluate(`new Promise((res) => { const t = setInterval(() => { if (document.readyState === 'complete' && window.__lic) { clearInterval(t); res(true); } }, 200); })`, 20000);
        await sleep(1500);
        await evaluate(`document.readyState === 'complete' && !!window.__lic`, 20000);
        break;
      } catch (e) {
        if (tries >= 15 || /connection closed/.test(e.message)) throw e;
        await sleep(1000);
      }
    }
    const r = await evaluate(`(async () => {
      const wait = (fn, ms) => new Promise((res, rej) => {
        const end = Date.now() + ms;
        const t = setInterval(() => { if (fn()) { clearInterval(t); res(); } else if (Date.now() > end) { clearInterval(t); rej(new Error('timeout')); } }, 250);
      });
      const $ = (id) => document.getElementById(id);
      const blob = await (await fetch('bench/data/printed/p12.png')).blob();
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'p12.png', { type: 'image/png' }));
      $('file-input').files = dt.files;
      $('file-input').dispatchEvent(new Event('change', { bubbles: true }));
      await wait(() => !$('crop-panel').hidden, 30000);
      document.querySelectorAll('details').forEach((d) => { d.open = true; });
      $('latex').value = String.raw\`\\int_0^{\\pi} \\frac{x^2\\sin(x)+e^{-x}\\cos(x)}{\\sqrt{1+x^4}}\\,dx + \\sum_{n=1}^{\\infty}\\frac{1}{n^2}\`;
      $('latex').dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((res) => setTimeout(res, 800));
      scrollTo(0, 0);
      const W = innerWidth;
      const wide = [];
      for (const e of document.querySelectorAll('body *')) {
        const b = e.getBoundingClientRect();
        if (b.width > 0 && b.right > W + 1 && !e.closest('.rendered')) wide.push(e.tagName + '#' + e.id + '.' + e.className + ' right=' + Math.round(b.right));
      }
      return {
        innerWidth: W,
        scrollWidth: document.documentElement.scrollWidth,
        h1FontPx: getComputedStyle(document.querySelector('h1')).fontSize,
        devicePixelRatio,
        wide: wide.slice(0, 12),
      };
    })()`);
    ws.close();
    adb('forward', '--remove', 'tcp:9333');
    execFileSync('sh', ['-c', `adb exec-out screencap -p > ${path.join(OUT, `layout-font-${scale}.png`)}`]);
    results.push({ fontScale: scale, ...r });
    console.log(`font ${scale}: innerWidth ${r.innerWidth}, scrollWidth ${r.scrollWidth}, h1 ${r.h1FontPx}, ${r.wide.length} elements past the edge`, r.wide);
    break;
   } catch (e) {
    // A restart that raced the DevTools connection; try the same size again.
    console.log(`font ${scale}: attempt ${attempt} failed: ${e.message}`);
    try { adb('forward', '--remove', 'tcp:9333'); } catch (_) { /* not forwarded */ }
    if (attempt >= 4) throw e;
    await sleep(3000);
   }
   }
  }
} finally {
  adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0');
}

fs.writeFileSync(path.join(OUT, 'android-layout.json'), JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.scrollWidth > r.innerWidth + 1 || r.wide.length);
if (bad.length) {
  console.error('FAILED: page wider than the screen at font scale', bad.map((r) => r.fontScale));
  process.exit(1);
}
console.log('APK layout check passed.');
