// Judges one calculator result against an audit case (tests/audit/cases.json,
// written by eval/audit/generate.py from SciPy, NumPy, SymPy and mpmath).
// Shared by the unit audit (tests/audit/audit.test.mjs), the browser audit of
// the real app screen and the live-site audit, so all three judge alike.

import { mainNumber } from '../../web/js/bench-check.js';

const close = (got, want, tol) => Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want));

// Value of a small exact expression in MathJSON (3+\sqrt{3}, -\frac{1}{2}).
export function num(j) {
  if (typeof j === 'number') return j;
  if (typeof j === 'string') {
    if (j === 'Pi') return Math.PI;
    if (j === 'ExponentialE') return Math.E;
    const v = Number(j);
    return Number.isFinite(v) ? v : NaN;
  }
  if (j && typeof j === 'object' && !Array.isArray(j) && 'num' in j) return Number(j.num);
  if (!Array.isArray(j)) return NaN;
  const a = j.slice(1).map(num);
  switch (j[0]) {
    case 'Rational': case 'Divide': return a[0] / a[1];
    case 'Add': return a.reduce((s, x) => s + x, 0);
    case 'Multiply': return a.reduce((s, x) => s * x, 1);
    case 'Negate': return -a[0];
    case 'Subtract': return a[0] - a[1];
    case 'Sqrt': return Math.sqrt(a[0]);
    case 'Root': return Math.pow(a[0], 1 / a[1]);
    case 'Power': return Math.pow(a[0], a[1]);
    case 'Half': return a[0] / 2;
    case 'Exp': return Math.exp(a[0]);
    case 'Ln': return Math.log(a[0]);
    case 'Equal': return a[1];
    default: return NaN;
  }
}

// Every number in a result, in order: list items, x = 2 equations, matrix entries.
export function numbersOf(j) {
  if (Array.isArray(j) && (j[0] === 'List' || j[0] === 'Matrix' || j[0] === 'Set' || j[0] === 'Tuple')) return j.slice(1).flatMap(numbersOf);
  if (Array.isArray(j) && j[0] === 'Equal') return numbersOf(j[2]);
  return [num(j)];
}

// x = 2, y = 1 from a solved system.
function varsOf(j) {
  const out = {};
  const walk = (e) => {
    if (!Array.isArray(e)) return;
    if (e[0] === 'Equal' && typeof e[1] === 'string') out[e[1]] = num(e[2]);
    else e.slice(1).forEach(walk);
  };
  walk(j);
  return out;
}

/**
 * @param r   the calculator result (as calc.evaluate returns it)
 * @param c   an audit case
 * @returns {{pass:boolean, detail:string}}
 */
export function judge(r, c) {
  const refused = !r || !r.ok || r.kind === 'error' || r.status === 'failed' || r.status === 'unsupported';
  if (c.expect === 'refuse') return { pass: refused, detail: refused ? '' : `shown as a result: ${r.resultLatex ?? r.exactLatex ?? r.approxText ?? ''}` };
  if (refused) return { pass: false, detail: r?.message || r?.info || `status ${r?.status}` };
  const bad = [];
  const tol = c.tol || 0;
  for (const [key, want] of Object.entries(c.check || {})) {
    if (key === 'kind') continue;
    if (key === 'latexHas') {
      const tex = String(r.resultLatex ?? r.exactLatex ?? '').replace(/\\left|\\right|\s/g, '');
      for (const w of want) if (!tex.includes(w)) bad.push(`${tex} lacks ${w}`);
    } else if (key === 'list' || key === 'reals') {
      // reals: the real solutions only (complex ones are listed apart).
      let got = numbersOf(r.resultJson);
      if (key === 'reals') got = got.filter(Number.isFinite);
      got.sort((a, b) => a - b);
      const exp = [...want].sort((a, b) => a - b);
      if (got.length !== exp.length || got.some((g, i) => !close(g, exp[i], tol))) bad.push(`got ${got.join(', ')}`);
    } else if (key === 'matrix') {
      const got = numbersOf(r.resultJson);
      if (got.length !== want.length || got.some((g, i) => !close(g, want[i], tol))) bad.push(`got ${got.join(', ')}`);
    } else if (key === 'vars') {
      const got = varsOf(r.resultJson);
      for (const [k, v] of Object.entries(want)) if (!close(got[k], v, tol)) bad.push(`${k} ${got[k]} vs ${v}`);
    } else {
      let got = key === 'value' ? mainNumber(r) : Number(r.values?.[key.slice('values.'.length)]);
      if (key === 'value' && !Number.isFinite(got)) got = num(r.resultJson);
      if (!close(got, want, tol)) bad.push(`${key} ${got} vs ${want}`);
    }
  }
  if (c.status && (r.status ?? (r.kind === 'number' ? 'exact' : undefined)) !== c.status && !(c.status === 'exact' && r.kind === 'number')) {
    // A wrong badge is only a fault when it claims exactness the result lacks.
    if (r.status === 'exact' && c.status === 'numeric') bad.push(`badge Exact, expected Numerical`);
  }
  return { pass: bad.length === 0, detail: bad.join('; ') };
}
