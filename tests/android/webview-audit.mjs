// The 0.5.1 audit inside the installed APK, in an Android emulator.
//
// Runs audit cases (tests/audit/cases.json: problems apart from the built-in
// examples, checked against SciPy, NumPy, SymPy and mpmath) through the APK's
// own screen, with the same driver as the browser audit: the LaTeX box and =,
// or the Words tab and Go, then reads the answer back from the result area.
//
// Usage: node tests/android/webview-audit.mjs [outDir] [casesPerArea]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { judgeScreen } from '../audit/screen.mjs';
import { runCaseInPage, sample, summarize } from '../audit/ui-driver.mjs';

const PKG = 'io.github.jalam1001.latexcalculator';
const OUT = process.argv[2] || 'android-smoke';
const PER_AREA = Number(process.argv[3] ?? 12);
fs.mkdirSync(OUT, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  adb('forward', 'tcp:9335', `localabstract:${socket}`);
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9335/json/list')).json();
      target = list.find((t) => t.type === 'page' && /index\.html/.test(t.url));
    } catch (_) { /* not up yet */ }
    if (!target) await sleep(1000);
  }
  if (!target) throw new Error('App page not found over DevTools');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let nextId = 1;
  const pending = new Map();
  const pageErrors = [];
  ws.onclose = () => {
    for (const done of pending.values()) done({ result: { exceptionDetails: { exception: { description: 'DevTools connection closed' } } } });
    pending.clear();
  };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  };
  // A call can go unanswered when the page reloads under it; give up after
  // a while so the caller retries instead of waiting for ever.
  const evaluate = (expression, ms = 120000) => new Promise((res, rej) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); rej(new Error('evaluate timed out')); }, ms);
    pending.set(id, (r) => {
      clearTimeout(timer);
      if (r.error || !r.result) return rej(new Error(r.error?.message || 'evaluate failed: no result'));
      if (r.result.exceptionDetails) return rej(new Error(r.result.exceptionDetails.exception?.description || 'evaluate failed'));
      res(r.result.result?.value);
    });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  ws.send(JSON.stringify({ id: nextId++, method: 'Runtime.enable', params: {} }));
  return { ws, evaluate, pageErrors };
}

async function start() {
  adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0');
  adb('shell', 'am', 'force-stop', PKG);
  await sleep(1000);
  adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);
  const app = await connect();
  for (let tries = 1; ; tries++) {
    try {
      await app.evaluate(`new Promise((res) => { const t = setInterval(() => { if (document.readyState === 'complete' && window.__lic) { clearInterval(t); res(true); } }, 200); })`, 20000);
      await sleep(1500);
      await app.evaluate(`document.readyState === 'complete' && !!window.__lic`, 20000);
      return app;
    } catch (e) {
      if (tries >= 15 || /connection closed/.test(e.message)) throw e;
      await sleep(1000);
    }
  }
}

const { cases: all } = JSON.parse(fs.readFileSync(new URL('../audit/cases.json', import.meta.url), 'utf8'));
const cases = sample(all, PER_AREA);
let app = await start();
const version = await app.evaluate(`document.getElementById('version')?.textContent ?? ''`);
console.log(`AUDIT apk ${version} ${cases.length} cases`);
const rows = [];
const errors = [];
for (const c of cases) {
  let screen;
  try {
    screen = await app.evaluate(`(${runCaseInPage.toString()})(${JSON.stringify(c)})`);
  } catch (e) {
    screen = { timeout: true, crash: String(e.message || e) };
  }
  if (screen?.timeout) {
    errors.push(...app.pageErrors);
    app.ws.close();
    app = await start();
  }
  const j = screen?.timeout ? { pass: false, detail: `no result on the screen${screen.crash ? `: ${screen.crash}` : ''}` } : judgeScreen(screen, c);
  rows.push({ id: c.id, area: c.area, how: c.how, input: c.input, expect: c.expect, pass: j.pass, detail: j.detail, screen });
}
errors.push(...app.pageErrors);
execFileSync('sh', ['-c', `adb exec-out screencap -p > ${path.join(OUT, 'audit-last.png')}`]);
app.ws.close();
adb('forward', '--remove', 'tcp:9335');
for (const line of summarize(rows, 'apk')) console.log(line);
fs.writeFileSync(path.join(OUT, 'android-audit.json'), JSON.stringify({ version, date: new Date().toISOString(), rows, errors }, null, 1));
const failed = rows.filter((r) => !r.pass);
if (failed.length || errors.length) {
  console.error(`FAILED: ${failed.length} of ${rows.length} cases`, errors);
  process.exit(1);
}
console.log(`APK audit passed: ${rows.length} cases.`);
