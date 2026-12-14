// Computer algebra (0.4): symbolic simplification, expansion, factoring,
// equation and system solving, derivatives, integrals, limits, Taylor
// series, matrices and vectors, on top of the Cortex Compute Engine.
//
// Every answer is labelled: 'exact' (fractions, radicals and constants, no
// rounding), 'numeric' (found by a numerical method, with an explanation),
// or the operation is reported as not supported. Where the engine's answer
// can be checked cheaply (an antiderivative by differentiating it, a
// solution by putting it back into the equation, a derivative against a
// difference quotient), it is checked before it is shown, and an answer that
// fails the check is not shown.
//
// Pure module with no DOM access: it runs in the compute worker and in the
// Node tests.

import { formatComplex } from '../compute/format.js';
import { cleanLatex, numberParts, symbolsIn, headsIn, hasFloat, substitute } from '../compute/ce-util.js';
import { compileFunction } from '../graph/compile.js';
import { findZeros, integrate as numIntegrate } from '../graph/analyze.js';
import * as Q from './rational.js';
import * as L from './linalg.js';

/** Command names typed as \operatorname{name}(…) or name(…), and what they do. */
export const COMMANDS = Object.freeze({
  simplify: 'simplify', expand: 'expand', factor: 'factor', apart: 'apart', together: 'together',
  solve: 'solve', nsolve: 'nsolve',
  diff: 'diff', derivative: 'diff', deriv: 'diff',
  integrate: 'integrate', integral: 'integrate',
  limit: 'limit', taylor: 'taylor', series: 'taylor', maclaurin: 'maclaurin',
  det: 'det', inv: 'inv', inverse: 'inv', transpose: 'transpose', rank: 'rank', rref: 'rref', trace: 'trace',
  eigenvalues: 'eigenvalues', eigenvals: 'eigenvalues', eig: 'eigenvalues', eigenvectors: 'eigenvectors', eigenvects: 'eigenvectors',
  dot: 'dot', cross: 'cross', norm: 'norm', approx: 'approx',
});

const OP_TITLE = {
  simplify: 'Simplified', expand: 'Expanded', factor: 'Factored', apart: 'Partial fractions', together: 'One fraction',
  solve: 'Solutions', nsolve: 'Numerical solution', diff: 'Derivative', integrate: 'Integral', limit: 'Limit',
  taylor: 'Taylor series', maclaurin: 'Maclaurin series', det: 'Determinant', inv: 'Inverse', transpose: 'Transpose',
  rank: 'Rank', rref: 'Reduced row echelon form', trace: 'Trace', eigenvalues: 'Eigenvalues', eigenvectors: 'Eigenvectors',
  dot: 'Dot product', cross: 'Cross product', norm: 'Length', approx: 'Decimal value', matrix: 'Matrix', sum: 'Sum',
  product: 'Product', value: 'Value', system: 'Solutions',
};

/** A calculation the algebra module cannot do, with a plain explanation. */
export class CasError extends Error {
  constructor(message, kind = 'unsupported') { super(message); this.kind = kind; }
}

const CONSTANTS = new Set(['Pi', 'ExponentialE', 'ImaginaryUnit', 'PositiveInfinity', 'NegativeInfinity', 'ComplexInfinity', 'Nothing', 'True', 'False', 'NaN', 'Indeterminate', 'Undefined', 'EmptySet', 'Half', 'GoldenRatio', 'CatalanConstant', 'EulerGamma', 'MachineEpsilon']);
const RELATIONS = new Set(['Equal', 'NotEqual', 'Less', 'LessEqual', 'Greater', 'GreaterEqual']);
const CALCULUS = new Set(['D', 'Derivative', 'Integrate', 'Limit', 'Sum', 'Product']);
const MATRIX_HEADS = new Set(['Matrix', 'MatrixRank', 'Determinant', 'Inverse', 'Transpose', 'Rank', 'Dot', 'Cross', 'Eigenvalues', 'Eigenvectors', 'Trace', 'ConjugateTranspose']);
const PREFERRED = ['x', 'y', 'z', 't', 'u', 'v', 'w'];

/** Free symbols (variables) of a MathJSON expression: bound variables of sums, integrals and limits are left out. */
export function freeSymbols(j, out = new Set()) {
  if (typeof j === 'string') {
    if (!CONSTANTS.has(j) && !/^'.*'$/.test(j)) out.add(j);
    return out;
  }
  if (!Array.isArray(j)) return out;
  const h = j[0];
  if (h === 'Function') {
    const inner = freeSymbols(j[1]);
    for (const p of j.slice(2)) inner.delete(p);
    inner.forEach((s) => out.add(s));
    return out;
  }
  if (h === 'Sum' || h === 'Product' || h === 'Integrate') {
    const inner = freeSymbols(j[1]);
    for (const lim of j.slice(2)) {
      if (Array.isArray(lim) && lim[0] === 'Limits') {
        inner.delete(lim[1]);
        lim.slice(2).forEach((x) => freeSymbols(x, out));
      } else if (typeof lim === 'string') inner.delete(lim);
    }
    // An indefinite integral is a function of its variable.
    if (h === 'Integrate' && j.slice(2).some((lim) => Array.isArray(lim) && lim[0] === 'Limits' && lim[2] === 'Nothing')) {
      for (const lim of j.slice(2)) if (Array.isArray(lim)) inner.add(lim[1]);
    }
    inner.forEach((s) => out.add(s));
    return out;
  }
  if (h === 'Limit') {
    freeSymbols(j[1], out);
    j.slice(2).forEach((x) => freeSymbols(x, out));
    return out;
  }
  if (typeof h !== 'string') freeSymbols(h, out);
  for (let k = 1; k < j.length; k++) freeSymbols(j[k], out);
  return out;
}

function sortVars(names) {
  return [...names].sort((a, b) => {
    const ia = PREFERRED.indexOf(a); const ib = PREFERRED.indexOf(b);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return a.localeCompare(b);
  });
}

/** Rows of a matrix value (["Matrix", ["List", rows…]] or ["List", ["List", …], …]), or null. */
export function matrixRows(j) {
  let m = j;
  if (Array.isArray(m) && m[0] === 'Matrix') m = m[1];
  if (Array.isArray(m) && m[0] === 'Tuple') m = ['List', ...m.slice(1)];
  if (!Array.isArray(m) || m[0] !== 'List' || m.length < 2) return null;
  const rows = m.slice(1);
  if (rows.every((r) => Array.isArray(r) && r[0] === 'List' && r.length > 1)) {
    const n = rows[0].length;
    if (rows.every((r) => r.length === n) && rows.every((r) => r.slice(1).every((x) => !(Array.isArray(x) && x[0] === 'List')))) return rows.map((r) => r.slice(1));
    return null;
  }
  // A flat list is a column vector.
  if (rows.every((x) => !(Array.isArray(x) && x[0] === 'List'))) return rows.map((x) => [x]);
  return null;
}

/** Entries of a vector: a flat list, an n×1 or a 1×n matrix. */
function vectorEntries(j) {
  const rows = matrixRows(j);
  if (!rows) return null;
  if (rows.every((r) => r.length === 1)) return rows.map((r) => r[0]);
  if (rows.length === 1) return rows[0];
  return null;
}

const isMatrixJson = (j) => Array.isArray(j) && (j[0] === 'Matrix' || j[0] === 'Tuple' || (j[0] === 'List' && matrixRows(j) !== null && j.length > 1 && Array.isArray(j[1]) && j[1][0] === 'List'));
const toMatrix = (v) => (Array.isArray(v) && v[0] === 'List' && Array.isArray(v[1]) && v[1][0] === 'List' ? ['Matrix', v] : v);
const isColumn = (j) => { const r = isMatrixJson(j) ? matrixRows(j) : null; return !!r && r.length > 1 && r.every((x) => x.length === 1); };
const matrixJson = (rows) => ['Matrix', ['List', ...rows.map((r) => ['List', ...r])]];
const qMatrix = (rows) => {
  const out = rows.map((r) => r.map(Q.fromJson));
  return out.every((r) => r.every((x) => x !== null)) ? out : null;
};

export class Cas {
  /** @param {import('../compute/calculator.js').Calculator} calc */
  constructor(calc) {
    this.calc = calc;
    this.ce = calc.ce;
  }

  get digits() { return this.calc.digits; }
  get angle() { return this.calc.angle; }

  box(j) { return this.ce.box(j); }

