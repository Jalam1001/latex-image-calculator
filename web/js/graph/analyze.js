// Graph exploration, the CALC menu of a graphing calculator: value, zero,
// minimum, maximum, intersect, dy/dx and ∫f(x)dx. Results are found over
// the window on screen (or the interval given) by sampling and then
// refining with Brent's method or golden-section search.

import { isBreak } from './sampler.js';

const EPS = 2.220446049250313e-16;
const GOLD = (3 - Math.sqrt(5)) / 2;

/** Brent's method: a root of f in [a, b] where f(a), f(b) differ in sign. */
export function brent(f, a, b, fa = f(a), fb = f(b), tol = 0) {
  if (fa === 0) return a;
  if (fb === 0) return b;
  if (fa * fb > 0) return NaN;
  let c = a; let fc = fa; let d = b - a; let e = d;
  for (let i = 0; i < 200; i++) {
    if (fb * fc > 0) { c = a; fc = fa; d = b - a; e = d; }
    if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const t = 2 * EPS * Math.abs(b) + tol;
    const m = (c - b) / 2;
    if (Math.abs(m) <= t || fb === 0) return b;
    if (Math.abs(e) >= t && Math.abs(fa) > Math.abs(fb)) {
      let p; let q; const s = fb / fa;
      if (a === c) { p = 2 * m * s; q = 1 - s; } else {
        const qq = fa / fc; const r = fb / fc;
        p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1));
        q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q; else p = -p;
      if (2 * p < Math.min(3 * m * q - Math.abs(t * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = m; }
    } else { d = m; e = m; }
    a = b; fa = fb;
    b += Math.abs(d) > t ? d : (m > 0 ? t : -t);
    fb = f(b);
    if (!Number.isFinite(fb)) return NaN;
  }
  return b;
}

/** Golden-section search for a minimum of f on [a, b]. */
export function goldenMin(f, a, b) {
  let x = a + GOLD * (b - a); let fx = f(x);
  let y = b - GOLD * (b - a); let fy = f(y);
  for (let i = 0; i < 200 && Math.abs(b - a) > 4 * EPS * (Math.abs(x) + Math.abs(y)) + 1e-300; i++) {
    if (fx < fy) { b = y; y = x; fy = fx; x = a + GOLD * (b - a); fx = f(x); } else { a = x; x = y; fx = fy; y = b - GOLD * (b - a); fy = f(y); }
  }
  return fx < fy ? x : y;
}

function samples(f, a, b, n) {
  const xs = new Float64Array(n + 1); const ys = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) { xs[i] = a + ((b - a) * i) / n; ys[i] = f(xs[i]); }
  return { xs, ys };
}

function scaleOf(ys) {
  let s = 0;
  for (const v of ys) if (Number.isFinite(v)) s = Math.max(s, Math.abs(v));
  return Math.max(s, 1e-300);
}

function dedupe(points, span) {
  const out = [];
  for (const p of points.sort((u, v) => u.x - v.x)) {
    if (!out.length || Math.abs(p.x - out[out.length - 1].x) > 1e-7 * span) out.push(p);
  }
  return out;
}

/** Where f crosses or touches zero in [a, b]. Poles where f changes sign are skipped. */
export function findZeros(f, a, b, n = 1000) {
  const { xs, ys } = samples(f, a, b, n);
  const scale = scaleOf(ys);
  const span = b - a;
  const found = [];
  for (let i = 0; i < n; i++) {
    const y0 = ys[i]; const y1 = ys[i + 1];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
    if (y0 === 0) { found.push({ x: xs[i], y: 0 }); continue; }
    if (y0 * y1 < 0) {
      // A pole such as 1/x at 0 also changes sign; |f| stays large there, so it is dropped below.
      const r = brent(f, xs[i], xs[i + 1], y0, y1);
      if (Number.isFinite(r)) {
        const fr = f(r);
        if (Number.isFinite(fr) && Math.abs(fr) <= 1e-6 * Math.max(1, Math.min(scale, Math.abs(y0) + Math.abs(y1)))) found.push({ x: r, y: 0 });
      }
    }
  }
  if (Number.isFinite(ys[n]) && ys[n] === 0) found.push({ x: xs[n], y: 0 });
  // Zeros where the curve only touches the axis, such as (x-1)^2.
  for (let i = 1; i < n; i++) {
    const [y0, y1, y2] = [ys[i - 1], ys[i], ys[i + 1]].map(Math.abs);
    if (![y0, y1, y2].every(Number.isFinite) || !(y1 <= y0 && y1 <= y2) || ys[i - 1] * ys[i + 1] < 0) continue;
    const g = (x) => Math.abs(f(x));
    const r = goldenMin(g, xs[i - 1], xs[i + 1]);
    if (g(r) <= 1e-10 * Math.max(1, scale)) found.push({ x: r, y: 0 });
  }
  return dedupe(found, span);
}

