// Runs the 0.4 algebra engine on every case in tests/reference/cas-cases.json
// and writes eval/results/cas-ce.json: for each case what the calculator
// said (ok, kind, status, whether it used decimals) and its answer reduced
// to numbers, which eval/reference/cas_reference.py compares with SymPy,
// NumPy, SciPy and mpmath.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Calculator } from '../web/js/compute/calculator.js';
import { hasFloat, headsIn } from '../web/js/compute/ce-util.js';

const { cases } = JSON.parse(await readFile(new URL('../tests/reference/cas-cases.json', import.meta.url), 'utf8'));
const calc = new Calculator({ digits: 15 });
const ce = calc.ce;

// Sample points for free letters, chosen away from special values.
const POINTS = [
  { x: 0.7, y: -1.3, z: 2.1, t: 0.45, a: 1.9, b: -0.6, c: 0.35, d: 2.6, n: 5, k: 3 },
  { x: 1.6, y: 0.8, z: -0.9, t: 1.35, a: -1.1, b: 2.3, c: -1.7, d: 0.4, n: 8, k: 2 },
  { x: 2.35, y: 1.9, z: 0.55, t: 2.2, a: 0.6, b: -2.8, c: 1.2, d: -1.5, n: 11, k: 4 },
];

function num(json, at = {}) {
  let e = ce.box(json, { canonical: true });
  if (Object.keys(at).length) e = e.subs(at);
  const v = e.N();
  const re = v.re; const im = v.im;
  if (typeof re === 'number' && Number.isFinite(re)) return [re, typeof im === 'number' && Number.isFinite(im) ? im : 0];
  const n = Number(v.valueOf?.());
  return Number.isFinite(n) ? [n, 0] : null;
}
const isList = (j) => Array.isArray(j) && j[0] === 'List';

function matrixEntries(j) {
  if (!Array.isArray(j)) return null;
  const rows = j[0] === 'Matrix' ? j[1] : j;
  if (!isList(rows)) return null;
  return rows.slice(1).map((r) => (isList(r) ? r.slice(1) : [r]).map((e) => num(e)));
}

function fingerprint(c, r) {
  const at = c.at ? POINTS.map((p) => ({ ...p, ...c.at })) : POINTS;
  switch (c.check) {
    case 'expr': case 'antideriv': case 'series':
      return { points: at, values: at.map((p) => num(r.resultJson ?? r.exactJson, p)) };
    case 'value':
      if (r.re !== undefined) return { value: [Number(r.re), Number(r.im || 0)] };
      return { value: num(r.resultJson) };
    case 'solve':
      return { solutions: (r.solutions || []).map((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, num(v)]))) };
    case 'solvesym':
      return { points: POINTS, values: POINTS.map((p) => (r.solutions || []).map((s) => num(s[c.var], p))) };
    case 'matrix':
      return { matrix: matrixEntries(r.resultJson) };
    case 'multiset': {
      const vals = isList(r.resultJson) ? r.resultJson.slice(1).map((e) => num(e)) : [];
      const mult = r.multiplicities || vals.map(() => 1);
      return { multiset: vals.flatMap((v, i) => Array(mult[i]).fill(v)) };
    }
    default:
      return {};
  }
}

const results = cases.map((c) => {
  let r;
  try { r = calc.evaluate(c.latex, c.env || {}); } catch (e) { r = { ok: false, kind: 'crash', message: String(e) }; }
  // An expression in x alone comes back as a function (to graph); its simplified form is the answer.
  if (r.kind === 'function' && r.ansJson !== undefined) r = { ...r, ok: true, resultJson: r.ansJson, status: hasFloat(r.ansJson) ? 'numeric' : 'exact' };
  let fp = {};
  if (r.ok) {
    try { fp = fingerprint(c, r); } catch (e) { fp = { error: String(e) }; }
  }
  const json = r.resultJson ?? r.exactJson ?? null;
  return {
    id: c.id, latex: c.latex, ok: !!r.ok, kind: r.kind, op: r.op ?? null, status: r.status ?? (r.kind === 'number' ? (r.exactLatex ? 'exact' : 'numeric') : null),
    decimals: json !== null ? hasFloat(json) : null,
    head: Array.isArray(json) ? json[0] : null,
    order: json !== null && headsIn(json).has('Order'),
    resultLatex: r.resultLatex ?? r.exactLatex ?? r.approxText ?? null,
    message: r.message ?? null,
    ...fp,
  };
});
await mkdir(new URL('./results/', import.meta.url), { recursive: true });
await writeFile(new URL('./results/cas-ce.json', import.meta.url), JSON.stringify({ results }, null, 1) + '\n');
console.log(`wrote ${results.length} results to eval/results/cas-ce.json`);
