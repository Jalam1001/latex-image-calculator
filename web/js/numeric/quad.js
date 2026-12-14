// Numerical calculus (0.5): adaptive Gauss–Kronrod integration (with
// infinite limits and integrable end-point singularities), the composite
// trapezoidal and Simpson rules with a Richardson error estimate,
// numerical differentiation by Richardson extrapolation (Ridders), and
// finite and infinite series. Every result carries an error estimate and
// a convergence flag. Pure module.

import { fsum } from './stats.js';

// Gauss–Kronrod 7–15 nodes and weights (QUADPACK qk15).
const XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0];
const WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
const WG = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327];

function gk15(f, a, b) {
  const c = (a + b) / 2; const h = (b - a) / 2;
  const fc = f(c);
  let resk = fc * WGK[7]; let resg = fc * WG[3];
  let resabs = Math.abs(resk);
  for (let j = 0; j < 7; j++) {
    const x = h * XGK[j];
    const f1 = f(c - x); const f2 = f(c + x);
    resk += WGK[j] * (f1 + f2);
    resabs += WGK[j] * (Math.abs(f1) + Math.abs(f2));
    if (j % 2 === 1) resg += WG[(j - 1) / 2] * (f1 + f2);
  }
  const mean = resk / 2;
  let resasc = WGK[7] * Math.abs(fc - mean);
  for (let j = 0; j < 7; j++) {
    const x = h * XGK[j];
    resasc += WGK[j] * (Math.abs(f(c - x) - mean) + Math.abs(f(c + x) - mean));
  }
  const result = resk * h;
  resabs *= Math.abs(h); resasc *= Math.abs(h);
  let err = Math.abs((resk - resg) * h);
  if (resasc !== 0 && err !== 0) err = resasc * Math.min(1, (200 * err / resasc) ** 1.5);
  if (resabs > 2.2e-308 / (50 * 2.2e-16)) err = Math.max(50 * 2.2e-16 * resabs, err);
  return { result, err, a, b, floor: 50 * 2.2e-16 * resabs };
}

/**
 * Adaptive integral of f over [a, b]; a and b may be ±Infinity.
 * Returns { value, errorEstimate, evaluations, intervals, converged, reason }.
 */
export function integrate(f, a, b, { tol = 1e-10, absTol = 1e-14, limit = 2000 } = {}) {
  if (a === b) return { value: 0, errorEstimate: 0, evaluations: 0, intervals: 0, converged: true };
  if (a > b) { const r = integrate(f, b, a, { tol, absTol, limit }); return { ...r, value: -r.value }; }
  let g = f; let lo = a; let hi = b; let transform = '';
  if (a === -Infinity && b === Infinity) {
    g = (t) => { const d = 1 - t * t; return f(t / d) * (1 + t * t) / (d * d); };
    lo = -1; hi = 1; transform = 'x = t/(1 − t²)';
  } else if (b === Infinity) {
    g = (t) => { const d = 1 - t; return f(a + t / d) / (d * d); };
    lo = 0; hi = 1; transform = 'x = a + t/(1 − t)';
  } else if (a === -Infinity) {
    g = (t) => { const d = 1 - t; return f(b - t / d) / (d * d); };
    lo = 0; hi = 1; transform = 'x = b − t/(1 − t)';
  }
  let evals = 0;
  const h = (x) => { evals++; const v = g(x); return Number.isFinite(v) ? v : (Number.isNaN(v) ? NaN : v); };
  const first = gk15(h, lo, hi);
  const heap = [first];
  let total = first.result; let errSum = first.err;
  let bad = !Number.isFinite(total);
  // The goal: the requested accuracy, or the rounding limit of double
  // precision. Without the second, an integral whose true value is 0 (an odd
  // function on a symmetric interval) can never meet a relative tolerance.
  let floorSum = first.floor;
  const goal = () => Math.max(absTol, tol * Math.abs(total), 2 * floorSum);
  while (!bad && errSum > goal() && heap.length < limit) {
    // Split the interval with the largest error.
    let k = 0;
    for (let i = 1; i < heap.length; i++) if (heap[i].err > heap[k].err) k = i;
    const s = heap[k];
    const m = (s.a + s.b) / 2;
    if (!(m > s.a && m < s.b)) break; // cannot split further in double precision
    const l = gk15(h, s.a, m); const r = gk15(h, m, s.b);
    heap[k] = l; heap.push(r);
    total = fsum(heap.map((x) => x.result));
    errSum = fsum(heap.map((x) => x.err));
    floorSum = fsum(heap.map((x) => x.floor));
    if (!Number.isFinite(total)) bad = true;
  }
  const converged = !bad && errSum <= goal() * 1.0000001;
  let reason = '';
  if (bad) reason = 'The integrand has no finite value somewhere in the interval, or the integral diverges.';
  else if (!converged) reason = `The error estimate did not reach the tolerance after ${heap.length} subintervals: the integral may diverge or have a strong singularity.`;
  return { value: total, errorEstimate: errSum, evaluations: evals, intervals: heap.length, converged, reason, transform };
}

