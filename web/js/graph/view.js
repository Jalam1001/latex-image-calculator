// The graph window, as on a graphing calculator: Xmin, Xmax, Xscl, Ymin,
// Ymax, Yscl. Converting between graph units and screen pixels, the ZOOM
// presets, zooming about a point and panning. Pure functions, no DOM.

export const STANDARD = Object.freeze({ xmin: -10, xmax: 10, xscl: 1, ymin: -10, ymax: 10, yscl: 1 });

/** Number of steps TRACE takes across the window (one step = Δx/TRACE_STEPS). */
export const TRACE_STEPS = 100;

export function copyWindow(w) {
  return { xmin: w.xmin, xmax: w.xmax, xscl: w.xscl, ymin: w.ymin, ymax: w.ymax, yscl: w.yscl };
}

/** Check a window typed by hand; returns an error message or ''. */
export function windowProblem(w) {
  for (const k of ['xmin', 'xmax', 'xscl', 'ymin', 'ymax', 'yscl']) {
    if (!Number.isFinite(w[k])) return `${label(k)} must be a number.`;
  }
  if (!(w.xmax > w.xmin)) return 'Xmax must be larger than Xmin.';
  if (!(w.ymax > w.ymin)) return 'Ymax must be larger than Ymin.';
  if (w.xscl < 0 || w.yscl < 0) return 'Xscl and Yscl cannot be negative.';
  if (w.xmax - w.xmin < 1e-12 * Math.max(1, Math.abs(w.xmin)) || w.ymax - w.ymin < 1e-12 * Math.max(1, Math.abs(w.ymin))) {
    return 'The window is too small to draw.';
  }
  if (w.xmax - w.xmin > 1e15 || w.ymax - w.ymin > 1e15) return 'The window is too large to draw.';
  return '';
}

export function label(k) {
  return { xmin: 'Xmin', xmax: 'Xmax', xscl: 'Xscl', ymin: 'Ymin', ymax: 'Ymax', yscl: 'Yscl' }[k] || k;
}

/** Pixel mapping for a canvas of width × height CSS pixels. */
export function mapping(w, width, height) {
  const sx = width / (w.xmax - w.xmin);
  const sy = height / (w.ymax - w.ymin);
  return {
    sx, sy,
    px: (x) => (x - w.xmin) * sx,
    py: (y) => (w.ymax - y) * sy,
    x: (px) => w.xmin + px / sx,
    y: (py) => w.ymax - py / sy,
  };
}

/** A "nice" step (1, 2 or 5 × 10ⁿ) so that labels are at least minPx apart. */
export function niceStep(range, pixels, minPx = 60) {
  const raw = (range * minPx) / Math.max(1, pixels);
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** Tick spacing from Xscl/Yscl, doubled until ticks are at least minPx apart. */
export function tickStep(scl, range, pixels, minPx = 6) {
  if (!(scl > 0)) return 0;
  let s = scl;
  const perUnit = pixels / range;
  while (s * perUnit < minPx) s *= 2;
  return s;
}

/** Zoom by `factor` (2 = zoom in twice) about the point (cx, cy) in graph units. */
export function zoomAt(w, cx, cy, factor, factorY = factor) {
  return {
    ...w,
    xmin: cx - (cx - w.xmin) / factor,
    xmax: cx + (w.xmax - cx) / factor,
    ymin: cy - (cy - w.ymin) / factorY,
    ymax: cy + (w.ymax - cy) / factorY,
  };
}

/** Move the window by (dx, dy) graph units. */
export function pan(w, dx, dy) {
  return { ...w, xmin: w.xmin + dx, xmax: w.xmax + dx, ymin: w.ymin + dy, ymax: w.ymax + dy };
}

/** ZTrig: a full turn either side, as on graphing calculators. */
export function trigWindow(angle = 'rad') {
  return angle === 'deg'
    ? { xmin: -352.5, xmax: 352.5, xscl: 90, ymin: -4, ymax: 4, yscl: 1 }
    : { xmin: (-47 / 24) * Math.PI, xmax: (47 / 24) * Math.PI, xscl: Math.PI / 2, ymin: -4, ymax: 4, yscl: 1 };
}

/** ZDecimal: TRACE moves in steps of 0.1, with equal units on both axes. */
export function decimalWindow(width, height) {
  const half = (TRACE_STEPS * 0.1) / 2;
  const hy = round(half * (height / width), 1);
  return { xmin: -half, xmax: half, xscl: 1, ymin: -hy, ymax: hy, yscl: 1 };
}

/** ZInteger: TRACE moves in whole steps, with equal units on both axes. */
export function integerWindow(width, height, cx = 0, cy = 0) {
  const half = TRACE_STEPS / 2;
  const hy = Math.round(half * (height / width));
  return { xmin: Math.round(cx) - half, xmax: Math.round(cx) + half, xscl: 10, ymin: Math.round(cy) - hy, ymax: Math.round(cy) + hy, yscl: 10 };
}

/** ZSquare: widen one axis so a unit is the same length on both, keeping the centre. */
export function squareWindow(w, width, height) {
  const ux = (w.xmax - w.xmin) / width;
  const uy = (w.ymax - w.ymin) / height;
  if (ux > uy) {
    const cy = (w.ymin + w.ymax) / 2; const half = (ux * height) / 2;
    return { ...w, ymin: cy - half, ymax: cy + half };
  }
  const cx = (w.xmin + w.xmax) / 2; const half = (uy * width) / 2;
  return { ...w, xmin: cx - half, xmax: cx + half };
}

/**
 * ZoomFit: keep X, fit Y to the functions over the window. Values that
 * shoot off near an asymptote are left out, so 1/x still gives a useful view.
 */
export function fitWindow(w, fns, samples = 400) {
  const vals = [];
  for (const f of fns) {
    for (let i = 0; i <= samples; i++) {
      const v = f(w.xmin + ((w.xmax - w.xmin) * i) / samples);
      if (Number.isFinite(v)) vals.push(v);
    }
  }
  if (!vals.length) return { ...w };
  vals.sort((a, b) => a - b);
  let lo = vals[0]; let hi = vals[vals.length - 1];
  const q = (p) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(p * (vals.length - 1))))];
  const qlo = q(0.03); const qhi = q(0.97);
  if (hi - lo > 20 * Math.max(qhi - qlo, 1e-9)) { lo = qlo; hi = qhi; }
  if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { const c = lo; lo = c - 1; hi = c + 1; }
  const pad = (hi - lo) * 0.05;
  return { ...w, ymin: lo - pad, ymax: hi + pad };
}

function round(v, d) { const p = 10 ** d; return Math.round(v * p) / p; }

/** Short text for a number on an axis or in a readout. */
export function fmt(v, sig = 6) {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'undefined' : v > 0 ? '∞' : '-∞';
  if (v === 0 || Math.abs(v) < 1e-12) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-4) {
    const [m, e] = v.toExponential(Math.max(0, sig - 1)).split('e');
    return `${trimZeros(m)}e${Number(e)}`;
  }
  return trimZeros(Number(v.toPrecision(sig)).toString()).replace('-', '−');
}

function trimZeros(s) { return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s; }
