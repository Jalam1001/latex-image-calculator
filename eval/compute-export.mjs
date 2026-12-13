// Runs the calculator on every reference case (tests/reference/cases.json)
// with 30 significant digits and writes eval/results/compute-ce.json, which
// eval/reference/compute_reference.py --ce checks against SymPy.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Calculator } from '../web/js/compute/calculator.js';

const { cases } = JSON.parse(await readFile(new URL('../tests/reference/cases.json', import.meta.url), 'utf8'));
const calc = new Calculator({ digits: 30 });
const results = cases.map((c) => {
  calc.setOptions({ angle: c.angle || 'rad' });
  const r = calc.evaluate(c.latex);
  return { id: c.id, latex: c.latex, angle: calc.angle, kind: r.kind, re: r.re, im: r.im, approxText: r.approxText, exactLatex: r.exactLatex, exactJson: r.exactJson ?? null };
});
await mkdir(new URL('./results/', import.meta.url), { recursive: true });
await writeFile(new URL('./results/compute-ce.json', import.meta.url), JSON.stringify({ digits: 30, results }, null, 1) + '\n');
console.log(`wrote ${results.length} results to eval/results/compute-ce.json`);
