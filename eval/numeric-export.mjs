// Runs the 0.5 numeric commands on every case in
// tests/reference/numeric-cases.json and writes eval/results/numeric-js.json:
// for each case whether it worked, its status (numeric, exact, failed) and
// the numbers asked for by the case (`value` is the main result, `values.k`
// a named part such as y(10) or a fitted parameter). Also the time taken.
// eval/reference/numeric_reference.py compares them with SciPy, NumPy and mpmath.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Calculator } from '../web/js/compute/calculator.js';

const { cases } = JSON.parse(await readFile(new URL('../tests/reference/numeric-cases.json', import.meta.url), 'utf8'));
const calc = new Calculator({ digits: 15 });
const out = {};
for (const c of cases) {
  const t0 = performance.now();
  let r;
  try { r = calc.evaluate(c.latex); } catch (e) { r = { ok: false, message: String(e) }; }
  const ms = performance.now() - t0;
  const got = {};
  for (const key of Object.keys(c.check)) {
    let v;
    if (key === 'value') v = typeof r.resultJson === 'number' ? r.resultJson : (Array.isArray(r.resultJson) && r.resultJson[0] === 'Rational' ? r.resultJson[1] / r.resultJson[2] : r.resultJson);
    else v = r.values?.[key.slice('values.'.length)];
    got[key] = typeof v === 'number' ? v : (v === undefined ? null : String(v));
  }
  out[c.id] = { ok: !!r.ok && r.kind !== 'error', status: r.status ?? null, message: r.message ?? null, got, ms };
}
await mkdir(new URL('results/', import.meta.url), { recursive: true });
await writeFile(new URL('results/numeric-js.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(`exported ${cases.length} numeric cases`);
