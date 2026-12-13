// On-device benchmark: same decode -> preprocess -> recognize path as the app.
// URL parameters (all optional): model=q4_k|q8_0, threads=N, sets=a,b,
// raw=1 (skip preprocessing), env=K=V,... (engine variables), autorun=1.

import { ensureIsolation } from './platform/isolation.js';
import { decodeImage } from './input/sources.js';
import { preprocess } from './preprocess/image-ops.js';
import { Recognizer, MODELS, threadsSupported } from './recognition/recognizer.js';
import { toEditable, score } from './latex/normalize.js';

const BASE = new URL('../', import.meta.url).href;
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);

if (await ensureIsolation(new URL('coi-sw.js', BASE).href)) await new Promise(() => {});

for (const [k, m] of Object.entries(MODELS)) $('sel-model').add(new Option(m.label, k, false, k === (q.get('model') || 'q8_0')));
$('sel-threads').value = q.get('threads') || '0';
if (q.get('sets')) {
  const want = q.get('sets').split(',');
  for (const cb of document.querySelectorAll('.set')) cb.checked = want.includes(cb.value);
}

const state = { done: false, error: null, info: null, results: [], summary: null };
window.__bench = state;

function toImageData(img) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

function stats(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pick = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, mean: s.reduce((a, b) => a + b, 0) / s.length, median: pick(0.5), p90: pick(0.9), min: s[0], max: s[s.length - 1] };
}

function summarize(results) {
  const bySet = {};
  for (const r of results) (bySet[r.set] ||= []).push(r);
  const out = {};
  for (const [set, rs] of Object.entries(bySet)) {
    out[set] = {
      n: rs.length,
      exact: rs.filter((r) => r.score.exact).length,
      normalized: rs.filter((r) => r.score.normalized).length,
      meanTokenErrorRate: rs.reduce((a, r) => a + r.score.tokenErrorRate, 0) / rs.length,
      modelMs: stats(rs.filter((r) => !r.warmup).map((r) => r.ms)),
      totalMs: stats(rs.filter((r) => !r.warmup).map((r) => r.totalMs)),
    };
  }
  return out;
}

function addRow(r, imgUrl) {
  const tr = document.createElement('tr');
  const ok = r.score.normalized;
  tr.innerHTML = `<td><img alt="" loading="lazy"><br><small>${r.set}/${r.id}</small></td>`
    + `<td><code></code><br><code></code></td>`
    + `<td class="${ok ? 'pass' : 'fail'}">${r.score.exact ? 'exact' : ok ? 'normalized' : 'TER ' + r.score.tokenErrorRate.toFixed(2)}</td>`
    + `<td>${Math.round(r.ms)} ms</td>`;
  tr.querySelector('img').src = imgUrl;
  const codes = tr.querySelectorAll('code');
  codes[0].textContent = r.truth;
  codes[1].textContent = r.latex;
  $('rows').appendChild(tr);
}

async function memorySnapshot() {
  if (!performance.measureUserAgentSpecificMemory || !self.crossOriginIsolated) return null;
  try { return (await performance.measureUserAgentSpecificMemory()).bytes; } catch (_) { return null; }
}

async function run() {
  $('btn-run').disabled = true;
  $('rows').textContent = '';
  state.done = false;
  state.results = [];
  try {
    const sets = [...document.querySelectorAll('.set')].filter((c) => c.checked).map((c) => c.value);
    const env = q.get('env') ? Object.fromEntries(q.get('env').split(',').map((kv) => kv.split('='))) : null;
    const rec = new Recognizer({ baseUrl: BASE, model: $('sel-model').value, threads: Number($('sel-threads').value), env });
    rec.onProgress = (l, t) => { $('status').textContent = `Downloading model ${t ? Math.round((100 * l) / t) : 0}%`; };
    const memBefore = await memorySnapshot();
    const info = await rec.load();
    state.info = {
      ...info,
      userAgent: navigator.userAgent,
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemoryGB: navigator.deviceMemory ?? null,
      crossOriginIsolated: self.crossOriginIsolated,
      threadsSupported: threadsSupported(),
      preprocessing: q.get('raw') ? 'off' : 'on',
      env,
      memoryBeforeLoadBytes: memBefore,
    };
    let first = true;
    for (const set of sets) {
      const manifest = await (await fetch(`bench/data/${set}/manifest.json`)).json();
      for (const [i, item] of manifest.entries()) {
        $('status').textContent = `${set}: ${i + 1}/${manifest.length}`;
        const url = `bench/data/${set}/${item.file}`;
        const t0 = performance.now();
        const img = await decodeImage(await (await fetch(url)).blob());
        const rgba = toImageData(img);
        const pre = q.get('raw') ? { image: preprocessRaw(rgba) } : preprocess(rgba);
        const tPre = performance.now() - t0;
        if (first) { await rec.recognize(pre.image); first = false; } // warm up threads and caches
        const r = await rec.recognize(pre.image);
        const latex = toEditable(r.latex);
        const res = {
          set, id: item.id, file: item.file, category: item.category || null,
          truth: item.latex, raw: r.latex, latex, ms: r.ms, preMs: tPre,
          totalMs: performance.now() - t0, input: { width: rgba.width, height: rgba.height },
          model: { width: pre.image.width, height: pre.image.height }, score: score(latex, item.latex),
        };
        state.results.push(res);
        addRow(res, url);
      }
    }
    state.info.memoryAfterRunBytes = await memorySnapshot();
    state.info.wasmHeapBytes = rec.info?.heapBytes ?? null;
    state.summary = summarize(state.results);
    $('summary').textContent = JSON.stringify({ info: state.info, summary: state.summary }, null, 2);
    $('status').textContent = 'Done';
    $('btn-copy').disabled = false;
    rec.dispose();
  } catch (e) {
    state.error = e.message || String(e);
    $('status').textContent = 'Error: ' + state.error;
  } finally {
    state.done = true;
    $('btn-run').disabled = false;
  }
}

function preprocessRaw(rgba) {
  const g = new Uint8Array(rgba.width * rgba.height);
  for (let i = 0; i < g.length; i++) g[i] = Math.round(0.299 * rgba.data[4 * i] + 0.587 * rgba.data[4 * i + 1] + 0.114 * rgba.data[4 * i + 2]);
  return { width: rgba.width, height: rgba.height, data: g };
}

$('btn-run').addEventListener('click', run);
$('btn-copy').addEventListener('click', () => navigator.clipboard.writeText(JSON.stringify(state, null, 2)));
if (q.get('autorun')) run();