  latexOf(j) {
    const rows = isMatrixJson(j) ? matrixRows(j) : null;
    if (rows) return `\\begin{pmatrix}${rows.map((r) => r.map((x) => this.latexOf(x)).join('&')).join('\\\\')}\\end{pmatrix}`;
    if (Array.isArray(j) && j[0] === 'List') return `\\left(${j.slice(1).map((x) => this.latexOf(x)).join(',\\ ')}\\right)`;
    const sig = Math.min(this.digits, 15);
    if (typeof j === 'number' && !Number.isInteger(j)) return formatComplex(String(j), '0', sig).latex;
    if (Array.isArray(j) && j[0] === 'Complex' && typeof j[1] === 'number' && typeof j[2] === 'number') return formatComplex(String(j[1]), String(j[2]), sig).latex;
    if (hasFloat(j) && freeSymbols(j).size === 0) { const a = this.approx(j); if (a) return a.latex; }
    const r = hasFloat(j) ? null : Q.fromJson(j);
    if (r) return Q.toLatex(r);
    return cleanLatex(this.box(j).latex).replace(/\\exponentialE/g, 'e').replace(/([A-Za-z)])\\times(?=\\left\(|\()/g, '$1');
  }

  /** Simplify a scalar expression; matrices entry by entry. */
  simplifyJson(j) {
    const rows = isMatrixJson(j) ? matrixRows(j) : null;
    if (rows) return matrixJson(rows.map((r) => r.map((x) => this.simplifyJson(x))));
    try {
      const s = this.box(j).simplify();
      return s.isValid ? s.json : j;
    } catch (_) { return j; }
  }

  evaluateJson(j) {
    const e = this.box(j).evaluate();
    return e.json;
  }

  /** Decimal value of a constant expression as { text, latex, re, im }, or null. */
  approx(j) {
    try {
      const v = this.box(j).N();
      if (!v.isNumberLiteral) return null;
      const p = numberParts(v);
      if (!p || ![p.re, p.im].every((x) => Number.isFinite(Number(x)))) return null;
      const sig = p.machine ? Math.min(this.digits, 15) : this.digits;
      const f = formatComplex(p.re, p.im, sig);
      return { ...f, re: Number(p.re), im: Number(p.im) };
    } catch (_) { return null; }
  }

  /** Value at a point (variables → numbers) as [re, im], or null. */
  valueAt(j, point) {
    try {
      const map = Object.fromEntries(Object.entries(point).map(([k, v]) => [k, this.box(v)]));
      const v = this.box(substitute(j, Object.fromEntries(Object.entries(point).map(([k, val]) => [k, val])))).N();
      void map;
      if (!v.isNumberLiteral) return null;
      const p = numberParts(v);
      return p ? [Number(p.re), Number(p.im)] : null;
    } catch (_) { return null; }
  }

  // ---------- results ----------

  out(op, j, { status, notes = [], latex, detail, approx = true, plot = true, extra = {} } = {}) {
    const json = j;
    const resultLatex = latex ?? this.latexOf(json);
    const st = status ?? (hasFloat(json) ? 'numeric' : 'exact');
    const res = {
      ok: true, kind: 'symbolic', op, title: OP_TITLE[op] || 'Result', status: st,
      resultLatex, resultJson: json, notes, detail, ...extra,
    };
    if (approx && !isMatrixJson(json) && json !== null && freeSymbols(json).size === 0 && st === 'exact') {
      const a = this.approx(json);
      // Only worth showing when it says something the exact form does not.
      if (a && Q.fromJson(json)?.d !== 1n && a.latex.replace(/\\,/g, '') !== resultLatex.replace(/\s/g, '')) {
        res.approxText = a.text; res.approxLatex = a.latex;
      }
    }
    if (st === 'numeric' && !res.approxText && json !== null && !isMatrixJson(json) && freeSymbols(json).size === 0) {
      const a = this.approx(json);
      if (a) { res.approxText = a.text; res.approxLatex = a.latex; res.resultLatex = a.latex; }
    }
    const free = json === null ? new Set() : freeSymbols(json);
    if (plot && !isMatrixJson(json) && !(Array.isArray(json) && json[0] === 'List') && free.size === 1 && free.has('x') && !headsIn(json).has('Order')) {
      res.plotLatex = plainDigits(this.latexOf(json));
    }
    if (plot && !isMatrixJson(json) && !(Array.isArray(json) && json[0] === 'List') && free.size === 2 && free.has('x') && free.has('y') && !headsIn(json).has('Order')) {
      res.plot3dLatex = plainDigits(this.latexOf(json));
    }
    return res;
  }

  // ---------- entry ----------

  /**
   * Run an expression that needs algebra. `json` is the MathJSON with the
   * user's variables and functions already substituted. Returns a result
   * object, or null when the expression is plain arithmetic (the
   * calculator's number path handles that).
   */
  run(json) {
    try {
      return this.#run(json);
    } catch (e) {
      if (e instanceof CasError) return { ok: false, kind: e.kind === 'error' ? 'error' : 'unsupported', status: 'unsupported', message: e.message, notes: [] };
      throw e;
    }
  }

  #run(json) {
    const head = Array.isArray(json) ? json[0] : null;
    if (typeof head === 'string' && COMMANDS[head]) return this.command(COMMANDS[head], json.slice(1));
    const heads = headsIn(json);
    const lower = [...heads].find((h) => typeof h === 'string' && COMMANDS[h]);
    const hasMatrix = heads.has('Matrix') || heads.has('Tuple') || [...heads].some((h) => MATRIX_HEADS.has(h)) || (Array.isArray(json) && json[0] === 'List');
    const rewritten = this.rewrite(json);
    const free = freeSymbols(rewritten);
    const hrw = headsIn(rewritten);

    if (Array.isArray(rewritten) && RELATIONS.has(rewritten[0]) && free.size) return this.relation(rewritten, free);
    if (Array.isArray(rewritten) && rewritten[0] === 'List' && !isMatrixJson(rewritten) && rewritten.slice(1).every((e) => Array.isArray(e) && e[0] === 'Equal')) {
      return this.solve([rewritten]);
    }
    if (hasMatrix || isMatrixJson(rewritten)) return this.matrixValue(rewritten, head);
    if (hrw.has('Limit')) return this.limitOf(rewritten);
    if (hrw.has('D') || hrw.has('Derivative')) return this.derivativeOf(rewritten);
    if (hrw.has('Integrate') && free.size) return this.integralOf(rewritten);
    if ((hrw.has('Sum') || hrw.has('Product')) && free.size) return this.sumOf(rewritten);
    if (free.size) {
      // A comparison inside a product, as in P(Z<1.96), has no value (0.5.0
      // showed it back as a "result").
      if ([...hrw].some((h) => RELATIONS.has(h))) {
        throw new CasError('A comparison such as < or = sits inside a longer expression here, which has no value. Write an equation or inequality on its own. For a probability of the standard normal, use \\operatorname{normalcdf}(-\\infty, 1.96), or write it in words, as in “P(Z < 1.96)” in the Words tab.', 'error');
      }
      const r = this.simplified(rewritten, 'simplify');
      // Nothing changed: there is nothing to calculate, and the letters were
      // only multiplied. Say so instead of showing the input as a result.
      if (r.ok && JSON.stringify(r.resultJson) === JSON.stringify(rewritten)) {
        const names = [...free].map((v) => String(v)).slice(0, 6);
        throw new CasError(`There is nothing to calculate: the expression only has the unknown${names.length > 1 ? 's' : ''} ${names.join(', ')}${Array.isArray(rewritten) && rewritten[0] === 'Multiply' && names.length > 1 ? ', and letters side by side are multiplied' : ''}. Give ${names.length > 1 ? 'them values' : 'it a value'} first (for example ${names[0]}:=2), or ask for something to do with it, such as expand, factor, solve, diff or integrate.`, 'error');
      }
      return r;
    }
    if (lower || rewritten !== json) return { rewritten }; // a number now: the calculator formats it
    return null;
  }

  /** Replace nested commands and matrix operations by their values, innermost first. */
  rewrite(j) {
    if (!Array.isArray(j)) return j;
    const h = j[0];
    const args = j.slice(1).map((x) => this.rewrite(x));
    if (typeof h === 'string' && COMMANDS[h]) {
      const name = COMMANDS[h];
      if (['solve', 'nsolve', 'eigenvectors', 'rref'].includes(name)) {
        throw new CasError(`${name} gives a list of answers, so it has to be used on its own, not inside a larger expression.`);
      }
      const r = this.command(name, args);
      if (!r.ok) throw new CasError(r.message, r.kind);
      return r.resultJson;
    }
    switch (h) {
      case 'Determinant': return this.command('det', args).resultJson;
      case 'Inverse': return this.command('inv', args).resultJson;
      case 'Transpose': return this.command('transpose', args).resultJson;
      case 'Rank': case 'MatrixRank': return this.command('rank', args).resultJson;
      case 'Trace': return this.command('trace', args).resultJson;
      case 'Dot': return this.command('dot', args).resultJson;
      case 'Cross': return this.command('cross', args).resultJson;
      case 'Eigenvalues': throw new CasError('eigenvalues gives a list of answers, so it has to be used on its own.');
      case 'Abs':
        if (args.length === 1 && isMatrixJson(args[0])) {
          const rows = matrixRows(args[0]);
          if (rows.length > 1 && rows.every((r) => r.length === rows.length)) return this.command('det', args).resultJson;
          return this.command('norm', args).resultJson;
        }
        break;
      case 'Divide': {
        // A^{-1} reaches here as 1/A: a matrix in a denominator means its inverse.
        const den = this.concrete(args[1]);
        if (isMatrixJson(den)) {
          const inv = this.command('inv', [den]).resultJson;
          const num = this.concrete(args[0]);
          const v = this.box(['Multiply', num, inv]).evaluate().json;
          this.checkErrors(v);
          return toMatrix(v);
        }
        break;
      }
      case 'Power':
        if (isMatrixJson(args[0]) && Q.fromJson(args[1]) && Q.fromJson(args[1]).d === 1n && Q.fromJson(args[1]).n < 0n) {
          const inv = this.command('inv', [args[0]]).resultJson;
          const k = -Q.fromJson(args[1]).n;
          return k === 1n ? inv : this.evaluateJson(['Power', inv, Number(k)]);
        }
        break;
      case 'Multiply':
        // u·v of two column vectors of the same length means the dot product.
        if (args.length === 2 && isColumn(args[0]) && isColumn(args[1]) && matrixRows(args[0]).length === matrixRows(args[1]).length) {
          return this.command('dot', args).resultJson;
        }
        break;
      case 'Tuple':
        if (args.every((x) => !(Array.isArray(x) && RELATIONS.has(x[0])))) return matrixJson(args.map((x) => [x]));
        break;
      default:
    }
    return [h, ...args];
  }

