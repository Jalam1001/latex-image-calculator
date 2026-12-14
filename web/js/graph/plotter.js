// Draws the graph screen on a canvas: grid, axes with tick marks every
// Xscl/Yscl, number labels, the curves, a shaded integral, marked points
// and the TRACE cursor. Drawing only: what to draw comes from graph-ui.js.

import { mapping, niceStep, tickStep, fmt } from './view.js';
import { sampleCurve } from './sampler.js';

/** Colours for Y1…Y6, chosen to read well on the LCD-green screen. */
export const CURVE_COLORS = Object.freeze(['#1f4fa8', '#b3261e', '#1e6b32', '#6b2c9c', '#9a5500', '#1b2416']);

const LIMIT = 1e5; // keep canvas coordinates finite and reasonable

/**
 * @param {CanvasRenderingContext2D} g
 * @param {object} s
 * @param {object} s.win      window { xmin, xmax, xscl, ymin, ymax, yscl }
 * @param {number} s.width    CSS pixels
 * @param {number} s.height   CSS pixels
 * @param {Array<{f:Function,color:string}>} s.curves
 * @param {object} [s.shade]  { f, a, b, color } area to shade for ∫
 * @param {Array<{x,y}>} [s.marks]
 * @param {{x,y,color}} [s.cursor]
 * @param {object} s.colors   { bg, ink, muted, grid }
 */
export function drawGraph(g, s) {
  const { win, width: W, height: H, colors } = s;
  const m = mapping(win, W, H);
  const font = W >= 560 ? 12 : 10.5;
  g.fillStyle = colors.bg;
  g.fillRect(0, 0, W, H);

  // Grid at "nice" numbers, with labels.
  const gx = niceStep(win.xmax - win.xmin, W, font * 6.5);
  const gy = niceStep(win.ymax - win.ymin, H, font * 4);
  g.lineWidth = 1;
  g.strokeStyle = colors.grid;
  g.beginPath();
  for (let x = Math.ceil(win.xmin / gx) * gx; x <= win.xmax; x += gx) { const p = Math.round(m.px(x)) + 0.5; g.moveTo(p, 0); g.lineTo(p, H); }
  for (let y = Math.ceil(win.ymin / gy) * gy; y <= win.ymax; y += gy) { const p = Math.round(m.py(y)) + 0.5; g.moveTo(0, p); g.lineTo(W, p); }
  g.stroke();

  // Axes, and tick marks every Xscl and Yscl.
  const ax = Math.round(m.px(0)) + 0.5;
  const ay = Math.round(m.py(0)) + 0.5;
  const xAxisIn = ay >= 0 && ay <= H;
  const yAxisIn = ax >= 0 && ax <= W;
  g.strokeStyle = colors.ink;
  g.beginPath();
  if (xAxisIn) { g.moveTo(0, ay); g.lineTo(W, ay); }
  if (yAxisIn) { g.moveTo(ax, 0); g.lineTo(ax, H); }
  const tx = tickStep(win.xscl, win.xmax - win.xmin, W);
  const ty = tickStep(win.yscl, win.ymax - win.ymin, H);
  if (tx && xAxisIn) for (let x = Math.ceil(win.xmin / tx) * tx; x <= win.xmax; x += tx) { const p = Math.round(m.px(x)) + 0.5; g.moveTo(p, ay - 3); g.lineTo(p, ay + 3); }
  if (ty && yAxisIn) for (let y = Math.ceil(win.ymin / ty) * ty; y <= win.ymax; y += ty) { const p = Math.round(m.py(y)) + 0.5; g.moveTo(ax - 3, p); g.lineTo(ax + 3, p); }
  g.stroke();

  // Labels along the axes, or along the edge when an axis is off screen.
  g.font = `${font}px ui-monospace, "Roboto Mono", Menlo, monospace`;
  g.fillStyle = colors.muted;
  const ly = Math.min(Math.max(ay + 3, 2), H - font - 3);
  g.textAlign = 'center'; g.textBaseline = 'top';
  for (let x = Math.ceil(win.xmin / gx) * gx; x <= win.xmax; x += gx) {
    if (Math.abs(x) < gx / 1e6) continue;
    const p = m.px(x);
    if (p < font * 1.5 || p > W - font * 1.5) continue;
    g.fillText(fmt(x, 4), p, ly);
  }
  const lx = Math.min(Math.max(ax - 4, font * 3.2), W - 3);
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let y = Math.ceil(win.ymin / gy) * gy; y <= win.ymax; y += gy) {
    if (Math.abs(y) < gy / 1e6) continue;
    const p = m.py(y);
    if (p < font || p > H - font) continue;
    g.fillText(fmt(y, 4), lx, p);
  }

  const clampY = (py) => Math.max(-LIMIT, Math.min(LIMIT, py));
  const n = Math.max(100, Math.round(W * 2));

  // Shaded integral.
  if (s.shade && Number.isFinite(s.shade.a) && Number.isFinite(s.shade.b)) {
    const { f, a, b, color } = s.shade;
    const lo = Math.max(Math.min(a, b), win.xmin); const hi = Math.min(Math.max(a, b), win.xmax);
    if (hi > lo) {
      g.fillStyle = color; g.globalAlpha = 0.28;
      const steps = Math.max(2, Math.round((m.px(hi) - m.px(lo)) * 2));
      g.beginPath();
      g.moveTo(m.px(lo), clampY(ay));
      for (let i = 0; i <= steps; i++) {
        const x = lo + ((hi - lo) * i) / steps; const y = f(x);
        g.lineTo(m.px(x), clampY(Number.isFinite(y) ? m.py(y) : ay));
      }
      g.lineTo(m.px(hi), clampY(ay));
      g.closePath(); g.fill();
      g.globalAlpha = 1;
    }
  }

  // Curves.
  g.lineWidth = W >= 560 ? 2.4 : 2;
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const c of s.curves) {
    g.strokeStyle = c.color;
    g.beginPath();
    for (const piece of sampleCurve(c.f, win, n)) {
      g.moveTo(m.px(piece[0]), clampY(m.py(piece[1])));
      for (let i = 2; i < piece.length; i += 2) g.lineTo(m.px(piece[i]), clampY(m.py(piece[i + 1])));
    }
    g.stroke();
  }

  // Points found by CALC.
  for (const p of s.marks || []) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    g.beginPath(); g.arc(m.px(p.x), m.py(p.y), 4, 0, 2 * Math.PI);
    g.fillStyle = colors.bg; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = p.color || colors.ink; g.stroke();
  }

  // TRACE cursor: a cross with a dot, as on a graphing calculator.
  const c = s.cursor;
  if (c && Number.isFinite(c.x)) {
    const px = m.px(c.x);
    const py = Number.isFinite(c.y) ? m.py(c.y) : null;
    g.strokeStyle = colors.ink; g.lineWidth = 1;
    g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(Math.round(px) + 0.5, 0); g.lineTo(Math.round(px) + 0.5, H); g.stroke();
    g.setLineDash([]);
    if (py !== null && py > -20 && py < H + 20) {
      g.beginPath(); g.moveTo(px - 9, py); g.lineTo(px + 9, py); g.moveTo(px, py - 9); g.lineTo(px, py + 9);
      g.lineWidth = 1.5; g.strokeStyle = colors.ink; g.stroke();
      g.beginPath(); g.arc(px, py, 3.5, 0, 2 * Math.PI); g.fillStyle = c.color || colors.ink; g.fill();
    }
  }
}
