// Smoke test of the installed APK inside an Android emulator.
//
// It launches the app, connects to its WebView over the Chrome DevTools
// protocol (debug builds only expose it through adb), feeds two printed
// benchmark images through the real file input, presses Recognize and checks
// the LaTeX the on-device engine produced. It also records whether the
// WebView is cross-origin isolated (multithreaded engine) or fell back.
//
// This runs on an x86_64 emulator, so it proves the APK works end to end;
// it says nothing about speed on a real phone.
//
// Usage: node tests/android/webview-smoke.mjs [outDir]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { score } from '../../web/js/latex/normalize.js';
import { readManifest } from '../helpers/load.mjs';

const PKG = 'io.github.jalam1001.latexcalculator';
const OUT = process.argv[2] || 'android-smoke';
const IDS = ['p12', 'p05'];
fs.mkdirSync(OUT, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

adb('shell', 'am', 'force-stop', PKG);
adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);

// Find the WebView's DevTools socket.
let socket = null;
for (let i = 0; i < 60 && !socket; i++) {
  const unix = adb('shell', 'cat', '/proc/net/unix');
  const m = unix.match(/@(webview_devtools_remote_\d+)/);
  if (m) socket = m[1];
  else await sleep(1000);
}
if (!socket) throw new Error('WebView DevTools socket not found (is this a debug build?)');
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
const pageErrors = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((res) => {
  const id = nextId++;
  pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'evaluate failed');
  return r.result.result.value;
}
await send('Runtime.enable');

// Wait for the page to finish booting.
await evaluate(`new Promise((res) => { const t = setInterval(() => { if (document.readyState === 'complete' && window.__lic) { clearInterval(t); res(true); } }, 200); })`);

const env = await evaluate(`({
  url: location.href,
  userAgent: navigator.userAgent,
  crossOriginIsolated: self.crossOriginIsolated,
  sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
  hardwareConcurrency: navigator.hardwareConcurrency,
})`);

const manifest = readManifest('printed');
const results = [];
for (const id of IDS) {
  const item = manifest.find((x) => x.id === id);
  const t0 = Date.now();
  const r = await evaluate(`(async () => {
    const wait = (fn, ms) => new Promise((res, rej) => {
      const end = Date.now() + ms;
      const t = setInterval(() => { if (fn()) { clearInterval(t); res(); } else if (Date.now() > end) { clearInterval(t); rej(new Error('timeout')); } }, 250);
    });
    const $ = (id) => document.getElementById(id);
    const blob = await (await fetch('bench/data/printed/${item.file}')).blob();
    const dt = new DataTransfer();
    dt.items.add(new File([blob], '${item.file}', { type: 'image/png' }));
    $('file-input').files = dt.files;
    $('file-input').dispatchEvent(new Event('change', { bubbles: true }));
    await wait(() => !$('crop-panel').hidden, 30000);
    await wait(() => /ready/i.test($('engine-status').textContent), 600000);
    $('btn-recognize').click();
    await wait(() => $('btn-recognize').textContent === 'Recognize' && ($('latex').value || $('message').textContent), 600000);
    await wait(() => document.querySelector('#rendered .katex') || $('message').textContent, 10000).catch(() => {});
    return {
      latex: $('latex').value,
      message: $('message').textContent,
      status: $('engine-status').textContent,
      details: $('engine-details').textContent,
      timing: $('timing').textContent,
      rendered: !!document.querySelector('#rendered .katex'),
    };
  })()`);
  const s = score(r.latex, item.latex);
  results.push({ id, expected: item.latex, ...r, normalized: s.normalized, wallMs: Date.now() - t0 });
  console.log(`${id}: ${s.normalized ? 'OK ' : 'BAD'} ${r.latex}  [${r.timing}]`);
}

