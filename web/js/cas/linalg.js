// Exact linear algebra on rational matrices (arrays of rows of { n, d }
// from rational.js): reduced row echelon form, rank, determinant, inverse,
// null space, linear systems and the characteristic polynomial; plus
// floating-point polynomial roots for eigenvalues that have no exact form.
// Pure module, no engine: the Node tests check it directly.

import { q, ZERO, ONE, isZero, add, sub, mul, div, neg } from './rational.js';

const clone = (M) => M.map((r) => r.slice());
export const dims = (M) => [M.length, M[0]?.length ?? 0];
export const identity = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)));

/** Reduced row echelon form. Returns { R, pivots, rank, swaps }. */
export function rref(M) {
  const R = clone(M);
  const [m, n] = dims(R);
  const pivots = [];
  let row = 0;
  let swaps = 0;
  for (let col = 0; col < n && row < m; col++) {
    let p = row;
    while (p < m && isZero(R[p][col])) p++;
    if (p === m) continue;
    if (p !== row) { [R[p], R[row]] = [R[row], R[p]]; swaps++; }
    const pv = R[row][col];
    for (let j = col; j < n; j++) R[row][j] = div(R[row][j], pv);
    for (let i = 0; i < m; i++) {
      if (i === row || isZero(R[i][col])) continue;
      const f = R[i][col];
      for (let j = col; j < n; j++) R[i][j] = sub(R[i][j], mul(f, R[row][j]));
    }
    pivots.push(col);
    row++;
  }
  return { R, pivots, rank: pivots.length, swaps };
}

export const rank = (M) => rref(M).rank;

/** Determinant by fraction-exact elimination. */
export function det(M) {
  const [m, n] = dims(M);
  if (m !== n) throw new RangeError('The determinant needs a square matrix.');
  const A = clone(M);
  let d = ONE;
  for (let c = 0; c < n; c++) {
    let p = c;
    while (p < n && isZero(A[p][c])) p++;
    if (p === n) return ZERO;
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; d = neg(d); }
    d = mul(d, A[c][c]);
    for (let i = c + 1; i < n; i++) {
      if (isZero(A[i][c])) continue;
      const f = div(A[i][c], A[c][c]);
      for (let j = c; j < n; j++) A[i][j] = sub(A[i][j], mul(f, A[c][j]));
    }
  }
  return d;
}

/** Inverse, or null when the matrix is singular. */
export function inverse(M) {
  const [m, n] = dims(M);
  if (m !== n) throw new RangeError('Only a square matrix has an inverse.');
  const I = identity(n);
  const aug = M.map((r, i) => [...r, ...I[i]]);
  const { R, pivots } = rref(aug);
  if (pivots.length < n || pivots[n - 1] !== n - 1) return null;
  return R.map((r) => r.slice(n));
}

export function matMul(A, B) {
  const [m, k] = dims(A);
  const [k2, n] = dims(B);
  if (k !== k2) throw new RangeError(`These matrices cannot be multiplied: ${m}×${k} times ${k2}×${n}.`);
  return A.map((r) => Array.from({ length: n }, (_, j) => r.reduce((s, a, t) => add(s, mul(a, B[t][j])), ZERO)));
}

/** Basis of the null space (column vectors as arrays). */
export function nullspace(M) {
  const [, n] = dims(M);
  const { R, pivots } = rref(M);
  const free = [];
  for (let j = 0; j < n; j++) if (!pivots.includes(j)) free.push(j);
  return free.map((f) => {
    const v = Array.from({ length: n }, () => ZERO);
    v[f] = ONE;
    pivots.forEach((pc, i) => { v[pc] = neg(R[i][f]); });
    // Clear denominators for a tidier basis vector.
    let l = 1n;
    for (const x of v) l = (l * x.d) / gcdBig(l, x.d);
    return v.map((x) => q(x.n * (l / x.d)));
  });
}
function gcdBig(a, b) { while (b) [a, b] = [b, a % b]; return a < 0n ? -a : a; }

/**
 * Solve A x = b. Returns
 *   { type: 'unique', x }
 *   { type: 'infinite', particular, basis, free }  (free: indices of free unknowns)
 *   { type: 'none' }
 */
