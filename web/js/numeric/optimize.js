// Optimization (0.5): Brent's method for one variable on an interval,
// BFGS (gradient-based, with a line search) and Nelder–Mead
// (derivative-free) for several variables, and Levenberg–Marquardt for
// nonlinear least-squares curve fitting. Every result reports whether it
// converged, the iterations, function evaluations and the final gradient
// or simplex size. Pure module.

import { solve, inverse, dot } from './la.js';

const GOLD = 0.3819660112501051;

/** Minimum of f on [a, b] by Brent's method. */
export function brentMin(f, a, b, tol = 1e-10) {
  let evals = 0;
  const g = (x) => { evals++; return f(x); };
  let x = a + GOLD * (b - a); let w = x; let v = x;
  let fx = g(x); let fw = fx; let fv = fx;
  let d = 0; let e = 0; let iter = 0;
  for (; iter < 500; iter++) {
    const m = (a + b) / 2;
    const tol1 = tol * Math.abs(x) + 1e-12; const tol2 = 2 * tol1;
    if (Math.abs(x - m) <= tol2 - (b - a) / 2) break;
    let useGolden = true;
    if (Math.abs(e) > tol1) {
      let r = (x - w) * (fx - fv); let q = (x - v) * (fx - fw); let p = (x - v) * q - (x - w) * r;
      q = 2 * (q - r); if (q > 0) p = -p; else q = -q;
      const etemp = e; e = d;
      if (!(Math.abs(p) >= Math.abs(0.5 * q * etemp) || p <= q * (a - x) || p >= q * (b - x))) {
        d = p / q; const u = x + d;
        if (u - a < tol2 || b - u < tol2) d = m >= x ? tol1 : -tol1;
        useGolden = false;
      }
    }
    if (useGolden) { e = (x >= m ? a : b) - x; d = GOLD * e; }
    const u = Math.abs(d) >= tol1 ? x + d : x + (d > 0 ? tol1 : -tol1);
    const fu = g(u);
    if (fu <= fx) {
      if (u >= x) a = x; else b = x;
      v = w; fv = fw; w = x; fw = fx; x = u; fx = fu;
    } else {
      if (u < x) a = u; else b = u;
      if (fu <= fw || w === x) { v = w; fv = fw; w = u; fw = fu; } else if (fu <= fv || v === x || v === w) { v = u; fv = fu; }
    }
  }
  // An end of the interval may be lower than the interior minimum.
  const fa = f(a); const fb = f(b);
  let atEnd = '';
  if (fa < fx) { x = a; fx = fa; atEnd = 'left'; }
  if (fb < fx) { x = b; fx = fb; atEnd = 'right'; }
  return { x, fx, iterations: iter, evaluations: evals + 2, converged: iter < 500, bracket: (b - a) / 2, atEnd };
}

/** Central-difference gradient. */
export function numGrad(f, x) {
  return x.map((xi, i) => {
    const h = 1e-6 * Math.max(1, Math.abs(xi));
    const a = x.slice(); const b = x.slice(); a[i] += h; b[i] -= h;
    return (f(a) - f(b)) / (2 * h);
  });
}

/** BFGS with a backtracking (Armijo) line search. grad may be null (numeric). */
export function bfgs(f, x0, grad, { gtol = 1e-8, maxIter = 2000 } = {}) {
  let evals = 0; let gevals = 0;
  const F = (x) => { evals++; return f(x); };
  const G = grad ? (x) => { gevals++; return grad(x); } : (x) => { gevals++; evals += 2 * x.length; return numGrad(f, x); };
  const n = x0.length;
  let x = x0.slice(); let fx = F(x); let g = G(x);
  let H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));
  let iter = 0;
  const path = [x.slice()];
  for (; iter < maxIter; iter++) {
    const gn = Math.max(...g.map(Math.abs));
    if (gn <= gtol * Math.max(1, Math.abs(fx))) break;
    let p = H.map((r) => -dot(r, g));
    let slope = dot(g, p);
    if (!(slope < 0)) { H = H.map((r, i) => r.map((_, j) => (i === j ? 1 : 0))); p = g.map((v) => -v); slope = dot(g, p); }
    let t = 1; let xn; let fn;
    for (let k = 0; k < 60; k++) {
      xn = x.map((v, i) => v + t * p[i]); fn = F(xn);
      if (Number.isFinite(fn) && fn <= fx + 1e-4 * t * slope) break;
      t *= 0.5;
    }
    if (!(fn <= fx)) break; // no descent possible
    const gnew = G(xn);
    const s = xn.map((v, i) => v - x[i]); const yv = gnew.map((v, i) => v - g[i]);
    const sy = dot(s, yv);
    if (sy > 1e-12 * Math.hypot(...s) * Math.hypot(...yv)) {
      const Hy = H.map((r) => dot(r, yv));
      const yHy = dot(yv, Hy);
      const rho = 1 / sy;
      H = H.map((r, i) => r.map((hij, j) => hij + (1 + yHy * rho) * rho * s[i] * s[j] - rho * (Hy[i] * s[j] + s[i] * Hy[j])));
    }
    const change = Math.abs(fx - fn);
    x = xn; fx = fn; g = gnew;
    path.push(x.slice());
    if (change <= 1e-16 * Math.max(1, Math.abs(fx)) && Math.max(...s.map(Math.abs)) <= 1e-14 * Math.max(1, ...x.map(Math.abs))) break;
  }
  const gnorm = Math.hypot(...g);
  return { x, fx, gradNorm: gnorm, iterations: iter, evaluations: evals, gradientEvaluations: gevals, converged: Math.max(...g.map(Math.abs)) <= Math.max(1e-6, gtol * Math.max(1, Math.abs(fx)) * 10), path };
}