// The calculator in the APK: the same engine and the same answers as the web app.
const CALCS = [
  { latex: String.raw`\sqrt{2}+3`, want: '4.4142135623731' },
  { latex: String.raw`(1+2i)(3-i)`, want: '5 + 5i' },
  { latex: String.raw`\frac{1}{2}+\frac{1}{3}=\frac{5}{6}`, want: 'True' },
  { words: 'log base 2 of 8', want: '3' },
];
const calcs = [];
for (const c of CALCS) {
  const r = await evaluate(`(async () => {
    const $ = (id) => document.getElementById(id);
    $('result').textContent = ''; // drop the previous result, then wait for the new one
    if (${JSON.stringify(c.words ?? null)}) {
      $('latex').value = ${JSON.stringify(c.words ?? '')};
      $('btn-calc').click(); // 0.5.1: words go in the LaTeX box
    } else {
      $('latex').value = ${JSON.stringify(c.latex ?? '')};
      $('latex').dispatchEvent(new Event('input', { bubbles: true }));
    }
    const end = Date.now() + 60000;
    for (;;) {
      const v = document.querySelector('#result .result-value');
      const e = document.querySelector('#result .result-error');
      if (v && v.dataset.text) return { text: v.dataset.text };
      if (e) return { error: e.textContent };
      if (Date.now() > end) return { error: 'timeout' };
      await new Promise((res) => setTimeout(res, 200));
    }
  })()`);
  calcs.push({ ...c, ...r, ok: r.text === c.want });
  console.log(`calc ${c.latex ?? c.words}: ${r.text === c.want ? 'OK ' : 'BAD'} ${r.text ?? r.error}`);
}
execFileSync('sh', ['-c', `adb exec-out screencap -p > ${path.join(OUT, 'calc.png')}`]);

// Graph mode in the APK (0.3): draw x^2-4 and find a zero with CALC.
const graph = await evaluate(`(async () => {
  const $ = (id) => document.getElementById(id);
  const until = async (fn, ms) => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 200)); } };
  try {
    $('btn-graph').click();
    await until(() => !$('graph-panel').hidden, 10000);
    $('gk-y').click();
    $('y1').value = 'x^2-4';
    $('y1').dispatchEvent(new Event('input', { bubbles: true }));
    $('gk-graph').click();
    await until(() => $('graph-canvas').dataset.curves === '1', 30000);
    $('gk-calc').click();
    await until(() => document.querySelector('.g-item[data-item="zero"]'), 10000);
    document.querySelector('.g-item[data-item="zero"]').click();
    await until(() => document.querySelector('#g-readout .g-kv'), 30000);
    const kv = Object.fromEntries([...document.querySelectorAll('#g-readout .g-kv')].map((s) => [s.querySelector('b').textContent.replace('=', ''), s.querySelector('.g-v').textContent]));
    return { curves: $('graph-canvas').dataset.curves, kv };
  } catch (e) { return { error: String(e) }; }
})()`);
const graphOk = graph.curves === '1' && ['2', '−2'].includes(graph.kv?.X) && graph.kv?.Y === '0';
console.log(`graph x^2-4, CALC zero: ${graphOk ? 'OK ' : 'BAD'} ${JSON.stringify(graph)}`);
execFileSync('sh', ['-c', `adb exec-out screencap -p > ${path.join(OUT, 'graph.png')}`]);