export function solveLinear(A, b) {
  const [m, n] = dims(A);
  const aug = A.map((r, i) => [...r, b[i]]);
  const { R, pivots } = rref(aug);
  if (pivots.includes(n)) return { type: 'none' };
  const x = Array.from({ length: n }, () => ZERO);
  pivots.forEach((pc, i) => { x[pc] = R[i][n]; });
  if (pivots.length === n) return { type: 'unique', x };
  const free = [];
  for (let j = 0; j < n; j++) if (!pivots.includes(j)) free.push(j);
  const basis = free.map((f) => {
    const v = Array.from({ length: n }, () => ZERO);
    v[f] = ONE;
    pivots.forEach((pc, i) => { v[pc] = neg(R[i][f]); });
    return v;
  });
  void m;
  return { type: 'infinite', particular: x, basis, free };
}

/**
 * Characteristic polynomial det(λI − A) by the Faddeev–LeVerrier method.
 * Returns coefficients [c0, c1, …, cn] (constant first, cn = 1).
 */
export function charPoly(A) {
  const [n, n2] = dims(A);
  if (n !== n2) throw new RangeError('Eigenvalues need a square matrix.');
  const c = Array(n + 1).fill(ZERO);
  c[n] = ONE;
  let Mk = identity(n).map((r) => r.map(() => ZERO)); // M0 = 0
  for (let k = 1; k <= n; k++) {
    // M_k = A M_{k-1} + c_{n-k+1} I
    const AM = matMul(A, Mk);
    Mk = AM.map((r, i) => r.map((x, j) => (i === j ? add(x, c[n - k + 1]) : x)));
    const AMk = matMul(A, Mk);
    let tr = ZERO;
    for (let i = 0; i < n; i++) tr = add(tr, AMk[i][i]);
    c[n - k] = neg(div(tr, q(k)));
  }
  return c;
}

/** Complex roots of a real polynomial (constant first) by Durand–Kerner, polished by Newton. */
export function polyRoots(coeffs) {
  let a = coeffs.map(Number);
  while (a.length > 1 && a[a.length - 1] === 0) a.pop();
  const n = a.length - 1;
  if (n < 1) return [];
  const lead = a[n];
  a = a.map((x) => x / lead);
  const cm = (x, y) => [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]];
  const cdv = (x, y) => { const d = y[0] * y[0] + y[1] * y[1]; return [(x[0] * y[0] + x[1] * y[1]) / d, (x[1] * y[0] - x[0] * y[1]) / d]; };
  const evalP = (z) => { let r = [1, 0]; for (let k = n - 1; k >= 0; k--) { r = cm(r, z); r[0] += a[k]; } return r; };
  const radius = 1 + Math.max(...a.slice(0, n).map(Math.abs));
  let z = Array.from({ length: n }, (_, k) => {
    const t = (2 * Math.PI * k) / n + 0.4;
    return [radius * 0.9 * Math.cos(t), radius * 0.9 * Math.sin(t)];
  });
  for (let it = 0; it < 500; it++) {
    let delta = 0;
    z = z.map((zi, i) => {
      let den = [1, 0];
      z.forEach((zj, j) => { if (j !== i) den = cm(den, [zi[0] - zj[0], zi[1] - zj[1]]); });
      const step = cdv(evalP(zi), den);
      delta = Math.max(delta, Math.hypot(step[0], step[1]));
      return [zi[0] - step[0], zi[1] - step[1]];
    });
    if (delta < 1e-15 * radius) break;
  }
  // Tiny imaginary parts of real roots are rounding.
  return z.map(([re, im]) => [re, Math.abs(im) < 1e-10 * Math.max(1, Math.abs(re)) ? 0 : im])
    .sort((p, r) => r[0] - p[0] || r[1] - p[1]);
}

/** Floating-point rank with a relative tolerance (for matrices with irrational entries). */
export function numericRank(M, tol = 1e-10) {
  const A = M.map((r) => r.map(Number));
  const [m, n] = [A.length, A[0]?.length ?? 0];
  const scale = Math.max(1e-300, ...A.flat().map(Math.abs));
  let rk = 0;
  for (let c = 0; c < n && rk < m; c++) {
    let p = rk;
    for (let i = rk + 1; i < m; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) <= tol * scale) continue;
    [A[p], A[rk]] = [A[rk], A[p]];
    for (let i = rk + 1; i < m; i++) {
      const f = A[i][c] / A[rk][c];
      for (let j = c; j < n; j++) A[i][j] -= f * A[rk][j];
    }
    rk++;
  }
  return rk;
}
