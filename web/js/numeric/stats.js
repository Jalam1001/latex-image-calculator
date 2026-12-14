// Statistics (0.5): descriptive statistics, covariance and correlation,
// linear and polynomial regression, confidence intervals, z and t tests,
// and histogram bins. Pure module; reference values come from NumPy and
// SciPy (eval/reference/numeric_reference.py).

import { lstsq, rtrInverse } from './la.js';
import { normalInv, normalCdf, tInv, tTail } from './special.js';

/** Sum with Neumaier compensation. */
export function fsum(a) {
  let s = 0; let c = 0;
  for (const v of a) {
    const t = s + v;
    c += Math.abs(s) >= Math.abs(v) ? (s - t) + v : (v - t) + s;
    s = t;
  }
  return s + c;
}

export function mean(a) { return fsum(a) / a.length; }

/** Sample variance (n − 1) by the two-pass method, or population variance (n). */
export function variance(a, population = false) {
  const n = a.length;
  if (n < (population ? 1 : 2)) return NaN;
  const m = mean(a);
  const d = a.map((v) => v - m);
  const ss = fsum(d.map((v) => v * v)) - fsum(d) ** 2 / n;
  return ss / (population ? n : n - 1);
}
export const stdev = (a, population = false) => Math.sqrt(variance(a, population));