  /** A sub-expression that contains matrices, evaluated to a concrete matrix or number. */
  concrete(x) {
    if (isMatrixJson(x) || !headsIn(x).has('Matrix')) return x;
    const v = this.box(x).evaluate().json;
    this.checkErrors(v);
    return toMatrix(v);
  }

  // ---------- commands ----------

  command(name, args) {
    const need = (n, what) => { if (args.length < n) throw new CasError(`${name} needs ${what}.`, 'error'); };
    switch (name) {
      case 'simplify': need(1, 'an expression, as in simplify((x^2-1)/(x-1))'); return this.simplified(this.rewrite(args[0]), 'simplify');
      case 'expand': need(1, 'an expression'); return this.algebraOp('Expand', this.rewrite(args[0]), 'expand');
      case 'factor': need(1, 'an expression'); return this.factor(this.rewrite(args[0]));
      case 'apart': need(1, 'a fraction'); return this.algebraOp('PartialFraction', this.rewrite(args[0]), 'apart');
      case 'together': need(1, 'an expression'); return this.algebraOp('Together', this.rewrite(args[0]), 'together');
      case 'solve': need(1, 'an equation, as in solve(x^2=4, x)'); return this.solve(args.map((a, k) => (k === 0 ? this.rewrite(a) : a)));
      case 'nsolve': need(1, 'an equation, as in nsolve(cos(x)=x, x, 1)'); return this.nsolve(args);
      case 'diff': need(1, 'a function, as in diff(x^2 sin x, x)'); return this.diff(args);
      case 'integrate': need(1, 'a function, as in integrate(x^2, x) or integrate(x^2, x, 0, 1)'); return this.integrate(args);
      case 'limit': need(3, 'a function, a variable and a point, as in limit(sin(x)/x, x, 0)'); return this.limitCmd(args);
      case 'taylor': need(1, 'a function, as in taylor(sin x, x, 0, 7)'); return this.taylor(args);
      case 'maclaurin': need(1, 'a function, as in maclaurin(e^x, x, 5)'); return this.taylor([args[0], args[1] ?? 'x', 0, args[2] ?? 5], 'maclaurin');
      case 'approx': need(1, 'an expression'); return this.approxCmd(this.rewrite(args[0]));
      default: return this.matrixCommand(name, args.map((a) => this.matrixArg(a)));
    }
  }

  /** Evaluate an argument to a concrete value (a matrix, vector or scalar). */
  matrixArg(a) {
    const r = this.rewrite(a);
    if (isMatrixJson(r)) return r;
    const e = this.box(r).evaluate();
    this.checkErrors(e.json);
    return e.json;
  }