/** Nelder–Mead simplex search (derivative-free). */
export function nelderMead(f, x0, { xtol = 1e-10, ftol = 1e-12, maxIter = 20000 } = {}) {
  const n = x0.length;
  let evals = 0;
  const F = (x) => { evals++; const v = f(x); return Number.isFinite(v) ? v : Infinity; };
  let S = [x0.slice()];
  for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] = p[i] !== 0 ? p[i] * 1.05 : 0.00025; S.push(p); }
  let fs = S.map(F);
  let iter = 0;
  for (; iter < maxIter; iter++) {
    const ord = fs.map((v, i) => i).sort((a, b) => fs[a] - fs[b]);
    S = ord.map((i) => S[i]); fs = ord.map((i) => fs[i]);
    const size = Math.max(...S.slice(1).map((p) => Math.max(...p.map((v, i) => Math.abs(v - S[0][i])))));
    if (size <= xtol * Math.max(1, ...S[0].map(Math.abs)) && Math.abs(fs[n] - fs[0]) <= ftol * Math.max(1, Math.abs(fs[0]))) break;
    const c = new Array(n).fill(0);
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) c[i] += S[k][i] / n;
    const at = (t) => c.map((v, i) => v + t * (S[n][i] - v));
    const xr = at(-1); const fr = F(xr);
    if (fr < fs[0]) {
      const xe = at(-2); const fe = F(xe);
      if (fe < fr) { S[n] = xe; fs[n] = fe; } else { S[n] = xr; fs[n] = fr; }
    } else if (fr < fs[n - 1]) { S[n] = xr; fs[n] = fr; } else {
      const outside = fr < fs[n];
      const xc = at(outside ? -0.5 : 0.5); const fc = F(xc);
      if (fc < (outside ? fr : fs[n])) { S[n] = xc; fs[n] = fc; } else {
        for (let k = 1; k <= n; k++) { S[k] = S[k].map((v, i) => S[0][i] + 0.5 * (v - S[0][i])); fs[k] = F(S[k]); }
      }
    }
  }
  const best = fs.indexOf(Math.min(...fs));
  const size = Math.max(...S.map((p) => Math.max(...p.map((v, i) => Math.abs(v - S[best][i])))));
  return { x: S[best], fx: fs[best], iterations: iter, evaluations: evals, simplexSize: size, converged: iter < maxIter };
}

/**
 * Levenberg–Marquardt for min Σ r_i(p)². resid(p) returns the residual
 * vector. Returns { p, ssr, iterations, converged, covariance (JᵀJ)⁻¹·s² }.
 */
export function levenbergMarquardt(resid, p0, { maxIter = 500, tol = 1e-12 } = {}) {
  let p = p0.slice();
  let r = resid(p); let evals = 1;
  if (!r.every(Number.isFinite)) return { converged: false, p, reason: 'The model has no value at the starting guess. Try another guess.' };
  const ss = (v) => v.reduce((s, x) => s + x * x, 0);
  let cost = ss(r);
  let lambda = 1e-3;
  const m = r.length; const n = p.length;
  const jac = (pp, rr) => {
    const J = Array.from({ length: m }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const h = 1e-7 * Math.max(1, Math.abs(pp[j]));
      const q = pp.slice(); q[j] += h;
      const rq = resid(q); evals++;
      for (let i = 0; i < m; i++) J[i][j] = (rq[i] - rr[i]) / h;
    }
    return J;
  };
  let J = jac(p, r);
  let iter = 0; let converged = false;
  for (; iter < maxIter; iter++) {
    const JtJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (__, b) => { let s = 0; for (let i = 0; i < m; i++) s += J[i][a] * J[i][b]; return s; }));
    const Jtr = Array.from({ length: n }, (_, a) => { let s = 0; for (let i = 0; i < m; i++) s += J[i][a] * r[i]; return s; });
    if (Math.max(...Jtr.map(Math.abs)) <= tol * Math.max(1, cost)) { converged = true; break; }
    let improved = false;
    for (let tries = 0; tries < 30; tries++) {
      const Aug = JtJ.map((row, a) => row.map((v, b) => (a === b ? v + lambda * Math.max(v, 1e-12) : v)));
      const step = solve(Aug, Jtr.map((v) => -v));
      if (!step) { lambda *= 10; continue; }
      const pn = p.map((v, i) => v + step[i]);
      const rn = resid(pn); evals++;
      const cn = rn.every(Number.isFinite) ? ss(rn) : Infinity;
      if (cn < cost) {
        const rel = (cost - cn) / Math.max(cost, 1e-300);
        const small = Math.max(...step.map((s, i) => Math.abs(s) / Math.max(1e-12, Math.abs(pn[i]))));
        p = pn; r = rn; cost = cn; lambda = Math.max(lambda / 10, 1e-12); improved = true;
        J = jac(p, r);
        if (rel < tol || small < 1e-12) converged = true;
        break;
      }
      lambda *= 10;
    }
    if (!improved) { converged = cost < Infinity; break; }
    if (converged) break;
  }
  // Covariance of the parameters, as scipy.optimize.curve_fit reports it.
  const JtJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (__, b) => { let s = 0; for (let i = 0; i < m; i++) s += J[i][a] * J[i][b]; return s; }));
  const inv = inverse(JtJ);
  const s2 = m > n ? cost / (m - n) : NaN;
  const covariance = inv ? inv.map((row) => row.map((v) => v * s2)) : null;
  return { p, ssr: cost, iterations: iter, evaluations: evals, converged, covariance };
}