/** Quantile by linear interpolation between order statistics (NumPy's default, R type 7). */
export function quantile(sorted, p) {
  const n = sorted.length;
  if (!n) return NaN;
  const h = (n - 1) * p;
  const lo = Math.floor(h); const hi = Math.min(n - 1, lo + 1);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

export function median(a) { return quantile([...a].sort((x, y) => x - y), 0.5); }

/** All values that occur most often; empty when every value occurs once. */
export function modes(a) {
  const count = new Map();
  for (const v of a) count.set(v, (count.get(v) || 0) + 1);
  const top = Math.max(...count.values());
  if (top <= 1 && a.length > 1) return [];
  return [...count.entries()].filter(([, c]) => c === top).map(([v]) => v).sort((x, y) => x - y);
}

export function covariance(x, y, population = false) {
  const n = x.length;
  const mx = mean(x); const my = mean(y);
  return fsum(x.map((v, i) => (v - mx) * (y[i] - my))) / (population ? n : n - 1);
}

export function correlation(x, y) {
  const mx = mean(x); const my = mean(y);
  const sxy = fsum(x.map((v, i) => (v - mx) * (y[i] - my)));
  const sxx = fsum(x.map((v) => (v - mx) ** 2));
  const syy = fsum(y.map((v) => (v - my) ** 2));
  return sxy / Math.sqrt(sxx * syy);
}

/** One-variable summary. */
export function describe(a) {
  const s = [...a].sort((x, y) => x - y);
  const n = a.length;
  return {
    n, sum: fsum(a), mean: mean(a), median: quantile(s, 0.5), modes: modes(a),
    sd: n > 1 ? stdev(a) : NaN, sdPop: stdev(a, true), variance: n > 1 ? variance(a) : NaN, variancePop: variance(a, true),
    min: s[0], q1: quantile(s, 0.25), q3: quantile(s, 0.75), max: s[n - 1],
    range: s[n - 1] - s[0], iqr: quantile(s, 0.75) - quantile(s, 0.25),
    sem: n > 1 ? stdev(a) / Math.sqrt(n) : NaN,
  };
}

/**
 * Least-squares polynomial of degree `deg` through (x, y).
 * Returns { coef (c0 + c1 x + …), se, r2, adjR2, residualSd, n, deg, cond }.
 */
export function polyRegression(x, y, deg = 1) {
  const n = x.length;
  if (n <= deg) throw new Error(`A degree ${deg} fit needs at least ${deg + 1} points.`);
  // Centre and scale x for a well-conditioned design matrix, then map back.
  const mx = mean(x);
  const sx = Math.max(...x.map((v) => Math.abs(v - mx))) || 1;
  const A = x.map((v) => { const u = (v - mx) / sx; const r = [1]; for (let k = 1; k <= deg; k++) r.push(r[k - 1] * u); return r; });
  const ls = lstsq(A, y);
  if (ls.rank < deg + 1) throw new Error('The x values do not spread enough for this fit (too few different x values).');
  // Coefficients in u = (x − mx)/sx back to powers of x.
  const cu = ls.x;
  const coef = new Array(deg + 1).fill(0);
  // (x − mx)^k / sx^k expanded by the binomial theorem.
  for (let k = 0; k <= deg; k++) {
    const ck = cu[k] / sx ** k;
    for (let j = 0; j <= k; j++) coef[j] += ck * binom(k, j) * (-mx) ** (k - j);
  }
  const fitted = x.map((v) => horner(coef, v));
  const my = mean(y);
  const ssr = fsum(y.map((v, i) => (v - fitted[i]) ** 2));
  const sst = fsum(y.map((v) => (v - my) ** 2));
  const dof = n - deg - 1;
  const s2 = dof > 0 ? ssr / dof : NaN;
  // Standard errors in the x basis: covariance in u, transformed.
  let se = null;
  if (dof > 0) {
    const Cu = rtrInverse(ls.R).map((r) => r.map((v) => v * s2));
    const T = []; // coef = T · cu
    for (let j = 0; j <= deg; j++) {
      const row = new Array(deg + 1).fill(0);
      for (let k = j; k <= deg; k++) row[k] = binom(k, j) * (-mx) ** (k - j) / sx ** k;
      T.push(row);
    }
    se = T.map((tr) => {
      let v = 0;
      for (let a = 0; a <= deg; a++) for (let b = 0; b <= deg; b++) v += tr[a] * Cu[a][b] * tr[b];
      return Math.sqrt(Math.max(0, v));
    });
  }
  const r2 = sst > 0 ? 1 - ssr / sst : 1;
  return { coef, se, r2, adjR2: dof > 0 ? 1 - (1 - r2) * (n - 1) / dof : NaN, residualSd: Math.sqrt(s2), ssr, n, deg, fitted };
}

function binom(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }
export function horner(coef, x) { let s = 0; for (let k = coef.length - 1; k >= 0; k--) s = s * x + coef[k]; return s; }

/** Linear regression y = a + b x with r, R², standard errors and the slope's t test. */
export function linearRegression(x, y) {
  const p = polyRegression(x, y, 1);
  const r = correlation(x, y);
  const n = x.length;
  const t = p.se ? p.coef[1] / p.se[1] : NaN;
  return { a: p.coef[0], b: p.coef[1], seA: p.se?.[0] ?? NaN, seB: p.se?.[1] ?? NaN, r, r2: p.r2, n, slopeT: t, slopeP: n > 2 ? 2 * tTail(Math.abs(t), n - 2) : NaN, residualSd: p.residualSd };
}

/** Confidence interval for a mean: z (σ known) or t (σ from the sample). */
export function meanInterval({ mean: m, sd, n, level = 0.95, sigma }) {
  if (!(level > 0 && level < 1)) throw new Error('The confidence level must be between 0 and 1, such as 0.95.');
  const alpha = 1 - level;
  if (sigma !== undefined) {
    const z = normalInv(1 - alpha / 2);
    const me = z * sigma / Math.sqrt(n);
    return { lower: m - me, upper: m + me, margin: me, critical: z, method: 'z' };
  }
  if (n < 2) throw new Error('A t interval needs at least 2 values.');
  const t = tInv(1 - alpha / 2, n - 1);
  const me = t * sd / Math.sqrt(n);
  return { lower: m - me, upper: m + me, margin: me, critical: t, df: n - 1, method: 't' };
}

/** p-value from a statistic with the given tail function (two-sided, less or greater). */
function pValue(stat, alt, upperTail) {
  if (alt === 'less') return 1 - upperTail(stat);
  if (alt === 'greater') return upperTail(stat);
  return Math.min(1, 2 * upperTail(Math.abs(stat)));
}

/** One-sample z test (σ known). */
export function zTest({ mean: m, n, sigma, mu0, alt = 'two-sided' }) {
  const z = (m - mu0) / (sigma / Math.sqrt(n));
  return { stat: z, p: pValue(z, alt, (s) => normalCdf(-s)), alt };
}

/** One-sample t test. */
export function tTest({ mean: m, sd, n, mu0, alt = 'two-sided' }) {
  if (n < 2) throw new Error('A t test needs at least 2 values.');
  const t = (m - mu0) / (sd / Math.sqrt(n));
  const df = n - 1;
  return { stat: t, df, p: pValue(t, alt, (s) => (s >= 0 ? tTail(s, df) : 1 - tTail(-s, df))), alt };
}

/** Welch two-sample t test. */
export function welchTest(x, y, alt = 'two-sided') {
  const n1 = x.length; const n2 = y.length;
  if (n1 < 2 || n2 < 2) throw new Error('Each sample needs at least 2 values.');
  const v1 = variance(x) / n1; const v2 = variance(y) / n2;
  const t = (mean(x) - mean(y)) / Math.sqrt(v1 + v2);
  const df = (v1 + v2) ** 2 / (v1 * v1 / (n1 - 1) + v2 * v2 / (n2 - 1));
  return { stat: t, df, p: pValue(t, alt, (s) => (s >= 0 ? tTail(s, df) : 1 - tTail(-s, df))), alt, mean1: mean(x), mean2: mean(y) };
}

/** Histogram with Sturges' rule (⌈log₂ n⌉ + 1 bins) unless a count is given. */
export function histogram(a, bins) {
  const n = a.length;
  let lo = Math.min(...a); let hi = Math.max(...a);
  if (lo === hi) { lo -= 0.5; hi += 0.5; }
  const k = Math.max(1, Math.min(200, Math.round(bins ?? Math.ceil(Math.log2(n)) + 1)));
  const w = (hi - lo) / k;
  const counts = new Array(k).fill(0);
  for (const v of a) counts[Math.min(k - 1, Math.floor((v - lo) / w))]++;
  return { edges: Array.from({ length: k + 1 }, (_, i) => lo + i * w), counts, width: w };
}
