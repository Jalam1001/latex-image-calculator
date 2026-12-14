// Contour lines by marching squares, and helpers for 3D plot data (0.5).
// Pure module: runs in the compute worker and in Node.

import { niceStep } from '../graph/view.js';

/**
 * Sample f(x, y) on an nx × ny grid over [a, b] × [c, d].
 * Returns { xs, ys, Z } with Z[i][j] = f(xs[i], ys[j]) (NaN where undefined).
 */
export function grid(f, a, b, c, d, nx, ny) {
  const xs = Array.from({ length: nx }, (_, i) => a + ((b - a) * i) / (nx - 1));
  const ys = Array.from({ length: ny }, (_, j) => c + ((d - c) * j) / (ny - 1));
  const Z = xs.map((x) => ys.map((y) => {
    let v;
    try { v = f([x, y]); } catch (_) { v = NaN; }
    return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
  }));
  return { xs, ys, Z };
}

/** A z range that ignores a few huge values near a pole (2nd to 98th percentile when the tails are extreme). */
export function robustRange(values) {
  const v = values.filter(Number.isFinite).sort((p, q) => p - q);
  if (!v.length) return null;
  const lo = v[0]; const hi = v[v.length - 1];
  const q = (t) => v[Math.min(v.length - 1, Math.max(0, Math.round(t * (v.length - 1))))];
  const p2 = q(0.02); const p98 = q(0.98); const p10 = q(0.1); const p90 = q(0.9);
  const core = Math.max(p90 - p10, 1e-12 * Math.max(1, Math.abs(p90)));
  if (hi - lo > 12 * core) {
    const m = (p98 - p2) * 0.08;
    return { lo: p2 - m, hi: p98 + m, clipped: true };
  }
  return { lo, hi, clipped: false };
}

/** Nice contour levels strictly inside (lo, hi). */
export function levels(lo, hi, want = 10) {
  if (!(hi > lo)) return [lo];
  const step = niceStep((hi - lo) / want, 1, 1);
  const out = [];
  for (let k = Math.ceil(lo / step); k * step < hi && out.length < 40; k++) {
    const v = Math.abs(k * step) < step * 1e-9 ? 0 : k * step;
    if (v > lo) out.push(v);
  }
  return out;
}

/**
 * Marching squares: line segments where f = level.
 * Returns { x: [...], y: [...] } with NaN between separate segments,
 * ready for a chart line series.
 */
export function contourLines(g, level) {
  const { xs, ys, Z } = g;
  const X = []; const Y = [];
  const lerp = (p, q, zp, zq) => p + ((level - zp) / (zq - zp)) * (q - p);
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const z00 = Z[i][j]; const z10 = Z[i + 1][j]; const z11 = Z[i + 1][j + 1]; const z01 = Z[i][j + 1];
      if (!Number.isFinite(z00 + z10 + z11 + z01)) continue;
      const x0 = xs[i]; const x1 = xs[i + 1]; const y0 = ys[j]; const y1 = ys[j + 1];
      // Crossing points on the four edges.
      const pts = [];
      if ((z00 < level) !== (z10 < level)) pts.push([lerp(x0, x1, z00, z10), y0]);
      if ((z10 < level) !== (z11 < level)) pts.push([x1, lerp(y0, y1, z10, z11)]);
      if ((z11 < level) !== (z01 < level)) pts.push([lerp(x1, x0, z11, z01), y1]);
      if ((z01 < level) !== (z00 < level)) pts.push([x0, lerp(y1, y0, z01, z00)]);
      if (pts.length === 2) {
        X.push(pts[0][0], pts[1][0], NaN); Y.push(pts[0][1], pts[1][1], NaN);
      } else if (pts.length === 4) {
        // Saddle: decide by the centre value.
        const zc = (z00 + z10 + z11 + z01) / 4;
        const pair = (zc < level) === (z00 < level) ? [[0, 3], [1, 2]] : [[0, 1], [2, 3]];
        for (const [p, q] of pair) { X.push(pts[p][0], pts[q][0], NaN); Y.push(pts[p][1], pts[q][1], NaN); }
      }
    }
  }
  return { x: X, y: Y };
}
