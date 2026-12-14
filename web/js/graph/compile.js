// Turns a function of x, given as MathJSON from the Compute Engine, into a
// plain JavaScript function f(x) -> number that the graph can call many
// thousands of times a second.
//
// Real numbers only: where a function has no real value (the square root of
// a negative number, the log of zero) it returns NaN and the graph leaves a
// gap. Odd roots of negative numbers are real (the cube root of -8 is -2),
// as on a graphing calculator.
//
// Pure ES module with no DOM access, so it runs in the browser, in the
// worker and in the Node tests.

const DEG = Math.PI / 180;

export class GraphCompileError extends Error {}

/** Numeric value of a MathJSON number literal, or undefined if it is not one. */
export function literalValue(j) {
  if (typeof j === 'number') return j;
  if (j && typeof j === 'object' && !Array.isArray(j) && 'num' in j) {
    const s = String(j.num).replace(/\.\.\.$/, '').replace(/\((\d+)\)$/, '$1');
    if (s === 'NaN') return NaN;
    if (s === '+Infinity' || s === 'Infinity') return Infinity;
    if (s === '-Infinity') return -Infinity;
    return Number(s);
  }
  if (Array.isArray(j) && j[0] === 'Rational' && j.length === 3) {
    const p = literalValue(j[1]); const q = literalValue(j[2]);
    if (p !== undefined && q !== undefined) return p / q;
  }
  if (Array.isArray(j) && j[0] === 'Negate' && j.length === 2) {
    const v = literalValue(j[1]);
    if (v !== undefined) return -v;
  }
  if (j === 'Pi') return Math.PI;
  if (j === 'ExponentialE') return Math.E;
  return undefined;
}

/** [p, q] when j is an exact fraction p/q (q > 0), else null. */
function exactFraction(j) {
  if (typeof j === 'number' && Number.isInteger(j)) return [j, 1];
  if (Array.isArray(j) && j[0] === 'Rational' && j.length === 3 && Number.isInteger(j[1]) && Number.isInteger(j[2])) {
    return j[2] < 0 ? [-j[1], -j[2]] : [j[1], j[2]];
  }
  if (Array.isArray(j) && j[0] === 'Negate' && j.length === 2) {
    const f = exactFraction(j[1]);
    return f ? [-f[0], f[1]] : null;
  }
  if (Array.isArray(j) && j[0] === 'Divide' && j.length === 3 && Number.isInteger(j[1]) && Number.isInteger(j[2]) && j[2] !== 0) {
    return j[2] < 0 ? [-j[1], -j[2]] : [j[1], j[2]];
  }
  return null;
}

/** Real n-th root; odd roots keep the sign, even roots of negatives are NaN. */
export function realRoot(x, n) {
  if (!Number.isFinite(n) || n === 0) return NaN;
  if (x < 0) {
    if (Number.isInteger(n) && Math.abs(n) % 2 === 1) return -Math.pow(-x, 1 / n);
    return NaN;
  }
  return Math.pow(x, 1 / n);
}

/** x^(p/q) on the reals: defined for negative x when q is odd. */
function fractionPower(x, p, q) {
  if (x >= 0 || q % 2 === 0) return Math.pow(x, p / q);
  const r = Math.pow(-x, p / q);
  return Math.abs(p) % 2 === 1 ? -r : r;
}

// The gamma function for real arguments: exact for whole numbers, the
// reflection formula below 1/2, and otherwise Stirling's series after
// shifting x up past 15 (about 14 significant digits).
export function gamma(x) {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return Infinity;
  if (Number.isInteger(x) && x <= 0) return NaN;
  if (Number.isInteger(x) && x <= 171) {
    let r = 1;
    for (let k = 2; k < x; k++) r *= k;
    return r;
  }
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  if (x > 171.7) return Infinity;
  let prod = 1;
  while (x < 15) { prod *= x; x += 1; }
  const x2 = x * x;
  const series = 1 / (12 * x) - 1 / (360 * x * x2) + 1 / (1260 * x * x2 * x2) - 1 / (1680 * x * x2 * x2 * x2) + 1 / (1188 * x * x2 * x2 * x2 * x2);
  const half = Math.pow(x, (x - 0.5) / 2);
  return (half * Math.exp(-x) * half * Math.sqrt(2 * Math.PI) * Math.exp(series)) / prod;
}

