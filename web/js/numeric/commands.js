// The 0.5 numeric commands: root finding, numerical calculus, series,
// interpolation, ODE solvers, optimization, curve fitting, linear
// programming, statistics and probability distributions.
//
// Every command is written like a calculator function, for example
//   \operatorname{newton}(x^3-2x-5, x, 2)
//   \operatorname{ode}(y''=-0.4y'-9y, y(0)=1, y'(0)=0, t, 10)
//   \operatorname{normalcdf}(-1.96, 1.96)
// (typed as newton(...), ode(...) on a keyboard; see spellCommands).
//
// The arguments are split as text (see args.js), each one is read by the
// Compute Engine, the user's variables are put in, and expressions are
// compiled to plain JavaScript functions (graph/compile.js) for speed. The
// methods themselves are in the other files of this folder.
//
// Results use the same shape as the algebra results (kind 'symbolic') with
// three additions the app shows under the answer:
//   info   [[label, value], …]   convergence status, iterations, residual, error
//   table  { headers, rows }      iterations or solution values
//   charts [{ title, xLabel, yLabel, series: [{ name, kind, x, y }] }]
// status is 'numeric' (approximate), 'exact' or 'failed' (did not converge).
//
// Pure module: runs in the compute worker and in Node.

import { compileFunction, GraphCompileError } from '../graph/compile.js';
import { cleanLatex } from '../compute/ce-util.js';
import { formatDecimal } from '../compute/format.js';
import * as Q from '../cas/rational.js';
import {
  wholeCall, innerCalls, splitTop, unwrap, matrixCells, casesLines, variableName, initialCondition, tidy,
} from './args.js';
import * as SP from './special.js';
import * as ST from './stats.js';
import * as RT from './roots.js';
import * as QD from './quad.js';
import * as IP from './interp.js';
import * as OD from './ode.js';
import * as OP from './optimize.js';
import * as LA from './la.js';
import { simplex } from './lp.js';
import { grid, robustRange, levels, contourLines } from './contour.js';

export class NumericInputError extends Error {}
const fail = (msg) => { throw new NumericInputError(msg); };

// ---------------------------------------------------------------------------
// Number display

const SIG = 15;
/** LaTeX for a double, rounded to the digits chosen (at most 15). */
export function num(x, sig = SIG) {
  if (x === Infinity) return '\\infty';
  if (x === -Infinity) return '-\\infty';
  if (Number.isNaN(x) || x === undefined) return '\\text{undefined}';
  if (x === 0) return '0';
  return formatDecimal(String(x), Math.min(sig, 15)).latex;
}
/** Short plain text for tables. */
export function txt(x, sig = 10) {
  if (typeof x === 'string') return x;
  if (x === Infinity) return '∞';
  if (x === -Infinity) return '−∞';
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  if (Number.isInteger(x) && Math.abs(x) < 1e15) return String(x).replace('-', '−');
  return formatDecimal(String(x), sig).text.replace('-', '−');
}
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** 1.2×10⁻⁸ in plain text (info rows are text, not LaTeX). */
const sci = (x) => {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const [m, e] = x.toExponential(2).split('e');
  const exp = String(Number(e)).replace(/./g, (c) => SUP[c] ?? c);
  const mant = m.replace(/\.?0+$/, '').replace('-', '−');
  return mant === '1' ? `10${exp}` : mant === '−1' ? `−10${exp}` : `${mant}×10${exp}`;
};

/** Keep at most n points of a curve, evenly spaced, always with the last. */
function thin(xs, ys, n = 1200) {
  if (xs.length <= n) return { x: xs, y: ys };
  const step = (xs.length - 1) / (n - 1);
  const x = []; const y = [];
  for (let k = 0; k < n; k++) { const i = Math.round(k * step); x.push(xs[i]); y.push(ys[i]); }
  return { x, y };
}
/** Sample f on [a, b] for a chart. */
function sample(f, a, b, n = 300) {
  const xs = []; const ys = [];
  for (let k = 0; k <= n; k++) {
    const x = a + (b - a) * k / n;
    const y = f(x);
    xs.push(x); ys.push(Number.isFinite(y) ? y : NaN);
  }
  return { x: xs, y: ys };
}

// ---------------------------------------------------------------------------
// Reading arguments

/**
 * The context the commands read their arguments with.
 * calc: the Calculator (for ce, angle, digits); env: normalized user env;
 * applyEnv: from calculator.js (passed in to avoid an import cycle).
 */
class Reader {
  constructor(calc, env, applyEnv) {
    this.calc = calc; this.ce = calc.ce; this.env = env; this.applyEnv = applyEnv;
    this.angle = calc.angle; this.sig = Math.min(15, calc.digits);
    this.used = new Set();
  }

  /** MathJSON for an argument, with the user's definitions put in; an equation a = b becomes a − b. */
  json(text, { equation = true, keep = [] } = {}) {
    const t = tidy(text);
    if (!t) fail('An argument is empty.');
    const e = this.ce.parse(t);
    if (!e.isValid) fail(`The argument ${t} cannot be read.`);
    const sub = this.applyEnv(e.json, this.env, new Set(keep));
    if (sub.missingAns) fail('There is no previous answer yet, so Ans has no value.');
    sub.used.forEach((u) => this.used.add(u));
    let j = sub.json;
    if (equation && Array.isArray(j) && j[0] === 'Equal' && j.length === 3) j = ['Subtract', j[1], j[2]];
    return j;
  }

  /** A JavaScript function of the given variables (one name: f(x); several: f([x, y])). */
  fn(text, vars, opts) {
    const j = typeof text === 'string' ? this.json(text, { keep: vars, ...opts }) : text;
    try {
      return compileFunction(j, { angle: this.angle, variable: vars.length === 1 ? vars[0] : vars });
    } catch (e) {
      if (e instanceof GraphCompileError) {
        const m = /only knows the variable (\S+), not (\S+)\.|not (\S+)\.$/.exec(e.message);
        const other = m?.[2] ?? m?.[3];
        if (other) fail(`${other} has no value here. The variable${vars.length > 1 ? 's are' : ' is'} ${vars.join(', ')}; give ${other} a value first (for example ${other}:=2) or use it as the variable.`);
        fail(e.message.replace('The graph cannot draw', 'The numerical methods cannot use').replace('graphed', 'used'));
      }
      throw e;
    }
  }

  /** A number (π, \frac{1}{3}, \sqrt 2, -\infty and stored variables allowed). */
  number(text, what = 'a number') {
    const j = this.json(text, { equation: false });
    let v;
    try { v = compileFunction(j, { angle: this.angle, variable: [] })([]); } catch (_) {
      const e = this.ce.box(j).N();
      v = typeof e.re === 'number' ? e.re : Number(e.re);
    }
    if (typeof v !== 'number' || Number.isNaN(v)) fail(`${tidy(text)} should be ${what}.`);
    return v;
  }

  int(text, what = 'a whole number') {
    const v = this.number(text, what);
    if (!Number.isInteger(v)) fail(`${tidy(text)} should be ${what}.`);
    return v;
  }

  /** A variable name such as x or t. */
  name(text) {
    const n = variableName(text);
    if (!n) fail(`${tidy(text)} should be a variable name such as x or t.`);
    return n;
  }

  /** Numbers from a stored value (MathJSON list or matrix). */
  fromJson(j) {
    if (Array.isArray(j) && (j[0] === 'List' || j[0] === 'Set' || j[0] === 'Tuple')) {
      const items = j.slice(1).map((x) => this.fromJson(x));
      return items;
    }
    if (Array.isArray(j) && j[0] === 'Matrix') return this.fromJson(j[1]);
    const v = compileFunction(j, { angle: this.angle, variable: [] })([]);
    if (!Number.isFinite(v)) fail('A data value is not a finite number.');
    return v;
  }

  /**
   * A list or a table: {1,2,3}, [1,2,3], (1,2,3), {(0,1),(1,3)},
   * a pmatrix, or the name of a stored list or matrix.
   * Returns numbers (a list) or rows of numbers (a table).
   */
  data(text) {
    const t = tidy(text);
    const nm = variableName(t);
    if (nm && Object.hasOwn(this.env.vars, nm)) { this.used.add(nm); return this.fromJson(this.env.vars[nm]); }
    if (t === 'Ans' || /^\\operatorname\{Ans\}$/.test(t)) {
      if (this.env.ans === undefined) fail('There is no previous answer yet, so Ans has no value.');
      return this.fromJson(this.env.ans);
    }
    const cells = matrixCells(t);
    if (cells) return cells.map((r) => r.map((c) => this.number(c, 'a number in the table')));
    const u = unwrap(t);
    if (!u) fail(`${t} should be a list of numbers, such as \\{2, 4, 4, 5\\}.`);
    const items = splitTop(u.inner);
    if (items.length === 1 && items[0] === '') fail('The list is empty.');
    return items.map((it) => (unwrap(it) ? splitTop(unwrap(it).inner).map((c) => this.number(c, 'a number in the list')) : this.number(it, 'a number in the list')));
  }

  /** A flat list of numbers. */
  list(text, what = 'list') {
    const d = this.data(text);
    if (d.some(Array.isArray)) {
      if (d.every((r) => Array.isArray(r) && r.length === 1)) return d.map((r) => r[0]);
      if (d.length === 1 && Array.isArray(d[0])) return d[0];
      fail(`The ${what} should be one list of numbers.`);
    }
    return d;
  }

  /** Paired data: a two-column table, {(x,y),…}, or two lists. Returns { x, y }. */
  pairs(a, b) {
    if (b !== undefined) {
      const x = this.list(a, 'list of x values'); const y = this.list(b, 'list of y values');
      if (x.length !== y.length) fail(`The two lists have different lengths (${x.length} and ${y.length}).`);
      return { x, y };
    }
    let d = this.data(a);
    if (!d.every(Array.isArray)) fail('Give the data as pairs, such as \\{(1,2),(2,3),(3,5)\\}, or as two lists.');
    if (d.length === 2 && d[0].length > 2 && d[1].length === d[0].length) d = d[0].map((v, k) => [v, d[1][k]]);
    if (!d.every((r) => r.length === 2)) fail('Each data point needs two numbers, x and y.');
    return { x: d.map((r) => r[0]), y: d.map((r) => r[1]) };
  }

  latex(text) {
    try { return cleanLatex(this.ce.parse(tidy(text)).latex); } catch (_) { return tidy(text); }
  }
  latexOf(json) {
    try { return cleanLatex(this.ce.box(json).latex); } catch (_) { return ''; }
  }
}

// ---------------------------------------------------------------------------
// Result helpers

function result(r) {
  return {
    ok: true, kind: 'symbolic', op: 'numeric', status: 'numeric', notes: [], info: [], ...r,
  };
}
const yes = (b) => (b ? 'Yes' : 'No');
function convergenceInfo(r, extra = []) {
  return [
    ['Converged', yes(r.converged)],
    ...(r.iterations !== undefined ? [['Iterations', String(r.iterations)]] : []),
    ...(r.residual !== undefined ? [['Residual |f(x)|', sci(r.residual)]] : []),
    ...(r.errorEstimate !== undefined ? [['Estimated error', sci(r.errorEstimate)]] : []),
    ...extra,
  ];
}
function needArgs(args, min, max, usage) {
  if (args.length < min || args.length > max) fail(`Write it as ${usage}.`);
}

/** Free symbols of an argument, to guess the variable when it is left out. */
function symbolsOf(json, out = new Set()) {
  if (typeof json === 'string') {
    if (!['Pi', 'ExponentialE', 'ImaginaryUnit', 'PositiveInfinity', 'NegativeInfinity', 'Nothing', 'Half'].includes(json)) out.add(json);
  } else if (Array.isArray(json)) json.slice(1).forEach((a) => symbolsOf(a, out));
  return out;
}

// ---------------------------------------------------------------------------
// Root finding