/** Composite trapezoidal rule with n subintervals; error estimated from 2n (Richardson). */
export function trapezoid(f, a, b, n = 100) {
  n = Math.max(1, Math.round(n));
  const T = (m) => { const hh = (b - a) / m; const ys = [0.5 * f(a), 0.5 * f(b)]; for (let i = 1; i < m; i++) ys.push(f(a + i * hh)); return hh * fsum(ys); };
  // Error of T(n) estimated from T(2n): T(n) − I ≈ (T(n) − T(2n))·4/3.
  const t1 = T(n); const t2 = T(2 * n);
  return { value: t1, errorEstimate: Math.abs(t1 - t2) * 4 / 3, richardson: t2 + (t2 - t1) / 3, n, evaluations: 3 * n + 2 };
}

/** Composite Simpson rule with n (even) subintervals; error estimated from 2n. */
export function simpson(f, a, b, n = 100) {
  n = Math.max(2, Math.round(n));
  if (n % 2) throw new RangeError('Simpson needs an even number of subintervals.');
  const S = (m) => {
    const hh = (b - a) / m; const ys = [f(a), f(b)];
    for (let i = 1; i < m; i++) ys.push((i % 2 ? 4 : 2) * f(a + i * hh));
    return hh / 3 * fsum(ys);
  };
  // Error of S(n) estimated from S(2n): S(n) − I ≈ (S(n) − S(2n))·16/15.
  const s1 = S(n); const s2 = S(2 * n);
  return { value: s1, errorEstimate: Math.abs(s1 - s2) * 16 / 15, richardson: s2 + (s2 - s1) / 15, n, evaluations: 3 * n + 2 };
}

/**
 * Derivative of order 1 or 2 at x by Richardson extrapolation of central
 * differences (Ridders' method). Returns { value, errorEstimate }.
 */
export function derivative(f, x, order = 1) {
  const CON = 1.4; const CON2 = CON * CON; const NTAB = 12;
  let h = (order === 1 ? 0.1 : 0.4) * Math.max(1, Math.abs(x));
  const D = (hh) => (order === 1 ? (f(x + hh) - f(x - hh)) / (2 * hh) : (f(x + hh) - 2 * f(x) + f(x - hh)) / (hh * hh));
  const a = Array.from({ length: NTAB }, () => new Array(NTAB).fill(0));
  a[0][0] = D(h);
  let err = Infinity; let ans = a[0][0];
  for (let i = 1; i < NTAB; i++) {
    h /= CON;
    a[0][i] = D(h);
    let fac = CON2;
    for (let j = 1; j <= i; j++) {
      a[j][i] = (a[j - 1][i] * fac - a[j - 1][i - 1]) / (fac - 1);
      fac *= CON2;
      const errt = Math.max(Math.abs(a[j][i] - a[j - 1][i]), Math.abs(a[j][i] - a[j - 1][i - 1]));
      if (errt <= err) { err = errt; ans = a[j][i]; }
    }
    if (Math.abs(a[i][i] - a[i - 1][i - 1]) >= 2 * err) break;
  }
  return { value: ans, errorEstimate: err, converged: Number.isFinite(ans) && err <= 1e-6 * Math.max(1, Math.abs(ans)) };
}

/**
 * Σ f(k) for k = a … b (b may be Infinity). Finite sums are added exactly
 * term by term (compensated). Infinite series: direct summation when the
 * terms fall fast, the Cohen–Villegas–Zagier method for alternating
 * series, and the Euler–Maclaurin tail otherwise.
 */
