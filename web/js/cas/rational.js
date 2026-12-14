// Exact rational numbers on BigInt, for the matrix and linear-system code.
// A value is { n, d } with d > 0 and gcd(n, d) = 1. Pure module.

const babs = (a) => (a < 0n ? -a : a);
export function bgcd(a, b) {
  a = babs(a); b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

export function q(n, d = 1n) {
  n = BigInt(n); d = BigInt(d);
  if (d === 0n) throw new RangeError('division by zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

export const ZERO = q(0);
export const ONE = q(1);
export const isZero = (a) => a.n === 0n;
export const isInt = (a) => a.d === 1n;
export const add = (a, b) => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a, b) => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a, b) => q(a.n * b.n, a.d * b.d);
export const div = (a, b) => q(a.n * b.d, a.d * b.n);
export const neg = (a) => ({ n: -a.n, d: a.d });
export const eq = (a, b) => a.n === b.n && a.d === b.d;
export const cmp = (a, b) => { const x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; };
export const toNumber = (a) => Number(a.n) / Number(a.d);

/** From a JavaScript number that is an integer or a short decimal, or null. */
export function fromNumber(x) {
  if (!Number.isFinite(x)) return null;
  if (Number.isInteger(x)) return q(BigInt(x));
  const s = String(x);
  if (/e/i.test(s)) return null;
  const [i, f = ''] = s.split('.');
  return q(BigInt(i + f), 10n ** BigInt(f.length));
}

/** From MathJSON: integers, ["Rational", n, d], decimal strings {num}, negations. Else null. */
export function fromJson(j) {
  if (typeof j === 'number') return fromNumber(j);
  if (j && typeof j === 'object' && !Array.isArray(j) && typeof j.num === 'string') {
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(j.num.replace(/n$/, ''));
    if (!m) return null;
    const f = m[3] || '';
    return q(BigInt(m[1] + m[2] + f), 10n ** BigInt(f.length));
  }
  if (Array.isArray(j)) {
    if (j[0] === 'Rational' && j.length === 3) {
      const a = fromJson(j[1]); const b = fromJson(j[2]);
      return a && b && !isZero(b) ? div(a, b) : null;
    }
    if (j[0] === 'Negate' && j.length === 2) { const a = fromJson(j[1]); return a && neg(a); }
    if (j[0] === 'Divide' && j.length === 3) {
      const a = fromJson(j[1]); const b = fromJson(j[2]);
      return a && b && !isZero(b) ? div(a, b) : null;
    }
  }
  return null;
}

export function toJson(a) {
  if (a.d === 1n) return Math.abs(Number(a.n)) <= Number.MAX_SAFE_INTEGER ? Number(a.n) : { num: String(a.n) };
  const n = Math.abs(Number(a.n)) <= Number.MAX_SAFE_INTEGER ? Number(a.n) : { num: String(a.n) };
  const d = Number(a.d) <= Number.MAX_SAFE_INTEGER ? Number(a.d) : { num: String(a.d) };
  return ['Rational', n, d];
}

export function toLatex(a) {
  if (a.d === 1n) return String(a.n);
  return `${a.n < 0n ? '-' : ''}\\frac{${babs(a.n)}}{${a.d}}`;
}
