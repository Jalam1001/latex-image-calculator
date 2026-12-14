// Ordinary differential equations (0.5): Euler's method, the classical
// fourth-order Runge–Kutta method and adaptive Runge–Kutta (Dormand–Prince
// 5(4), the method of SciPy's RK45 and MATLAB's ode45).
//
// A problem is a first-order system y′ = F(t, y) with y(t0) = y0. Higher
// orders are reduced to systems by the command layer. Every solver returns
// the solution at the steps it took and a report: steps, rejected steps,
// function evaluations, and an estimated global error at the end found by
// solving again more finely. Pure module.

const MAX_STEPS = 200000;

function axpy(y, h, k) { const out = new Array(y.length); for (let i = 0; i < y.length; i++) out[i] = y[i] + h * k[i]; return out; }

function finite(y) { for (const v of y) if (!Number.isFinite(v)) return false; return true; }

/** Fixed-step Euler or RK4 from t0 to t1 with step h. */
export function fixedStep(F, t0, y0, t1, h, method = 'rk4') {
  const n = Math.max(1, Math.ceil(Math.abs(t1 - t0) / Math.abs(h) - 1e-9));
  if (n > MAX_STEPS) return { ok: false, reason: `That step size needs ${n} steps; the limit is ${MAX_STEPS}. Use a larger step.` };
  const hh = (t1 - t0) / n;
  const ts = [t0]; const ys = [y0.slice()];
  let t = t0; let y = y0.slice(); let evals = 0;
  for (let k = 0; k < n; k++) {
    if (method === 'euler') {
      const k1 = F(t, y); evals++;
      y = axpy(y, hh, k1);
    } else {
      const k1 = F(t, y);
      const k2 = F(t + hh / 2, axpy(y, hh / 2, k1));
      const k3 = F(t + hh / 2, axpy(y, hh / 2, k2));
      const k4 = F(t + hh, axpy(y, hh, k3));
      evals += 4;
      y = y.map((v, i) => v + hh / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    }
    t = t0 + (k + 1) * hh;
    if (!finite(y)) return { ok: false, reason: `The solution blew up near t = ${t.toPrecision(6)} (it became infinite). Try a smaller step or a shorter interval.`, ts, ys };
    ts.push(t); ys.push(y);
  }
  return { ok: true, ts, ys, steps: n, rejected: 0, evaluations: evals, h: hh };
}

// Dormand–Prince 5(4) coefficients.
const C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
const A = [
  [],
  [1 / 5],
  [3 / 40, 9 / 40],
  [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
];
const B = [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0];
const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40]; // B − B*

/** Adaptive Dormand–Prince 5(4) with relative tolerance rtol and absolute tolerance atol. */
export function dopri5(F, t0, y0, t1, { rtol = 1e-8, atol = 1e-10, hmax = Infinity } = {}) {
  const dir = Math.sign(t1 - t0) || 1;
  const n = y0.length;
  let t = t0; let y = y0.slice();
  let k1 = F(t, y); let evals = 1;
  // Initial step (Hairer's heuristic).
  const sc0 = y.map((v) => atol + rtol * Math.abs(v));
  const d0 = Math.hypot(...y.map((v, i) => v / sc0[i])) / Math.sqrt(n);
  const d1 = Math.hypot(...k1.map((v, i) => v / sc0[i])) / Math.sqrt(n);
  let h = d0 < 1e-5 || d1 < 1e-5 ? 1e-6 : 0.01 * d0 / d1;
  h = Math.min(h, Math.abs(t1 - t0), hmax) * dir;
  const ts = [t]; const ys = [y.slice()];
  let steps = 0; let rejected = 0;
  while ((t1 - t) * dir > 1e-14 * Math.max(1, Math.abs(t1))) {
    if (steps + rejected > MAX_STEPS) return { ok: false, reason: `More than ${MAX_STEPS} steps: the problem may be stiff or the solution may blow up. Try a shorter interval or a looser tolerance.`, ts, ys };
    if ((t + h - t1) * dir > 0) h = t1 - t;
    const k = [k1];
    for (let s = 1; s < 7; s++) {
      const yi = y.slice();
      for (let j = 0; j < s; j++) { const a = A[s][j]; if (a) for (let i = 0; i < n; i++) yi[i] += h * a * k[j][i]; }
      k.push(F(t + C[s] * h, yi));
    }
    evals += 6;
    const yn = y.slice();
    for (let s = 0; s < 6; s++) { const b = B[s]; if (b) for (let i = 0; i < n; i++) yn[i] += h * b * k[s][i]; }
    let err = 0;
    for (let i = 0; i < n; i++) {
      let e = 0;
      for (let s = 0; s < 7; s++) e += E[s] * k[s][i];
      e *= h;
      const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(yn[i]));
      err += (e / sc) ** 2;
    }
    err = Math.sqrt(err / n);
    if (!Number.isFinite(err)) {
      if (Math.abs(h) < 1e-12 * Math.max(1, Math.abs(t))) return { ok: false, reason: `The solution blew up near t = ${t.toPrecision(6)}.`, ts, ys };
      h /= 10; rejected++; continue;
    }
    if (err <= 1) {
      t += h; y = yn; k1 = k[6]; // first-same-as-last
      steps++;
      ts.push(t); ys.push(y.slice());
      h *= Math.min(5, Math.max(0.2, 0.9 * err ** -0.2));
    } else {
      rejected++;
      h *= Math.max(0.2, 0.9 * err ** -0.2);
      if (Math.abs(h) < 1e-14 * Math.max(1, Math.abs(t))) return { ok: false, reason: `The step size became too small near t = ${t.toPrecision(6)}: the solution may have a singularity there.`, ts, ys };
    }
    if (Math.abs(h) > hmax) h = hmax * dir;
  }
  return { ok: true, ts, ys, steps, rejected, evaluations: evals };
}

/**
 * Solve with `method` ('rk45', 'rk4' or 'euler') and estimate the global
 * error at t1: RK45 is solved again with a tolerance 1000 times smaller;
 * fixed-step methods again with half the step, using Richardson's rule
 * (error ≈ |y_h − y_{h/2}| / (2^p − 1), p = 1 for Euler and 4 for RK4).
 */
export function solveIVP(F, t0, y0, t1, { method = 'rk45', h, rtol = 1e-8, atol = 1e-10 } = {}) {
  let evalsF = 0;
  const G = (t, y) => { evalsF++; return F(t, y); };
  if (method === 'rk45') {
    const r = dopri5(G, t0, y0, t1, { rtol, atol });
    if (!r.ok) return r;
    const fine = dopri5(F, t0, y0, t1, { rtol: rtol / 1000, atol: atol / 1000 });
    const yEnd = r.ys[r.ys.length - 1];
    const err = fine.ok ? Math.max(...yEnd.map((v, i) => Math.abs(v - fine.ys[fine.ys.length - 1][i]))) : NaN;
    return { ...r, errorEstimate: err, method, rtol, atol };
  }
  const step = h ?? (t1 - t0) / (method === 'euler' ? 1000 : 100);
  const r = fixedStep(G, t0, y0, t1, step, method);
  if (!r.ok) return r;
  const half = fixedStep(F, t0, y0, t1, r.h / 2, method);
  const p = method === 'euler' ? 1 : 4;
  const yEnd = r.ys[r.ys.length - 1];
  const err = half.ok ? Math.max(...yEnd.map((v, i) => Math.abs(v - half.ys[half.ys.length - 1][i]) * 2 ** p / (2 ** p - 1))) : NaN;
  return { ...r, errorEstimate: err, method };
}
