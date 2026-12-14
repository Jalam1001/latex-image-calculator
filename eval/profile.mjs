// Performance profile of the web app in headless Chromium (0.5).
//
// Measures startup, calculation latency, recognition (OCR) latency kept
// apart from calculation, memory, interactive plotting frame rate and the
// size of what is downloaded. It is version-agnostic, so the same script
// profiles 0.4.0 (the baseline) and 0.5.0.
//
//   node eval/profile.mjs [--out eval/results/profile.json] [--runs 3] [--web path/to/web]
//
// Prints one "PERF {json}" line per measurement and a summary. These are
// numbers from a CI runner, not from Android hardware: the benchmark page
// (web/benchmark.html) measures on a device.
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from '../scripts/serve.mjs';
import { launchBrowser } from './browser.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (name, def) => { const k = process.argv.indexOf(name); return k > 0 ? process.argv[k + 1] : def; };
// --web measures another copy of the app (CI uses it for the previous release).
const WEB = path.resolve(arg('--web', path.join(ROOT, 'web')));
const OUT = path.resolve(arg('--out', path.join(ROOT, 'eval/results/profile.json')));
const RUNS = Number(arg('--runs', 3));

const out = { version: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version, when: new Date().toISOString(), node: process.version, cpu: '', items: {} };
try { out.cpu = (await import('node:os')).cpus()[0]?.model || ''; } catch (_) { /* ignore */ }
const perf = (name, value) => { out.items[name] = value; console.log(`PERF ${JSON.stringify({ name, ...value })}`); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const r1 = (x) => Math.round(x * 10) / 10;

// ---------- sizes ----------
function dirSize(dir, skip = () => false) {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (skip(p)) continue;
    total += e.isDirectory() ? dirSize(p, skip) : fs.statSync(p).size;
  }
  return total;
}
const MB = (b) => r1(b / 1048576 * 10) / 10;
const sizes = {
  webTotalMB: MB(dirSize(WEB, (p) => p.endsWith('.apk'))),
  modelsMB: MB(dirSize(path.join(WEB, 'models'))),
  engineMB: MB(dirSize(path.join(WEB, 'engine'))),
  benchImagesMB: MB(dirSize(path.join(WEB, 'bench'))),
  vendorMB: MB(dirSize(path.join(WEB, 'vendor'))),
  appCodeKB: Math.round(dirSize(path.join(WEB, 'js')) / 1024),
  cssKB: Math.round(dirSize(path.join(WEB, 'css')) / 1024),
};
perf('sizes', sizes);
console.log(`PERF-ENV ${JSON.stringify({ cpu: out.cpu, cores: (await import('node:os')).cpus().length, node: process.version })}`);

const srv = await startServer({ port: 0, root: WEB, coi: true });
const url = `http://127.0.0.1:${srv.address().port}/`;
const browser = await launchBrowser();

async function newPage() {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  return { context, page };
}

/** Put LaTeX in the box, press = and wait for the new result. Returns { wallMs, engineMs, text }. */
async function calc(page, latex) {
  return page.evaluate(async (src) => {
    const box = document.getElementById('latex');
    const result = document.getElementById('result');
    // Repeated runs give the same answer, so start from an empty display.
    result.innerHTML = '';
    const before = '';
    box.value = src;
    const t0 = performance.now();
    document.getElementById('btn-calc').click();
    const done = () => {
      const meta = result.querySelector('.result-meta');
      const err = result.querySelector('.result-error, .result-function');
      return result.innerHTML !== before && (meta || err) && !document.getElementById('btn-calc').classList.contains('busy');
    };
    await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error(`no result for ${src}`)), 30000);
      const tick = () => { if (done()) { clearTimeout(deadline); resolve(); } else requestAnimationFrame(tick); };
      tick();
    });
    const wallMs = performance.now() - t0;
    const meta = result.querySelector('.result-meta')?.textContent || '';
    const m = /([\d.]+)\s*(ms|s)\s*$/.exec(meta);
    const engineMs = m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : null;
    return { wallMs, engineMs, text: result.textContent.slice(0, 120) };
  }, latex);
}