function rootCommand(name, args, R) {
  const usage = {
    bisection: '\\operatorname{bisection}(f, x, a, b) with f(a) and f(b) of opposite sign',
    newton: '\\operatorname{newton}(f, x, x_0)',
    secant: '\\operatorname{secant}(f, x, x_0, x_1)',
  }[name];
  const n = { bisection: 4, newton: 3, secant: 4 }[name];
  needArgs(args, n, n + 1, usage);
  const v = R.name(args[1]);
  const f = R.fn(args[0], [v]);
  const tol = args[n] !== undefined ? R.number(args[n], 'a tolerance such as 10^{-12}') : undefined;
  let r; let exactDerivative = false;
  if (name === 'bisection') {
    const a = R.number(args[2]); const b = R.number(args[3]);
    const fa = f(a); const fb = f(b);
    if (Number.isFinite(fa) && Number.isFinite(fb) && fa * fb > 0) fail(`f(${txt(a, 8)}) and f(${txt(b, 8)}) have the same sign, so bisection cannot start. Choose an interval where f changes sign.`);
    r = RT.bisection(f, a, b, tol);
  } else if (name === 'newton') {
    // The derivative from the Compute Engine when it can find one; otherwise a difference quotient.
    let df;
    try {
      const j = R.ce.box(['D', R.json(args[0], { keep: [v] }), v]).evaluate().json;
      if (!JSON.stringify(j).includes('"D"') && !JSON.stringify(j).includes('Derivative')) { df = R.fn(j, [v]); exactDerivative = true; }
    } catch (_) { df = undefined; }
    r = RT.newton(f, R.number(args[2]), df, tol);
  }
  else r = RT.secant(f, R.number(args[2]), R.number(args[3]), tol);
  const title = { bisection: 'Root by bisection', newton: "Root by Newton's method", secant: 'Root by the secant method' }[name];
  const headers = name === 'bisection' ? ['k', 'a', 'b', 'midpoint', 'f(mid)'] : name === 'newton' ? ['k', v, `f(${v})`, `f′(${v})`] : ['k', v, `f(${v})`];
  const rows = (r.rows ?? []).slice(0, 60).map((row) => row.map((c) => txt(c, 12)));
  const out = result({
    title,
    status: r.converged ? 'numeric' : 'failed',
    resultLatex: r.root !== undefined && Number.isFinite(r.root) ? `${v}\\approx ${num(r.root, R.sig)}` : '\\text{no root found}',
    resultJson: r.converged ? r.root : undefined,
    info: convergenceInfo(r, name === 'newton' ? [['Derivative', exactDerivative ? 'exact (symbolic)' : 'central difference']] : []),
    detail: r.converged ? `f(${v}) = 0 at this ${v}, to the tolerance shown.` : r.reason,
    table: rows.length ? { title: 'Iterations', headers, rows } : undefined,
  });
  if (r.root !== undefined && Number.isFinite(r.root)) {
    const xs = (r.rows ?? []).map((row) => row[name === 'bisection' ? 3 : 1]).filter(Number.isFinite);
    let lo = Math.min(r.root, ...xs.slice(0, 8)); let hi = Math.max(r.root, ...xs.slice(0, 8));
    if (name === 'bisection') { lo = Math.min(lo, R.number(args[2])); hi = Math.max(hi, R.number(args[3])); }
    const pad = Math.max((hi - lo) * 0.25, 1e-3 * Math.max(1, Math.abs(r.root)), 0.5);
    out.charts = [{
      title: `f(${v}) near the root`, xLabel: v, yLabel: 'f',
      series: [
        { name: `f(${v})`, kind: 'line', ...sample(f, lo - pad, hi + pad) },
        { name: 'iterates', kind: 'points', x: xs.slice(0, 12), y: xs.slice(0, 12).map(f) },
        { name: 'root', kind: 'points', x: [r.root], y: [0], highlight: true },
      ],
    }];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Numerical calculus and series

function nintCommand(args, R) {
  needArgs(args, 4, 5, '\\operatorname{nint}(f, x, a, b), where a and b may be \\pm\\infty');
  const v = R.name(args[1]);
  const f = R.fn(args[0], [v]);
  const a = R.number(args[2]); const b = R.number(args[3]);
  const tol = args[4] !== undefined ? R.number(args[4]) : undefined;
  const r = QD.integrate(f, a, b, tol ? { tol } : {});
  const out = result({
    title: 'Numerical integral (adaptive Gauss–Kronrod)',
    status: r.converged ? 'numeric' : 'failed',
    resultLatex: Number.isFinite(r.value) ? `\\int_{${R.latex(args[2])}}^{${R.latex(args[3])}}${R.latex(args[0])}\\,d${v}\\approx ${num(r.value, R.sig)}` : '\\text{no finite value}',
    resultJson: r.converged ? r.value : undefined,
    info: [
      ['Converged', yes(r.converged)],
      ['Estimated error', sci(r.errorEstimate)],
      ['Function evaluations', String(r.evaluations)],
      ['Subintervals', String(r.intervals)],
      ...(r.transform ? [['Infinite range', r.transform]] : []),
    ],
    detail: r.converged ? undefined : r.reason,
  });
  const lo = Number.isFinite(a) ? a : (Number.isFinite(b) ? b - 10 : -10);
  const hi = Number.isFinite(b) ? b : lo + 10 + (Number.isFinite(a) ? 0 : 10);
  const s = sample(f, lo, hi);
  out.charts = [{ title: 'Area under the curve', xLabel: v, yLabel: 'f', series: [{ name: `f(${v})`, kind: 'area', ...s }] }];
  if (!Number.isFinite(a) || !Number.isFinite(b)) out.notes.push('The chart shows part of the infinite range.');
  return out;
}

function ruleCommand(name, args, R) {
  needArgs(args, 4, 5, `\\operatorname{${name}}(f, x, a, b, n)`);
  const v = R.name(args[1]);
  const f = R.fn(args[0], [v]);
  const a = R.number(args[2]); const b = R.number(args[3]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) fail(`The ${name === 'simpson' ? "Simpson" : 'trapezoidal'} rule needs a finite interval. Use \\operatorname{nint} for infinite ranges.`);
  const n = args[4] !== undefined ? R.int(args[4], 'a whole number of subintervals') : 100;
  if (n < 1 || n > 1e7) fail('The number of subintervals must be between 1 and 10 million.');
  if (name === 'simpson' && n % 2) fail("Simpson's rule needs an even number of subintervals.");
  const r = name === 'simpson' ? QD.simpson(f, a, b, n) : QD.trapezoid(f, a, b, n);
  const out = result({
    title: name === 'simpson' ? "Simpson's rule" : 'Trapezoidal rule',
    status: Number.isFinite(r.value) ? 'numeric' : 'failed',
    resultLatex: `\\int_{${R.latex(args[2])}}^{${R.latex(args[3])}}${R.latex(args[0])}\\,d${v}\\approx ${num(r.value, R.sig)}`,
    resultJson: r.value,
    info: [
      ['Subintervals', String(n)],
      ['Estimated error', sci(r.errorEstimate)],
      ['Richardson value', txt(r.richardson, 14)],
      ['Function evaluations', String(r.evaluations)],
    ],
    detail: `The error is estimated by comparing with ${2 * n} subintervals.`,
  });
  const panels = Math.min(n, 40);
  const xs = Array.from({ length: panels + 1 }, (_, k) => a + (b - a) * k / panels);
  out.charts = [{
    title: name === 'simpson' ? "Simpson's rule" : 'Trapezoids', xLabel: v, yLabel: 'f',
    series: [{ name: `f(${v})`, kind: 'line', ...sample(f, a, b) }, { name: 'panels', kind: 'area', x: xs, y: xs.map(f), straight: true }],
  }];
  if (n > 40) out.notes.push(`The chart shows 40 of the ${n} panels.`);
  return out;
}

function nderivCommand(args, R) {
  needArgs(args, 3, 4, '\\operatorname{nderiv}(f, x, a) or \\operatorname{nderiv}(f, x, a, 2) for the second derivative');
  const v = R.name(args[1]);
  const f = R.fn(args[0], [v]);
  const a = R.number(args[2]);
  const order = args[3] !== undefined ? R.int(args[3]) : 1;
  if (order !== 1 && order !== 2) fail('The order must be 1 or 2.');
  const r = QD.derivative(f, a, order);
  const sym = order === 1 ? `f'(${num(a, 8)})` : `f''(${num(a, 8)})`;
  const out = result({
    title: order === 1 ? 'Numerical derivative' : 'Numerical second derivative',
    status: r.converged ? 'numeric' : 'failed',
    resultLatex: `${sym}\\approx ${num(r.value, R.sig)}`,
    resultJson: r.value,
    info: [['Method', "Ridders' extrapolation"], ['Estimated error', sci(r.errorEstimate)]],
    detail: r.converged ? undefined : 'The difference quotients do not settle: f may not be smooth at this point.',
  });
  if (order === 1 && Number.isFinite(r.value)) {
    const fa = f(a); const w = Math.max(1, Math.abs(a) * 0.5);
    out.charts = [{
      title: 'Tangent line', xLabel: v, yLabel: 'f',
      series: [
        { name: `f(${v})`, kind: 'line', ...sample(f, a - w, a + w) },
        { name: 'tangent', kind: 'line', x: [a - w, a + w], y: [fa - r.value * w, fa + r.value * w], dashed: true },
        { name: 'point', kind: 'points', x: [a], y: [fa], highlight: true },
      ],
    }];
  }
  return out;
}

function nsumCommand(args, R) {
  needArgs(args, 4, 4, '\\operatorname{nsum}(f, k, a, b), where b may be \\infty');
  const v = R.name(args[1]);
  const f = R.fn(args[0], [v]);
  const a = R.int(args[2], 'a whole number to start from');
  const b = R.number(args[3]);
  if (b !== Infinity && !Number.isInteger(b)) fail('The end of the sum must be a whole number or \\infty.');
  if (b < a) fail('The end of the sum is before its start.');
  const r = QD.series(f, a, b);
  const out = result({
    title: b === Infinity ? 'Infinite series' : 'Finite sum',
    status: r.converged ? 'numeric' : 'failed',
    resultLatex: r.value !== undefined && Number.isFinite(r.value) ? `\\sum_{${v}=${a}}^{${b === Infinity ? '\\infty' : b}}${R.latex(args[0])}\\approx ${num(r.value, R.sig)}` : '\\text{no finite sum}',
    resultJson: r.converged ? r.value : undefined,
    info: r.converged || r.value !== undefined ? [['Converged', yes(r.converged)], ['Method', r.method ?? '—'], ['Terms used', String(r.terms ?? '—')], ['Estimated error', sci(r.errorEstimate)]] : [['Converged', 'No']],
    detail: r.converged ? undefined : r.reason,
  });
  const n = Math.min(40, b === Infinity ? 40 : b - a + 1);
  const ks = Array.from({ length: n }, (_, k) => a + k);
  let s = 0; const partial = ks.map((k) => (s += f(k)));
  out.charts = [{ title: 'Partial sums', xLabel: v, yLabel: 'sum', series: [{ name: 'partial sums', kind: 'points', x: ks, y: partial }, ...(r.converged && b === Infinity ? [{ name: 'limit', kind: 'line', x: [a, a + n - 1], y: [r.value, r.value], dashed: true }] : [])] }];
  return out;
}

// ---------------------------------------------------------------------------
// Interpolation

/** Exact rational for a number typed as a short decimal or integer. */
function exactOf(x) {
  if (!Number.isFinite(x)) return null;
  const s = String(x);
  if (/e/i.test(s) || s.replace(/^-/, '').replace('.', '').length > 15) return null;
  return Q.fromNumber(x);
}

function interpCommand(args, R) {
  needArgs(args, 1, 2, '\\operatorname{interp}(\\{(x_1,y_1),(x_2,y_2),\\ldots\\}) or with a point to evaluate as a second argument');
  const { x, y } = R.pairs(args[0]);
  if (x.length < 2) fail('Interpolation needs at least 2 points.');
  if (x.length > 30) fail('Use at most 30 points: a polynomial through many points swings wildly. Use \\operatorname{spline} for many points.');
  if (new Set(x).size !== x.length) fail('Two points have the same x value.');
  const qs = x.map(exactOf); const qy = y.map(exactOf);
  const exact = qs.every(Boolean) && qy.every(Boolean);
  const p = exact ? IP.polyInterp(qs, qy) : IP.polyInterp(x, y);
  const coefNum = exact ? p.coef.map((c) => Number(c.n) / Number(c.d)) : p.coef;
  // Polynomial LaTeX, highest power first.
  const terms = [];
  for (let k = p.coef.length - 1; k >= 0; k--) {
    const c = p.coef[k];
    const zero = exact ? Q.isZero(c) : c === 0;
    if (zero) continue;
    let cl = exact ? Q.toLatex(c) : num(c, R.sig);
    const neg = cl.startsWith('-');
    if (neg) cl = cl.slice(1);
    const mon = k === 0 ? '' : k === 1 ? 'x' : `x^{${k}}`;
    const one = cl === '1' && k > 0;
    terms.push({ neg, body: `${one ? '' : cl}${mon}` });
  }
  const poly = terms.length ? terms.map((t, i) => (i === 0 ? (t.neg ? '-' : '') + t.body : (t.neg ? '-' : '+') + t.body)).join('') : '0';
  const P = (t) => ST.horner(coefNum, t);
  let value;
  if (args[1] !== undefined && !(variableName(tidy(args[1])) && !Object.hasOwn(R.env.vars, variableName(tidy(args[1]))))) value = R.number(args[1]);
  const out = result({
    title: `Interpolating polynomial (degree ${p.coef.length - 1})`,
    status: exact ? 'exact' : 'numeric',
    resultLatex: `p(x)=${poly}${value !== undefined ? `,\\quad p(${num(value, 8)})=${exact ? Q.toLatex(evalQ(p.coef, exactOf(value) ?? Q.fromNumber(0))) : num(P(value), R.sig)}` : ''}`,
    resultJson: value !== undefined ? P(value) : undefined,
    plotLatex: poly,
    info: [['Points', String(x.length)], ['Method', 'Newton divided differences'], ['Arithmetic', exact ? 'Exact fractions' : 'Double precision']],
  });
  if (value !== undefined && exact && !exactOf(value)) out.resultLatex = `p(x)=${poly},\\quad p(${num(value, 8)})\\approx ${num(P(value), R.sig)}`;
  const lo = Math.min(...x); const hi = Math.max(...x); const pad = (hi - lo) * 0.1 || 1;
  out.charts = [{ title: 'Interpolating polynomial', xLabel: 'x', yLabel: 'y', series: [{ name: 'p(x)', kind: 'line', ...sample(P, lo - pad, hi + pad) }, { name: 'data', kind: 'points', x, y }, ...(value !== undefined ? [{ name: 'p at the point', kind: 'points', x: [value], y: [P(value)], highlight: true }] : [])] }];
  return out;
}
function evalQ(coef, x) {
  let s = Q.ZERO;
  for (let k = coef.length - 1; k >= 0; k--) s = Q.add(Q.mul(s, x), coef[k]);
  return s;
}

function splineCommand(args, R) {
  needArgs(args, 1, 2, '\\operatorname{spline}(\\{(x_1,y_1),\\ldots\\}, x)');
  const { x, y } = R.pairs(args[0]);
  if (x.length < 3) fail('A cubic spline needs at least 3 points.');
  const order = x.map((v, k) => k).sort((i, j) => x[i] - x[j]);
  const xs = order.map((k) => x[k]); const ys = order.map((k) => y[k]);
  for (let k = 1; k < xs.length; k++) if (xs[k] === xs[k - 1]) fail('Two points have the same x value.');
  const s = IP.naturalSpline(xs, ys);
  let value;
  if (args[1] !== undefined && !(variableName(tidy(args[1])) && !Object.hasOwn(R.env.vars, variableName(tidy(args[1]))))) value = R.number(args[1]);
  if (value !== undefined && (value < xs[0] || value > xs[xs.length - 1])) fail(`${num(value, 8)} is outside the data (from ${num(xs[0], 8)} to ${num(xs[xs.length - 1], 8)}); a spline does not extrapolate.`);
  const out = result({
    title: 'Natural cubic spline',
    resultLatex: value !== undefined ? `S(${num(value, 8)})\\approx ${num(s.eval(value), R.sig)}` : `\\text{spline through ${xs.length} points}`,
    resultJson: value !== undefined ? s.eval(value) : undefined,
    info: [['Points', String(xs.length)], ['End condition', 'natural (S″ = 0 at both ends)'], ...(value !== undefined ? [['Slope there', txt(s.d1(value), 10)]] : [])],
    table: { title: 'Second derivatives at the points', headers: ['x', 'y', 'S″'], rows: xs.map((v, k) => [txt(v), txt(ys[k]), txt(s.second[k], 8)]) },
  });
  out.charts = [{ title: 'Cubic spline', xLabel: 'x', yLabel: 'y', series: [{ name: 'S(x)', kind: 'line', ...sample(s.eval, xs[0], xs[xs.length - 1], 400) }, { name: 'data', kind: 'points', x: xs, y: ys }, ...(value !== undefined ? [{ name: 'S at the point', kind: 'points', x: [value], y: [s.eval(value)], highlight: true }] : [])] }];
  return out;
}

// ---------------------------------------------------------------------------
// Differential equations

const PRIMES = (n) => "'".repeat(n);

/** Replace derivatives of the unknowns by plain symbols y', y'' and y(t) by y. */
function normalizeOde(j, deps, tvar, found) {
  if (!Array.isArray(j)) return j;
  const h = j[0];
  const derivOf = (x) => {
    if ((x[0] === 'Prime' || x[0] === 'Derivative') && typeof x[1] === 'string') return [x[1], typeof x[2] === 'number' ? x[2] : 1];
    if (x[0] === 'Apply' && Array.isArray(x[1])) { const d = derivOf(x[1]); if (d) return d; }
    if (x[0] === 'D' && Array.isArray(x[1]) && x[1][0] === 'Function') {
      const body = Array.isArray(x[1][1]) && x[1][1][0] === 'Block' ? x[1][1][1] : x[1][1];
      if (typeof body === 'string') return [body, 1];
    }
    return null;
  };
  const d = derivOf(j);
  if (d) { found.push(d); return `${d[0]}${PRIMES(d[1])}`; }
  if (typeof h === 'string' && j.length === 2 && j[1] === tvar && (deps.has(h) || /^[A-Za-z]$/.test(h))) { if (h !== tvar) return h; }
  // P(1-P/100) with P an unknown is a product, not a function call.
  if (typeof h === 'string' && j.length === 2 && deps.has(h) && j[1] !== tvar) return ['Multiply', h, normalizeOde(j[1], deps, tvar, found)];
  if (h === 'Apply' && typeof j[1] === 'string' && j[2] === tvar) return j[1];
  return [h, ...j.slice(1).map((a) => normalizeOde(a, deps, tvar, found))];
}

function odeCommand(name, args, R) {
  const method = name === 'euler' ? 'euler' : name === 'rk4' ? 'rk4' : 'rk45';
  const usage = method === 'rk45'
    ? "\\operatorname{ode}(y'=-2y, y(0)=1, t, 5): equation(s), initial conditions, variable, end"
    : `\\operatorname{${name}}(y'=-2y, y(0)=1, t, 5, 0.1): equation(s), initial conditions, variable, end, step`;
  if (args.length < 3) fail(`Write it as ${usage}.`);
  const eqTexts = []; const ics = []; const rest = [];
  for (const a of args) {
    const lines = casesLines(a);
    if (lines) { eqTexts.push(...lines); continue; }
    const ic = initialCondition(a);
    if (ic) { ics.push(ic); continue; }
    if (/=/.test(a)) { eqTexts.push(a); continue; }
    rest.push(a);
  }
  if (!eqTexts.length) fail(`No differential equation was found. ${usage}.`);
  if (!ics.length) fail('Give the initial conditions, such as y(0)=1 (and y\'(0)=0 for a second-order equation).');
  let tvar = null;
  const nums = [];
  for (const a of rest) {
    const n = variableName(a);
    if (n && !tvar && !ics.some((c) => c.name === n)) tvar = n; else nums.push(a);
  }
  // Parse the equations once to find the unknowns and the variable.
  const parsed = eqTexts.map((t) => {
    const e = R.ce.parse(tidy(t));
    if (!e.isValid) fail(`The equation ${tidy(t)} cannot be read.`);
    return e.json;
  });
  const depNames = new Set(ics.map((c) => c.name));
  if (!tvar) {
    const syms = new Set(); parsed.forEach((j) => symbolsOf(j, syms));
    tvar = syms.has('t') && !depNames.has('t') ? 't' : syms.has('x') && !depNames.has('x') ? 'x' : 't';
  }
  const eqs = parsed.map((j0) => {
    const sub = R.applyEnv(j0, R.env, new Set([...depNames, tvar]));
    const found = [];
    const j = normalizeOde(sub.json, depNames, tvar, found);
    if (!found.length) fail(`${R.latexOf(j0)} has no derivative in it. Write derivatives with a prime, such as y' or y''.`);
    if (!(Array.isArray(j) && j[0] === 'Equal')) fail('Each differential equation needs an equals sign.');
    // The unknown of this equation: the derivative on the left, or the highest one.
    let unk = typeof j[1] === 'string' && /'+$/.test(j[1]) ? [j[1].replace(/'+$/, ''), j[1].match(/'+$/)[0].length] : found.sort((p, q) => q[1] - p[1])[0];
    return { j, unk, lhsIsUnknown: typeof j[1] === 'string' && j[1] === `${unk[0]}${PRIMES(unk[1])}` };
  });
  // Order of each unknown.
  const order = new Map();
  for (const e of eqs) {
    if (order.has(e.unk[0])) fail(`There are two equations for ${e.unk[0]}. Give one equation for each unknown.`);
    order.set(e.unk[0], e.unk[1]);
  }
  for (const c of ics) if (!order.has(c.name)) fail(`${c.name} has an initial condition but no equation.`);
  // State: y, y', …, y^(n-1) for each unknown, in the order the equations were given.
  const state = [];
  for (const [v, n] of order) for (let k = 0; k < n; k++) state.push(`${v}${PRIMES(k)}`);
  const y0 = state.map(() => undefined);
  let t0;
  for (const c of ics) {
    const i = state.indexOf(`${c.name}${PRIMES(c.order)}`);
    if (i < 0) fail(`${c.name}${PRIMES(c.order)}(${c.at}) is not needed: the equation for ${c.name} is of order ${order.get(c.name)}.`);
    const at = R.number(c.at, 'the starting value of the variable');
    if (t0 === undefined) t0 = at; else if (at !== t0) fail('All initial conditions must be at the same starting point.');
    y0[i] = R.number(c.value, 'a number');
  }
  const missing = state.filter((s, i) => y0[i] === undefined);
  if (missing.length) fail(`An initial condition is missing for ${missing.map((m) => `${m}(${num(t0, 6)})`).join(', ')}.`);
  if (!nums.length) fail(`Give where the solution should end, for example ${tvar}=${num(t0 + 10, 4)}: ${usage}.`);
  // ode(…, t, 0, 10) with the start repeated is read as (start, end).
  if (nums.length >= 2 && R.number(nums[0]) === t0) nums.shift();
  const t1 = R.number(nums[0], `the end value of ${tvar}`);
  if (!Number.isFinite(t1) || t1 === t0) fail(`The end value of ${tvar} must be a finite number different from ${num(t0, 6)}.`);
  let h; let rtol;
  if (nums[1] !== undefined) {
    const v = R.number(nums[1], method === 'rk45' ? 'a tolerance such as 10^{-8}' : 'a step size');
    if (!(v > 0)) fail(method === 'rk45' ? 'The tolerance must be positive.' : 'The step size must be positive.');
    if (method === 'rk45') rtol = v; else h = Math.sign(t1 - t0) * v;
  }
  // Right-hand sides.
  const vars = [tvar, ...state];
  const rhs = eqs.map((e) => {
    const top = `${e.unk[0]}${PRIMES(e.unk[1])}`;
    if (e.lhsIsUnknown) {
      const g = R.fn(e.j[2], vars, { equation: false });
      return (args1) => g(args1);
    }
    const g = R.fn(['Subtract', e.j[1], e.j[2]], [...vars, top], { equation: false });
    // Linear in the top derivative: g = a·top + b.
    const at = (args1, hv) => g([...args1, hv]);
    const probe = [t0 + 0.37, ...y0.map((v, k) => v + 0.13 * (k + 1))];
    const g0 = at(probe, 0); const g1 = at(probe, 1); const g2 = at(probe, 2.5);
    if (Math.abs(g2 - (g0 + 2.5 * (g1 - g0))) > 1e-8 * (1 + Math.abs(g2))) fail(`Write the equation solved for ${top}, for example ${top}=…; it is not linear in ${top}.`);
    return (args1) => { const b = at(args1, 0); const a = at(args1, 1) - b; return -b / a; };
  });
  // First-order system F(t, Y).
  const idx = new Map(state.map((s, i) => [s, i]));
  const F = (t, Y) => {
    const a = [t, ...Y];
    const out = new Array(Y.length);
    for (const [v, n] of order) for (let k = 0; k < n - 1; k++) out[idx.get(`${v}${PRIMES(k)}`)] = Y[idx.get(`${v}${PRIMES(k + 1)}`)];
    eqs.forEach((e, i) => { out[idx.get(`${e.unk[0]}${PRIMES(e.unk[1] - 1)}`)] = rhs[i](a); });
    return out;
  };
  const opts = method === 'rk45' ? (rtol ? { method, rtol, atol: rtol * 1e-2 } : { method, rtol: 1e-10, atol: 1e-12 }) : { method, h };
  const r = OD.solveIVP(F, t0, y0, t1, opts);
  // Show only the digits the tolerance supports: the error is controlled
  // step by step, so the end value is good to about 100 × the relative
  // tolerance (0.5.0 showed 12 digits of a 1e-8 solution). Fixed-step
  // methods show their own answer in full, since that answer is the point.
  const odeDigits = method === 'rk45' ? Math.max(3, Math.min(R.sig, Math.floor(-Math.log10(opts.rtol)) - 2)) : Math.min(R.sig, 12);
  const methodName = { rk45: 'adaptive Runge–Kutta (Dormand–Prince 5(4))', rk4: 'classical Runge–Kutta (RK4)', euler: "Euler's method" }[method];
  const label = (s) => `${s}(${tvar})`;
  if (!r.ok && !(r.ts && r.ts.length > 1)) fail(r.reason);
  const ts = r.ts; const ys = r.ys;
  const yEnd = ys[ys.length - 1]; const tEnd = ts[ts.length - 1];
  const shown = state.length <= 4 ? state : state.filter((s) => !s.endsWith("'"));
  const out = result({
    title: `Differential equation: ${methodName}`,
    status: r.ok ? 'numeric' : 'failed',
    resultLatex: r.ok
      ? shown.map((s) => `${latexName(s)}(${num(tEnd, 8)})\\approx ${num(yEnd[state.indexOf(s)], odeDigits)}`).join(',\\quad ')
      : `\\text{stopped at } ${latexName(tvar)}\\approx ${num(tEnd, 6)}`,
    resultJson: shown.length === 1 && r.ok ? yEnd[0] : undefined,
    values: Object.fromEntries(state.map((st, i) => [st, yEnd[i]])),
    info: [
      ['Method', methodName],
      ['Interval', `${tvar} from ${txt(t0)} to ${txt(tEnd)}`],
      ['Steps', String(r.steps ?? ts.length - 1) + (r.rejected ? ` (${r.rejected} rejected)` : '')],
      ...(method !== 'rk45' ? [['Step size', txt(Math.abs(r.h ?? h ?? 0), 8)]] : [['Tolerance', `relative ${sci(opts.rtol)}`]]),
      ['Estimated error at the end', sci(r.errorEstimate)],
      ['Function evaluations', String(r.evaluations ?? '—')],
    ],
    detail: r.ok ? undefined : r.reason,
  });
  // Solution table at about 11 evenly spaced times (nearest steps).
  const want = 10; const rows = [];
  for (let k = 0; k <= want; k++) {
    const tt = t0 + (tEnd - t0) * k / want;
    let i = 0; let best = Infinity;
    for (let j = 0; j < ts.length; j++) { const d = Math.abs(ts[j] - tt); if (d < best) { best = d; i = j; } }
    if (rows.length && rows[rows.length - 1][0] === txt(ts[i], 6)) continue;
    rows.push([txt(ts[i], 6), ...state.map((s, si) => txt(ys[i][si], 8))]);
  }
  out.table = { title: 'Solution', headers: [tvar, ...state.map(label)], rows };
  const series = state.filter((s) => shown.includes(s)).map((s) => ({ name: label(s), kind: 'line', ...thin(ts, ys.map((y) => y[state.indexOf(s)])) }));
  out.charts = [{ title: 'Solution', xLabel: tvar, yLabel: shown.length === 1 ? shown[0] : '', series }];
  if (state.length === 2) {
    const p = thin(ys.map((y) => y[0]), ys.map((y) => y[1]));
    out.charts.push({ title: 'Phase plane', xLabel: state[0], yLabel: state[1], equalAxes: false, series: [{ name: `${state[1]} against ${state[0]}`, kind: 'line', ...p }, { name: 'start', kind: 'points', x: [y0[0]], y: [y0[1]], highlight: true }] });
  }
  return out;
}
const latexName = (s) => s.replace(/^([a-z]+)(?=('*)$)/i, (m) => (m.length > 1 ? `\\${m}` : m)).replace(/_(\w+)/, '_{$1}');

// ---------------------------------------------------------------------------
// Optimization

function fminCommand(name, args, R) {
  needArgs(args, 4, 4, `\\operatorname{${name}}(f, x, a, b): the ${name === 'fmin' ? 'smallest' : 'largest'} value of f on [a, b]`);
  const v = R.name(args[1]);
  const f0 = R.fn(args[0], [v]);
  const a = R.number(args[2]); const b = R.number(args[3]);
  if (!(Number.isFinite(a) && Number.isFinite(b) && a < b)) fail('Give a finite interval with a < b.');
  const sgn = name === 'fmax' ? -1 : 1;
  const r = OP.brentMin((x) => sgn * f0(x), a, b);
  const fx = f0(r.x);
  const out = result({
    title: name === 'fmax' ? 'Maximum on an interval (Brent)' : 'Minimum on an interval (Brent)',
    status: r.converged && Number.isFinite(fx) ? 'numeric' : 'failed',
    // A minimum's position is only known to about √ε ≈ 1e-8 (f is flat there).
    resultLatex: `${v}\\approx ${num(r.x, Math.min(R.sig, 8))},\\quad f(${v})\\approx ${num(fx, R.sig)}`,
    resultJson: fx,
    values: { [v]: r.x, f: fx },
    info: [['Converged', yes(r.converged)], ['Iterations', String(r.iterations)], ['Function evaluations', String(r.evaluations)], ['Bracket width', sci(r.bracket * 2)]],
    detail: r.atEnd ? `The ${name === 'fmax' ? 'maximum' : 'minimum'} is at the ${r.atEnd} end of the interval.` : 'Brent’s method finds a local extremum; if f has several, narrow the interval.',
  });
  out.charts = [{ title: name === 'fmax' ? 'Maximum' : 'Minimum', xLabel: v, yLabel: 'f', series: [{ name: `f(${v})`, kind: 'line', ...sample(f0, a, b) }, { name: name === 'fmax' ? 'maximum' : 'minimum', kind: 'points', x: [r.x], y: [fx], highlight: true }] }];
  return out;
}

function tupleNames(text, R) {
  const u = unwrap(text);
  const items = u ? splitTop(u.inner) : [text];
  return items.map((s) => R.name(s));
}
function tupleNumbers(text, R, n) {
  const u = unwrap(text);
  const items = u ? splitTop(u.inner) : [text];
  if (n !== undefined && items.length !== n) fail(`The starting point needs ${n} numbers, one for each variable.`);
  return items.map((s) => R.number(s));
}

function minimizeCommand(name, args, R) {
  needArgs(args, 3, 4, `\\operatorname{${name}}(f, (x,y), (x_0,y_0)), or add neldermead as a fourth input for the derivative-free method`);
  const vars = tupleNames(args[1], R);
  const f0 = R.fn(args[0], vars);
  const f = vars.length === 1 ? (p) => f0(p[0]) : f0;
  const x0 = tupleNumbers(args[2], R, vars.length);
  const how = args[3] ? tidy(args[3]).replace(/\\(text|operatorname|mathrm)\{([^}]*)\}/, '$2').toLowerCase().replace(/[^a-z]/g, '') : 'bfgs';
  if (!['bfgs', 'neldermead', 'nm', 'simplex'].includes(how)) fail('The method can be bfgs (gradient based, the default) or neldermead (no derivatives).');
  const sgn = name === 'maximize' ? -1 : 1;
  const g = (p) => sgn * f(p);
  const fv = g(x0);
  if (!Number.isFinite(fv)) fail('f has no value at the starting point. Choose another one.');
  const r = how === 'bfgs' ? OP.bfgs(g, x0) : OP.nelderMead(g, x0);
  const fx = f(r.x);
  // Positions of a minimum are good to about √ε ≈ 1e-8: show 8 digits.
  const point = vars.map((v, k) => `${latexName(v)}\\approx ${num(r.x[k], Math.min(R.sig, 8))}`).join(',\\ ');
  const out = result({
    title: `${name === 'maximize' ? 'Maximum' : 'Minimum'} of a function of ${vars.length} variable${vars.length > 1 ? 's' : ''} (${how === 'bfgs' ? 'BFGS, gradient based' : 'Nelder–Mead, derivative free'})`,
    status: r.converged && Number.isFinite(fx) ? 'numeric' : 'failed',
    resultLatex: `${point},\\quad f\\approx ${num(fx, R.sig)}`,
    resultJson: fx,
    values: { ...Object.fromEntries(vars.map((v, k) => [v, r.x[k]])), f: fx },
    info: [
      ['Converged', yes(r.converged)],
      ['Iterations', String(r.iterations)],
      ['Function evaluations', String(r.evaluations)],
      ...(r.gradNorm !== undefined ? [['Gradient size at the end', sci(r.gradNorm)]] : []),
      ...(r.simplexSize !== undefined ? [['Simplex size at the end', sci(r.simplexSize)]] : []),
    ],
    detail: r.converged ? 'This is a local optimum near the starting point; other starting points may find others.' : 'The method stopped before converging. Try another starting point or the other method.',
  });
  if (r.path && r.path.length > 1) {
    out.table = { title: 'Path', headers: ['k', ...vars, 'f'], rows: r.path.slice(0, 40).map((p, k) => [String(k), ...p.map((c) => txt(c, 8)), txt(f(p), 10)]) };
    if (vars.length === 2) out.charts = [{ title: 'Path to the optimum', xLabel: vars[0], yLabel: vars[1], series: [{ name: 'path', kind: 'line', x: r.path.map((p) => p[0]), y: r.path.map((p) => p[1]), markers: true }, { name: 'optimum', kind: 'points', x: [r.x[0]], y: [r.x[1]], highlight: true }] }];
  }
  return out;
}

function fitCommand(args, R) {
  needArgs(args, 5, 5, '\\operatorname{fit}(a e^{bx}, x, data, (a,b), (1,0.1)): model, variable, data points, parameters, starting guess');
  const v = R.name(args[1]);
  const params = tupleNames(args[3], R);
  const { x, y } = R.pairs(args[2]);
  const p0 = tupleNumbers(args[4], R, params.length);
  if (x.length < params.length) fail(`There are fewer data points (${x.length}) than parameters (${params.length}).`);
  const mf = R.fn(args[0], [v, ...params]);
  const model = (p, t) => mf([t, ...p]);
  const r = OP.levenbergMarquardt((p) => x.map((t, i) => model(p, t) - y[i]), p0);
  if (!r.p) fail(r.reason ?? 'The fit failed.');
  const dof = x.length - params.length;
  const ybar = ST.mean(y); const sst = y.reduce((s, v1) => s + (v1 - ybar) ** 2, 0);
  const r2 = sst > 0 ? 1 - r.ssr / sst : NaN;
  const se = r.covariance ? r.covariance.map((row, k) => Math.sqrt(Math.max(0, row[k]))) : params.map(() => NaN);
  const out = result({
    title: 'Nonlinear curve fit (Levenberg–Marquardt)',
    status: r.converged ? 'numeric' : 'failed',
    resultLatex: params.map((p, k) => `${latexName(p)}\\approx ${num(r.p[k], 10)}`).join(',\\quad '),
    values: { ...Object.fromEntries(params.map((p, k) => [p, r.p[k]])), ssr: r.ssr },
    info: [['Converged', yes(r.converged)], ['Iterations', String(r.iterations)], ['Sum of squared residuals', txt(r.ssr, 8)], ['R²', txt(r2, 8)], ['Degrees of freedom', String(dof)]],
    table: { title: 'Parameters', headers: ['parameter', 'value', 'standard error'], rows: params.map((p, k) => [p, txt(r.p[k], 10), dof > 0 ? txt(se[k], 4) : '—']) },
    detail: r.converged ? undefined : 'The fit did not converge. Try a starting guess closer to the data.',
  });
  const lo = Math.min(...x); const hi = Math.max(...x); const pad = (hi - lo) * 0.05 || 1;
  out.charts = [{ title: 'Fit', xLabel: v, yLabel: 'y', series: [{ name: 'model', kind: 'line', ...sample((t) => model(r.p, t), lo - pad, hi + pad) }, { name: 'data', kind: 'points', x, y }] }];
  // A model with the values put in, to graph or reuse.
  try {
    const sub = Object.fromEntries(params.map((p, k) => [p, r.p[k]]));
    const j = substituteJson(R.json(args[0], { keep: [v, ...params] }), sub);
    out.plotLatex = R.latexOf(j).replace(new RegExp(`\\b${v}\\b`, 'g'), 'x');
  } catch (_) { /* no graph button */ }
  return out;
}
function substituteJson(j, sub) {
  if (typeof j === 'string') return Object.hasOwn(sub, j) ? sub[j] : j;
  if (!Array.isArray(j)) return j;
  return [j[0], ...j.slice(1).map((a) => substituteJson(a, sub))];
}

function lsqCommand(args, R) {
  needArgs(args, 2, 2, '\\operatorname{lsq}(A, b): the x that makes Ax as close as possible to b');
  const A = R.data(args[0]);
  if (!A.every(Array.isArray)) fail('A should be a matrix, such as \\begin{pmatrix}1&1\\\\1&2\\\\1&3\\end{pmatrix}.');
  let b = R.data(args[1]);
  b = b.map((v) => (Array.isArray(v) ? (v.length === 1 ? v[0] : fail('b should be a column of numbers.')) : v));
  if (b.length !== A.length) fail(`A has ${A.length} rows but b has ${b.length} numbers.`);
  if (A.length < A[0].length) fail('A has more columns than rows; least squares needs at least as many rows as unknowns.');
  const r = LA.lstsq(A, b);
  const xs = r.x;
  return result({
    title: 'Linear least squares (QR)',
    status: r.rank < A[0].length ? 'failed' : 'numeric',
    resultLatex: `x\\approx\\begin{pmatrix}${xs.map((v) => num(v, 12)).join('\\\\')}\\end{pmatrix}`,
    resultJson: ['Matrix', ['List', ...xs.map((v) => ['List', v])]],
    values: Object.fromEntries(xs.map((v, k) => [`x${k + 1}`, v])),
    info: [['Residual ‖Ax − b‖', txt(r.residual, 8)], ['Rank of A', String(r.rank)], ['Condition number', txt(r.cond, 4)]],
    detail: r.rank < A[0].length ? 'The columns of A are dependent, so the least-squares solution is not unique.' : (r.cond > 1e10 ? 'A is ill-conditioned: small changes in b change x a lot.' : undefined),
  });
}

function linearPart(text, vars, R) {
  const f = R.fn(text, vars, { equation: false });
  const z = vars.map(() => 0);
  const c0 = f(z);
  const coef = vars.map((_, k) => { const e = z.slice(); e[k] = 1; return f(e) - c0; });
  const probe = vars.map((_, k) => 1.7 + k * 0.61);
  const lin = c0 + coef.reduce((s, c, k) => s + c * probe[k], 0);
  if (!(Math.abs(f(probe) - lin) <= 1e-9 * (1 + Math.abs(lin)))) fail(`${tidy(text)} is not linear in ${vars.join(', ')}; linear programming needs linear expressions.`);
  return { coef, c0 };
}
const toQ = (v) => {
  const r = Number(v.toPrecision(12));
  return exactOf(r) ?? fail('A coefficient is too large or too small for exact arithmetic.');
};

function lpCommand(name, args, R) {
  if (args.length < 2) fail(`Write it as \\operatorname{${name}}(3x+2y, x+y\\le4, x+3y\\le6): the objective, then the constraints (all variables are at least 0).`);
  const objText = args[0];
  const cons = [];
  for (const a of args.slice(1)) { const l = casesLines(a); if (l) cons.push(...l); else cons.push(a); }
  const parsed = cons.map((c) => {
    const j = R.json(c, { equation: false });
    if (!Array.isArray(j) || !['LessEqual', 'GreaterEqual', 'Equal', 'Less', 'Greater'].includes(j[0]) || j.length !== 3) fail(`${tidy(c)} should be a constraint such as x+y\\le 4.`);
    return j;
  });
  const syms = new Set();
  symbolsOf(R.json(objText, { equation: false }), syms);
  parsed.forEach((j) => symbolsOf(j, syms));
  const vars = [...syms].sort();
  if (!vars.length) fail('The objective has no variables.');
  if (vars.length > 20) fail('At most 20 variables.');
  const obj = linearPart(objText, vars, R);
  const rows = parsed.map((j) => {
    const L = linearPart(['Subtract', j[1], j[2]], vars, R);
    const op = j[0] === 'LessEqual' || j[0] === 'Less' ? '<=' : j[0] === 'Equal' ? '=' : '>=';
    return { a: L.coef.map(toQ), op, b: toQ(-L.c0) };
  });
  const strict = parsed.some((j) => j[0] === 'Less' || j[0] === 'Greater');
  const r = simplex(obj.coef.map(toQ), rows, { maximize: name === 'lpmax' });
  const word = name === 'lpmax' ? 'Maximum' : 'Minimum';
  if (r.status !== 'optimal') {
    return result({
      title: `Linear programming: ${word.toLowerCase()}`,
      status: 'failed',
      resultLatex: r.status === 'infeasible' ? '\\text{no point satisfies all the constraints}' : `\\text{the objective is unbounded (no ${word.toLowerCase()})}`,
      info: [['Variables', `${vars.join(', ')} (all at least 0)`], ['Constraints', String(rows.length)], ['Result', r.status === 'infeasible' ? 'Infeasible' : 'Unbounded']],
      detail: r.status === 'infeasible' ? 'The constraints contradict each other.' : `The objective can grow without limit inside the constraints; add a constraint to bound it.`,
    });
  }
  const value = Q.add(r.value, toQ(obj.c0));
  const xs = r.x;
  const point = vars.map((v, k) => `${latexName(v)}=${Q.toLatex(xs[k])}`).join(',\\ ');
  const out = result({
    title: `Linear programming: ${word.toLowerCase()} (simplex, exact)`,
    status: 'exact',
    resultLatex: `${point},\\quad ${word === 'Maximum' ? '\\max' : '\\min'}=${Q.toLatex(value)}`,
    resultJson: Q.toJson(value),
    values: { ...Object.fromEntries(vars.map((v, k) => [v, Q.toNumber(xs[k])])), objective: Q.toNumber(value) },
    info: [['Variables', `${vars.join(', ')} (all at least 0)`], ['Constraints', String(rows.length)], ['Pivots', String(r.pivots)]],
    table: {
      title: 'Constraints at the optimum',
      headers: ['constraint', 'left side', 'slack'],
      rows: rows.map((row, k) => {
        const lhs = row.a.reduce((s, c, i) => Q.add(s, Q.mul(c, xs[i])), Q.ZERO);
        const slack = row.op === '>=' ? Q.sub(lhs, row.b) : Q.sub(row.b, lhs);
        return [tidy(cons[k]).replace(/\\le(q)?\b/g, '≤').replace(/\\ge(q)?\b/g, '≥'), Q.toLatex(lhs).replace(/\\frac\{(-?\d+)\}\{(\d+)\}/g, '$1/$2'), Q.isZero(slack) ? '0 (active)' : Q.toLatex(slack).replace(/\\frac\{(-?\d+)\}\{(\d+)\}/g, '$1/$2')];
      }),
    },
  });
  if (strict) out.notes.push('A strict inequality (< or >) was treated as ≤ or ≥.');
  if (vars.length === 2) {
    // Constraint lines and the optimum.
    const px = Number(xs[0].n) / Number(xs[0].d); const py = Number(xs[1].n) / Number(xs[1].d);
    const span = Math.max(1, px, py) * 1.6;
    const series = rows.map((row, k) => {
      const a = Number(row.a[0].n) / Number(row.a[0].d); const b = Number(row.a[1].n) / Number(row.a[1].d); const c = Number(row.b.n) / Number(row.b.d);
      if (Math.abs(b) > 1e-12) return { name: tidy(cons[k]), kind: 'line', x: [0, span], y: [c / b, (c - a * span) / b] };
      return { name: tidy(cons[k]), kind: 'line', x: [c / a, c / a], y: [0, span] };
    });
    out.charts = [{ title: 'Constraints and optimum', xLabel: vars[0], yLabel: vars[1], xRange: [0, span], yRange: [0, span], series: [...series, { name: 'optimum', kind: 'points', x: [px], y: [py], highlight: true }] }];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Statistics

function statsResult(xsIn, R, title = 'Descriptive statistics') {
  const xs = xsIn;
  if (xs.length < 1) fail('The list is empty.');
  const d = ST.describe(xs);
  const out = result({
    title: `${title} (n = ${d.n})`,
    resultLatex: `\\bar{x}=${num(d.mean, 10)},\\quad s=${num(d.sd, 10)},\\quad \\text{median}=${num(d.median, 10)}`,
    resultJson: d.mean,
    values: { mean: d.mean, sd: d.sd, variance: d.variance, median: d.median, q1: d.q1, q3: d.q3, sdPop: d.sdPop },
    info: [
      ['n', String(d.n)], ['Sum', txt(d.sum, 12)], ['Mean', txt(d.mean, 12)], ['Median', txt(d.median, 12)],
      ['Mode', d.modes.length ? d.modes.map((m) => txt(m)).join(', ') : 'none (all values differ)'],
      ['Standard deviation s (sample)', txt(d.sd, 10)], ['σ (population)', txt(d.sdPop, 10)],
      ['Variance s²', txt(d.variance, 10)], ['Minimum', txt(d.min)], ['Q1', txt(d.q1, 10)], ['Q3', txt(d.q3, 10)], ['Maximum', txt(d.max)],
      ['Range', txt(d.range, 10)], ['IQR', txt(d.iqr, 10)], ['Standard error of the mean', txt(d.sem, 8)],
    ],
    detail: 'Quartiles use linear interpolation (the NumPy and Excel QUARTILE.INC rule).',
  });
  const h = ST.histogram(xs);
  out.charts = [histChart(h, 'Histogram')];
  return out;
}
function histChart(h, title) {
  return { title, xLabel: 'value', yLabel: 'count', series: [{ name: 'count', kind: 'bars', x: h.edges.slice(0, -1).map((e) => e + h.width / 2), y: h.counts, width: h.width }] };
}

function twoVarStats(x, y, R) {
  const lr = ST.linearRegression(x, y);
  const out = result({
    title: `Two-variable statistics (n = ${x.length})`,
    resultLatex: `y=${polyLatex([lr.a, lr.b], x, y)},\\quad r=${num(lr.r, 10)}`,
    plotLatex: polyLatex([lr.a, lr.b], x, y, 12),
    info: [
      ['Mean of x', txt(ST.mean(x), 12)], ['Mean of y', txt(ST.mean(y), 12)],
      ['s of x', txt(ST.stdev(x), 10)], ['s of y', txt(ST.stdev(y), 10)],
      ['Covariance (sample)', txt(ST.covariance(x, y), 10)], ['Correlation r', txt(lr.r, 10)], ['r²', txt(lr.r2, 10)],
    ],
  });
  out.charts = [scatterFit(x, y, (t) => lr.a + lr.b * t, 'Data and least-squares line')];
  return out;
}
function scatterFit(x, y, f, title) {
  const lo = Math.min(...x); const hi = Math.max(...x); const pad = (hi - lo) * 0.05 || 1;
  return { title, xLabel: 'x', yLabel: 'y', series: [{ name: 'data', kind: 'points', x, y }, { name: 'fit', kind: 'line', ...sample(f, lo - pad, hi + pad, 200) }] };
}

function statsCommand(name, args, R) {
  const usage = `\\operatorname{${name}}(\\{2,4,4,5\\})`;
  if (!args.length) fail(`Write it as ${usage}.`);
  // mean(2, 4, 4, 5) with the numbers given directly.
  if (!['cov', 'corr'].includes(name) && (args.length >= 3 || (args.length === 2 && name !== 'stats')) && args.every((a) => !unwrap(a) && !variableName(a) && !matrixCells(a))) {
    args = [`\\{${args.join(',')}\\}`];
  }
  if (name === 'stats') {
    needArgs(args, 1, 2, '\\operatorname{stats}(\\{2,4,4,5\\}) or \\operatorname{stats}(\\{(1,2),(2,3)\\}) for two variables');
    if (args.length === 2) { const p = R.pairs(args[0], args[1]); return twoVarStats(p.x, p.y, R); }
    const d = R.data(args[0]);
    if (d.every(Array.isArray) && d.every((r) => r.length === 2)) return twoVarStats(d.map((r) => r[0]), d.map((r) => r[1]), R);
    return statsResult(R.list(args[0]), R);
  }
  if (name === 'cov' || name === 'corr') {
    needArgs(args, 1, 2, `\\operatorname{${name}}(\\{(1,2),(2,3),(3,5)\\}) or with two lists`);
    const p = R.pairs(args[0], args[1]);
    if (p.x.length < 2) fail('At least 2 points are needed.');
    const v = name === 'cov' ? ST.covariance(p.x, p.y) : ST.correlation(p.x, p.y);
    return result({ title: name === 'cov' ? 'Sample covariance' : 'Correlation coefficient r', resultLatex: `${name === 'cov' ? '\\operatorname{cov}' : 'r'}=${num(v, R.sig)}`, resultJson: v, scalar: true, info: [['n', String(p.x.length)]] });
  }
  needArgs(args, 1, 1, usage);
  const xs = R.list(args[0]);
  if (!xs.length) fail('The list is empty.');
  let v; let title; let label;
  switch (name) {
    case 'mean': v = ST.mean(xs); title = 'Mean'; label = '\\bar{x}'; break;
    case 'median': v = ST.median(xs); title = 'Median'; label = '\\text{median}'; break;
    case 'sd': case 'stdev': if (xs.length < 2) fail('The sample standard deviation needs at least 2 values.'); v = ST.stdev(xs); title = 'Sample standard deviation'; label = 's'; break;
    case 'sdpop': v = ST.stdev(xs, true); title = 'Population standard deviation'; label = '\\sigma'; break;
    case 'variance': case 'var': if (xs.length < 2) fail('The sample variance needs at least 2 values.'); v = ST.variance(xs); title = 'Sample variance'; label = 's^2'; break;
    case 'mode': {
      const m = ST.modes(xs);
      return result({ title: 'Mode', status: 'exact', resultLatex: m.length ? `\\text{mode}=${m.map((t) => num(t, 12)).join(',\\ ')}` : '\\text{no mode (every value appears once)}', resultJson: m.length === 1 ? m[0] : undefined, scalar: m.length === 1, info: [['n', String(xs.length)]] });
    }
    default: fail(`Unknown statistic ${name}.`);
  }
  return result({ title, resultLatex: `${label}=${num(v, R.sig)}`, resultJson: v, scalar: true, info: [['n', String(xs.length)]] });
}

function regressionCommand(name, args, R) {
  const usage = name === 'polyreg' ? '\\operatorname{polyreg}(\\{(x_1,y_1),\\ldots\\}, 2)' : '\\operatorname{linreg}(\\{(x_1,y_1),\\ldots\\}) or with two lists';
  let p; let deg = 1;
  if (name === 'polyreg') {
    needArgs(args, 2, 3, usage);
    if (args.length === 3) { p = R.pairs(args[0], args[1]); deg = R.int(args[2], 'a degree'); } else { p = R.pairs(args[0]); deg = R.int(args[1], 'a degree'); }
    if (deg < 1 || deg > 10) fail('The degree must be between 1 and 10.');
  } else {
    needArgs(args, 1, 2, usage);
    p = R.pairs(args[0], args[1]);
  }
  if (p.x.length < deg + 2) fail(`A degree-${deg} fit needs at least ${deg + 2} points.`);
  const r = ST.polyRegression(p.x, p.y, deg);
  const poly = polyLatex(r.coef, p.x, p.y);
  const out = result({
    title: deg === 1 ? 'Linear regression (least squares)' : `Polynomial regression, degree ${deg}`,
    resultLatex: `y=${poly}`,
    plotLatex: poly,
    values: { ...Object.fromEntries(r.coef.map((c, k) => [`c${k}`, c])), r2: r.r2 },
    info: [['n', String(p.x.length)], ['R²', txt(r.r2, 10)], ['Adjusted R²', txt(r.adjR2, 10)], ['Residual standard error', txt(r.residualSd, 8)], ...(deg === 1 ? [['Correlation r', txt(ST.correlation(p.x, p.y), 10)]] : [])],
    table: { title: 'Coefficients', headers: ['term', 'coefficient', 'standard error'], rows: r.coef.map((c, k) => [k === 0 ? '1' : k === 1 ? 'x' : `x^${k}`, txt(c, 12), txt(r.se[k], 4)]) },
  });
  out.charts = [scatterFit(p.x, p.y, (t) => ST.horner(r.coef, t), 'Data and fitted curve')];
  return out;
}

/** a_n x^n + … + a_0 with coefficients that are rounding noise left out. */
function polyLatex(coef, x, y, sig = 10) {
  const xs = Math.max(1, ...x.map(Math.abs)); const ys = Math.max(...y.map(Math.abs), 1e-300);
  const terms = [];
  for (let k = coef.length - 1; k >= 0; k--) {
    const c = coef[k];
    if (Math.abs(c) * xs ** k < 1e-12 * ys) continue;
    const s = num(Math.abs(c), sig);
    const mon = k === 0 ? '' : k === 1 ? 'x' : `x^{${k}}`;
    terms.push(`${c < 0 ? '-' : terms.length ? '+' : ''}${s === '1' && k > 0 ? '' : s}${mon}`);
  }
  return terms.join('') || '0';
}

function histogramCommand(args, R) {
  needArgs(args, 1, 2, '\\operatorname{histogram}(\\{data\\}) or with a number of bins');
  const xs = R.list(args[0]);
  const bins = args[1] !== undefined ? R.int(args[1], 'a number of bins') : undefined;
  if (bins !== undefined && (bins < 1 || bins > 200)) fail('Use between 1 and 200 bins.');
  const h = ST.histogram(xs, bins);
  return result({
    title: `Histogram (${h.counts.length} bins)`,
    resultLatex: `n=${xs.length},\\quad \\text{bin width}=${num(h.width, 8)}`,
    info: [['Bins', String(h.counts.length)], ['From', txt(h.edges[0], 10)], ['To', txt(h.edges[h.edges.length - 1], 10)], ...(bins === undefined ? [['Bin rule', "Sturges' rule"]] : [])],
    table: { title: 'Counts', headers: ['from', 'to', 'count'], rows: h.counts.map((c, k) => [txt(h.edges[k], 8), txt(h.edges[k + 1], 8), String(c)]) },
    charts: [histChart(h, 'Histogram')],
  });
}

// Distributions (TI names and argument order).
function distCommand(name, args, R) {
  const N = (k, what) => R.number(args[k], what);
  const opt = (k, d) => (args[k] !== undefined ? R.number(args[k]) : d);
  let v; let title; let chart; let lx;
  const curve = (f, a, b, shadeA, shadeB, label) => {
    const s = sample(f, a, b, 300);
    const shade = shadeA !== undefined ? sample(f, Math.max(a, shadeA), Math.min(b, shadeB), 150) : null;
    return { title: label, xLabel: 'x', yLabel: 'density', series: [{ name: 'density', kind: 'line', ...s }, ...(shade ? [{ name: 'probability', kind: 'area', ...shade }] : [])] };
  };
  const bars = (pmf, lo, hi, mark, label) => {
    const ks = []; for (let k = lo; k <= hi; k++) ks.push(k);
    return { title: label, xLabel: 'k', yLabel: 'probability', series: [{ name: 'P(X=k)', kind: 'bars', x: ks, y: ks.map(pmf), width: 0.8, highlightIf: mark }] };
  };
  switch (name) {
    case 'normalpdf': {
      needArgs(args, 1, 3, '\\operatorname{normalpdf}(x, \\mu, \\sigma)');
      const x = N(0); const mu = opt(1, 0); const s = opt(2, 1); if (!(s > 0)) fail('σ must be positive.');
      v = SP.normalPdf(x, mu, s); title = 'Normal density'; lx = `f(${num(x, 8)})`;
      chart = curve((t) => SP.normalPdf(t, mu, s), mu - 4 * s, mu + 4 * s, undefined, undefined, `Normal(${txt(mu)}, ${txt(s)})`);
      chart.series.push({ name: 'x', kind: 'points', x: [x], y: [v], highlight: true });
      break;
    }
    case 'normalcdf': {
      needArgs(args, 1, 4, '\\operatorname{normalcdf}(a, b, \\mu, \\sigma), or one bound for P(X ≤ x)');
      let a; let b; let mu; let s;
      if (args.length === 1) { a = -Infinity; b = N(0); mu = 0; s = 1; } else { a = N(0); b = N(1); mu = opt(2, 0); s = opt(3, 1); }
      if (!(s > 0)) fail('σ must be positive.');
      if (b < a) fail('The lower bound is above the upper bound.');
      v = SP.normalCdfBetween(a, b, mu, s); title = 'Normal probability'; lx = `P(${num(a, 8)}\\le X\\le ${num(b, 8)})`;
      chart = curve((t) => SP.normalPdf(t, mu, s), mu - 4 * s, mu + 4 * s, Math.max(a, mu - 4 * s), Math.min(b, mu + 4 * s), `Normal(${txt(mu)}, ${txt(s)})`);
      break;
    }
    case 'invnorm': {
      needArgs(args, 1, 3, '\\operatorname{invnorm}(p, \\mu, \\sigma)');
      const p = N(0); const mu = opt(1, 0); const s = opt(2, 1);
      if (!(p > 0 && p < 1)) fail('The probability must be between 0 and 1.');
      if (!(s > 0)) fail('σ must be positive.');
      v = SP.normalInv(p, mu, s); title = 'Inverse normal'; lx = 'x';
      chart = curve((t) => SP.normalPdf(t, mu, s), mu - 4 * s, mu + 4 * s, mu - 4 * s, v, `Area ${txt(p)} to the left`);
      break;
    }
    case 'tpdf': {
      needArgs(args, 2, 2, '\\operatorname{tpdf}(x, \\nu)');
      const x = N(0); const df = N(1, 'the degrees of freedom'); if (!(df > 0)) fail('The degrees of freedom must be positive.');
      v = SP.tPdf(x, df); title = 'Student t density'; lx = `f(${num(x, 8)})`;
      chart = curve((t) => SP.tPdf(t, df), -5, 5, undefined, undefined, `t, ${txt(df)} degrees of freedom`);
      break;
    }
    case 'tcdf': {
      needArgs(args, 2, 3, '\\operatorname{tcdf}(a, b, \\nu), or one bound and \\nu for P(T ≤ t)');
      let a; let b; let df;
      if (args.length === 2) { a = -Infinity; b = N(0); df = N(1); } else { a = N(0); b = N(1); df = N(2); }
      if (!(df > 0)) fail('The degrees of freedom must be positive.');
      if (b < a) fail('The lower bound is above the upper bound.');
      v = SP.tCdfBetween(a, b, df); title = 'Student t probability'; lx = `P(${num(a, 8)}\\le T\\le ${num(b, 8)})`;
      chart = curve((t) => SP.tPdf(t, df), -5, 5, Math.max(a, -5), Math.min(b, 5), `t, ${txt(df)} degrees of freedom`);
      break;
    }
    case 'invt': {
      needArgs(args, 2, 2, '\\operatorname{invt}(p, \\nu)');
      const p = N(0); const df = N(1);
      if (!(p > 0 && p < 1)) fail('The probability must be between 0 and 1.');
      if (!(df > 0)) fail('The degrees of freedom must be positive.');
      v = SP.tInv(p, df); title = 'Inverse Student t'; lx = 't';
      chart = curve((t) => SP.tPdf(t, df), -5, 5, -5, Math.min(5, v), `Area ${txt(p)} to the left`);
      break;
    }
    case 'binompdf': case 'binomcdf': {
      needArgs(args, 3, 3, `\\operatorname{${name}}(n, p, k)`);
      const n = R.int(args[0], 'a whole number of trials'); const p = N(1, 'a probability'); const k = R.int(args[2], 'a whole number of successes');
      if (n < 0 || n > 1e7) fail('The number of trials must be between 0 and 10 million.');
      if (!(p >= 0 && p <= 1)) fail('The probability must be between 0 and 1.');
      v = name === 'binompdf' ? SP.binomPmf(n, p, k) : SP.binomCdf(n, p, k);
      title = name === 'binompdf' ? 'Binomial probability' : 'Binomial cumulative probability';
      lx = name === 'binompdf' ? `P(X=${k})` : `P(X\\le ${k})`;
      if (n <= 200) chart = bars((t) => SP.binomPmf(n, p, t), 0, n, name === 'binompdf' ? [k, k] : [0, k], `Binomial(${n}, ${txt(p)})`);
      break;
    }
    case 'poissonpdf': case 'poissoncdf': {
      needArgs(args, 2, 2, `\\operatorname{${name}}(\\lambda, k)`);
      const lam = N(0, 'a positive mean λ'); const k = R.int(args[1], 'a whole number');
      if (!(lam > 0)) fail('λ must be positive.');
      v = name === 'poissonpdf' ? SP.poissonPmf(lam, k) : SP.poissonCdf(lam, k);
      title = name === 'poissonpdf' ? 'Poisson probability' : 'Poisson cumulative probability';
      lx = name === 'poissonpdf' ? `P(X=${k})` : `P(X\\le ${k})`;
      const hi = Math.ceil(lam + 5 * Math.sqrt(lam) + 3);
      if (hi <= 300) chart = bars((t) => SP.poissonPmf(lam, t), 0, Math.max(hi, k), name === 'poissonpdf' ? [k, k] : [0, k], `Poisson(${txt(lam)})`);
      break;
    }
    case 'exppdf': case 'expcdf': {
      needArgs(args, 2, 3, `\\operatorname{${name}}(x, \\lambda)${name === 'expcdf' ? ' or (a, b, \\lambda)' : ''}`);
      let a = 0; let b; let lam;
      if (args.length === 3 && name === 'expcdf') { a = N(0); b = N(1); lam = N(2); } else { b = N(0); lam = N(1); }
      if (!(lam > 0)) fail('The rate λ must be positive.');
      if (name === 'exppdf') { v = SP.expPdf(b, lam); title = 'Exponential density'; lx = `f(${num(b, 8)})`; } else { v = SP.expCdf(b, lam) - SP.expCdf(a, lam); title = 'Exponential probability'; lx = a === 0 && args.length === 2 ? `P(X\\le ${num(b, 8)})` : `P(${num(a, 8)}\\le X\\le ${num(b, 8)})`; }
      chart = curve((t) => SP.expPdf(t, lam), 0, 5 / lam, name === 'expcdf' ? a : undefined, b, `Exponential(${txt(lam)})`);
      break;
    }
    default: fail(`Unknown distribution ${name}.`);
  }
  return result({ title, resultLatex: `${lx}=${num(v, R.sig)}`, resultJson: v, scalar: true, charts: chart ? [chart] : undefined });
}

// Confidence intervals and tests.
function summaryFrom(args, R, withSigma) {
  // Either (data[, σ]) or (x̄, s_or_σ, n).
  const d = (() => { try { return R.list(args[0]); } catch (e) { return null; } })();
  if (d) {
    return { mean: ST.mean(d), sd: d.length > 1 ? ST.stdev(d) : NaN, n: d.length, rest: args.slice(1), data: d };
  }
  if (args.length < 3) fail(withSigma ? 'Give the data and σ, or the mean, σ and n.' : 'Give the data, or the mean, the standard deviation and n.');
  const n = R.int(args[2], 'the sample size n');
  if (n < 1) fail('n must be at least 1.');
  return { mean: R.number(args[0]), sd: R.number(args[1]), n, rest: args.slice(3) };
}

function intervalCommand(name, args, R) {
  if (!args.length) fail(name === 'zinterval' ? 'Write it as \\operatorname{zinterval}(\\{data\\}, \\sigma, 0.95) or (\\bar{x}, \\sigma, n, 0.95).' : 'Write it as \\operatorname{tinterval}(\\{data\\}, 0.95) or (\\bar{x}, s, n, 0.95).');
  const s = summaryFrom(args, R, name === 'zinterval');
  let sigma; let level = 0.95; let rest = s.rest;
  if (name === 'zinterval') {
    if (s.data) { if (!rest.length) fail('Give σ after the data.'); sigma = R.number(rest[0], 'σ'); rest = rest.slice(1); } else sigma = s.sd;
    if (!(sigma > 0)) fail('σ must be positive.');
  }
  if (rest[0] !== undefined) level = R.number(rest[0], 'a confidence level such as 0.95');
  if (level > 1 && level < 100) level /= 100;
  const r = ST.meanInterval({ mean: s.mean, sd: s.sd, n: s.n, level, sigma });
  return result({
    title: `${Math.round(level * 1000) / 10}% confidence interval for the mean (${r.method === 'z' ? 'z, σ known' : 't'})`,
    resultLatex: `(${num(r.lower, 10)},\\ ${num(r.upper, 10)})`,
    values: { lower: r.lower, upper: r.upper },
    info: [['Mean', txt(s.mean, 12)], ['n', String(s.n)], [r.method === 'z' ? 'σ' : 's', txt(r.method === 'z' ? sigma : s.sd, 10)], ['Margin of error', txt(r.margin, 10)], [r.method === 'z' ? 'z*' : 't*', txt(r.critical, 10)], ...(r.df ? [['Degrees of freedom', String(r.df)]] : [])],
  });
}

function altOf(text) {
  if (text === undefined) return 'two-sided';
  const t = tidy(text).replace(/\\(text|operatorname|mathrm)\{([^}]*)\}/, '$2').toLowerCase();
  if (/^(two|2|ne|\\ne|≠|twosided|two-sided)/.test(t)) return 'two-sided';
  if (/^(less|lt|<|left)/.test(t)) return 'less';
  if (/^(greater|gt|>|right)/.test(t)) return 'greater';
  fail('The alternative can be two, less or greater.');
}

function testCommand(name, args, R) {
  let r; let title; let info = [];
  if (name === 'ttest2') {
    needArgs(args, 2, 3, '\\operatorname{ttest2}(\\{data_1\\}, \\{data_2\\})');
    const a = R.list(args[0]); const b = R.list(args[1]);
    if (a.length < 2 || b.length < 2) fail('Each sample needs at least 2 values.');
    r = ST.welchTest(a, b, altOf(args[2]));
    title = "Two-sample t test (Welch, unequal variances)";
    info = [['Mean 1', txt(ST.mean(a), 10)], ['Mean 2', txt(ST.mean(b), 10)], ['n₁, n₂', `${a.length}, ${b.length}`], ['Degrees of freedom', txt(r.df, 8)]];
  } else if (name === 'ztest') {
    if (args.length < 3) fail('Write it as \\operatorname{ztest}(\\{data\\}, \\mu_0, \\sigma) or (\\bar{x}, n, \\mu_0, \\sigma).');
    let mean; let n; let mu0; let sigma; let alt;
    const d = (() => { try { const v = R.list(args[0]); return unwrap(args[0]) || variableName(args[0]) ? v : null; } catch (_) { return null; } })();
    if (d) { mean = ST.mean(d); n = d.length; mu0 = R.number(args[1]); sigma = R.number(args[2]); alt = args[3]; } else {
      if (args.length < 4) fail('Give the mean, n, μ₀ and σ.');
      mean = R.number(args[0]); n = R.int(args[1]); mu0 = R.number(args[2]); sigma = R.number(args[3]); alt = args[4];
    }
    if (!(sigma > 0)) fail('σ must be positive.');
    r = ST.zTest({ mean, n, sigma, mu0, alt: altOf(alt) });
    title = 'One-sample z test (σ known)';
    info = [['Sample mean', txt(mean, 10)], ['n', String(n)], ['μ₀', txt(mu0)], ['σ', txt(sigma)]];
  } else {
    if (args.length < 2) fail('Write it as \\operatorname{ttest}(\\{data\\}, \\mu_0) or (\\bar{x}, s, n, \\mu_0).');
    let mean; let sd; let n; let mu0; let alt;
    const d = (() => { try { const v = R.list(args[0]); return unwrap(args[0]) || variableName(args[0]) ? v : null; } catch (_) { return null; } })();
    if (d) { if (d.length < 2) fail('The t test needs at least 2 values.'); mean = ST.mean(d); sd = ST.stdev(d); n = d.length; mu0 = R.number(args[1]); alt = args[2]; } else {
      if (args.length < 4) fail('Give the mean, s, n and μ₀.');
      mean = R.number(args[0]); sd = R.number(args[1]); n = R.int(args[2]); mu0 = R.number(args[3]); alt = args[4];
    }
    r = ST.tTest({ mean, sd, n, mu0, alt: altOf(alt) });
    title = 'One-sample t test';
    info = [['Sample mean', txt(mean, 10)], ['s', txt(sd, 10)], ['n', String(n)], ['μ₀', txt(mu0)], ['Degrees of freedom', String(n - 1)]];
  }
  const altText = { 'two-sided': 'two-sided (≠)', less: 'one-sided (<)', greater: 'one-sided (>)' }[r.alt];
  const stat = name === 'ztest' ? 'z' : 't';
  return result({
    title,
    resultLatex: `${stat}=${num(r.stat, 8)},\\quad p=${num(r.p, 6)}`,
    resultJson: r.p,
    values: { stat: r.stat, p: r.p, ...(r.df !== undefined ? { df: r.df } : {}) },
    info: [...info, ['Alternative', altText], ['Reject H₀ at 5%?', r.p < 0.05 ? 'Yes (p < 0.05)' : 'No (p ≥ 0.05)']],
    detail: 'A small p-value means the data would be unusual if the null hypothesis were true.',
  });
}

// ---------------------------------------------------------------------------
// The command table

// ---------------------------------------------------------------------------
// 3D plots and contour plots

/** f and its two variables, with an optional domain: (f), or (f, x, a, b, y, c, d). */
function surfaceArgs(name, args, R) {
  const usage = `\\operatorname{${name}}(f, x, a, b, y, c, d), or just \\operatorname{${name}}(f) for x and y from −3 to 3`;
  if (args.length !== 1 && args.length !== 7) fail(`Write it as ${usage}.`);
  let vars; let a = -3; let b = 3; let c = -3; let d = 3;
  if (args.length === 7) {
    vars = [R.name(args[1]), R.name(args[4])];
    a = R.number(args[2]); b = R.number(args[3]); c = R.number(args[5]); d = R.number(args[6]);
  } else {
    const syms = [...symbolsOf(R.json(args[0], { keep: ['x', 'y'] }))].filter((v) => !Object.hasOwn(R.env.vars, v));
    if (syms.length === 2 && syms.includes('x') && syms.includes('y')) vars = ['x', 'y'];
    else if (syms.length <= 2 && syms.every((v) => v === 'x' || v === 'y')) vars = ['x', 'y'];
    else if (syms.length === 2) vars = syms.sort();
    else fail(`f should use two variables, such as x and y. Write it as ${usage}.`);
  }
  if (vars[0] === vars[1]) fail('The two variables need different names.');
  if (![a, b, c, d].every(Number.isFinite) || !(a < b) || !(c < d)) fail('Each domain needs finite ends with the smaller one first.');
  const f = R.fn(args[0], vars);
  const lt = args.length === 7 ? [2, 3, 5, 6].map((k) => R.latex(args[k])) : [a, b, c, d];
  return { f, vars, a, b, c, d, lt, fLatex: R.latex(args[0]) };
}

function domainLatex(v, a, b) {
  const l = (x) => (typeof x === 'string' ? x : num(x, 6));
  return `${l(a)}\\le ${latexName(v)}\\le ${l(b)}`;
}

function plot3dCommand(args, R) {
  const { f, vars, a, b, c, d, lt, fLatex } = surfaceArgs('plot3d', args, R);
  const lhs = vars[0] === 'x' && vars[1] === 'y' ? 'z' : `f(${vars.map(latexName).join(',')})`;
  const n = 49;
  const g = grid(f, a, b, c, d, n, n);
  const all = g.Z.flat();
  const ok = all.filter(Number.isFinite);
  if (!ok.length) fail('f has no real value anywhere in this domain.');
  const rr = robustRange(all);
  const X = []; const Y = []; const Z = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    X.push(g.xs[i]); Y.push(g.ys[j]);
    const z = g.Z[i][j];
    Z.push(Number.isFinite(z) && z >= rr.lo && z <= rr.hi ? z : NaN);
  }
  const zmin = Math.min(...ok); const zmax = Math.max(...ok);
  const out = result({
    title: lhs === 'z' ? 'Surface z = f(x, y)' : `Surface of f(${vars.join(', ')})`,
    resultLatex: `${lhs}=${fLatex},\\quad ${domainLatex(vars[0], lt[0], lt[1])},\\ ${domainLatex(vars[1], lt[2], lt[3])}`,
    info: [
      ['Smallest value on the grid', txt(zmin, 8)],
      ['Largest value on the grid', txt(zmax, 8)],
      ['Grid', `${n} × ${n} points`],
      ['Points with no real value', String(all.length - ok.length)],
    ],
    detail: rr.clipped ? `z grows very large in places, so the plot shows z from ${txt(rr.lo, 4)} to ${txt(rr.hi, 4)}.` : 'Drag to turn the surface, pinch to zoom. Change the numbers in the input to change the domain.',
  });
  out.plots3d = [{ title: `z = f(${vars.join(', ')})`, labels: [vars[0], vars[1], lhs === 'z' ? 'z' : 'f'], surface: { nu: n, nv: n, X, Y, Z }, zRange: rr.clipped ? [rr.lo, rr.hi] : undefined }];
  out.contourLatex = `\\operatorname{contour}(${fLatex}, ${latexName(vars[0])}, ${num(a, 6)}, ${num(b, 6)}, ${latexName(vars[1])}, ${num(c, 6)}, ${num(d, 6)})`;
  return out;
}

function contourCommand(args, R) {
  const { f, vars, a, b, c, d, lt, fLatex } = surfaceArgs('contour', args, R);
  const n = 81;
  const g = grid(f, a, b, c, d, n, n);
  const all = g.Z.flat();
  if (!all.some(Number.isFinite)) fail('f has no real value anywhere in this domain.');
  const rr = robustRange(all);
  const lv = levels(rr.lo, rr.hi, 10);
  const series = lv.map((L) => ({ name: '', kind: 'line', level: L, ...contourLines(g, L) })).filter((s) => s.x.length);
  // Mark one label point per level for the readout.
  const out = result({
    title: 'Contour plot: curves where f(x, y) is constant',
    resultLatex: `${fLatex}=c,\\quad ${domainLatex(vars[0], lt[0], lt[1])},\\ ${domainLatex(vars[1], lt[2], lt[3])}`,
    info: [
      ['Levels drawn', String(series.length)],
      ['Level spacing', series.length > 1 ? txt(lv[1] - lv[0], 6) : '—'],
      ['Lowest and highest level', lv.length ? `${txt(lv[0], 6)} to ${txt(lv[lv.length - 1], 6)}` : '—'],
      ['Grid', `${n} × ${n} points`],
    ],
    detail: 'Each curve joins the points where f has the same value. Tap a curve to read a point.',
  });
  out.charts = [{
    title: `Contours of f(${vars.join(', ')})`, xLabel: vars[0], yLabel: vars[1], xRange: [a, b], yRange: [c, d],
    series: series.map((s, k) => ({ name: k === 0 || k === series.length - 1 ? `c = ${txt(s.level, 4)}` : '', kind: 'line', x: s.x, y: s.y, colorRamp: series.length > 1 ? k / (series.length - 1) : 0.5 })),
  }];
  out.table = { title: 'Levels', headers: ['c', 'segments'], rows: series.map((s) => [txt(s.level, 6), String(s.x.length / 3)]) };
  return out;
}

/** (X, Y, Z) as one tuple argument or three arguments; returns [texts, rest]. */
function tripleArgs(args, nRest) {
  if (args.length === nRest + 1) {
    const u = unwrap(args[0]);
    const items = u ? splitTop(u.inner) : [];
    if (items.length !== 3) return null;
    return [items, args.slice(1)];
  }
  if (args.length === nRest + 3) return [args.slice(0, 3), args.slice(3)];
  return null;
}

function curve3dCommand(args, R) {
  const usage = '\\operatorname{curve3d}((x(t), y(t), z(t)), t, a, b)';
  const p = tripleArgs(args, 3);
  if (!p) fail(`Write it as ${usage}.`);
  const [xyz, rest] = p;
  const t = R.name(rest[0]); const a = R.number(rest[1]); const b = R.number(rest[2]);
  if (!(Number.isFinite(a) && Number.isFinite(b) && a < b)) fail('Give a finite interval with a < b.');
  const fs = xyz.map((e) => R.fn(e, [t]));
  const n = 600;
  const X = []; const Y = []; const Z = [];
  for (let k = 0; k <= n; k++) {
    const tv = a + ((b - a) * k) / n;
    const v = fs.map((f) => { try { const r = f(tv); return Number.isFinite(r) ? r : NaN; } catch (_) { return NaN; } });
    X.push(v[0]); Y.push(v[1]); Z.push(v[2]);
  }
  if (!X.some((v, k) => Number.isFinite(v + Y[k] + Z[k]))) fail('The curve has no real points on this interval.');
  // Arc length by the trapezoid rule on the samples.
  let len = 0;
  for (let k = 1; k <= n; k++) { const dl = Math.hypot(X[k] - X[k - 1], Y[k] - Y[k - 1], Z[k] - Z[k - 1]); if (Number.isFinite(dl)) len += dl; }
  const out = result({
    title: 'Parametric curve in space',
    resultLatex: `\\left(${xyz.map((e) => R.latex(e)).join(',\\ ')}\\right),\\quad ${domainLatex(t, R.latex(rest[1]), R.latex(rest[2]))}`,
    resultJson: len,
    info: [['Approximate length', txt(len, 8)], ['Samples', String(n + 1)], ['Start', `(${[X[0], Y[0], Z[0]].map((v) => txt(v, 5)).join(', ')})`], ['End', `(${[X[n], Y[n], Z[n]].map((v) => txt(v, 5)).join(', ')})`]],
    detail: 'Drag to turn the curve, pinch to zoom.',
  });
  out.plots3d = [{ title: `Curve for ${t} from ${txt(a, 4)} to ${txt(b, 4)}`, labels: ['x', 'y', 'z'], curve: { X, Y, Z }, equalAspect: true }];
  return out;
}

function paramsurfCommand(args, R) {
  const usage = '\\operatorname{paramsurf}((x(u,v), y(u,v), z(u,v)), u, a, b, v, c, d)';
  const p = tripleArgs(args, 6);
  if (!p) fail(`Write it as ${usage}.`);
  const [xyz, rest] = p;
  const u = R.name(rest[0]); const v = R.name(rest[3]);
  if (u === v) fail('The two parameters need different names.');
  const a = R.number(rest[1]); const b = R.number(rest[2]); const c = R.number(rest[4]); const d = R.number(rest[5]);
  if (![a, b, c, d].every(Number.isFinite) || !(a < b) || !(c < d)) fail('Each parameter range needs finite ends with the smaller one first.');
  const fs = xyz.map((e) => R.fn(e, [u, v]));
  const nu = 41; const nv = 41;
  const X = []; const Y = []; const Z = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const pu = a + ((b - a) * i) / (nu - 1); const pv = c + ((d - c) * j) / (nv - 1);
    const val = fs.map((f) => { try { const r = f([pu, pv]); return Number.isFinite(r) ? r : NaN; } catch (_) { return NaN; } });
    X.push(val[0]); Y.push(val[1]); Z.push(val[2]);
  }
  const good = X.filter((x, k) => Number.isFinite(x + Y[k] + Z[k])).length;
  if (!good) fail('The surface has no real points for these parameter ranges.');
  const out = result({
    title: 'Parametric surface',
    resultLatex: `\\left(${xyz.map((e) => R.latex(e)).join(',\\ ')}\\right),\\quad ${domainLatex(u, R.latex(rest[1]), R.latex(rest[2]))},\\ ${domainLatex(v, R.latex(rest[4]), R.latex(rest[5]))}`,
    info: [['Grid', `${nu} × ${nv} points`], ['Points with no real value', String(nu * nv - good)]],
    detail: 'Drag to turn the surface, pinch to zoom.',
  });
  out.plots3d = [{ title: 'Parametric surface', labels: ['x', 'y', 'z'], surface: { nu, nv, X, Y, Z }, equalAspect: true }];
  return out;
}

function scatter3dCommand(args, R) {
  const usage = '\\operatorname{scatter3d}(\\{(x_1,y_1,z_1), (x_2,y_2,z_2), …\\}) or three lists';
  let rows;
  if (args.length === 3) {
    const cols = args.map((t, k) => R.list(t, ['x', 'y', 'z'][k] + ' list'));
    if (!(cols[0].length === cols[1].length && cols[1].length === cols[2].length)) fail('The three lists need the same length.');
    rows = cols[0].map((x, k) => [x, cols[1][k], cols[2][k]]);
  } else if (args.length === 1) {
    rows = R.data(args[0]);
    if (rows.length === 3 && rows.every((r) => Array.isArray(r) && r.length > 3) && rows[0].length === rows[1].length) rows = rows[0].map((x, k) => [x, rows[1][k], rows[2][k]]);
    if (!rows.every((r) => Array.isArray(r) && r.length === 3)) fail('Each point needs three numbers: x, y and z.');
  } else fail(`Write it as ${usage}.`);
  if (rows.length < 1) fail('There are no points.');
  const X = rows.map((r) => r[0]); const Y = rows.map((r) => r[1]); const Z = rows.map((r) => r[2]);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const out = result({
    title: '3D scatter plot',
    resultLatex: `${rows.length}\\ \\text{point${rows.length > 1 ? 's' : ''}}`,
    info: [['Points', String(rows.length)], ['Centre (mean)', `(${[X, Y, Z].map((a) => txt(mean(a), 5)).join(', ')})`],
      ['x range', `${txt(Math.min(...X), 5)} to ${txt(Math.max(...X), 5)}`], ['y range', `${txt(Math.min(...Y), 5)} to ${txt(Math.max(...Y), 5)}`], ['z range', `${txt(Math.min(...Z), 5)} to ${txt(Math.max(...Z), 5)}`]],
    detail: 'Drag to turn the points, pinch to zoom. Colour shows the height z.',
  });
  out.plots3d = [{ title: '3D scatter', labels: ['x', 'y', 'z'], points: { X, Y, Z } }];
  out.table = { title: 'Points', headers: ['x', 'y', 'z'], rows: rows.slice(0, 200).map((r) => r.map((v) => txt(v, 8))) };
  return out;
}

const TABLE = {
  bisection: (a, R) => rootCommand('bisection', a, R),
  newton: (a, R) => rootCommand('newton', a, R),
  secant: (a, R) => rootCommand('secant', a, R),
  nint: nintCommand,
  trapz: (a, R) => ruleCommand('trapz', a, R),
  trapezoid: (a, R) => ruleCommand('trapz', a, R),
  simpson: (a, R) => ruleCommand('simpson', a, R),
  nderiv: nderivCommand,
  nsum: nsumCommand,
  interp: interpCommand,
  spline: splineCommand,
  ode: (a, R) => odeCommand('ode', a, R),
  rk45: (a, R) => odeCommand('rk45', a, R),
  rk4: (a, R) => odeCommand('rk4', a, R),
  euler: (a, R) => odeCommand('euler', a, R),
  fmin: (a, R) => fminCommand('fmin', a, R),
  fmax: (a, R) => fminCommand('fmax', a, R),
  minimize: (a, R) => minimizeCommand('minimize', a, R),
  maximize: (a, R) => minimizeCommand('maximize', a, R),
  fit: fitCommand,
  lsq: lsqCommand,
  lpmax: (a, R) => lpCommand('lpmax', a, R),
  lpmin: (a, R) => lpCommand('lpmin', a, R),
  stats: (a, R) => statsCommand('stats', a, R),
  mean: (a, R) => statsCommand('mean', a, R),
  median: (a, R) => statsCommand('median', a, R),
  mode: (a, R) => statsCommand('mode', a, R),
  sd: (a, R) => statsCommand('sd', a, R),
  stdev: (a, R) => statsCommand('sd', a, R),
  sdpop: (a, R) => statsCommand('sdpop', a, R),
  variance: (a, R) => statsCommand('variance', a, R),
  var: (a, R) => statsCommand('variance', a, R),
  cov: (a, R) => statsCommand('cov', a, R),
  corr: (a, R) => statsCommand('corr', a, R),
  linreg: (a, R) => regressionCommand('linreg', a, R),
  polyreg: (a, R) => regressionCommand('polyreg', a, R),
  histogram: histogramCommand,
  normalpdf: (a, R) => distCommand('normalpdf', a, R),
  normalcdf: (a, R) => distCommand('normalcdf', a, R),
  invnorm: (a, R) => distCommand('invnorm', a, R),
  tpdf: (a, R) => distCommand('tpdf', a, R),
  tcdf: (a, R) => distCommand('tcdf', a, R),
  invt: (a, R) => distCommand('invt', a, R),
  binompdf: (a, R) => distCommand('binompdf', a, R),
  binomcdf: (a, R) => distCommand('binomcdf', a, R),
  poissonpdf: (a, R) => distCommand('poissonpdf', a, R),
  poissoncdf: (a, R) => distCommand('poissoncdf', a, R),
  exppdf: (a, R) => distCommand('exppdf', a, R),
  expcdf: (a, R) => distCommand('expcdf', a, R),
  zinterval: (a, R) => intervalCommand('zinterval', a, R),
  tinterval: (a, R) => intervalCommand('tinterval', a, R),
  ztest: (a, R) => testCommand('ztest', a, R),
  ttest: (a, R) => testCommand('ttest', a, R),
  ttest2: (a, R) => testCommand('ttest2', a, R),
  plot3d: plot3dCommand,
  surface: plot3dCommand,
  contour: contourCommand,
  curve3d: curve3dCommand,
  paramsurf: paramsurfCommand,
  scatter3d: scatter3dCommand,
};
export const NUMERIC_COMMANDS = Object.freeze(Object.keys(TABLE));
const NAMES = new Set(NUMERIC_COMMANDS);
/** Commands whose value is a single number, so they can sit inside an expression. */
const SCALAR = new Set(['mean', 'median', 'sd', 'stdev', 'sdpop', 'variance', 'var', 'cov', 'corr', 'normalpdf', 'normalcdf', 'invnorm', 'tpdf', 'tcdf', 'invt', 'binompdf', 'binomcdf', 'poissonpdf', 'poissoncdf', 'exppdf', 'expcdf', 'nint', 'nderiv', 'nsum', 'trapz', 'simpson', 'fmin', 'fmax']);

/**
 * Run a numeric command if the input is one (or contains scalar ones).
 * Returns a result, { rewritten: latex } when scalar commands inside a
 * larger expression were replaced by their values, or null.
 */
export function runNumeric(latex, calc, env, applyEnv) {
  if (!/\\operatorname\{/.test(latex)) return null;
  const call = wholeCall(latex, NAMES);
  const R = new Reader(calc, env, applyEnv);
  if (call) {
    try {
      const r = TABLE[call.name](call.args, R);
      if (R.used.size) r.used = [...R.used];
      if (r.resultJson !== undefined && typeof r.resultJson === 'number') {
        r.ansJson = Number.isFinite(r.resultJson) ? r.resultJson : undefined;
      } else if (r.resultJson !== undefined) r.ansJson = r.resultJson;
      return r;
    } catch (e) {
      if (e instanceof NumericInputError) return { ok: false, kind: 'error', op: 'numeric', message: e.message, notes: [] };
      throw e;
    }
  }
  // Scalar commands inside a larger expression: replace by their values.
  let s = latex; let changed = false; let guard = 0;
  for (;;) {
    const inner = innerCalls(s, SCALAR);
    if (!inner.length || guard++ > 20) break;
    const c = inner[0];
    let r;
    try { r = TABLE[c.name](c.args, R); } catch (e) {
      if (e instanceof NumericInputError) return { ok: false, kind: 'error', op: 'numeric', message: `In ${c.name}: ${e.message}`, notes: [] };
      throw e;
    }
    const v = r.resultJson;
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return { ok: false, kind: 'error', op: 'numeric', message: `${c.name} has no single numeric value here${r.detail ? `: ${r.detail}` : ''}.`, notes: [] };
    }
    s = `${s.slice(0, c.start)}\\left(${String(v).replace(/e([-+]?\d+)$/, '\\times10^{$1}')}\\right)${s.slice(c.end)}`;
    changed = true;
  }
  if (changed) return { rewritten: s, used: [...R.used] };
  return null;
}

/** Statistics for pasted columns of numbers (from the clipboard). */
export function runPasted(rows, calc) {
  const R = new Reader(calc, { vars: {}, funcs: {} }, () => ({ json: null, used: [] }));
  try {
    const width = Math.max(...rows.map((r) => r.length));
    if (width === 1) return { ...statsResult(rows.map((r) => r[0]), R, 'Statistics of the pasted data'), ansJson: undefined };
    if (!rows.every((r) => r.length === width)) return { ok: false, kind: 'error', message: 'Every line of the pasted data needs the same number of values.', notes: [] };
    if (width === 2) return twoVarStats(rows.map((r) => r[0]), rows.map((r) => r[1]), R);
    // More columns: describe each column.
    const cols = Array.from({ length: width }, (_, k) => rows.map((r) => r[k]));
    return result({
      title: `Pasted data: ${rows.length} rows, ${width} columns`,
      resultLatex: `\\text{${rows.length} rows} \\times \\text{${width} columns}`,
      table: { title: 'Columns', headers: ['column', 'mean', 's', 'min', 'max'], rows: cols.map((c, k) => [String(k + 1), txt(ST.mean(c), 10), txt(c.length > 1 ? ST.stdev(c) : NaN, 8), txt(Math.min(...c)), txt(Math.max(...c))]) },
      detail: 'Paste one column for statistics, or two columns (x and y) for regression.',
    });
  } catch (e) {
    if (e instanceof NumericInputError) return { ok: false, kind: 'error', message: e.message, notes: [] };
    throw e;
  }
}
