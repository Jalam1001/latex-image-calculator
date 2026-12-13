// Mathematical equivalence of two LaTeX strings, using the Cortex Compute
// Engine (MIT) to parse LaTeX into expressions.
//
// Returns { applicable, equivalent, method }:
//   applicable  false when the ground truth cannot be parsed into a valid
//               expression (then only string metrics apply)
//   equivalent  true when the prediction denotes the same mathematics
//   method      how it was decided: 'same' (identical structure),
//               'equal' (engine proved equal), 'numeric' (agreed at random
//               points for all free variables), 'different', 'invalid'
import { ComputeEngine } from '@cortex-js/compute-engine';

const ce = new ComputeEngine();

function parse(latex) {
  try {
    const e = ce.parse(latex);
    return e && e.isValid ? e : null;
  } catch (_) {
    return null;
  }
}

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function numericValue(expr, assignment) {
  try {
    const v = expr.subs(assignment).N();
    const re = v.re;
    const im = v.im ?? 0;
    if (typeof re === 'number' && Number.isFinite(re) && Number.isFinite(im)) return [re, im];
  } catch (_) { /* not numeric */ }
  return null;
}

function close(a, b) {
  const tol = 1e-6 * Math.max(1, Math.abs(a[0]), Math.abs(b[0]));
  return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
}

function sameValue(a, b) {
  if (a.isSame(b)) return 'same';
  let eq;
  try { eq = a.isEqual(b); } catch (_) { eq = undefined; }
  if (eq === true) return 'equal';
  if (eq === false) return null;
  const vars = [...new Set([...(a.freeVariables ?? []), ...(b.freeVariables ?? [])])];
  const r = rng(12345);
  let compared = 0;
  for (let k = 0; k < 4; k++) {
    const assignment = Object.fromEntries(vars.map((v) => [v, 0.3 + r() * 2.1]));
    const va = numericValue(a, assignment);
    const vb = numericValue(b, assignment);
    if (!va || !vb) continue;
    if (!close(va, vb)) return null;
    compared++;
  }
  return compared >= 2 ? 'numeric' : null;
}

const RELATIONS = new Set(['Equal', 'Less', 'LessEqual', 'Greater', 'GreaterEqual', 'NotEqual']);

export function equivalence(prediction, truth) {
  const t = parse(truth);
  if (!t) return { applicable: false, equivalent: null, method: 'truth-unparsed' };
  const p = parse(prediction);
  if (!p) return { applicable: true, equivalent: false, method: 'invalid' };
  if (RELATIONS.has(t.operator) || RELATIONS.has(p.operator)) {
    if (t.operator !== p.operator || t.nops !== p.nops) return { applicable: true, equivalent: false, method: 'different' };
    const methods = [];
    for (let i = 0; i < t.nops; i++) {
      const m = sameValue(p.ops[i], t.ops[i]);
      if (!m) return { applicable: true, equivalent: false, method: 'different' };
      methods.push(m);
    }
    return { applicable: true, equivalent: true, method: methods.includes('numeric') ? 'numeric' : methods.includes('equal') ? 'equal' : 'same' };
  }
  const m = sameValue(p, t);
  return { applicable: true, equivalent: !!m, method: m || 'different' };
}
