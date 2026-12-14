// The common computation engine. Every input method (camera, upload,
// English, typed LaTeX) ends up as LaTeX, and this module turns that LaTeX
// into a result. It wraps the Cortex Compute Engine (MIT) and decides how
// a result is shown: an exact form when there is one, a decimal with the
// chosen number of significant digits, or a plain-language explanation of
// why there is no number.
//
// Pure ES module with no DOM access: it runs in the compute worker, in the
// Node tests and in the reference comparison scripts.

import { ComputeEngine } from '../../vendor/compute-engine/compute-engine.js';
import { formatDecimal, formatComplex, parseDecimal } from './format.js';

export const DIGIT_CHOICES = Object.freeze([10, 15, 20, 30, 50]);
export const ANGLE_UNITS = Object.freeze(['rad', 'deg']);

const RELATIONS = new Set(['Equal', 'NotEqual', 'Less', 'LessEqual', 'Greater', 'GreaterEqual']);
const RELATION_WORDS = {
  Equal: 'equal to', NotEqual: 'different from', Less: 'less than', LessEqual: 'at most',
  Greater: 'greater than', GreaterEqual: 'at least',
};

/**
 * Tidy LaTeX that came from the recognizer or a phone keyboard before it is
 * parsed. Only spelling changes: it never changes what an expression means.
 * Returns { latex, notes }.
 */
export function prepareLatex(src) {
  const notes = [];
  let s = String(src ?? '');
  s = s.replace(/[×✕✖]/g, '\\times ')
    .replace(/÷/g, '\\div ')
    .replace(/[−–]/g, '-')
    .replace(/[·⋅]/g, '\\cdot ')
    .replace(/π/g, '\\pi ')
    .replace(/√/g, '\\sqrt ')
    .replace(/°/g, '^\\circ ')
    .replace(/²/g, '^2').replace(/³/g, '^3');
  s = s.replace(/\\(displaystyle|textstyle|scriptstyle)\b/g, '')
    .replace(/\\cdotp/g, '\\cdot')
    .replace(/\\[dt]frac/g, '\\frac')
    .replace(/\\mathrm\{([ei])\}/g, '$1')
    .replace(/\\operatorname\{(sin|cos|tan|cot|sec|csc|ln|log|exp|sinh|cosh|tanh|arcsin|arccos|arctan)\}/g, '\\$1');
  s = s.trim();
  // A recognized "2+3=" or "2+3 = ?" asks for the value of the left side.
  const trailing = /\s*=\s*(\?|\\,|\\;|\\quad|\\square|\\Box|\\_+|_+|\.\.\.|\\ldots|\\cdots)?\s*$/;
  if (trailing.test(s) && s.replace(trailing, '').trim()) {
    s = s.replace(trailing, '').trim();
    notes.push('The trailing equals sign was ignored, so the left side is calculated.');
  }
  s = s.replace(/[.,;]\s*$/, '').trim();
  return { latex: s, notes };
}

// "y =", "f(x) =", "Y_1 =" or "Y1 =" in front of a function of x.
const FUNCTION_HEAD = /^\s*(?:y|[fgh]\s*(?:\\left)?\(\s*x\s*(?:\\right)?\)|Y\s*_?\s*\{?\s*\d\s*\}?)\s*=\s*/;

/**
 * Split "y = x^2", "f(x) = x^2" or "Y_1 = x^2" into the right-hand side.
 * Returns { latex, named } where named tells whether a head was removed.
 */
export function splitFunctionDef(latex) {
  const s = String(latex ?? '');
  const m = FUNCTION_HEAD.exec(s);
  if (!m) return { latex: s.trim(), named: false };
  return { latex: s.slice(m[0].length).trim(), named: true };
}

function cleanLatex(latex) {
  return String(latex)
    .replace(/\\exponentialE/g, 'e')
    .replace(/\\imaginaryI/g, 'i')
    .replace(/\\differentialD/g, '\\mathrm{d}')
    .replace(/\\operatorname\{NaN\}/g, '\\text{undefined}');
}

