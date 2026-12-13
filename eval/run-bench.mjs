// Run the benchmark page in headless Chromium and score the results.
//
//   node eval/run-bench.mjs [--model q4_k] [--threads 0] [--sets a,b]
//                           [--raw] [--env K=V,...] [--label name] [--no-coi]
//
// Writes eval/results/<label>.json (every prediction) and prints a Markdown
// summary. Mathematical equivalence is scored here, in Node, with the
// Cortex Compute Engine (see eval/equivalence.mjs).

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from '../scripts/serve.mjs';
import { launchBrowser } from './browser.mjs';
import { equivalence } from './equivalence.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const model = get('--model', 'q4_k');
const threads = get('--threads', '0');
const sets = get('--sets', 'printed,printed-photo,handwritten');
const env = get('--env', '');
const raw = args.includes('--raw');
const coi = !args.includes('--no-coi');
const label = get('--label', `${model}-t${threads}${raw ? '-raw' : ''}${env ? '-' + env.replace(/[^a-zA-Z0-9]+/g, '_') : ''}`);

const port = 8094;
const server = await startServer({ port, root: join(ROOT, 'web'), coi });
const browser = await launchBrowser();
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('pageerror:', e.message));
const qs = new URLSearchParams({ autorun: '1', model, threads, sets });
if (raw) qs.set('raw', '1');
if (env) qs.set('env', env);
if (!coi) qs.set('nocoi', '1');
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/bench.html?${qs}`);
await page.waitForFunction(() => window.__bench && window.__bench.done, null, { timeout: 30 * 60 * 1000, polling: 1000 });
const state = await page.evaluate(() => window.__bench);
await browser.close();
server.close();
if (state.error) { console.error('benchmark failed:', state.error); process.exit(1); }

for (const r of state.results) r.equivalence = equivalence(r.latex, r.truth);

const bySet = {};
for (const r of state.results) (bySet[r.set] ||= []).push(r);
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a');
const lines = [];
lines.push(`Run ${label}: ${state.info.variant} build, ${state.info.threads} thread(s), model ${model}, preprocessing ${state.info.preprocessing}, wall ${(Date.now() - t0) / 1000 | 0}s`);
lines.push('');
lines.push('| Set | Images | Exact match | Normalized match | Math-equivalent (applicable) | Mean token error rate | Model ms median | p90 | Total ms median |');
lines.push('|---|---|---|---|---|---|---|---|---|');
for (const [set, rs] of Object.entries(bySet)) {
  const s = state.summary[set];
  const app = rs.filter((r) => r.equivalence.applicable);
  const eq = app.filter((r) => r.equivalence.equivalent);
  lines.push(`| ${set} | ${rs.length} | ${s.exact} (${pct(s.exact, rs.length)}) | ${s.normalized} (${pct(s.normalized, rs.length)}) | ${eq.length}/${app.length} (${pct(eq.length, app.length)}) | ${s.meanTokenErrorRate.toFixed(3)} | ${Math.round(s.modelMs.median)} | ${Math.round(s.modelMs.p90)} | ${Math.round(s.totalMs.median)} |`);
}
lines.push('');
lines.push(`Model file ${(state.info.modelBytes / 1048576).toFixed(1)} MB, load ${Math.round(state.info.loadMs)} ms (init ${Math.round(state.info.initMs)} ms), WASM heap ${(state.info.wasmHeapBytes / 1048576).toFixed(0)} MB` +
  (state.info.memoryAfterRunBytes ? `, page memory ${(state.info.memoryAfterRunBytes / 1048576).toFixed(0)} MB (measureUserAgentSpecificMemory)` : ''));

await mkdir(join(ROOT, 'eval/results'), { recursive: true });
await writeFile(join(ROOT, 'eval/results', `${label}.json`), JSON.stringify({ label, args, ...state }, null, 2) + '\n');
console.log(lines.join('\n'));