// Algebra in the APK (0.4): solve an equation, an inverse matrix, a word command.
const cas = await evaluate(`(async () => {
  const $ = (id) => document.getElementById(id);
  const until = async (fn, ms) => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 200)); } };
  const out = [];
  const texOf = () => [...document.querySelectorAll('#result .result-sym annotation')].map((a) => a.textContent).join(' ');
  try {
    $('btn-keys').click();
    for (const latex of ['x^2-5x+6=0', '\\\\begin{pmatrix}1&2\\\\\\\\3&4\\\\end{pmatrix}^{-1}', '\\\\operatorname{factor}(x^2-1)']) {
      $('latex').value = latex;
      $('latex').dispatchEvent(new Event('input', { bubbles: true }));
      const prev = texOf();
      await until(() => document.querySelector('#result .badge') && texOf() && texOf() !== prev, 30000);
      out.push({ latex, badge: document.querySelector('#result .badge').textContent, tex: texOf() });
    }
    return { out };
  } catch (e) { return { error: String(e), out }; }
})()`);
const casOk = !cas.error && cas.out?.length === 3 && cas.out.every((o) => o.badge === 'Exact')
  && /x=2/.test(cas.out[0].tex) && /x=3/.test(cas.out[0].tex) && /\\frac\{3\}\{2\}/.test(cas.out[1].tex) && /x-1/.test(cas.out[2].tex);
console.log(`algebra: ${casOk ? 'OK ' : 'BAD'} ${JSON.stringify(cas)}`);
execFileSync('sh', ['-c', `adb exec-out screencap -p > ${path.join(OUT, 'algebra.png')}`]);

// Numerics and 3D in the APK (0.5): an ODE with its chart, statistics, and a 3D surface drawn on its canvas.
const num = await evaluate(`(async () => {
  const $ = (id) => document.getElementById(id);
  const until = async (fn, ms) => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 200)); } };
  const texOf = () => [...document.querySelectorAll('#result .result-sym annotation')].map((a) => a.textContent).join(' ');
  const out = [];
  try {
    $('btn-keys').click();
    for (const latex of ["\\\\operatorname{ode}(y''=-0.4y'-9y, y(0)=1, y'(0)=0, t, 10)", '\\\\operatorname{stats}(\\\\{2,4,4,4,5,5,7,9\\\\})', '\\\\operatorname{plot3d}(\\\\sin(x)\\\\cos(y))']) {
      $('latex').value = latex;
      $('latex').dispatchEvent(new Event('input', { bubbles: true }));
      const prev = texOf();
      await until(() => document.querySelector('#result .badge') && texOf() && texOf() !== prev, 30000);
      await new Promise((r) => setTimeout(r, 400));
      const cv = document.querySelector('#result .plot3d-canvas');
      out.push({ latex, badge: document.querySelector('#result .badge').textContent, tex: texOf(), charts: document.querySelectorAll('#result .result-chart canvas').length, plot3d: cv ? cv.width * cv.height > 0 : false });
    }
    return { out };
  } catch (e) { return { error: String(e), out }; }
})()`);
const numOk = !num.error && num.out?.length === 3 && num.out.every((o) => o.badge === 'Numerical')
  && /0\.002/.test(num.out[0].tex) && num.out[0].charts >= 1 && /\\bar\{x\}=5/.test(num.out[1].tex) && num.out[2].plot3d;
console.log(`numerics and 3D: ${numOk ? 'OK ' : 'BAD'} ${JSON.stringify(num)}`);
execFileSync('sh', ['-c', `adb exec-out screencap -p > ${path.join(OUT, 'numeric-3d.png')}`]);

ws.close();
adb('forward', '--remove', 'tcp:9333');
execFileSync('sh', ['-c', `adb exec-out screencap -p > ${path.join(OUT, 'screen.png')}`]);

const report = { env, results, calcs, graph, cas, num, pageErrors, date: new Date().toISOString() };
fs.writeFileSync(path.join(OUT, 'android-smoke.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ env, engine: results[0]?.details, status: results[0]?.status, pageErrors }, null, 2));

const failed = [...results.filter((r) => !r.normalized || !r.rendered).map((r) => r.id), ...calcs.filter((c) => !c.ok).map((c) => c.latex ?? c.words), ...(graphOk ? [] : ['graph']), ...(casOk ? [] : ['algebra']), ...(numOk ? [] : ['numerics'])];
if (failed.length || pageErrors.length) {
  console.error('FAILED:', failed, pageErrors);
  process.exit(1);
}
console.log('APK smoke test passed.');