/** Plain-language text for Compute Engine parse errors. */
function describeErrors(expr) {
  const out = [];
  for (const e of expr.errors ?? []) {
    const j = e.json;
    const code = Array.isArray(j) ? String(j[1]).replace(/'/g, '') : '';
    const where = Array.isArray(j) && Array.isArray(j[2]) ? String(j[2][1] ?? '').replace(/^'|'$/g, '') : '';
    switch (code) {
      case 'expected-closing-delimiter': out.push(`a closing bracket is missing${where ? ` after ${where}` : ''}`); break;
      case 'unexpected-delimiter': out.push(`the bracket ${where || ''} is never closed`.replace('  ', ' ')); break;
      case 'unexpected-command': out.push(`the command ${where} is not known to the calculator`); break;
      case 'missing': out.push('something is missing, for example an exponent or an argument'); break;
      case 'unexpected-token': out.push(`${where || 'a symbol'} is not expected there`); break;
      case 'expected-expression': out.push('an expression is expected'); break;
      default: out.push(code ? code.replace(/-/g, ' ') : 'the expression could not be read');
    }
  }
  return [...new Set(out)];
}

function isExactLiteral(b) {
  if (!b?.isNumberLiteral) return false;
  const nv = b.numericValue;
  if (typeof nv === 'number') return Number.isInteger(nv);
  return nv?.isExact === true;
}

/** Decimal strings for the real and imaginary parts of a numeric literal. */
function numberParts(b) {
  const nv = b.numericValue;
  if (typeof nv === 'number') return { re: String(nv), im: '0', machine: true };
  if (!nv) return null;
  const re = nv.bignumRe != null ? String(nv.bignumRe) : String(nv.re);
  const im = nv.bignumIm != null ? String(nv.bignumIm) : String(nv.im ?? 0);
  return { re, im, machine: false };
}

function containsTrigWithPi(latex) {
  return /\\(sin|cos|tan|cot|sec|csc)[^]*\\pi/.test(latex);
}

export class Calculator {
  /**
   * @param {object} [o]
   * @param {'rad'|'deg'} [o.angle]  angle unit for trigonometric functions
   * @param {number} [o.digits]      significant digits shown in decimals
   */
  constructor({ angle = 'rad', digits = 15 } = {}) {
    this.ce = new ComputeEngine();
    this.setOptions({ angle, digits });
  }

  setOptions({ angle, digits } = {}) {
    if (angle !== undefined) this.angle = ANGLE_UNITS.includes(angle) ? angle : 'rad';
    if (digits !== undefined) this.digits = Math.max(4, Math.min(50, Math.round(Number(digits) || 15)));
    this.ce.angularUnit = this.angle;
    // Work with guard digits beyond what is shown.
    this.ce.precision = Math.max(25, this.digits + 10);
  }

  /** Evaluate LaTeX. Never throws; failures come back as { ok: false }. */
  evaluate(latexInput) {
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    let res;
    try {
      res = this.#evaluate(latexInput);
    } catch (e) {
      res = { ok: false, kind: 'error', notes: [], message: `The calculation failed: ${e?.message || e}` };
    }
    res.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    res.angle = this.angle;
    res.digits = this.digits;
    return res;
  }

  #evaluate(latexInput) {
    const { latex, notes } = prepareLatex(latexInput);
    const base = { input: latex, notes };
    if (!latex) return { ...base, ok: false, kind: 'empty', message: 'Enter or recognize an expression to calculate.' };

    const expr = this.ce.parse(latex);
    if (!expr.isValid) {
      const why = describeErrors(expr);
      return {
        ...base, ok: false, kind: 'error',
        message: `This LaTeX cannot be calculated: ${why.join('; ') || 'it could not be read'}. Correct it in the LaTeX box.`,
      };
    }
    const inputLatex = cleanLatex(expr.latex);
    Object.assign(base, { inputLatex, preparedLatex: latex });
    if (this.angle === 'deg' && containsTrigWithPi(latex)) {
      notes.push('Angles are in degrees, so π inside sin, cos or tan is read as π degrees. Switch to radians if you meant radians.');
    }

    const unknowns = (expr.unknowns ?? []).filter((n) => n !== 'Pi' && n !== 'ExponentialE');
    if (unknowns.length) {
      // A function of x ("x^2-4", "y = \sin x") is something to graph.
      const fn = this.functionOf(latex);
      if (fn.ok && fn.usesX) {
        return {
          ...base, ok: false, kind: 'function', functionLatex: fn.latex,
          message: 'This is a function of x. Tap Graph to draw it, or put a number in place of x.',
        };
      }
      const names = unknowns.slice(0, 4).join(', ');
      return {
        ...base, ok: false, kind: 'unsupported',
        message: `This contains ${unknowns.length > 1 ? 'the letters' : 'the letter'} ${names}. The calculator works with numbers only for now, and graphs functions of x. Algebra and equation solving are planned for version 0.5.`,
      };
    }

    if (RELATIONS.has(expr.operator) && expr.ops?.length === 2) return this.#relation(expr, base);
    return this.#number(expr, base);
  }

  /**
   * Read a function of x for the graph: "x^2-4", "y = \sin x", "f(x) = e^x".
   * Returns { ok: true, json, latex, usesX } with the MathJSON of the
   * right-hand side, or { ok: false, message }.
   */
  functionOf(latexInput) {
    const { latex: prepared } = prepareLatex(latexInput);
    const { latex } = splitFunctionDef(prepared);
    if (!latex) return { ok: false, message: 'Enter a function of x, for example x^2-4.' };
    let expr;
    try { expr = this.ce.parse(latex); } catch (e) { return { ok: false, message: `This cannot be read: ${e?.message || e}` }; }
    if (!expr.isValid) {
      const why = describeErrors(expr);
      return { ok: false, message: `This cannot be graphed: ${why.join('; ') || 'it could not be read'}.` };
    }
    if (RELATIONS.has(expr.operator)) {
      return { ok: false, message: 'Enter the right-hand side only, for example x^2-4 for y = x^2-4.' };
    }
    const unknowns = (expr.unknowns ?? []).filter((n) => n !== 'Pi' && n !== 'ExponentialE');
    const others = unknowns.filter((n) => n !== 'x');
    if (others.length) {
      return { ok: false, message: `Use x as the variable. This contains ${others.slice(0, 3).join(', ')}.` };
    }
    return { ok: true, json: expr.json, latex, usesX: unknowns.includes('x') };
  }

  #relation(expr, base) {
    const [lhs, rhs] = expr.ops.map((x) => x.N());
    const lv = numberParts(lhs);
    const rv = numberParts(rhs);
    if (!lhs.isNumberLiteral || !rhs.isNumberLiteral || !lv || !rv) {
      return { ...base, ok: false, kind: 'unsupported', message: 'Both sides of the comparison must be numbers.' };
    }
    const tol = 10 ** -(this.digits - 2);
    const a = { re: Number(lv.re), im: Number(lv.im) };
    const b = { re: Number(rv.re), im: Number(rv.im) };
    const scale = Math.max(1, Math.hypot(a.re, a.im), Math.hypot(b.re, b.im));
    const eq = Math.hypot(a.re - b.re, a.im - b.im) <= tol * scale;
    const op = expr.operator;
    let truth;
    if (op === 'Equal') truth = eq;
    else if (op === 'NotEqual') truth = !eq;
    else {
      if (Math.abs(a.im) > tol * scale || Math.abs(b.im) > tol * scale) {
        return { ...base, ok: false, kind: 'unsupported', message: 'Complex numbers cannot be compared with < or >.' };
      }
      const d = a.re - b.re;
      truth = op === 'Less' ? d < 0 && !eq : op === 'Greater' ? d > 0 && !eq
        : op === 'LessEqual' ? d < 0 || eq : d > 0 || eq;
    }
    const lf = formatComplex(lv.re, lv.im, this.digits);
    const rf = formatComplex(rv.re, rv.im, this.digits);
    return {
      ...base, ok: true, kind: 'check', truth,
      approxText: truth ? 'True' : 'False',
      approxLatex: `\\text{${truth ? 'True' : 'False'}}`,
      detail: `The statement is ${truth ? 'true' : 'false'}: ${lf.text} is ${truth ? '' : 'not '}${RELATION_WORDS[op]} ${rf.text}.`,
    };
  }

  #number(expr, base) {
    const approx = expr.N();
    const op = approx.operator;
    if (op === 'ComplexInfinity') {
      return { ...base, ok: true, kind: 'special', approxText: 'undefined', approxLatex: '\\text{undefined}', detail: 'The result is undefined: a division by zero or a pole, such as tan 90°.' };
    }
    if (op === 'PositiveInfinity' || op === 'NegativeInfinity') {
      const neg = op === 'NegativeInfinity';
      return { ...base, ok: true, kind: 'special', approxText: neg ? '-∞' : '∞', approxLatex: neg ? '-\\infty' : '\\infty', detail: 'The result is infinite.' };
    }
    if (approx.isNaN || op === 'NaN' || op === 'Indeterminate') {
      return { ...base, ok: true, kind: 'special', approxText: 'undefined', approxLatex: '\\text{undefined}', detail: 'The result is undefined (an indeterminate form such as 0/0 or ∞ − ∞).' };
    }
    if (op === 'Measurement' && approx.ops?.length === 2) {
      const [v, err] = approx.ops.map((x) => numberParts(x));
      if (v && err) {
        const f = formatDecimal(v.re, Math.min(this.digits, 15));
        const e = formatDecimal(err.re, 2);
        base.notes.push(this.digits > 15
          ? `Computed numerically, with an estimated error of about ${e.text}, so at most 15 digits are shown.`
          : `Computed numerically, with an estimated error of about ${e.text}.`);
        return { ...base, ok: true, kind: 'number', exactLatex: null, approxText: f.text, approxLatex: f.latex, re: v.re, im: '0', numeric: true };
      }
    }
    if (!approx.isNumberLiteral) {
      return {
        ...base, ok: false, kind: 'unsupported',
        message: 'This expression does not reduce to a number in version 0.2. Check that every function has its argument, for example \\sin(30) rather than \\sin.',
      };
    }

    const parts = numberParts(approx);
    let { re, im } = parts;
    if (![re, im].every((x) => Number.isFinite(Number(x)) || parseDecimal(x))) {
      return { ...base, ok: true, kind: 'special', approxText: 'undefined', approxLatex: '\\text{undefined}', detail: 'The result is undefined or infinite: a division by zero or a pole, such as tan 90°.' };
    }
    // Some results (complex arithmetic, and real results reached through it,
    // such as cos(2i)) come back as 64-bit floating point: 16 or 17
    // significant digits. Show at most 15 of those.
    const sigDigits = (x) => (parseDecimal(x)?.digits || '').replace(/^0+/, '').replace(/0+$/, '').length;
    const machine = [re, im].some((x) => { const n = sigDigits(x); return n >= 16 && n <= 17; });
    let sig = this.digits;
    if (machine && sig > 15) {
      sig = 15;
      base.notes.push(parseDecimal(im)?.zero
        ? 'This result was computed with about 16 significant digits, so at most 15 digits are shown.'
        : 'Complex results are computed with about 16 significant digits, so at most 15 digits are shown.');
    }
    if (!parseDecimal(im)?.zero) {
      const r = Math.abs(Number(re)); const m = Math.abs(Number(im));
      if (m !== 0 && r !== 0 && m < 1e-15 * r) { im = '0'; base.notes.push('A rounding-level imaginary part (below 10⁻¹⁵ of the real part) was dropped.'); }
      if (r !== 0 && m !== 0 && r < 1e-15 * m) { re = '0'; base.notes.push('A rounding-level real part (below 10⁻¹⁵ of the imaginary part) was dropped.'); }
    }
    const isComplex = !parseDecimal(im)?.zero;
    const shown = formatComplex(re, im, sig);

    // Exact form, when the engine finds one that says more than the decimal.
    let exactLatex = null;
    let exactIsWhole = false;
    let exactJson = null;
    try {
      const exact = expr.evaluate();
      if (exact.isValid) exactJson = exact.json;
      const lit = isExactLiteral(exact);
      if (lit && exact.isInteger) {
        exactIsWhole = true;
        const digitsLen = String(exact.numericValue?.bignumRe ?? exact.numericValue).replace(/[-]/g, '').length;
        exactLatex = cleanLatex(exact.latex);
        if (digitsLen <= sig && !/\\cdot10\^/.test(exactLatex)) exactLatex = null; // the decimal already says it
      } else if (exact.isValid && (lit || !exact.isNumberLiteral)) {
        const el = cleanLatex(exact.latex);
        // Skip an "exact form" that only repeats or reorders what was typed
        // (1+π/4 for π/4+1), but keep real rewrites such as 2√2 for √8.
        const sameChars = (a, b) => [...a.replace(/\s+/g, '')].sort().join('') === [...b.replace(/\s+/g, '')].sort().join('');
        const trivial = sameChars(el, base.preparedLatex) || /\\int|\\sum|\\prod|\\lim|Error|\\mathrm\{Erf\}/.test(el) || el.length > 400;
        if (!trivial && el !== shown.latex) exactLatex = el;
      }
      if (lit && !exact.isInteger && isComplex) {
        // Gaussian rationals such as 5+5i: show them as the main result.
        exactLatex = cleanLatex(exact.latex);
      }
    } catch (_) { /* exact form is optional */ }

    return {
      ...base, ok: true, kind: isComplex ? 'complex' : 'number',
      exactLatex, exactIsWhole, exactJson,
      approxText: shown.text, approxLatex: shown.latex,
      re, im,
    };
  }
}