/** Local minima (kind 'min') or maxima (kind 'max') of f in [a, b], away from breaks. */
export function findExtrema(f, a, b, kind = 'min', n = 1000) {
  const s = kind === 'max' ? -1 : 1;
  const g = (x) => s * f(x);
  const { xs, ys } = samples(g, a, b, n);
  const scale = scaleOf(ys);
  const out = [];
  for (let i = 1; i < n; i++) {
    const y0 = ys[i - 1]; const y1 = ys[i]; const y2 = ys[i + 1];
    if (!(Number.isFinite(y0) && Number.isFinite(y1) && Number.isFinite(y2))) continue;
    if (!(y1 <= y0 && y1 <= y2) || (y1 === y0 && y1 === y2)) continue;
    let x = goldenMin(g, xs[i - 1], xs[i + 1]);
    // Golden-section search stops about √ε away from a flat minimum; where
    // the slope changes sign, its zero pins the point down further.
    const dg = (t) => derivative(g, t);
    const da = dg(xs[i - 1]); const db = dg(xs[i + 1]);
    if (da < 0 && db > 0) {
      const xr = brent(dg, xs[i - 1], xs[i + 1], da, db);
      if (Number.isFinite(xr) && g(xr) <= g(x) + 1e-13 * Math.max(1, Math.abs(g(x)))) x = xr;
    }
    const v = g(x);
    if (!Number.isFinite(v)) continue;
    // Skip a "minimum" that is really the bottom of a jump (an asymptote or a step).
    if (isBreak(g, xs[i - 1], y0, xs[i], y1, scale) || isBreak(g, xs[i], y1, xs[i + 1], y2, scale)) continue;
    out.push({ x, y: s * v });
  }
  return dedupe(out, b - a);
}

/** Where f and g meet in [a, b]. */
export function findIntersections(f, g, a, b, n = 1000) {
  const h = (x) => f(x) - g(x);
  return findZeros(h, a, b, n).map((p) => ({ x: p.x, y: f(p.x) }));
}

/** dy/dx at x by central differences with Richardson extrapolation. */
export function derivative(f, x) {
  const h = 1e-3 * Math.max(1, Math.abs(x));
  const d = (k) => (f(x + k) - f(x - k)) / (2 * k);
  const d1 = d(h); const d2 = d(h / 2); const d3 = d(h / 4);
  const r1 = (4 * d2 - d1) / 3; const r2 = (4 * d3 - d2) / 3;
  return (16 * r2 - r1) / 15;
}

// Gauss–Kronrod 7/15 nodes and weights on [-1, 1].
const XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
  0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
  0.207784955007898467600689403773245, 0];
const WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
  0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
  0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
const WG = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975,
  0.417959183673469387755102040816327];

function gk15(f, a, b) {
  const c = (a + b) / 2; const h = (b - a) / 2;
  const fc = f(c);
  let k = fc * WGK[7]; let g = fc * WG[3];
  for (let j = 0; j < 7; j++) {
    const dx = h * XGK[j];
    const f1 = f(c - dx); const f2 = f(c + dx);
    k += WGK[j] * (f1 + f2);
    if (j % 2 === 1) g += WG[(j - 1) / 2] * (f1 + f2);
  }
  return { value: k * h, error: Math.abs((k - g) * h) };
}

/**
 * ∫ f from a to b, adaptive Gauss–Kronrod. Returns { value, error, ok }.
 * ok is false when the integral does not settle (a pole, or undefined points).
 */
export function integrate(f, a, b, tol = 1e-12) {
  if (a === b) return { value: 0, error: 0, ok: true };
  if (a > b) { const r = integrate(f, b, a, tol); return { ...r, value: -r.value }; }
  const stack = [[a, b, gk15(f, a, b)]];
  let value = 0; let error = 0; let pieces = 0;
  while (stack.length) {
    const [lo, hi, r] = stack.pop();
    if (!Number.isFinite(r.value)) return { value: NaN, error: Infinity, ok: false };
    const local = Math.max(tol * Math.abs(r.value), tol * (hi - lo) / (b - a) * 1e-3, 1e-15 * (hi - lo));
    if (r.error <= local || pieces > 4000 || hi - lo < 1e-12 * (b - a)) {
      value += r.value; error += r.error; pieces++;
      continue;
    }
    const m = (lo + hi) / 2;
    stack.push([lo, m, gk15(f, lo, m)], [m, hi, gk15(f, m, hi)]);
  }
  const ok = Number.isFinite(value) && error <= Math.max(1e-8, 1e-6 * Math.abs(value));
  return { value, error, ok };
}
