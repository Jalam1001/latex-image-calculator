// Calculation benchmark (0.5): runs web/bench/compute-suite.json through the
// same compute worker as the app, checks each answer against NumPy, SciPy,
// SymPy or mpmath, and times it. Drawing tests time the app's own 2D graph
// and 3D plot code. Image recognition is timed apart, by the recognition
// benchmark on this page, so model time never mixes with calculation time.
// URL parameters: compute=1 runs it on load, repeats=N (default 5).

import { ComputeClient } from './compute/client.js';
import { checkResult } from './bench-check.js';
import { compileFunction } from './graph/compile.js';
import { drawGraph, CURVE_COLORS } from './graph/plotter.js';
import { STANDARD } from './graph/view.js';
import { Plot3D } from './ui/plot3d.js';

const BASE = new URL('../', import.meta.url).href;
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const r2 = (x) => Math.round(x * 100) / 100;

const state = { done: false, error: null, env: null, startMs: null, results: [], draw: [], summary: null };
window.__computeBench = state;
if (q.get('repeats')) $('sel-repeats').value = q.get('repeats');

function row(cells, cls) {
  const tr = document.createElement('tr');
  cells.forEach((c, i) => { const td = document.createElement('td'); td.textContent = c; if (i === 2 && cls) td.className = cls; tr.append(td); });
  $('c-rows').append(tr);
}

async function timeCase(compute, c, repeats) {
  const times = [];
  let r;
  for (let i = 0; i <= repeats; i++) { // the first run warms up and is not timed
    const t0 = performance.now();
    r = await compute.evaluate(c.latex, { angle: 'rad', digits: 15 });
    if (i) times.push(performance.now() - t0);
  }
  return { r, times };
}

async function drawTest(compute, d, repeats) {
  const n = Math.max(10, repeats * 4);
  const times = [];
  if (d.kind === 'graph2d') {
    const curves = [];
    for (const [i, latex] of d.functions.entries()) {
      const fr = await compute.functionOf(latex);
      if (!fr.ok) throw new Error(fr.message || 'not a function of x');
      curves.push({ f: compileFunction(fr.json, { angle: 'rad' }), color: CURVE_COLORS[i] });
    }
    const cv = document.createElement('canvas');
    const W = 412; const H = 300; const dpr = 2;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d');
    const colors = { bg: '#b6c3a2', ink: '#1b2416', muted: '#4c5a42', grid: 'rgba(27, 36, 22, 0.13)' };
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawGraph(g, { win: { ...STANDARD }, width: W, height: H, curves, colors });
      times.push(performance.now() - t0);
    }
    return { times, frames: n, size: `${W}×${H} at ${dpr}×` };
  }
  const t0 = performance.now();
  const r = await compute.evaluate(d.latex, { angle: 'rad', digits: 15 });
  const calcMs = performance.now() - t0;
  const spec = r.plots3d?.[0];
  if (!spec) throw new Error(r.message || 'no 3D data');
  const host = $('c-stage');
  host.textContent = '';
  const p = new Plot3D(host, spec);
  try {
    for (let i = 0; i < n; i++) {
      p.az += 0.05; // a new angle each frame, as when dragging
      const s = performance.now();
      p.drawNow();
      times.push(performance.now() - s);
    }
  } finally { p.destroy(); host.textContent = ''; }
  const grid = spec.surface ? `${spec.surface.nu}×${spec.surface.nv}` : '';
  return { times, frames: n, calcMs, size: grid };
}

async function run() {
  $('btn-compute').disabled = true;
  $('c-rows').textContent = '';
  Object.assign(state, { done: false, error: null, results: [], draw: [], summary: null });
  const repeats = Number($('sel-repeats').value) || 5;
  const compute = new ComputeClient(BASE);
  try {
    const suite = await (await fetch(new URL('bench/compute-suite.json', BASE))).json();
    state.env = { userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency, deviceMemoryGB: navigator.deviceMemory ?? null, repeats, when: new Date().toISOString(), version: $('c-version')?.textContent || '' };
    $('c-status').textContent = 'Starting the calculator';
    const t0 = performance.now();
    await compute.start();
    state.startMs = performance.now() - t0;
    for (const [i, c] of suite.cases.entries()) {
      $('c-status').textContent = `Calculation ${i + 1}/${suite.cases.length}`;
      let res;
      try {
        const { r, times } = await timeCase(compute, c, repeats);
        const v = checkResult(r, c);
        res = { id: c.id, area: c.area, title: c.title, pass: v.pass, detail: v.detail, medianMs: r2(median(times)), minMs: r2(Math.min(...times)), workerMs: r2(r.ms ?? NaN) };
      } catch (e) {
        res = { id: c.id, area: c.area, title: c.title, pass: false, detail: e.message, medianMs: NaN, minMs: NaN };
      }
      state.results.push(res);
      row([c.area, c.title, res.pass ? 'pass' : 'FAIL', `${res.medianMs} ms`], res.pass ? 'pass' : 'fail');
    }
    for (const d of suite.draw) {
      $('c-status').textContent = `Drawing: ${d.title}`;
      let res;
      try {
        const t = await drawTest(compute, d, repeats);
        res = { id: d.id, area: d.area, title: d.title, pass: true, medianMs: r2(median(t.times)), maxMs: r2(Math.max(...t.times)), frames: t.frames, size: t.size, calcMs: t.calcMs !== undefined ? r2(t.calcMs) : undefined };
      } catch (e) {
        res = { id: d.id, area: d.area, title: d.title, pass: false, detail: e.message, medianMs: NaN };
      }
      state.draw.push(res);
      row([d.area, d.title, res.pass ? 'drawn' : 'FAIL', `${res.medianMs} ms/frame`], res.pass ? 'pass' : 'fail');
    }
    const areas = {};
    for (const r of state.results) {
      const a = (areas[r.area] ||= { n: 0, pass: 0, ms: [] });
      a.n++; if (r.pass) a.pass++; a.ms.push(r.medianMs);
    }
    state.summary = {
      calculatorStartMs: r2(state.startMs),
      passed: state.results.filter((r) => r.pass).length,
      total: state.results.length,
      areas: Object.fromEntries(Object.entries(areas).map(([k, a]) => [k, { pass: `${a.pass}/${a.n}`, medianMs: r2(median(a.ms)), slowestMs: r2(Math.max(...a.ms)) }])),
      // Time to run the drawing code for one frame; the browser paints afterwards.
      drawing: Object.fromEntries(state.draw.map((d) => [d.id, { drawCodeMsPerFrame: d.medianMs }])),
    };
    $('c-summary').textContent = JSON.stringify({ env: state.env, summary: state.summary }, null, 2);
    $('c-status').textContent = `Done: ${state.summary.passed}/${state.summary.total} correct`;
    $('btn-compute-copy').disabled = false;
  } catch (e) {
    state.error = e.message || String(e);
    $('c-status').textContent = 'Error: ' + state.error;
  } finally {
    compute.worker?.terminate();
    state.done = true;
    $('btn-compute').disabled = false;
  }
}

$('btn-compute').addEventListener('click', run);
$('btn-compute-copy').addEventListener('click', () => navigator.clipboard.writeText(JSON.stringify(state, null, 2)));
if (q.get('compute')) run();