export function series(f, a, b) {
  if (b !== Infinity) {
    const n = b - a + 1;
    if (n > 1e7) return { converged: false, reason: 'More than ten million terms: use an infinite series or a closed form.' };
    const terms = [];
    for (let k = a; k <= b; k++) terms.push(f(k));
    const value = fsum(terms);
    return { value, errorEstimate: Math.abs(value) * 1e-15, terms: n, method: 'Direct sum', converged: Number.isFinite(value) };
  }
  const first = [];
  for (let k = a; k < a + 40; k++) first.push(f(k));
  if (!first.every(Number.isFinite)) return { converged: false, reason: 'A term of the series has no finite value.' };
  // Direct summation while the terms shrink fast.
  {
    // Running Neumaier sum, so each step costs O(1).
    const terms = []; let k = a; let small = 0; let sum = 0; let comp = 0;
    for (; k < a + 100000; k++) {
      const t = f(k); terms.push(t);
      const u = sum + t;
      comp += Math.abs(sum) >= Math.abs(t) ? (sum - u) + t : (t - u) + sum;
      sum = u;
      const s = Math.abs(sum + comp);
      if (!Number.isFinite(t)) break;
      if (Math.abs(t) <= 1e-17 * s || t === 0) { if (++small >= 3) break; } else small = 0;
    }
    if (small >= 3) {
      // Geometric decay was reached: the remainder is below rounding.
      const value = fsum(terms);
      return { value, errorEstimate: Math.abs(value) * 2e-16, terms: terms.length, method: 'Direct sum (terms fall below rounding)', converged: true };
    }
  }
  const signs = first.map(Math.sign);
  const alternating = signs.slice(5).every((s, i) => s !== 0 && s === -signs[i + 4]);
  if (alternating) {
    // Cohen–Villegas–Zagier acceleration on b_k = |f(a + k)|.
    const cvz = (n) => {
      let d = (3 + Math.sqrt(8)) ** n; d = (d + 1 / d) / 2;
      let bb = -1; let c = -d; let s = 0;
      const s0 = Math.sign(f(a));
      for (let k = 0; k < n; k++) {
        c = bb - c;
        s += c * Math.abs(f(a + k));
        bb = (k + n) * (k - n) * bb / ((k + 0.5) * (k + 1));
      }
      return s0 * s / d;
    };
    const v1 = cvz(30); const v2 = cvz(40);
    const err = Math.abs(v2 - v1) + 4e-16 * Math.abs(v2);
    return { value: v2, errorEstimate: err, terms: 40, method: 'Alternating series (Cohen–Villegas–Zagier acceleration)', converged: Number.isFinite(v2) && err < 1e-8 * Math.max(1, Math.abs(v2)) };
  }
  // Same sign from some point on: Euler–Maclaurin tail.
  const tail = (N) => {
    const head = []; for (let k = a; k < N; k++) head.push(f(k));
    const I = integrate(f, N, Infinity, { tol: 1e-13 });
    if (!I.converged) return null;
    const d1 = derivative(f, N, 1).value;
    const h3 = 1e-2 * Math.max(1, N);
    const d3 = (f(N + 2 * h3) - 2 * f(N + h3) + 2 * f(N - h3) - f(N - 2 * h3)) / (2 * h3 ** 3);
    return { value: fsum(head) + I.value + f(N) / 2 - d1 / 12 + d3 / 720, intErr: I.errorEstimate };
  };
  const big = Math.abs(f(a + 100000)); const mid = Math.abs(f(a + 100));
  if (!(big < mid)) {
    return { converged: false, reason: 'The terms do not get smaller, so the series diverges.' };
  }
  const t1 = tail(a + 30); const t2 = tail(a + 60);
  if (!t1 || !t2) return { converged: false, reason: 'The series diverges or converges too slowly to sum (the integral of its tail does not converge).' };
  const err = Math.abs(t2.value - t1.value) + t2.intErr + 4e-16 * Math.abs(t2.value);
  return { value: t2.value, errorEstimate: err, terms: 60, method: 'Euler–Maclaurin tail estimate', converged: err < 1e-6 * Math.max(1, Math.abs(t2.value)) };
}
