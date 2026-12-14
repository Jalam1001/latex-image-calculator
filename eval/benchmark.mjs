// Runs the calculation benchmark page (web/bench.html, "Calculation
// benchmark") in headless Chromium, prints one "BENCH {json}" line per test
// and a summary, and writes eval/results/benchmark.json.
//
//   node eval/benchmark.mjs [--repeats 5] [--out eval/results/benchmark.json]
//
// These are CI runner numbers. On a phone or tablet, open bench.html in the
// app's web address and press "Run calculation benchmark" for that device.
// Image recognition is benchmarked by eval/run-bench.mjs (the same page's
// recognition section), so model time is never added to calculation time.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../scripts/serve.mjs';
import { launchBrowser } from './browser.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (name, def) => { const k = process.argv.indexOf(name); return k > 0 ? process.argv[k + 1] : def; };
const repeats = Number(arg('--repeats', 5));
const OUT = path.resolve(arg('--out', path.join(ROOT, 'eval/results/benchmark.json')));

const srv = await startServer({ port: 0, root: path.join(ROOT, 'web'), coi: true });
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await launchBrowser();
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
// The page installs its service worker and reloads once; let that settle first.
await page.goto(`${base}bench.html`);
await page.waitForLoadState('load');
await page.waitForFunction(() => self.crossOriginIsolated, null, { timeout: 30000 }).catch(() => {});
await page.goto(`${base}bench.html?compute=1&repeats=${repeats}`);
await page.waitForFunction(() => window.__computeBench?.done, null, { timeout: 15 * 60 * 1000, polling: 500 });
const state = await page.evaluate(() => window.__computeBench);
await browser.close();
srv.close();

const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const out = { version, when: new Date().toISOString(), runner: { cpu: os.cpus()[0]?.model || '', cores: os.cpus().length, node: process.version }, ...state };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
for (const r of [...state.results, ...state.draw]) console.log(`BENCH ${JSON.stringify(r)}`);
console.log(`BENCH-SUMMARY ${JSON.stringify(state.summary)}`);
console.log(`BENCH-ENV ${JSON.stringify({ runner: out.runner, browser: state.env?.userAgent })}`);
if (state.error) { console.error('benchmark failed:', state.error); process.exit(1); }
const failed = state.results.filter((r) => !r.pass).concat(state.draw.filter((d) => !d.pass));
console.log(`${state.summary.passed}/${state.summary.total} calculations correct, ${state.draw.length - state.draw.filter((d) => !d.pass).length}/${state.draw.length} drawings, calculator start ${state.summary.calculatorStartMs} ms`);
if (failed.length) { for (const f of failed) console.error(`FAIL ${f.id}: ${f.detail}`); process.exit(1); }