// ---------- startup ----------
const cold = [];
const firstCalc = [];
for (let k = 0; k < RUNS; k++) {
  const { context, page } = await newPage();
  await page.goto(url);
  await page.waitForSelector('#keypad .key');
  // The app reloads itself once on first visit to install its service worker.
  await page.waitForLoadState('load');
  const nav = await page.evaluate(() => {
    const e = performance.getEntriesByType('navigation')[0];
    return { domContentLoaded: e?.domContentLoadedEventEnd ?? null, load: e?.loadEventEnd ?? null };
  });
  const ready = await page.evaluate(async () => {
    const t = performance.now();
    while (!document.querySelector('#keypad .key')) await new Promise((r) => setTimeout(r, 5));
    return t;
  });
  cold.push({ ...nav, keysVisible: ready });
  const c = await calc(page, '1+1');
  firstCalc.push(c.wallMs);
  await context.close();
}
perf('startup', {
  domContentLoadedMs: r1(median(cold.map((c) => c.domContentLoaded))),
  loadMs: r1(median(cold.map((c) => c.load))),
  firstCalculationMs: r1(median(firstCalc)),
  note: 'cold context each run; first calculation includes starting the compute worker and loading the Compute Engine',
});

// ---------- calculation latency ----------
const CASES = [
  ['arithmetic', '\\frac{\\sqrt{8}}{3}+\\frac{1}{2}'],
  ['trig', '\\sin(30)+\\cos(60)'],
  ['big factorial', '200!'],
  ['solve quadratic', 'x^2-5x+6=0'],
  ['system 3x3', '\\begin{cases}x+y+z=6\\\\2x-y+z=3\\\\x+2y-z=2\\end{cases}'],
  ['derivative', '\\frac{d}{dx}\\left(x^2\\sin x\\right)'],
  ['integral', '\\int xe^{x}\\,dx'],
  ['definite integral', '\\int_{0}^{\\pi}\\sin x\\,dx'],
  ['limit', '\\lim_{x\\to 0}\\frac{\\sin x}{x}'],
  ['taylor', '\\operatorname{taylor}(\\sin x,x,0,7)'],
  ['determinant 3x3', '\\det\\begin{pmatrix}2&1&3\\\\0&-1&4\\\\1&2&0\\end{pmatrix}'],
  ['eigenvalues', '\\operatorname{eigenvalues}\\begin{pmatrix}2&1\\\\1&2\\end{pmatrix}'],
  // 0.5 commands (report "not available" on 0.4.0).
  ['newton', '\\operatorname{newton}(x^3-2x-5,x,2)'],
  ['adaptive integral', '\\operatorname{nint}(e^{-x^2},x,-\\infty,\\infty)'],
  ['ode rk45', '\\operatorname{ode}(y\'\'+0.4y\'+4y=0,y(0)=1,y\'(0)=0,t,0,20)'],
  ['minimize', '\\operatorname{minimize}((1-x)^2+100(y-x^2)^2,(x,y),(-1.2,1))'],
  ['linprog', '\\operatorname{lpmax}(3x+2y,\\begin{cases}x+y\\le 4\\\\x+3y\\le 6\\end{cases})'],
  ['stats', '\\operatorname{stats}(2,4,4,4,5,5,7,9)'],
  ['normalcdf', '\\operatorname{normalcdf}(-1.96,1.96,0,1)'],
];
{
  const { context, page } = await newPage();
  await page.goto(url);
  await page.waitForSelector('#keypad .key');
  await calc(page, '1+1');
  for (const [name, latex] of CASES) {
    const times = [];
    let last;
    for (let k = 0; k < RUNS; k++) {
      last = await calc(page, latex).catch((e) => ({ wallMs: NaN, engineMs: null, text: String(e.message) }));
      times.push(last.wallMs);
      if (!Number.isFinite(last.wallMs)) break;
    }
    perf(`calc: ${name}`, { wallMs: r1(median(times)), engineMs: last.engineMs, shows: last.text.replace(/\s+/g, ' ').slice(0, 80) });
  }

  // ---------- plotting ----------
  const fps = await page.evaluate(async () => {
    document.getElementById('btn-graph').click();
    await new Promise((r) => setTimeout(r, 300));
    document.getElementById('btn-examples').click();
    const chip = document.querySelector('#graph-examples .chip');
    chip?.click();
    await new Promise((r) => setTimeout(r, 800));
    const canvas = document.getElementById('graph-canvas');
    const box = canvas.getBoundingClientRect();
    let frames = 0; let running = true;
    const count = () => { frames++; if (running) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    const t0 = performance.now();
    const ev = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true }));
    const cx = box.left + box.width / 2; const cy = box.top + box.height / 2;
    ev('pointerdown', cx, cy);
    for (let k = 1; k <= 60; k++) { ev('pointermove', cx + 2 * k, cy + k); await new Promise((r) => requestAnimationFrame(r)); }
    ev('pointerup', cx + 120, cy + 60);
    running = false;
    const ms = performance.now() - t0;
    return { frames, ms, example: chip?.textContent || '' };
  });
  perf('graph 2D pan', { fps: r1(fps.frames / (fps.ms / 1000)), ms: r1(fps.ms), example: fps.example });

  // 3D rotation (0.5): drag a 49 × 49 surface with one finger for 60 frames.
  await page.evaluate(() => { document.getElementById('btn-keys').click(); });
  const rot = await calc(page, '\\operatorname{plot3d}(\\sin(\\sqrt{x^2+y^2}), x, -8, 8, y, -8, 8)').then(() => page.evaluate(async () => {
    const canvas = document.querySelector('#result .plot3d-canvas');
    if (!canvas) return null;
    canvas.scrollIntoView();
    await new Promise((r) => setTimeout(r, 300));
    const box = canvas.getBoundingClientRect();
    let frames = 0; let running = true;
    const count = () => { frames++; if (running) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    const ev = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true }));
    const cx = box.left + box.width / 2; const cy = box.top + box.height / 2;
    const t0 = performance.now();
    ev('pointerdown', cx, cy);
    for (let k = 1; k <= 60; k++) { ev('pointermove', cx + 3 * k, cy + k); await new Promise((r) => requestAnimationFrame(r)); }
    ev('pointerup', cx + 180, cy + 60);
    running = false;
    return { frames, ms: performance.now() - t0 };
  })).catch(() => null);
  perf('3D surface rotate', rot ? { fps: r1(rot.frames / (rot.ms / 1000)), ms: r1(rot.ms), grid: '49 × 49' } : { fps: null, note: 'no 3D plots in this version' });

  // ---------- memory ----------
  const mem = await page.evaluate(async () => {
    const r = {};
    if (performance.memory) r.jsHeapMB = Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10;
    if (self.crossOriginIsolated && performance.measureUserAgentSpecificMemory) {
      try { const m = await performance.measureUserAgentSpecificMemory(); r.pageAndWorkersMB = Math.round(m.bytes / 1048576 * 10) / 10; } catch (e) { r.uaMemoryError = String(e.message || e); }
    }
    return r;
  });
  perf('memory after calculations and graph', mem);
  await context.close();
}