/**
 * Compile MathJSON into f(x).
 * @param {*} json        MathJSON (canonical) from the Compute Engine
 * @param {object} [o]
 * @param {'rad'|'deg'} [o.angle]  angle unit for trigonometric functions
 * @param {string|string[]} [o.variable]  name of the variable, 'x' by default;
 *   with an array of names the function takes an array of values in that order
 * @returns {(x:number|number[])=>number}
 */
export function compileFunction(json, { angle = 'rad', variable = 'x' } = {}) {
  const toRad = angle === 'deg' ? DEG : 1;
  const fromRad = angle === 'deg' ? 1 / DEG : 1;
  const trig = (f) => (a) => (x) => f(a(x) * toRad);
  const atrig = (f) => (a) => (x) => f(a(x)) * fromRad;

  const UNARY = {
    Negate: (a) => (x) => -a(x),
    Sqrt: (a) => (x) => Math.sqrt(a(x)),
    Exp: (a) => (x) => Math.exp(a(x)),
    Ln: (a) => (x) => Math.log(a(x)),
    Lb: (a) => (x) => Math.log2(a(x)),
    Lg: (a) => (x) => Math.log10(a(x)),
    Abs: (a) => (x) => Math.abs(a(x)),
    Floor: (a) => (x) => Math.floor(a(x)),
    Ceil: (a) => (x) => Math.ceil(a(x)),
    Round: (a) => (x) => Math.round(a(x)),
    Truncate: (a) => (x) => Math.trunc(a(x)),
    Sign: (a) => (x) => Math.sign(a(x)),
    Square: (a) => (x) => { const v = a(x); return v * v; },
    Factorial: (a) => (x) => { const v = a(x); return v < 0 && Number.isInteger(v) ? NaN : gamma(v + 1); },
    Gamma: (a) => (x) => gamma(a(x)),
    Degrees: (a) => (x) => a(x) * DEG * fromRad,
    Sin: trig(Math.sin), Cos: trig(Math.cos), Tan: trig(Math.tan),
    Cot: trig((t) => 1 / Math.tan(t)), Sec: trig((t) => 1 / Math.cos(t)), Csc: trig((t) => 1 / Math.sin(t)),
    Arcsin: atrig(Math.asin), Arccos: atrig(Math.acos), Arctan: atrig(Math.atan),
    Arccot: atrig((v) => (v === 0 ? Math.PI / 2 : Math.atan(1 / v) + (v < 0 ? Math.PI : 0))),
    Arcsec: atrig((v) => Math.acos(1 / v)), Arccsc: atrig((v) => Math.asin(1 / v)),
    Sinh: (a) => (x) => Math.sinh(a(x)), Cosh: (a) => (x) => Math.cosh(a(x)), Tanh: (a) => (x) => Math.tanh(a(x)),
    Coth: (a) => (x) => 1 / Math.tanh(a(x)), Sech: (a) => (x) => 1 / Math.cosh(a(x)), Csch: (a) => (x) => 1 / Math.sinh(a(x)),
    Arsinh: (a) => (x) => Math.asinh(a(x)), Arcosh: (a) => (x) => Math.acosh(a(x)), Artanh: (a) => (x) => Math.atanh(a(x)),
    Arcoth: (a) => (x) => Math.atanh(1 / a(x)), Arsech: (a) => (x) => Math.acosh(1 / a(x)), Arcsch: (a) => (x) => Math.asinh(1 / a(x)),
    Delimiter: (a) => a,
  };

  function build(j) {
    const lit = literalValue(j);
    if (lit !== undefined) return () => lit;
    if (typeof j === 'string') {
      if (Array.isArray(variable)) {
        const i = variable.indexOf(j);
        if (i >= 0) return (x) => x[i];
      } else if (j === variable) return (x) => x;
      if (j === 'Infinity' || j === 'PositiveInfinity') return () => Infinity;
      if (j === 'NegativeInfinity') return () => -Infinity;
      if (j === 'NaN' || j === 'Undefined') return () => NaN;
      if (Array.isArray(variable)) {
        throw new GraphCompileError(variable.length
          ? `Only the variable${variable.length > 1 ? 's' : ''} ${variable.join(', ')} can appear here, not ${j}.`
          : `${j} has no value here.`);
      }
      throw new GraphCompileError(`The graph only knows the variable ${variable}, not ${j}.`);
    }
    if (!Array.isArray(j) || typeof j[0] !== 'string') {
      throw new GraphCompileError('This expression cannot be graphed.');
    }
    const [op, ...args] = j;
    if (op === 'Error') throw new GraphCompileError('This LaTeX cannot be read.');

    if (op === 'Power' && args.length === 2) {
      const base = build(args[0]);
      const fr = exactFraction(args[1]);
      if (fr && fr[1] !== 1) { const [p, q] = fr; return (x) => fractionPower(base(x), p, q); }
      if (fr) { const n = fr[0]; return n === 2 ? (x) => { const v = base(x); return v * v; } : (x) => Math.pow(base(x), n); }
      if (args[0] === 'ExponentialE') { const e = build(args[1]); return (x) => Math.exp(e(x)); }
      const e = build(args[1]);
      return (x) => Math.pow(base(x), e(x));
    }
    if (op === 'Root' && args.length === 2) {
      const a = build(args[0]); const n = build(args[1]);
      return (x) => realRoot(a(x), n(x));
    }
    if (op === 'Log') {
      const a = build(args[0]);
      if (args.length === 1) return (x) => Math.log10(a(x));
      const b = build(args[1]);
      return (x) => Math.log(a(x)) / Math.log(b(x));
    }
    if (op === 'Arctan2' && args.length === 2) {
      const y = build(args[0]); const xx = build(args[1]);
      return (x) => Math.atan2(y(x), xx(x)) * fromRad;
    }
    if (UNARY[op] && args.length === 1) return UNARY[op](build(args[0]));

    const fs = args.map(build);
    switch (op) {
      case 'Add': return fs.length === 2 ? ((a, b) => (x) => a(x) + b(x))(...fs) : (x) => { let s = 0; for (const f of fs) s += f(x); return s; };
      case 'Multiply': return fs.length === 2 ? ((a, b) => (x) => a(x) * b(x))(...fs) : (x) => { let s = 1; for (const f of fs) s *= f(x); return s; };
      case 'Subtract': if (fs.length === 2) { const [a, b] = fs; return (x) => a(x) - b(x); } break;
      case 'Divide': if (fs.length === 2) { const [a, b] = fs; return (x) => a(x) / b(x); } break;
      case 'Rational': if (fs.length === 2) { const [a, b] = fs; return (x) => a(x) / b(x); } break;
      case 'Max': return (x) => Math.max(...fs.map((f) => f(x)));
      case 'Min': return (x) => Math.min(...fs.map((f) => f(x)));
      case 'Mod': if (fs.length === 2) { const [a, b] = fs; return (x) => { const m = b(x); const v = a(x); return v - m * Math.floor(v / m); }; } break;
      case 'Hypot': return (x) => Math.hypot(...fs.map((f) => f(x)));
      default: break;
    }
    throw new GraphCompileError(`The graph cannot draw ${op} yet.`);
  }

  const f = build(json);
  return (x) => {
    const v = f(x);
    return typeof v === 'number' ? v : NaN;
  };
}