  checkErrors(j) {
    if (Array.isArray(j) && j[0] === 'Error') {
      const code = String(j[1] ?? '').replace(/'/g, '');
      const what = String(j[2] ?? '').replace(/'/g, '');
      if (code === 'incompatible-dimensions') throw new CasError(`The sizes do not fit together (${what.replace(/x/g, '×')}). For A·B the columns of A must match the rows of B; for A+B both must be the same size.`, 'error');
      throw new CasError(`This cannot be calculated: ${code.replace(/-/g, ' ') || 'an error in the expression'}.`, 'error');
    }
    if (Array.isArray(j)) j.slice(1).forEach((x) => this.checkErrors(x));
  }

  simplified(j, op) {
    let s;
    try { s = this.box(j).simplify(); } catch (_) { s = this.box(j); }
    this.checkErrors(s.json);
    const notes = [];
    return this.out(op, s.json, { notes });
  }

  algebraOp(head, j, op) {
    const e = this.box([head, j]).evaluate();
    this.checkErrors(e.json);
    if (Array.isArray(e.json) && e.json[0] === head) throw new CasError(`${OP_TITLE[op]} is not available for this expression.`);
    return this.out(op, e.json);
  }

  /** Factor, with rational roots written as integer factors: 6(x-2/3)(x+5/2) → (3x-2)(2x+5). */
  factor(j) {
    const free = freeSymbols(j);
    if (free.size === 0) {
      const r = Q.fromJson(this.evaluateJson(j));
      if (r && r.d === 1n) return this.out('factor', Q.toJson(r), { latex: factorInteger(r.n), approx: false, plot: false, status: 'exact' });
    }
    const e = this.box(['Factor', j]).evaluate();
    this.checkErrors(e.json);
    let f = e.json;
    f = this.tidyFactors(f);
    return this.out('factor', f);
  }

  tidyFactors(f) {
    if (!(Array.isArray(f) && f[0] === 'Multiply')) return f;
    let coef = Q.ONE;
    const rest = [];
    for (const t of f.slice(1)) {
      const r = Q.fromJson(t);
      if (r) { coef = Q.mul(coef, r); continue; }
      // (x + p/q) → (q x + p) / q
      if (Array.isArray(t) && t[0] === 'Add' && t.length === 3) {
        const c = Q.fromJson(t[2]);
        if (c && c.d !== 1n && typeof t[1] === 'string') {
          rest.push(['Add', ['Multiply', Number(c.d), t[1]], Number(c.n)]);
          coef = Q.div(coef, Q.q(c.d));
          continue;
        }
      }
      rest.push(t);
    }
    if (!rest.length) return f;
    const prod = rest.length === 1 ? rest[0] : ['Multiply', ...rest];
    if (Q.eq(coef, Q.ONE)) return prod;
    if ((coef.n === 1n || coef.n === -1n) && coef.d > 1n) {
      const fr = ['Divide', prod, Number(coef.d)];
      return coef.n < 0n ? ['Negate', fr] : fr;
    }
    return ['Multiply', Q.toJson(coef), ...rest];
  }

  approxCmd(j) {
    const a = this.approx(j);
    if (!a) throw new CasError('This does not have a decimal value: it still contains letters, or it is undefined.');
    return { ok: true, kind: 'symbolic', op: 'approx', title: OP_TITLE.approx, status: 'numeric', resultLatex: a.latex, approxText: a.text, approxLatex: a.latex, resultJson: this.box(j).N().json, notes: [] };
  }

  // ---------- equations ----------

  relation(j, free) {
    if (j[0] !== 'Equal') throw new CasError('Solving inequalities is not supported yet. Equations with = can be solved.');
    const vars = sortVars(free);
    return this.solve([j, ...(vars.includes('x') ? ['x'] : [vars[0]])], { auto: vars.length > 1 });
  }

  /** Parse solve's arguments: equations (an equation, a list or cases) and unknowns. */
  equationsAndVars(args) {
    let eqs = args[0];
    eqs = Array.isArray(eqs) && ['List', 'Sequence', 'And', 'Set', 'Tuple'].includes(eqs[0]) ? eqs.slice(1) : [eqs];
    eqs = eqs.map((e) => (Array.isArray(e) && e[0] === 'Equal' ? e : ['Equal', e, 0]));
    for (const e of eqs) {
      if (Array.isArray(e) && RELATIONS.has(e[0]) && e[0] !== 'Equal') throw new CasError('Solving inequalities is not supported yet.');
    }
    let vars = [];
    for (const a of args.slice(1)) {
      if (typeof a === 'string') vars.push(a);
      else if (Array.isArray(a) && ['List', 'Sequence', 'Set', 'Tuple'].includes(a[0])) vars.push(...a.slice(1).filter((s) => typeof s === 'string'));
    }
    const free = new Set();
    eqs.forEach((e) => freeSymbols(e, free));
    if (!vars.length) vars = sortVars(free).slice(0, Math.max(1, eqs.length));
    if (!vars.length) throw new CasError('There is no unknown to solve for.');
    const missing = vars.filter((v) => !free.has(v));
    if (missing.length) throw new CasError(`The equation does not contain ${missing.join(', ')}.`, 'error');
    return { eqs, vars };
  }

  solve(args, { auto = false } = {}) {
    const { eqs, vars } = this.equationsAndVars(args);
    const notes = [];
    if (auto) notes.push(`Solved for ${vars.join(', ')}. To solve for another letter, use solve(equation, letter).`);
    const fs = eqs.map((e) => ['Subtract', e[1], e[2]]);

    // Linear systems: exact elimination gives one, infinitely many or no solutions.
    const lin = this.linearSystem(fs, vars);
    if (lin) return this.linearResult(lin, vars, notes, eqs.length);

    if (eqs.length === 1 && vars.length === 1) return this.solveOne(fs[0], eqs[0], vars[0], notes);

    let sol;
    try {
      const sys = eqs.length === 1 ? this.box(eqs[0]) : this.box(['List', ...eqs]);
      sol = sys.solve(vars);
    } catch (_) { sol = null; }
    const sets = Array.isArray(sol) ? sol : sol && typeof sol === 'object' ? [sol] : [];
    const good = sets.filter((s) => s && vars.every((v) => v in s)).map((s) => Object.fromEntries(vars.map((v) => [v, s[v]?.json ?? s[v]])))
      .filter((s) => this.checkSolution(fs, s));
    if (!good.length) {
      throw new CasError('This system of equations could not be solved exactly. For one equation, try nsolve(equation, x, starting value).');
    }
    const status = good.some((s) => Object.values(s).some(hasFloat)) ? 'numeric' : 'exact';
    const latex = good.map((s) => vars.map((v) => `${v}=${this.latexOf(s[v])}`).join(',\\ ')).join('\\quad\\text{or}\\quad ');
    return this.out('system', ['List', ...good.map((s) => ['List', ...vars.map((v) => ['Equal', v, s[v]])])], { latex, status, notes, approx: false, plot: false, extra: { solutions: good, vars } });
  }

  /** Does the solution set make every f zero (numerically)? */
  checkSolution(fs, sol) {
    return fs.every((f) => {
      const v = this.valueAt(f, sol);
      if (!v) return true; // cannot check (a parameter remains): keep it
      const scale = Math.max(1, ...Object.values(sol).map((s) => { const a = this.valueAt(s, {}); return a ? Math.hypot(a[0], a[1]) : 1; }));
      return Math.hypot(v[0], v[1]) <= 1e-8 * scale;
    });
  }

  /** Coefficients when every f is linear in vars with rational coefficients; else null. */
  linearSystem(fs, vars) {
    const A = []; const b = [];
    for (const f of fs) {
      const row = [];
      for (const v of vars) {
        let d;
        try { d = this.box(['D', f, v]).evaluate().json; } catch (_) { return null; }
        const c = Q.fromJson(d) ?? Q.fromJson(this.box(d).simplify().json);
        if (!c) return null;
        row.push(c);
      }
      const at0 = this.box(substitute(f, Object.fromEntries(vars.map((v) => [v, 0])))).evaluate().json;
      const c0 = Q.fromJson(at0);
      if (!c0) return null;
      // Check linearity at one more point (D of a nonlinear term is not constant, but be safe).
      A.push(row); b.push(Q.neg(c0));
    }
    // Reject if some f still depends on other free symbols.
    const others = new Set();
    fs.forEach((f) => freeSymbols(f, others));
    vars.forEach((v) => others.delete(v));
    if (others.size) return null;
    return L.solveLinear(A, b);
  }

  linearResult(lin, vars, notes, neqs) {
    if (lin.type === 'none') {
      return this.out('solve', ['EmptySet'], { latex: '\\text{no solution}', status: 'exact', approx: false, plot: false, extra: { solutions: [], vars }, detail: neqs > 1 ? 'The equations contradict each other, so no values satisfy all of them.' : 'No value satisfies this equation.', notes });
    }
    if (lin.type === 'unique') {
      const latex = vars.map((v, i) => `${v}=${Q.toLatex(lin.x[i])}`).join(',\\ ');
      const json = vars.length === 1 ? Q.toJson(lin.x[0]) : ['List', ...vars.map((v, i) => ['Equal', v, Q.toJson(lin.x[i])])];
      const res = this.out('solve', json, { latex, status: 'exact', approx: false, plot: false, notes, extra: { solutions: [Object.fromEntries(vars.map((v, i) => [v, Q.toJson(lin.x[i])]))], vars } });
      if (vars.length === 1 && lin.x[0].d !== 1n) { res.approxText = String(Q.toNumber(lin.x[0])); const a = this.approx(Q.toJson(lin.x[0])); if (a) { res.approxText = a.text; res.approxLatex = `${vars[0]}\\approx ${a.latex}`; } }
      return res;
    }
    // Infinitely many: pivot unknowns in terms of the free ones.
    const freeVars = lin.free.map((i) => vars[i]);
    const parts = vars.map((v, i) => {
      if (lin.free.includes(i)) return null;
      let expr = Q.toJson(lin.particular[i]);
      const terms = [expr];
      lin.free.forEach((fi, k) => { const c = lin.basis[k][i]; if (!Q.isZero(c)) terms.push(['Multiply', Q.toJson(c), vars[fi]]); });
      expr = this.box(['Add', ...terms]).simplify().json;
      return `${v}=${this.latexOf(expr)}`;
    }).filter(Boolean);
    const latex = `${parts.join(',\\ ')}${parts.length ? ',\\ ' : ''}${freeVars.join(', ')}\\ \\text{any number}`;
    return this.out('solve', null, { latex, status: 'exact', approx: false, plot: false, notes, detail: `There are infinitely many solutions: ${freeVars.join(', ')} can be any number.` });
  }

  solveOne(f, eq, v, notes) {
    let sols = null;
    try { sols = this.box(eq).solve(v); } catch (_) { sols = null; }
    const list = Array.isArray(sols) ? sols.map((s) => s.json) : [];
    const checked = [];
    const dropped = [];
    for (const s of list) {
      if (this.checkSolution([f], { [v]: s })) checked.push(s); else dropped.push(s);
    }
    if (dropped.length) notes.push(`${dropped.length === 1 ? 'One candidate was' : `${dropped.length} candidates were`} left out because ${dropped.length === 1 ? 'it does' : 'they do'} not satisfy the equation when put back in.`);
    const periodic = [...headsIn(f)].some((h) => /^(Sin|Cos|Tan|Cot|Sec|Csc)$/.test(h));
    if (checked.length) {
      const floats = checked.some(hasFloat);
      const exactSols = (floats ? checked.map((s) => this.identify(s) ?? s) : checked)
        .map((s) => ({ s, a: this.approx(s) }))
        .sort((p, q) => (p.a && q.a ? p.a.re - q.a.re || p.a.im - q.a.im : 0))
        .map((p) => p.s);
      const stillFloat = exactSols.some(hasFloat);
      if (periodic) notes.push(this.angle === 'deg' ? 'The equation repeats every 360°: these are the solutions in one period. Add multiples of 360° for the others.' : 'The equation repeats every 2π: these are the solutions in one period. Add multiples of 2π for the others.');
      const latex = exactSols.map((s) => `${v}${hasFloat(s) ? '\\approx ' : '='}${this.latexOf(s)}`).join(',\\quad ');
      const res = this.out('solve', exactSols.length === 1 ? exactSols[0] : ['List', ...exactSols], { latex, status: stillFloat ? 'numeric' : 'exact', approx: false, plot: false, notes, extra: { solutions: exactSols.map((s) => ({ [v]: s })), vars: [v] } });
      if (stillFloat) notes.push('Found numerically: there is no exact form for these solutions, or the engine could not find one.');
      const approxs = exactSols.map((s) => this.approx(s));
      if (!stillFloat && approxs.every(Boolean) && exactSols.some((s) => !Q.fromJson(s) || Q.fromJson(s).d !== 1n)) {
        res.approxLatex = approxs.map((a) => `${v}\\approx ${a.latex}`).join(',\\quad ');
        res.approxText = approxs.map((a) => a.text).join(', ');
      }
      return res;
    }
    // Numerical search for real solutions.
    const roots = this.realRoots(f, v);
    if (roots.length) {
      notes.push('No exact solution was found, so these real solutions were found numerically between −1000 and 1000. Complex solutions are not searched.');
      if (roots.length > 12) notes.push(`There are ${roots.length} solutions in that range; the first 12 are listed.`);
      const shown = roots.slice(0, 12);
      const latex = shown.map((r) => `${v}\\approx ${formatComplex(String(r), '0', Math.min(this.digits, 15)).latex}`).join(',\\quad ');
      return { ok: true, kind: 'symbolic', op: 'solve', title: OP_TITLE.solve, status: 'numeric', resultLatex: latex, resultJson: shown.length === 1 ? shown[0] : ['List', ...shown], approxText: shown.map((r) => formatComplex(String(r), '0', 15).text).join(', '), notes, solutions: shown.map((r) => ({ [v]: r })), vars: [v] };
    }
    if (Array.isArray(sols) && sols.length === 0) {
      return this.out('solve', ['EmptySet'], { latex: '\\text{no real solution found}', status: 'numeric', approx: false, plot: false, extra: { solutions: [], vars: [v] }, notes, detail: 'The engine found no solution, and a numerical search found no real solution between −1000 and 1000.' });
    }
    throw new CasError('No solution was found: the equation could not be solved exactly, and a numerical search found no real solution between −1000 and 1000.');
  }

  /** Real zeros of f(v) between −1000 and 1000, found numerically. */
  realRoots(f, v) {
    let fn;
    try { fn = compileFunction(this.box(f).json, { angle: this.angle, variable: v }); } catch (_) { return []; }
    const out = [];
    for (const [a, b, n] of [[-10, 10, 4000], [-100, -10, 2000], [10, 100, 2000], [-1000, -100, 2000], [100, 1000, 2000]]) {
      for (const p of findZeros(fn, a, b, n)) out.push(p.x);
    }
    return out.map((x) => { const r = newton(fn, x); return Number.isFinite(r) && Math.abs(r - x) < 1e-6 * Math.max(1, Math.abs(x)) ? r : x; })
      .sort((a, b) => a - b)
      .filter((x, i, arr) => i === 0 || Math.abs(x - arr[i - 1]) > 1e-9 * Math.max(1, Math.abs(x)));
  }

  /** Recognize a decimal as a simple exact number (a fraction, or a fraction of π). */
  identify(s) {
    const a = this.approx(s);
    if (!a || a.im !== 0) return null;
    const x = a.re;
    for (const [mult, mk] of [[1, (r) => Q.toJson(r)], [Math.PI, (r) => ['Multiply', Q.toJson(r), 'Pi']]]) {
      const y = x / mult;
      for (let d = 1; d <= 12; d++) {
        const n = Math.round(y * d);
        if (Math.abs(y * d - n) < 1e-12 * Math.max(1, Math.abs(n))) return this.box(mk(Q.q(BigInt(n), BigInt(d)))).simplify().json;
      }
    }
    return null;
  }

  nsolve(args) {
    const eq = this.rewrite(args[0]);
    const e = Array.isArray(eq) && eq[0] === 'Equal' ? eq : ['Equal', eq, 0];
    const free = sortVars(freeSymbols(e));
    const v = typeof args[1] === 'string' ? args[1] : free[0];
    if (!v) throw new CasError('There is no unknown to solve for.');
    if (free.length > 1) throw new CasError('nsolve solves one equation in one unknown.');
    const f = ['Subtract', e[1], e[2]];
    let fn;
    try { fn = compileFunction(this.box(f).json, { angle: this.angle, variable: v }); } catch (err) { throw new CasError(`This cannot be solved numerically: ${err.message}`); }
    const guess = args[2] !== undefined ? this.approx(args[2])?.re : undefined;
    let root;
    if (Number.isFinite(guess)) root = newton(fn, guess);
    if (!Number.isFinite(root)) {
      const roots = this.realRoots(f, v);
      if (!roots.length) throw new CasError('No real solution was found between −1000 and 1000.');
      root = Number.isFinite(guess) ? roots.reduce((p, c) => (Math.abs(c - guess) < Math.abs(p - guess) ? c : p)) : roots[0];
    }
    const t = formatComplex(String(root), '0', Math.min(this.digits, 15));
    return { ok: true, kind: 'symbolic', op: 'nsolve', title: OP_TITLE.nsolve, status: 'numeric', resultLatex: `${v}\\approx ${t.latex}`, resultJson: root, approxText: t.text, notes: ['Found numerically with Newton’s method or a search for sign changes.'], solutions: [{ [v]: root }], vars: [v] };
  }

  // ---------- calculus ----------

  variableOf(f, given) {
    if (typeof given === 'string') return given;
    const free = sortVars(freeSymbols(f));
    if (!free.length) return 'x';
    return free[0];
  }

  diff(args) {
    const f = this.rewrite(args[0]);
    const rest = args.slice(1);
    let vars = [];
    if (!rest.length) vars = [this.variableOf(f)];
    for (let k = 0; k < rest.length; k++) {
      const a = rest[k];
      const n = Q.fromJson(a);
      if (n && n.d === 1n && n.n > 0n && vars.length) { for (let i = 1n; i < n.n; i++) vars.push(vars[vars.length - 1]); continue; }
      if (typeof a === 'string') vars.push(a);
      else throw new CasError('diff takes the function, then the variable, then optionally the order: diff(x^3, x, 2).', 'error');
    }
    return this.derivativeOf(['D', f, ...vars]);
  }

  derivativeOf(j) {
    const e = this.box(j).evaluate();
    this.checkErrors(e.json);
    const hs = headsIn(e.json);
    if (hs.has('D') || hs.has('Derivative')) throw new CasError('This derivative could not be found symbolically.');
    let res = e.json;
    try { res = this.box(res).simplify().json; } catch (_) { /* keep */ }
    if (Array.isArray(j) && j[0] === 'D') this.checkDerivative(j, res);
    const vars = Array.isArray(j) && j[0] === 'D' ? j.slice(2).filter((s) => typeof s === 'string') : [];
    const partial = new Set(vars).size > 1 || freeSymbols(j[1] ?? null).size > 1;
    return this.out('diff', res, { extra: { partial } });
  }

  /** Compare a first derivative with a difference quotient at a few points. */
  checkDerivative(j, res) {
    const f = j[1];
    const vars = j.slice(2);
    if (vars.length !== 1 || typeof vars[0] !== 'string') return;
    const v = vars[0];
    const free = freeSymbols(f);
    if (free.size !== 1 || !free.has(v)) return;
    let fn; let dn;
    try { fn = compileFunction(this.box(f).json, { variable: v }); dn = compileFunction(this.box(res).json, { variable: v }); } catch (_) { return; }
    for (const x of [0.37, 1.21, 2.53]) {
      const h = 1e-5;
      const fd = (fn(x + h) - fn(x - h)) / (2 * h);
      const dv = dn(x);
      if (!Number.isFinite(fd) || !Number.isFinite(dv)) continue;
      if (Math.abs(fd - dv) > 1e-4 * Math.max(1, Math.abs(fd))) throw new CasError('The derivative could not be confirmed, so it is not shown.');
    }
  }

  integrate(args) {
    const f = this.rewrite(args[0]);
    const v = this.variableOf(f, args[1]);
    if (args.length >= 4) return this.integralOf(['Integrate', ['Function', f, v], ['Limits', v, this.rewrite(args[2]), this.rewrite(args[3])]]);
    if (args.length === 3) throw new CasError('A definite integral needs both limits: integrate(f, x, a, b).', 'error');
    return this.integralOf(['Integrate', ['Function', f, v], ['Limits', v, 'Nothing', 'Nothing']]);
  }

  integralOf(j) {
    const e = this.box(j).evaluate();
    this.checkErrors(e.json);
    const limits = Array.isArray(j) && j[0] === 'Integrate' ? j[2] : null;
    const definite = Array.isArray(limits) && limits[2] !== 'Nothing' && limits[2] !== undefined;
    if (headsIn(e.json).has('Integrate')) {
      if (definite && freeSymbols(j).size === 0) {
        const a = this.approx(j) ?? this.numericIntegral(j);
        if (a) {
          return { ok: true, kind: 'symbolic', op: 'integrate', title: OP_TITLE.integrate, status: 'numeric', resultLatex: a.latex, approxText: a.text, approxLatex: a.latex, resultJson: a.re, notes: ['No antiderivative was found, so the integral was computed numerically.'] };
        }
      }
      throw new CasError(definite ? 'This integral could not be found exactly or numerically.' : 'No antiderivative in closed form was found for this function. A definite integral (with limits) can be computed numerically.');
    }
    let res = e.json;
    try { res = this.box(res).simplify().json; } catch (_) { /* keep */ }
    const notes = [];
    if (!definite) {
      const v = Array.isArray(limits) ? limits[1] : 'x';
      this.checkAntiderivative(j[1]?.[0] === 'Function' ? j[1][1] : j[1], res, v);
      notes.push('Add a constant of integration C.');
    }
    return this.out('integrate', res, { notes, plot: !definite });
  }

  /** ∫ₐᵇ by adaptive Gauss–Kronrod when the engine gives no value: { text, latex, re } or null. */
  numericIntegral(j) {
    const [, fnPart, lim] = j;
    let body = Array.isArray(fnPart) && fnPart[0] === 'Function' ? fnPart[1] : fnPart;
    if (Array.isArray(body) && body[0] === 'Block') body = body[1];
    const v = lim[1];
    const a = this.approx(lim[2]); const b = this.approx(lim[3]);
    if (!a || !b || a.im || b.im || !Number.isFinite(a.re) || !Number.isFinite(b.re)) return null;
    let f;
    try { f = compileFunction(body, { angle: this.angle, variable: v }); } catch (_) { return null; }
    const r = numIntegrate(f, a.re, b.re);
    if (!r.ok) return null;
    const t = formatComplex(String(r.value), '0', Math.min(this.digits, 12));
    return { ...t, re: r.value, im: 0 };
  }

  /** Check an antiderivative by differentiating it numerically. */
  checkAntiderivative(f, F, v) {
    if (Array.isArray(f) && f[0] === 'Block') f = f[1];
    const free = freeSymbols(f);
    if (free.size !== 1 || !free.has(v)) return;
    let fn; let Fn;
    try { fn = compileFunction(this.box(f).json, { variable: v }); Fn = compileFunction(this.box(F).json, { variable: v }); } catch (_) { return; }
    let checked = 0;
    for (const x of [0.37, 1.21, 2.53, -0.61, 4.4]) {
      const h = 1e-5;
      const d = (Fn(x + h) - Fn(x - h)) / (2 * h);
      const y = fn(x);
      if (!Number.isFinite(d) || !Number.isFinite(y)) continue;
      checked++;
      if (Math.abs(d - y) > 1e-4 * Math.max(1, Math.abs(y))) throw new CasError('An antiderivative was found but could not be confirmed, so it is not shown.');
    }
    void checked;
  }

  limitCmd(args) {
    const f = this.rewrite(args[0]);
    const v = typeof args[1] === 'string' ? args[1] : this.variableOf(f);
    return this.limitOf(['Limit', ['Function', f, v], this.rewrite(args[2])]);
  }

  limitOf(j) {
    if (!(Array.isArray(j) && j[0] === 'Limit')) {
      const e = this.box(j).evaluate();
      if (headsIn(e.json).has('Limit')) throw new CasError('This limit could not be found.');
      return this.out('limit', this.simplifyJson(e.json));
    }
    const e = this.box(j).evaluate();
    this.checkErrors(e.json);
    const fnPart = j[1];
    const body = Array.isArray(fnPart) && fnPart[0] === 'Function' ? (Array.isArray(fnPart[1]) && fnPart[1][0] === 'Block' ? fnPart[1][1] : fnPart[1]) : fnPart;
    const v = Array.isArray(fnPart) && fnPart[0] === 'Function' ? fnPart[2] : this.variableOf(body);
    const point = j[2];
    const side = j[3] === 1 || j[3] === -1 ? j[3] : 0; // x→a⁺ is 1, x→a⁻ is −1
    const numeric = this.numericLimit(body, v, point, side);
    if (!headsIn(e.json).has('Limit') && !(e.json === 'NaN')) {
      const val = e.json;
      // Check a finite symbolic answer against the numerical estimate.
      if (numeric && numeric.ok && Number.isFinite(numeric.value)) {
        const a = this.approx(val);
        if (a && a.im === 0 && Math.abs(a.re - numeric.value) > 1e-3 * Math.max(1, Math.abs(numeric.value))) {
          throw new CasError('The limit could not be confirmed numerically, so it is not shown.');
        }
      }
      if (numeric && numeric.ok === false && numeric.reason === 'sides') {
        throw new CasError(`The limit does not exist: the function approaches ${fmtNum(numeric.left)} from the left and ${fmtNum(numeric.right)} from the right.`);
      }
      return this.out('limit', val, { plot: false });
    }
    if (numeric?.ok) {
      const val = numeric.value;
      if (!Number.isFinite(val)) return this.out('limit', val > 0 ? 'PositiveInfinity' : 'NegativeInfinity', { status: 'numeric', latex: val > 0 ? '\\infty' : '-\\infty', notes: ['Estimated numerically: the function grows without bound.'], approx: false, plot: false });
      const id = this.identify(val);
      const t = formatComplex(String(val), '0', 10);
      return { ok: true, kind: 'symbolic', op: 'limit', title: OP_TITLE.limit, status: 'numeric', resultLatex: `\\approx ${t.latex}`, approxText: t.text, resultJson: val, notes: [`No exact limit was found, so it was estimated numerically by approaching the point${id ? `; it looks like ${this.latexToText(id)}` : ''}.`] };
    }
    if (numeric?.reason === 'sides') throw new CasError(`The limit does not exist: the function approaches ${fmtNum(numeric.left)} from the left and ${fmtNum(numeric.right)} from the right.`);
    throw new CasError('This limit could not be found, and a numerical estimate does not settle on a value. It may not exist.');
  }

  latexToText(j) { return this.latexOf(j).replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2').replace(/\\pi/g, 'π').replace(/\\/g, ''); }

  /** Numerical estimate of a limit: values approaching the point from both sides. */
  numericLimit(body, v, point, side = 0) {
    let fn;
    try { fn = compileFunction(this.box(body).json, { angle: this.angle, variable: v }); } catch (_) { return null; }
    const seq = (gen) => {
      const ys = [];
      for (let k = 2; k <= 9; k++) ys.push(fn(gen(k)));
      return ys;
    };
    const settle = (ys) => {
      const tail = ys.slice(-4);
      if (!tail.every(Number.isFinite)) {
        if (tail.every((y) => y === Infinity)) return Infinity;
        if (tail.every((y) => y === -Infinity)) return -Infinity;
        return NaN;
      }
      const [a, b, c, d] = tail;
      if (Math.abs(d) > 1e6 && Math.abs(d) > 10 * Math.abs(b) && Math.sign(c) === Math.sign(d)) return d > 0 ? Infinity : -Infinity;
      if (Math.abs(d - c) <= 1e-5 * Math.max(1, Math.abs(d)) && Math.abs(c - b) <= 1e-3 * Math.max(1, Math.abs(c))) return d;
      void a;
      return NaN;
    };
    if (point === 'PositiveInfinity' || point === 'NegativeInfinity') {
      const s = point === 'PositiveInfinity' ? 1 : -1;
      const y = settle(seq((k) => s * 10 ** k));
      return Number.isNaN(y) ? { ok: false, reason: 'none' } : { ok: true, value: y };
    }
    const a = this.approx(point);
    if (!a || a.im !== 0) return null;
    const p = a.re;
    const left = settle(seq((k) => p - 10 ** -k * Math.max(1, Math.abs(p))));
    const right = settle(seq((k) => p + 10 ** -k * Math.max(1, Math.abs(p))));
    if (side) {
      const y = side > 0 ? right : left;
      return Number.isNaN(y) ? { ok: false, reason: 'none' } : { ok: true, value: y };
    }
    if (Number.isNaN(left) || Number.isNaN(right)) {
      if (!Number.isNaN(left) || !Number.isNaN(right)) return { ok: false, reason: 'none' };
      return { ok: false, reason: 'none' };
    }
    if (left === right || Math.abs(left - right) <= 1e-4 * Math.max(1, Math.abs(left))) return { ok: true, value: (left + right) / 2 === left ? left : right };
    return { ok: false, reason: 'sides', left, right };
  }

  taylor(args, op = 'taylor') {
    const f = this.rewrite(args[0]);
    const v = typeof args[1] === 'string' ? args[1] : this.variableOf(f);
    const a = args[2] !== undefined ? this.rewrite(args[2]) : 0;
    const nq = args[3] !== undefined ? Q.fromJson(this.evaluateJson(args[3])) : Q.q(5);
    if (!nq || nq.d !== 1n || nq.n < 0n || nq.n > 20n) throw new CasError('The order of the series must be a whole number from 0 to 20.', 'error');
    const n = Number(nq.n);
    if (freeSymbols(a).size) throw new CasError('The expansion point must be a number.', 'error');
    const terms = [];
    let d = f;
    let fact = 1n;
    for (let k = 0; k <= n; k++) {
      if (k > 0) {
        d = this.box(['D', d, v]).evaluate().json;
        if (headsIn(d).has('D')) throw new CasError('The derivatives of this function could not be found.');
        fact *= BigInt(k);
      }
      let c = this.box(substitute(d, { [v]: a })).evaluate().json;
      if (!this.box(c).isValid || /Infinity|NaN/.test(JSON.stringify(c))) {
        throw new CasError(`The function or one of its derivatives is not defined at ${this.latexToText(a)}, so it has no Taylor series there.`);
      }
      c = this.box(['Divide', c, fact <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(fact) : { num: String(fact) }]).simplify().json;
      if (Q.fromJson(c) && Q.isZero(Q.fromJson(c))) continue;
      const base = Q.fromJson(a) && Q.isZero(Q.fromJson(a)) ? v : ['Subtract', v, a];
      terms.push(k === 0 ? c : ['Multiply', c, k === 1 ? base : ['Power', base, k]]);
    }
    const poly = terms.length ? (terms.length === 1 ? terms[0] : ['Add', ...terms]) : 0;
    const zero = Q.fromJson(a) && Q.isZero(Q.fromJson(a));
    const baseLatex = zero ? v : `(${v}-${this.latexOf(a)})`.replace('--', '+');
    const termLatex = terms.length ? this.seriesLatex(terms, baseLatex, v, a, zero) : '0';
    const latex = `${termLatex}+O\\left(${baseLatex.replace(/^\((.*)\)$/, '$1') === baseLatex ? baseLatex : baseLatex}^{${n + 1}}\\right)`;
    const res = this.out(op === 'maclaurin' ? 'maclaurin' : 'taylor', poly, { latex, approx: false, plot: true, status: hasFloat(poly) ? 'numeric' : 'exact' });
    res.notes = [`The series around ${v} = ${this.latexToText(a)}, up to the term in ${v}${zero ? '' : ` − ${this.latexToText(a)}`} to the power ${n}.`];
    if (res.plotLatex !== undefined || (freeSymbols(poly).size === 1 && freeSymbols(poly).has('x'))) res.plotLatex = plainDigits(this.latexOf(this.box(poly).simplify().json));
    return res;
  }

  seriesLatex(terms, baseLatex, v, a, zero) {
    // Write each term as coefficient × (x − a)^k so the terms stay in order.
    let s = '';
    terms.forEach((t) => {
      let coef; let pow = 0;
      if (Array.isArray(t) && t[0] === 'Multiply') {
        coef = t[1];
        const b = t[2];
        pow = Array.isArray(b) && b[0] === 'Power' ? b[2] : 1;
      } else coef = t;
      const cq = Q.fromJson(coef);
      let cl = this.latexOf(coef);
      let sign = '+';
      if (cq && cq.n < 0n) { sign = '-'; cl = Q.toLatex(Q.neg(cq)); } else if (!cq && cl.startsWith('-')) { sign = '-'; cl = cl.slice(1); }
      const needParen = !cq && /[+-]/.test(cl.replace(/^-/, ''));
      if (needParen) cl = `\\left(${cl}\\right)`;
      const xp = pow === 0 ? '' : pow === 1 ? baseLatex : `${baseLatex}^{${pow}}`;
      let term;
      if (pow === 0) term = cl;
      else if (cq && Q.eq(cq.n < 0n ? Q.neg(cq) : cq, Q.ONE)) term = xp;
      else if (cq && cq.d !== 1n) term = `\\frac{${(cq.n < 0n ? -cq.n : cq.n) === 1n ? '' : (cq.n < 0n ? -cq.n : cq.n)}${xp}}{${cq.d}}`.replace('\\frac{}', '\\frac{1}');
      else term = `${cl}${xp}`;
      s += (s || sign === '-' ? sign : '') + term;
    });
    void v; void a; void zero;
    return s || '0';
  }

  sumOf(j) {
    const e = this.box(j).evaluate();
    this.checkErrors(e.json);
    const hs = headsIn(e.json);
    if (hs.has('Sum') && Array.isArray(j) && j[0] === 'Sum') {
      const closed = this.closedSum(j);
      if (closed !== null) return this.out('sum', closed, { notes: ['A closed form for the sum, checked against the sum itself for several values.'] });
    }
    if (hs.has('Sum') || hs.has('Product')) throw new CasError('This sum or product could not be written in closed form. Sums of polynomials and geometric sums are supported; with numbers as both limits any sum can be calculated.');
    return this.out(headsIn(j).has('Product') ? 'product' : 'sum', this.simplifyJson(e.json));
  }

  /**
   * Σ_{k=a}^{n} s(k) with a symbolic bound: polynomial summands by
   * interpolation, geometric ones by the ratio formula. Checked at several n.
   */
  closedSum(j) {
    const [, body, lim] = j;
    if (!Array.isArray(lim) || lim[0] !== 'Limits') return null;
    const [, k, lo, hi] = lim;
    if (freeSymbols(lo).size) return null;
    const a = Q.fromJson(this.evaluateJson(lo));
    if (!a || a.d !== 1n) return null;
    const others = freeSymbols(body); others.delete(k);
    const nvar = '__n';
    let closed = null;
    // Polynomial in k of degree at most 12 with constant coefficients?
    let d = body; let deg = -1;
    for (let i = 0; i <= 13; i++) {
      const z = this.box(d).simplify().json;
      if (Q.fromJson(z) && Q.isZero(Q.fromJson(z))) { deg = i - 1; break; }
      d = this.box(['D', d, k]).evaluate().json;
      if (headsIn(d).has('D')) break;
    }
    if (deg >= 0 && others.size === 0) {
      // S(m) for m = a … a+deg+1, then the interpolating polynomial in n.
      const pts = [];
      let acc = Q.ZERO;
      for (let m = 0; m <= deg + 1; m++) {
        const v = Q.fromJson(this.evaluateJson(substitute(body, { [k]: Number(a.n) + m })));
        if (!v) { acc = null; break; }
        acc = Q.add(acc, v);
        pts.push([Number(a.n) + m, acc]);
      }
      if (acc) {
        const terms = pts.map(([xi, yi], i) => {
          const fac = pts.filter((_, jj) => jj !== i).map(([xj]) => ['Divide', ['Subtract', nvar, xj], xi - xj]);
          return ['Multiply', Q.toJson(yi), ...fac];
        });
        closed = this.tidyFactors(this.box(['Factor', ['Expand', ['Add', ...terms]]]).evaluate().json);
      }
    } else {
      // Geometric: s(k+1)/s(k) is a constant r ≠ 1.
      const ratio = this.box(['Divide', substitute(body, { [k]: ['Add', k, 1] }), body]).simplify().json;
      if (!freeSymbols(ratio).has(k)) {
        const r1 = Q.fromJson(ratio);
        if (!(r1 && Q.eq(r1, Q.ONE))) {
          const first = substitute(body, { [k]: Number(a.n) });
          closed = this.box(['Divide', ['Multiply', first, ['Subtract', ['Power', ratio, ['Add', ['Subtract', nvar, Number(a.n)], 1]], 1]], ['Subtract', ratio, 1]]).simplify().json;
        }
      }
    }
    if (closed === null) return null;
    closed = substitute(closed, { [nvar]: hi });
    // Check against the sum for a few whole-number upper bounds.
    const hv = freeSymbols(hi);
    if (hv.size === 1 && others.size === 0) {
      const name = [...hv][0];
      for (const m of [Number(a.n) + 3, Number(a.n) + 7]) {
        const lhs = this.approx(['Sum', body, ['Limits', k, lo, substitute(hi, { [name]: m })]]);
        const rhs = this.approx(substitute(closed, { [name]: m }));
        if (!lhs || !rhs || Math.abs(lhs.re - rhs.re) > 1e-8 * Math.max(1, Math.abs(lhs.re))) return null;
      }
    }
    return closed;
  }

  // ---------- matrices ----------

  matrixValue(j, outerHead = null) {
    const e = this.box(j).evaluate();
    this.checkErrors(e.json);
    let v = e.json;
    if (headsIn(v).has('Inverse')) throw new CasError('This matrix has no inverse: its determinant is 0.');
    if (isMatrixJson(v)) v = matrixJson(matrixRows(v).map((r) => r.map((x) => this.simplifyJson(x))));
    else if (Array.isArray(v) && v[0] === 'List') v = ['List', ...v.slice(1).map((x) => this.simplifyJson(x))];
    else v = this.simplifyJson(v);
    const res = this.out('matrix', v, { plot: false });
    // det(A), trace(A), A·B for vectors: a number, not a matrix (0.5.1 title fix).
    const head = outerHead ?? (Array.isArray(j) ? j[0] : null);
    if (!isMatrixJson(v) && !(Array.isArray(v) && v[0] === 'List')) res.title = { Determinant: 'Determinant', Trace: 'Trace', Dot: 'Dot product', Norm: 'Length', Rank: 'Rank' }[head] ?? 'Value';
    if (isMatrixJson(v)) {
      const rows = matrixRows(v);
      res.detail = `A ${rows.length}×${rows[0].length} ${rows[0].length === 1 ? 'column vector' : 'matrix'}.`;
      if (res.status === 'exact' && rows.flat().some((x) => !Q.fromJson(x) && freeSymbols(x).size === 0)) {
        res.approxLatex = `\\begin{pmatrix}${rows.map((r) => r.map((x) => this.approx(x)?.latex ?? this.latexOf(x)).join('&')).join('\\\\')}\\end{pmatrix}`;
      }
    }
    return res;
  }

  square(rows, what) {
    if (!rows) throw new CasError(`${what} needs a matrix, for example \\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}.`, 'error');
    if (rows.length !== rows[0].length) throw new CasError(`${what} needs a square matrix; this one is ${rows.length}×${rows[0].length}.`, 'error');
  }

  matrixCommand(name, args) {
    const M = args[0];
    const rows = matrixRows(M);
    const qm = rows ? qMatrix(rows) : null;
    switch (name) {
      case 'det': {
        this.square(rows, 'The determinant');
        if (qm) return this.out('det', Q.toJson(L.det(qm)));
        const d = this.box(['Determinant', matrixJson(rows)]).evaluate();
        return this.out('det', this.simplifyJson(d.json));
      }
      case 'inv': {
        this.square(rows, 'The inverse');
        if (qm) {
          const inv = L.inverse(qm);
          if (!inv) throw new CasError('This matrix has no inverse: its determinant is 0.');
          return this.out('inv', matrixJson(inv.map((r) => r.map(Q.toJson))));
        }
        const d = this.box(['Determinant', matrixJson(rows)]).evaluate();
        if (Q.fromJson(d.json) && Q.isZero(Q.fromJson(d.json))) throw new CasError('This matrix has no inverse: its determinant is 0.');
        const e = this.box(['Inverse', matrixJson(rows)]).evaluate();
        if (headsIn(e.json).has('Inverse')) throw new CasError('The inverse of this matrix could not be found.');
        return this.out('inv', matrixJson(matrixRows(e.json).map((r) => r.map((x) => this.simplifyJson(x)))));
      }
      case 'transpose': {
        if (!rows) throw new CasError('transpose needs a matrix or a vector.', 'error');
        const t = rows[0].map((_, j) => rows.map((r) => r[j]));
        return this.out('transpose', matrixJson(t), { plot: false });
      }
      case 'trace': {
        this.square(rows, 'The trace');
        return this.out('trace', this.simplifyJson(['Add', ...rows.map((r, i) => r[i])]));
      }
      case 'rank': {
        if (!rows) throw new CasError('rank needs a matrix.', 'error');
        if (qm) return this.out('rank', L.rank(qm));
        const nums = rows.map((r) => r.map((x) => this.approx(x)));
        if (nums.every((r) => r.every((a) => a && a.im === 0))) {
          return this.out('rank', L.numericRank(nums.map((r) => r.map((a) => a.re))), { status: 'numeric', notes: ['The entries are not all fractions, so the rank was found in floating point with a small tolerance.'] });
        }
        throw new CasError('The rank of a matrix with letters in it is not supported: it depends on the values of the letters.');
      }
      case 'rref': {
        if (!rows) throw new CasError('rref needs a matrix.', 'error');
        if (!qm) throw new CasError('Row reduction is supported for matrices of whole numbers and fractions.');
        const { R, rank: rk } = L.rref(qm);
        const res = this.out('rref', matrixJson(R.map((r) => r.map(Q.toJson))));
        res.detail = `Rank ${rk}.`;
        return res;
      }
      case 'eigenvalues': return this.eigen(rows, qm, false);
      case 'eigenvectors': return this.eigen(rows, qm, true);
      case 'dot': {
        const u = vectorEntries(args[0]); const w = vectorEntries(args[1]);
        if (!u || !w) throw new CasError('dot needs two vectors, as in dot((1,2,3), (4,5,6)).', 'error');
        if (u.length !== w.length) throw new CasError(`The vectors have different lengths (${u.length} and ${w.length}).`, 'error');
        return this.out('dot', this.simplifyJson(['Add', ...u.map((x, i) => ['Multiply', x, w[i]])]));
      }
      case 'cross': {
        const u = vectorEntries(args[0]); const w = vectorEntries(args[1]);
        if (!u || !w || u.length !== 3 || w.length !== 3) throw new CasError('The cross product needs two vectors with three entries each.', 'error');
        const c = [
          ['Subtract', ['Multiply', u[1], w[2]], ['Multiply', u[2], w[1]]],
          ['Subtract', ['Multiply', u[2], w[0]], ['Multiply', u[0], w[2]]],
          ['Subtract', ['Multiply', u[0], w[1]], ['Multiply', u[1], w[0]]],
        ].map((x) => this.simplifyJson(x));
        return this.out('cross', matrixJson(c.map((x) => [x])), { plot: false });
      }
      case 'norm': {
        const u = vectorEntries(args[0]);
        if (!u) throw new CasError('norm needs a vector.', 'error');
        return this.out('norm', this.simplifyJson(['Sqrt', ['Add', ...u.map((x) => ['Power', ['Abs', x], 2])]]));
      }
      default: throw new CasError(`The command ${name} is not known.`, 'error');
    }
  }

  eigen(rows, qm, vectors) {
    this.square(rows, 'Eigenvalues');
    const n = rows.length;
    const lam = 'lambda';
    let polyJson; let numericRoots = null;
    if (qm) {
      const c = L.charPoly(qm);
      polyJson = ['Add', ...c.map((ck, k) => (k === 0 ? Q.toJson(ck) : ['Multiply', Q.toJson(ck), k === 1 ? lam : ['Power', lam, k]]))];
      numericRoots = L.polyRoots(c.map(Q.toNumber));
    } else {
      const shifted = rows.map((r, i) => r.map((x, j) => (i === j ? ['Subtract', lam, x] : ['Negate', x])));
      polyJson = this.box(['Determinant', matrixJson(shifted)]).evaluate().json;
      if (freeSymbols(polyJson).size > 1) throw new CasError('Eigenvalues of a matrix with letters in it are not supported.');
    }
    polyJson = this.box(['Expand', polyJson]).evaluate().json;
    let exact = null;
    try {
      const s = this.box(['Equal', polyJson, 0]).solve(lam);
      if (Array.isArray(s) && s.length) exact = s.map((x) => x.json);
    } catch (_) { exact = null; }
    if (exact && exact.some(hasFloat)) exact = null;
    // Multiplicities from the numerical roots.
    let values = [];
    let status = 'exact';
    if (exact && numericRoots) {
      const used = new Array(numericRoots.length).fill(false);
      for (const e of exact) {
        const a = this.approx(e);
        if (!a) { exact = null; break; }
        let m = 0;
        numericRoots.forEach(([re, im], i) => { if (!used[i] && Math.hypot(re - a.re, im - a.im) < 1e-6 * Math.max(1, Math.hypot(a.re, a.im))) { used[i] = true; m++; } });
        values.push({ json: e, mult: Math.max(1, m), re: a.re, im: a.im });
      }
      if (exact && values.reduce((s, v) => s + v.mult, 0) !== n) {
        // Fall back on counts that add up: give leftover roots to the closest values.
        const left = n - values.reduce((s, v) => s + v.mult, 0);
        if (left > 0 && values.length === 1) values[0].mult += left; else if (left !== 0) exact = null;
      }
    } else if (exact) {
      values = exact.map((e) => { const a = this.approx(e); return { json: e, mult: 1, re: a?.re ?? NaN, im: a?.im ?? 0 }; });
    }
    if (!exact) {
      if (!numericRoots) throw new CasError('The eigenvalues of this matrix could not be found.');
      status = 'numeric';
      values = numericRoots.map(([re, im]) => ({ json: im === 0 ? re : ['Complex', re, im], mult: 1, re, im }));
    }
    values.sort((p, r) => r.re - p.re || r.im - p.im);
    const fmt = (v) => (status === 'numeric' ? formatComplex(String(v.re), String(v.im), 10).latex : this.latexOf(v.json));
    const valLatex = values.map((v, i) => `\\lambda_{${i + 1}}=${fmt(v)}${v.mult > 1 ? `\\ (\\times${v.mult})` : ''}`).join(',\\quad ');
    const notes = [];
    const workLatex = `\\det(A-\\lambda I)=${this.latexOf(polyJson)}`;
    if (status === 'numeric') notes.push('The characteristic polynomial has no exact roots the engine can find, so the eigenvalues were found numerically.');
    if (!vectors) {
      const res = this.out('eigenvalues', ['List', ...values.map((v) => v.json)], { latex: valLatex, status, notes, approx: false, plot: false });
      if (status === 'exact' && values.some((v) => !Q.fromJson(v.json))) {
        res.approxLatex = values.map((v, i) => `\\lambda_{${i + 1}}\\approx ${formatComplex(String(v.re), String(v.im), 10).latex}`).join(',\\quad ');
      }
      res.workLatex = workLatex;
      res.multiplicities = values.map((v) => v.mult);
      return res;
    }
    // Eigenvectors: exact null spaces for rational eigenvalues, numerical for real irrational ones.
    const parts = [];
    let vstatus = status;
    for (const [i, v] of values.entries()) {
      const r = Q.fromJson(v.json);
      if (qm && r) {
        const shifted = qm.map((row, a) => row.map((x, b) => (a === b ? Q.sub(x, r) : x)));
        const basis = L.nullspace(shifted);
        parts.push(`\\lambda_{${i + 1}}=${Q.toLatex(r)}:\\ ${basis.map((b) => `\\begin{pmatrix}${b.map(Q.toLatex).join('\\\\')}\\end{pmatrix}`).join(',\\ ')}`);
      } else if (v.im === 0 && Number.isFinite(v.re)) {
        const A = rows.map((row) => row.map((x) => this.approx(x)?.re));
        const vec = numericNullVector(A.map((row, a) => row.map((x, b) => (a === b ? x - v.re : x))));
        if (!vec) { parts.push(`\\lambda_{${i + 1}}=${fmt(v)}:\\ \\text{not found}`); continue; }
        vstatus = 'numeric';
        parts.push(`\\lambda_{${i + 1}}\\approx ${formatComplex(String(v.re), '0', 8).latex}:\\ \\begin{pmatrix}${vec.map((x) => formatComplex(String(x), '0', 8).latex).join('\\\\')}\\end{pmatrix}`);
      } else {
        parts.push(`\\lambda_{${i + 1}}=${fmt(v)}:\\ \\text{complex, not shown}`);
        notes.push('Eigenvectors for complex eigenvalues are not supported yet.');
      }
    }
    if (vstatus === 'numeric' && status === 'exact') notes.push('Eigenvectors for irrational eigenvalues were found numerically and scaled to length 1.');
    return this.out('eigenvectors', null, { latex: parts.join('\\\\'), status: vstatus, notes, approx: false, plot: false, extra: { multiline: true, workLatex } });
  }
}

/** LaTeX without digit-group spaces (5\\,040 → 5040), for the graph. */
const plainDigits = (s) => s.replace(/(\d)\\,(?=\d)/g, '$1');

function fmtNum(x) {
  if (x === Infinity) return '∞';
  if (x === -Infinity) return '−∞';
  return String(Number(x.toPrecision(8)));
}

function newton(f, x0) {
  let x = x0;
  for (let i = 0; i < 100; i++) {
    const y = f(x);
    if (!Number.isFinite(y)) return NaN;
    const h = 1e-7 * Math.max(1, Math.abs(x));
    const d = (f(x + h) - f(x - h)) / (2 * h);
    if (!Number.isFinite(d) || d === 0) return NaN;
    const nx = x - y / d;
    if (Math.abs(nx - x) <= 1e-15 * Math.max(1, Math.abs(x))) { x = nx; break; }
    x = nx;
  }
  return Math.abs(f(x)) <= 1e-9 * Math.max(1, Math.abs(x)) ? x : NaN;
}

/** A unit vector v with A v ≈ 0, by Gaussian elimination with a tolerance. */
function numericNullVector(A) {
  const n = A.length;
  const M = A.map((r) => r.slice());
  const scale = Math.max(1e-300, ...M.flat().map(Math.abs));
  const pivots = [];
  let row = 0;
  for (let c = 0; c < n && row < n; c++) {
    let p = row;
    for (let i = row + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) <= 1e-9 * scale) continue;
    [M[p], M[row]] = [M[row], M[p]];
    const pv = M[row][c];
    for (let j = 0; j < n; j++) M[row][j] /= pv;
    for (let i = 0; i < n; i++) {
      if (i === row) continue;
      const f = M[i][c];
      for (let j = 0; j < n; j++) M[i][j] -= f * M[row][j];
    }
    pivots.push(c);
    row++;
  }
  const free = [...Array(n).keys()].find((j) => !pivots.includes(j));
  if (free === undefined) return null;
  const v = new Array(n).fill(0);
  v[free] = 1;
  pivots.forEach((pc, i) => { v[pc] = -M[i][free]; });
  const len = Math.hypot(...v);
  const s = v.find((x) => Math.abs(x) > 1e-12) < 0 ? -1 : 1;
  return v.map((x) => (s * x) / len);
}

/** Prime factorization of an integer as LaTeX: 360 → 2^{3}\cdot3^{2}\cdot5. */
export function factorInteger(n) {
  if (n === 0n) return '0';
  let m = n < 0n ? -n : n;
  if (m === 1n) return String(n);
  const parts = [];
  for (let p = 2n; p * p <= m && p < 1000000n; p += p === 2n ? 1n : 2n) {
    let k = 0;
    while (m % p === 0n) { m /= p; k++; }
    if (k) parts.push(k > 1 ? `${p}^{${k}}` : String(p));
  }
  if (m > 1n) parts.push(String(m));
  return (n < 0n ? '-' : '') + parts.join('\\cdot ');
}
