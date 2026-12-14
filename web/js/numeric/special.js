// Special functions for the statistics and numerical modules (0.5):
// log-gamma, the regularized incomplete gamma and beta functions, erf and
// erfc, and the normal, Student t, binomial, Poisson and exponential
// distributions with their inverses.
//
// Double precision throughout. Accuracy is checked against SciPy and mpmath
// in eval/reference/numeric_reference.py (about 1e-13 relative or better in
// the ranges tested). Pure module.

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

/** ln Γ(x) for x > 0 (Lanczos approximation, g = 7). */
export function lgamma(x) {
  if (!(x > 0)) {
    if (x <= 0 && Number.isInteger(x)) return Infinity;
    // Reflection: ln|Γ(x)| = ln(π/|sin πx|) − ln Γ(1−x)
    return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  }
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const z = x - 1;
  let a = LANCZOS[0];
  const t = z + 7.5;
  for (let k = 1; k < 9; k++) a += LANCZOS[k] / (z + k);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** ln C(n, k), for real n ≥ k ≥ 0. */
export function lchoose(n, k) {
  return lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
}

const EPS = 1e-16;
const TINY = 1e-300;

/** Regularized lower incomplete gamma P(a, x). */
export function gammaP(a, x) {
  if (x < 0 || a <= 0) return NaN;
  if (x === 0) return 0;
  if (x < a + 1) return gser(a, x);
  return 1 - gcf(a, x);
}

/** Regularized upper incomplete gamma Q(a, x) = 1 − P(a, x), accurate in the tail. */
export function gammaQ(a, x) {
  if (x < 0 || a <= 0) return NaN;
  if (x === 0) return 1;
  if (x < a + 1) return 1 - gser(a, x);
  return gcf(a, x);
}

function gser(a, x) {
  let ap = a; let sum = 1 / a; let del = sum;
  for (let n = 0; n < 10000; n++) {
    ap += 1; del *= x / ap; sum += del;
    if (Math.abs(del) < Math.abs(sum) * EPS) break;
  }
  return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
}

function gcf(a, x) {
  // Modified Lentz continued fraction.
  let b = x + 1 - a; let c = 1 / TINY; let d = 1 / b; let h = d;
  for (let i = 1; i < 10000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** Regularized incomplete beta I_x(a, b). */
export function betaI(x, a, b) {
  if (x < 0 || x > 1 || a <= 0 || b <= 0) return NaN;
  if (x === 0) return 0;
  if (x === 1) return 1;
  const lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x);
  if (x < (a + 1) / (a + b + 2)) return Math.exp(lbt) * betacf(x, a, b) / a;
  return 1 - Math.exp(lbt) * betacf(1 - x, b, a) / b;
}

function betacf(x, a, b) {
  const qab = a + b; const qap = a + 1; const qam = a - 1;
  let c = 1; let d = 1 - qab * x / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 10000; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Error function. */
export function erf(x) {
  if (Number.isNaN(x)) return NaN;
  if (x === 0) return 0;
  const s = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  if (ax < 0.5) {
    // Taylor series: accurate where P(1/2, x²) would lose digits to rounding.
    let term = ax; let sum = ax; const x2 = ax * ax;
    for (let n = 1; n < 40; n++) {
      term *= -x2 / n;
      const t = term / (2 * n + 1);
      sum += t;
      if (Math.abs(t) < 1e-17 * Math.abs(sum)) break;
    }
    return s * sum * 2 / Math.sqrt(Math.PI);
  }
  return s * gammaP(0.5, ax * ax);
}

/** Complementary error function, accurate in the far tail. */
export function erfc(x) {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return 0;
  if (x === -Infinity) return 2;
  if (x < 0.5) return 1 - erf(x);
  return gammaQ(0.5, x * x);
}

// ---------- normal ----------
export function normalPdf(x, mu = 0, sigma = 1) {
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}
/** P(X ≤ x). */
export function normalCdf(x, mu = 0, sigma = 1) {
  const z = (x - mu) / sigma;
  return 0.5 * erfc(-z / Math.SQRT2);
}
/** P(a ≤ X ≤ b), computed in the tail that keeps the most digits. */
export function normalCdfBetween(a, b, mu = 0, sigma = 1) {
  const za = (a - mu) / sigma; const zb = (b - mu) / sigma;
  if (za >= 0) return 0.5 * (erfc(za / Math.SQRT2) - erfc(zb / Math.SQRT2));
  if (zb <= 0) return 0.5 * (erfc(-zb / Math.SQRT2) - erfc(-za / Math.SQRT2));
  return 1 - 0.5 * erfc(-za / Math.SQRT2) - 0.5 * erfc(zb / Math.SQRT2);
}

/** Inverse normal: x with P(X ≤ x) = p (Acklam's start, then Halley steps). */
export function normalInv(p, mu = 0, sigma = 1) {
  if (!(p >= 0 && p <= 1)) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const pl = 0.02425;
  let x;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    const q = p - 0.5; const r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log1p(-p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  for (let k = 0; k < 2; k++) {
    // Halley refinement on the tail that keeps digits.
    const e = x < 0 ? 0.5 * erfc(-x / Math.SQRT2) - p : (1 - p) - 0.5 * erfc(x / Math.SQRT2);
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    x -= u / (1 + x * u / 2);
  }
  return mu + sigma * x;
}

// ---------- Student t ----------
export function tPdf(t, df) {
  return Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * Math.log1p(t * t / df));
}
/** P(T ≤ t). */
export function tCdf(t, df) {
  if (t === Infinity) return 1;
  if (t === -Infinity) return 0;
  const tail = 0.5 * betaI(df / (df + t * t), df / 2, 0.5);
  return t > 0 ? 1 - tail : tail;
}
/** P(T > |t|) on one side, accurate for large t. */
export function tTail(t, df) {
  return 0.5 * betaI(df / (df + t * t), df / 2, 0.5);
}
export function tCdfBetween(a, b, df) {
  if (a >= 0) return tTail(a, df) - tTail(b, df);
  if (b <= 0) return tTail(-b, df) - tTail(-a, df);
  return 1 - tTail(-a, df) - tTail(b, df);
}
/** Inverse t: t with P(T ≤ t) = p. */
export function tInv(p, df) {
  if (!(p >= 0 && p <= 1) || !(df > 0)) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  if (p === 0.5) return 0;
  const upper = p > 0.5;
  const tailP = upper ? 1 - p : p; // one tail
  // Bracket and solve tTail(t) = tailP for t > 0.
  let lo = 0; let hi = Math.max(1, Math.abs(normalInv(tailP)) * 2);
  while (tTail(hi, df) > tailP) hi *= 2;
  let t = Math.abs(normalInv(tailP));
  if (!(t > lo && t < hi)) t = (lo + hi) / 2;
  for (let k = 0; k < 200; k++) {
    const f = tTail(t, df) - tailP;
    if (f > 0) lo = t; else hi = t;
    const step = f / tPdf(t, df); // d tTail / dt = −pdf
    let next = t + step;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    if (Math.abs(next - t) <= 1e-15 * Math.max(1, Math.abs(t))) { t = next; break; }
    t = next;
  }
  return upper ? t : -t;
}

// ---------- discrete ----------
export function binomPmf(n, p, k) {
  if (!Number.isInteger(k) || k < 0 || k > n) return 0;
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  // Direct product when it stays in range: exact for small cases such as
  // C(5,2)·0.5^5 = 0.3125, where the logarithm form loses the last digits.
  if (n <= 1000) {
    const kk = Math.min(k, n - k);
    let c = 1;
    for (let j = 1; j <= kk; j++) c = (c * (n - kk + j)) / j;
    const v = c * Math.pow(p, k) * Math.pow(1 - p, n - k);
    if (Number.isFinite(c) && v > 1e-300) return v;
  }
  return Math.exp(lchoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p));
}
/** P(X ≤ k). */
export function binomCdf(n, p, k) {
  k = Math.floor(k);
  if (k < 0) return 0;
  if (k >= n) return 1;
  return betaI(1 - p, n - k, k + 1);
}
export function poissonPmf(lambda, k) {
  if (!Number.isInteger(k) || k < 0) return 0;
  if (lambda === 0) return k === 0 ? 1 : 0;
  return Math.exp(k * Math.log(lambda) - lambda - lgamma(k + 1));
}
/** P(X ≤ k). */
export function poissonCdf(lambda, k) {
  k = Math.floor(k);
  if (k < 0) return 0;
  return gammaQ(k + 1, lambda);
}

// ---------- exponential ----------
export function expPdf(x, lambda) { return x < 0 ? 0 : lambda * Math.exp(-lambda * x); }
/** P(X ≤ x). */
export function expCdf(x, lambda) { return x <= 0 ? 0 : -Math.expm1(-lambda * x); }
