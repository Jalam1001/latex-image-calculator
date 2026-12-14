// Runs the graph module on every case in tests/reference/graph-cases.json and
// writes eval/results/graph-js.json, which eval/reference/graph_reference.py
// checks against NumPy, SciPy and mpmath.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Calculator } from '../web/js/compute/calculator.js';
import { compileFunction } from '../web/js/graph/compile.js';
import { findZeros, findExtrema, findIntersections, derivative, integrate } from '../web/js/graph/analyze.js';

const spec = JSON.parse(await readFile(new URL('../tests/reference/graph-cases.json', import.meta.url), 'utf8'));
const calc = new Calculator();

function fn(latex, angle = 'rad') {
  const r = calc.functionOf(latex);
  if (!r.ok) throw new Error(`${latex}: ${r.message}`);
  return compileFunction(r.json, { angle });
}

const num = (v) => (Number.isFinite(v) ? v : null);
const cases = spec.cases.map((c) => {
  const f = fn(c.latex, c.angle);
  const xs = c.xs ?? [c.a, (2 * c.a + c.b) / 3, (c.a + 2 * c.b) / 3, c.b, (c.a + c.b) / 2 + 0.123];
  const out = { id: c.id, values: xs.map((x) => [x, num(f(x))]) };
  if (c.zeros) out.zeros = findZeros(f, c.a, c.b).map((p) => p.x);
  if (c.min) out.min = findExtrema(f, c.a, c.b, 'min').map((p) => [p.x, p.y]);
  if (c.max) out.max = findExtrema(f, c.a, c.b, 'max').map((p) => [p.x, p.y]);
  out.dx = (c.dx ?? []).map((x) => [x, num(derivative(f, x))]);
  out.int = (c.int ?? []).map(([a, b]) => [a, b, num(integrate(f, a, b).value)]);
  return out;
});
const intersections = spec.intersections.map((c) => ({
  id: c.id,
  points: findIntersections(fn(c.f), fn(c.g), c.a, c.b).map((p) => [p.x, p.y]),
}));
await mkdir(new URL('./results/', import.meta.url), { recursive: true });
await writeFile(new URL('./results/graph-js.json', import.meta.url), JSON.stringify({ cases, intersections }, null, 1) + '\n');
console.log(`wrote ${cases.length} graph cases and ${intersections.length} intersection cases to eval/results/graph-js.json`);
