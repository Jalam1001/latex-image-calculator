// Interpolation (0.5): the interpolating polynomial through given points
// (Newton's divided differences; exact fractions when every point is
// rational) and the natural cubic spline. Pure module.

import * as Q from '../cas/rational.js';

/**
 * Interpolating polynomial through (x_i, y_i). With rational points
 * (Q values) the coefficients are exact. Returns coefficients c0 … c_{n-1}
 * of c0 + c1 x + … as Q values (exact) or numbers.
 */
export function polyInterp(xs, ys) {
  const n = xs.length;
  if (n < 1) throw new Error('Give at least one point.');
  const exact = xs.every((v) => typeof v === 'object') && ys.every((v) => typeof v === 'object');
  const A = exact ? { add: Q.add, sub: Q.sub, mul: Q.mul, div: Q.div, zero: Q.ZERO, isZero: Q.isZero, eq: Q.eq }
    : { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b, zero: 0, isZero: (a) => a === 0, eq: (a, b) => a === b };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (A.eq(xs[i], xs[j])) throw new Error('Two points have the same x value, so no function passes through both.');
  }
  // Divided differences.
  const c = [...ys];
  for (let j = 1; j < n; j++) {
    for (let i = n - 1; i >= j; i--) c[i] = A.div(A.sub(c[i], c[i - 1]), A.sub(xs[i], xs[i - j]));
  }
  // Newton form to power basis.
  let poly = [c[n - 1]];
  for (let k = n - 2; k >= 0; k--) {
    // poly = poly·(x − x_k) + c_k
    const next = new Array(poly.length + 1).fill(A.zero);
    for (let i = 0; i < poly.length; i++) {
      next[i + 1] = A.add(next[i + 1], poly[i]);
      next[i] = A.sub(next[i], A.mul(poly[i], xs[k]));
    }
    next[0] = A.add(next[0], c[k]);
    poly = next;
  }
  while (poly.length > 1 && A.isZero(poly[poly.length - 1])) poly.pop();
  return { coef: poly, exact };
}

/** Natural cubic spline through sorted points. Returns { eval(x), d1(x), second }. */
export function naturalSpline(xs, ys) {
  const n = xs.length;
  if (n < 3) throw new Error('A cubic spline needs at least 3 points.');
  const idx = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
  const x = idx.map((i) => xs[i]); const y = idx.map((i) => ys[i]);
  for (let i = 1; i < n; i++) if (x[i] === x[i - 1]) throw new Error('Two points have the same x value.');
  const h = x.slice(1).map((v, i) => v - x[i]);
  // Tridiagonal system for the second derivatives M_1 … M_{n-2}.
  const m = n - 2;
  const sub = new Array(m).fill(0); const diag = new Array(m).fill(0); const sup = new Array(m).fill(0); const rhs = new Array(m).fill(0);
  for (let i = 0; i < m; i++) {
    sub[i] = h[i]; diag[i] = 2 * (h[i] + h[i + 1]); sup[i] = h[i + 1];
    rhs[i] = 6 * ((y[i + 2] - y[i + 1]) / h[i + 1] - (y[i + 1] - y[i]) / h[i]);
  }
  for (let i = 1; i < m; i++) { const w = sub[i] / diag[i - 1]; diag[i] -= w * sup[i - 1]; rhs[i] -= w * rhs[i - 1]; }
  const M = new Array(n).fill(0);
  for (let i = m - 1; i >= 0; i--) M[i + 1] = (rhs[i] - (i + 1 < m ? sup[i] * M[i + 2] : 0)) / diag[i];
  const seg = (t) => {
    let i = 0; let lo = 0; let hi = n - 2;
    if (t <= x[0]) i = 0; else if (t >= x[n - 1]) i = n - 2; else {
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (x[mid] <= t) lo = mid; else hi = mid - 1; }
      i = lo;
    }
    return i;
  };
  const evalAt = (t) => {
    const i = seg(t); const hi = h[i];
    const a = (x[i + 1] - t) / hi; const b = (t - x[i]) / hi;
    return a * y[i] + b * y[i + 1] + ((a ** 3 - a) * M[i] + (b ** 3 - b) * M[i + 1]) * hi * hi / 6;
  };
  const d1 = (t) => {
    const i = seg(t); const hi = h[i];
    const a = (x[i + 1] - t) / hi; const b = (t - x[i]) / hi;
    return (y[i + 1] - y[i]) / hi + (-(3 * a * a - 1) * M[i] + (3 * b * b - 1) * M[i + 1]) * hi / 6;
  };
  return { eval: evalAt, d1, second: M, x, y };
}
