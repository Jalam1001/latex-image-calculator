// Root finding (0.5): bisection, Newton–Raphson and the secant method.
// Each returns the root with its convergence report: whether it
// converged, the iteration count, the residual |f(x)|, an error estimate
// and the iterates (for the table under the result). Pure module.

const MAX_ITER = 200;

function report(ok, x, f, iter, errEst, rows, reason) {
  const fx = f(x);
  return { converged: ok, root: x, residual: Math.abs(fx), iterations: iter, errorEstimate: errEst, rows, reason };
}

/** Bisection on [a, b], where f(a) and f(b) have opposite signs. */
export function bisection(f, a, b, tol = 1e-15) {
  let fa = f(a); let fb = f(b);
  if (!Number.isFinite(fa) || !Number.isFinite(fb)) return { converged: false, reason: 'f has no finite value at an end of the interval.', rows: [] };
  if (fa === 0) return report(true, a, f, 0, 0, [], '');
  if (fb === 0) return report(true, b, f, 0, 0, [], '');
  if (Math.sign(fa) === Math.sign(fb)) {
    return { converged: false, rows: [], reason: `f(${fmt(a)}) and f(${fmt(b)}) have the same sign, so bisection cannot start. Choose an interval where f changes sign.` };
  }
  const rows = [];
  let m = a;
  for (let k = 1; k <= MAX_ITER; k++) {
    m = a + (b - a) / 2;
    const fm = f(m);
    rows.push([k, a, b, m, fm]);
    if (fm === 0 || (b - a) / 2 <= tol * Math.max(1, Math.abs(m)) || (b - a) / 2 < 4e-16 * Math.abs(m)) {
      return report(true, m, f, k, (b - a) / 2, rows, '');
    }
    if (!Number.isFinite(fm)) return { converged: false, root: m, iterations: k, rows, reason: `f has no value at ${fmt(m)} (a pole or a gap inside the interval).` };
    if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else { b = m; fb = fm; }
  }
  return report(false, m, f, MAX_ITER, (b - a) / 2, rows, `No convergence in ${MAX_ITER} steps.`);
}

/** Newton–Raphson from x0, with f′ given (exact) or estimated by central differences. */
export function newton(f, x0, df, tol = 1e-12) {
  const d = df || ((x) => { const h = 1e-6 * Math.max(1, Math.abs(x)); return (f(x + h) - f(x - h)) / (2 * h); });
  let x = x0;
  const rows = [];
  let step = Infinity;
  for (let k = 1; k <= MAX_ITER; k++) {
    const fx = f(x); const dx = d(x);
    if (!Number.isFinite(fx)) return { converged: false, root: x, iterations: k - 1, rows, reason: `f has no value at ${fmt(x)}.` };
    if (fx === 0) return report(true, x, f, k - 1, 0, rows, '');
    if (!Number.isFinite(dx) || dx === 0) return { converged: false, root: x, iterations: k - 1, rows, reason: `The derivative is zero at x = ${fmt(x)}, so Newton's method cannot take a step. Try another starting point.` };
    const xn = x - fx / dx;
    step = Math.abs(xn - x);
    rows.push([k, x, fx, dx, xn]);
    x = xn;
    if (step <= tol * Math.max(1, Math.abs(x))) return report(true, x, f, k, step, rows, '');
    if (Math.abs(x) > 1e300) break;
  }
  return report(false, x, f, rows.length, step, rows, `Newton's method did not converge in ${rows.length} steps from x₀ = ${fmt(x0)} (it may be cycling or running away). Try another starting point or bisection.`);
}

/** Secant method from x0 and x1. */
export function secant(f, x0, x1, tol = 1e-12) {
  let a = x0; let b = x1; let fa = f(a); let fb = f(b);
  const rows = [];
  let step = Infinity;
  for (let k = 1; k <= MAX_ITER; k++) {
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) return { converged: false, root: b, iterations: k - 1, rows, reason: 'f has no value at an iterate.' };
    if (fb === 0) return report(true, b, f, k - 1, 0, rows, '');
    if (fb === fa) return { converged: false, root: b, iterations: k - 1, rows, reason: 'Two iterates have the same f value, so the secant line is flat. Try other starting points.' };
    const c = b - fb * (b - a) / (fb - fa);
    step = Math.abs(c - b);
    rows.push([k, b, fb, c]);
    a = b; fa = fb; b = c; fb = f(c);
    if (step <= tol * Math.max(1, Math.abs(b))) return report(true, b, f, k, step, rows, '');
    if (Math.abs(b) > 1e300) break;
  }
  return report(false, b, f, rows.length, step, rows, `The secant method did not converge in ${rows.length} steps. Try other starting points or bisection.`);
}

function fmt(x) { return Number.isFinite(x) ? String(Number(x.toPrecision(8))) : String(x); }
