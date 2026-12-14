// Small dense linear algebra in double precision for the numerical
// modules (0.5): Gaussian elimination with partial pivoting, Householder
// QR least squares, and helpers. The exact (rational) matrix code of 0.4
// lives in ../cas/linalg.js. Pure module.

export const zeros = (n, m) => Array.from({ length: n }, () => new Array(m).fill(0));
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export const norm = (a) => Math.hypot(...a);
export const norm2 = (a) => { let s = 0; for (const v of a) s += v * v; return Math.sqrt(s); };

/** Solve A x = b (A square) by Gaussian elimination with partial pivoting; null when singular. */
export function solve(A, b) {
  const n = A.length;
  const M = A.map((r, i) => [...r, b[i]]);
  let scale = 0;
  for (const r of A) for (const v of r) scale = Math.max(scale, Math.abs(v));
  const tol = (scale || 1) * n * 1e-14;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) <= tol) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f === 0) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** Inverse of a square matrix, or null. */
export function inverse(A) {
  const n = A.length;
  const cols = [];
  for (let j = 0; j < n; j++) {
    const e = new Array(n).fill(0); e[j] = 1;
    const c = solve(A, e);
    if (!c) return null;
    cols.push(c);
  }
  return A.map((_, i) => cols.map((c) => c[i]));
}

/**
 * Least squares min ‖A x − b‖ by Householder QR. A is m×n with m ≥ n.
 * Returns { x, residual, rank, cond, R } (R is the n×n upper triangle).
 */
export function lstsq(A, b) {
  const m = A.length; const n = A[0].length;
  const R = A.map((r) => [...r]);
  const y = [...b];
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k; i < m; i++) s += R[i][k] * R[i][k];
    const alpha = R[k][k] > 0 ? -Math.sqrt(s) : Math.sqrt(s);
    if (alpha === 0) continue;
    const v = new Array(m).fill(0);
    v[k] = R[k][k] - alpha;
    for (let i = k + 1; i < m; i++) v[i] = R[i][k];
    const vv = v.reduce((t, x) => t + x * x, 0);
    if (vv === 0) continue;
    for (let j = k; j < n; j++) {
      let d = 0;
      for (let i = k; i < m; i++) d += v[i] * R[i][j];
      const f = 2 * d / vv;
      for (let i = k; i < m; i++) R[i][j] -= f * v[i];
    }
    let d = 0;
    for (let i = k; i < m; i++) d += v[i] * y[i];
    const f = 2 * d / vv;
    for (let i = k; i < m; i++) y[i] -= f * v[i];
  }
  let dmax = 0; let dmin = Infinity;
  for (let k = 0; k < n; k++) { const a = Math.abs(R[k][k]); dmax = Math.max(dmax, a); dmin = Math.min(dmin, a); }
  const tol = Math.max(m, n) * 2.2e-16 * dmax;
  let rank = 0;
  for (let k = 0; k < n; k++) if (Math.abs(R[k][k]) > tol) rank++;
  const x = new Array(n).fill(0);
  if (rank === n) {
    for (let r = n - 1; r >= 0; r--) {
      let s = y[r];
      for (let k = r + 1; k < n; k++) s -= R[r][k] * x[k];
      x[r] = s / R[r][r];
    }
  }
  let res = 0;
  for (let i = n; i < m; i++) res += y[i] * y[i];
  return { x, residual: Math.sqrt(res), rank, cond: dmin > 0 ? dmax / dmin : Infinity, R: R.slice(0, n).map((r) => r.slice(0, n)) };
}

/** (RᵀR)⁻¹ from the R of a QR factorization: the covariance shape of least squares. */
export function rtrInverse(R) {
  const n = R.length;
  // Rinv by back substitution, then Rinv Rinvᵀ.
  const Ri = zeros(n, n);
  for (let j = 0; j < n; j++) {
    Ri[j][j] = 1 / R[j][j];
    for (let i = j - 1; i >= 0; i--) {
      let s = 0;
      for (let k = i + 1; k <= j; k++) s += R[i][k] * Ri[k][j];
      Ri[i][j] = -s / R[i][i];
    }
  }
  const C = zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let s = 0;
    for (let k = 0; k < n; k++) s += Ri[i][k] * Ri[j][k];
    C[i][j] = s;
  }
  return C;
}