// ---------- recognition (OCR), kept apart from calculation ----------
{
  const { context, page } = await newPage();
  await page.goto(url);
  await page.waitForSelector('#keypad .key');
  const manifest = JSON.parse(fs.readFileSync(path.join(WEB, 'bench/data/printed/manifest.json'), 'utf8'));
  const items = (manifest.items || manifest).slice(0, 4);
  const rec = [];
  let loadMs = null;
  for (const [k, it] of items.entries()) {
    await page.click('#btn-image');
    const t0 = Date.now();
    await page.setInputFiles('#file-input', path.join(WEB, 'bench/data/printed', it.file));
    await page.waitForSelector('#crop-panel:not([hidden])');
    await page.waitForFunction(() => /ready/i.test(document.getElementById('engine-status').textContent), null, { timeout: 180000 });
    if (k === 0) loadMs = Date.now() - t0;
    await page.click('#btn-recognize');
    await page.waitForFunction(() => /Recognized in/.test(document.getElementById('timing').textContent), null, { timeout: 120000 });
    const t = await page.textContent('#timing');
    const num = (re) => { const m = re.exec(t); return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : null; };
    rec.push({ file: it.file, totalMs: num(/Recognized in ([\d.]+) (ms|s)/), modelMs: num(/model ([\d.]+) (ms|s)/), prepareMs: num(/preparing the image ([\d.]+) (ms|s)/) });
    await page.evaluate(() => { document.getElementById('timing').textContent = ''; });
  }
  perf('recognition', {
    recognizerLoadMs: loadMs,
    medianTotalMs: median(rec.map((r) => r.totalMs)),
    medianModelMs: median(rec.map((r) => r.modelMs)),
    medianPrepareMs: median(rec.map((r) => r.prepareMs)),
    images: rec,
    note: 'recognition only; calculation time is measured separately',
  });
  const mem = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null));
  perf('memory after recognition', { jsHeapMB: mem });
  await context.close();
}

await browser.close();
srv.close();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log(`Profile written to ${path.relative(ROOT, OUT)}`);
