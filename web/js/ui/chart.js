// A small interactive chart for numeric results (0.5): ODE solutions,
// phase planes, histograms, distributions, fits, interpolation and
// iteration plots. Drawn on a canvas in the colours of the graph screen.
//
// Touch: drag to move, pinch to zoom (each axis follows the fingers), tap
// to read the nearest data point, double tap to reset. Mouse: drag, wheel,
// click, double click.
//
// spec = { title, xLabel, yLabel, xRange?, yRange?, series: [
//   { name, kind: 'line'|'points'|'bars'|'area', x: [], y: [], width?, dashed?, highlight?, straight?, highlightIf? } ] }

import { niceStep } from '../graph/view.js';
import { CURVE_COLORS } from '../graph/plotter.js';

const PAD = { l: 44, r: 10, t: 8, b: 28 };

function fmtTick(v, step) {
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e+', 'e');
  const dec = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
  return v.toFixed(dec).replace('-', '−');
}
function fmtRead(v) {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e6 || a < 1e-4)) return v.toExponential(4).replace('-', '−');
  return String(Number(v.toPrecision(7))).replace('-', '−');
}

/** Data bounds with a little margin. */
function bounds(spec) {
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  for (const s of spec.series) {
    for (let i = 0; i < s.x.length; i++) {
      const x = s.x[i]; const y = s.y[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const hw = s.kind === 'bars' ? (s.width ?? 0) / 2 : 0;
      x0 = Math.min(x0, x - hw); x1 = Math.max(x1, x + hw); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (s.kind === 'bars' || s.kind === 'area') y0 = Math.min(y0, 0);
  }
  if (!Number.isFinite(x0)) { x0 = -1; x1 = 1; y0 = -1; y1 = 1; }
  if (spec.xRange) [x0, x1] = spec.xRange;
  if (spec.yRange) [y0, y1] = spec.yRange;
  if (x1 - x0 < 1e-300) { x0 -= 1; x1 += 1; }
  if (y1 - y0 < 1e-300 * Math.max(1, Math.abs(y0))) { const d = Math.abs(y0) * 0.1 || 1; y0 -= d; y1 += d; }
  const my = (y1 - y0) * 0.06;
  const hasBars = spec.series.some((s) => s.kind === 'bars' || s.kind === 'area');
  return { x0, x1, y0: hasBars && y0 === 0 ? 0 : y0 - my, y1: y1 + my };
}

export class Chart {
  /**
   * @param {HTMLElement} host  element to fill (gets a canvas, legend and readout)
   * @param {object} spec
   */
  constructor(host, spec) {
    this.host = host; this.spec = spec;
    this.home = bounds(spec);
    this.view = { ...this.home };
    host.classList.add('chart');
    if (spec.title) {
      const t = document.createElement('div'); t.className = 'chart-title'; t.textContent = spec.title; host.append(t);
    }
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'chart-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', `${spec.title || 'Chart'}: ${spec.series.map((s) => s.name).join(', ')}`);
    host.append(this.canvas);
    const foot = document.createElement('div'); foot.className = 'chart-foot';
    this.legend = document.createElement('div'); this.legend.className = 'chart-legend';
    spec.series.forEach((s, i) => {
      if (!s.name) return;
      const item = document.createElement('span'); item.className = 'chart-key';
      item.style.setProperty('--c', this.color(s, i));
      item.textContent = s.name;
      this.legend.append(item);
    });
    this.readout = document.createElement('div'); this.readout.className = 'chart-readout';
    this.readout.setAttribute('aria-live', 'polite');
    this.readout.textContent = 'Tap the chart to read a point';
    foot.append(this.legend, this.readout);
    host.append(foot);
    this.cursor = null;
    this.#bind();
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.draw()) : null;
    this.ro?.observe(this.canvas);
    this.draw();
  }

  color(s, i) {
    if (s.highlight) return '#b3261e';
    if (typeof s.colorRamp === 'number') {
      // Low levels blue, high levels red (contour plots).
      const stops = [[38, 70, 160], [30, 130, 150], [60, 150, 70], [220, 160, 40], [190, 50, 40]];
      const x = Math.max(0, Math.min(1, s.colorRamp)) * (stops.length - 1);
      const k = Math.min(stops.length - 2, Math.floor(x)); const f = x - k;
      const c = stops[k].map((v, n) => Math.round(v + (stops[k + 1][n] - v) * f));
      return `rgb(${c.join(',')})`;
    }
    return CURVE_COLORS[i % (CURVE_COLORS.length - 1)];
  }

  #colors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n, d) => cs.getPropertyValue(n).trim() || d;
    return { bg: v('--lcd', '#b6c3a2'), ink: v('--ink', '#1b2416'), muted: v('--ink-muted', '#4c5a42'), grid: 'rgba(27, 36, 22, 0.13)' };
  }

  #map() {
    const W = this.W; const H = this.H; const v = this.view;
    const pw = W - PAD.l - PAD.r; const ph = H - PAD.t - PAD.b;
    return {
      px: (x) => PAD.l + (x - v.x0) / (v.x1 - v.x0) * pw,
      py: (y) => PAD.t + (v.y1 - y) / (v.y1 - v.y0) * ph,
      ix: (p) => v.x0 + (p - PAD.l) / pw * (v.x1 - v.x0),
      iy: (p) => v.y1 - (p - PAD.t) / ph * (v.y1 - v.y0),
      pw, ph,
    };
  }

  draw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.#draw(); });
  }

  #draw() {
    const cv = this.canvas;
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.W = r.width; this.H = r.height;
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) {
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = this.#colors();
    const m = this.#map();
    const v = this.view;
    const font = this.W >= 560 ? 11.5 : 10;
    g.fillStyle = c.bg; g.fillRect(0, 0, this.W, this.H);
    // Grid and labels.
    const sx = niceStep(v.x1 - v.x0, m.pw, font * 6.5);
    const sy = niceStep(v.y1 - v.y0, m.ph, font * 3.6);
    g.strokeStyle = c.grid; g.lineWidth = 1; g.beginPath();
    for (let x = Math.ceil(v.x0 / sx) * sx; x <= v.x1 + sx * 1e-9; x += sx) { const p = Math.round(m.px(x)) + 0.5; g.moveTo(p, PAD.t); g.lineTo(p, PAD.t + m.ph); }
    for (let y = Math.ceil(v.y0 / sy) * sy; y <= v.y1 + sy * 1e-9; y += sy) { const p = Math.round(m.py(y)) + 0.5; g.moveTo(PAD.l, p); g.lineTo(PAD.l + m.pw, p); }
    g.stroke();
    g.strokeStyle = c.muted; g.beginPath();
    if (v.y0 < 0 && v.y1 > 0) { const p = Math.round(m.py(0)) + 0.5; g.moveTo(PAD.l, p); g.lineTo(PAD.l + m.pw, p); }
    if (v.x0 < 0 && v.x1 > 0) { const p = Math.round(m.px(0)) + 0.5; g.moveTo(p, PAD.t); g.lineTo(p, PAD.t + m.ph); }
    g.stroke();
    g.strokeStyle = c.ink; g.strokeRect(PAD.l + 0.5, PAD.t + 0.5, m.pw, m.ph);
    g.fillStyle = c.ink; g.font = `${font}px system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'top';
    let lastRight = -Infinity;
    for (let x = Math.ceil(v.x0 / sx) * sx; x <= v.x1 + sx * 1e-9; x += sx) {
      const t = fmtTick(Math.abs(x) < sx * 1e-9 ? 0 : x, sx); const p = m.px(x); const w = g.measureText(t).width;
      if (p - w / 2 < lastRight + 4) continue;
      g.fillText(t, p, PAD.t + m.ph + 3); lastRight = p + w / 2;
    }
    g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let y = Math.ceil(v.y0 / sy) * sy; y <= v.y1 + sy * 1e-9; y += sy) g.fillText(fmtTick(Math.abs(y) < sy * 1e-9 ? 0 : y, sy), PAD.l - 3, m.py(y));
    g.fillStyle = c.muted; g.textAlign = 'right'; g.textBaseline = 'bottom';
    if (this.spec.xLabel) g.fillText(this.spec.xLabel, PAD.l + m.pw, this.H - 1);
    if (this.spec.yLabel) { g.save(); g.translate(10, PAD.t + 2); g.rotate(-Math.PI / 2); g.textAlign = 'right'; g.textBaseline = 'top'; g.fillText(this.spec.yLabel, 0, -8); g.restore(); }
    // Series, clipped to the plot area.
    g.save(); g.beginPath(); g.rect(PAD.l, PAD.t, m.pw, m.ph); g.clip();
    this.spec.series.forEach((s, i) => this.#series(g, s, this.color(s, i), m));
    if (this.cursor) {
      const { x, y } = this.cursor;
      g.strokeStyle = c.ink; g.lineWidth = 1; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(m.px(x), PAD.t); g.lineTo(m.px(x), PAD.t + m.ph); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(m.px(x), m.py(y), 4.5, 0, 2 * Math.PI); g.stroke();
    }
    g.restore();
  }

  #series(g, s, col, m) {
    const n = Math.min(s.x.length, s.y.length);
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2;
    const clampY = (y) => Math.max(-1e5, Math.min(1e5, y));
    if (s.kind === 'bars') {
      const w = s.width ?? 1;
      for (let i = 0; i < n; i++) {
        const x = s.x[i]; const y = s.y[i];
        if (!Number.isFinite(y)) continue;
        const a = m.px(x - w / 2); const b = m.px(x + w / 2); const top = m.py(y); const base = m.py(0);
        const hi = s.highlightIf && x >= s.highlightIf[0] && x <= s.highlightIf[1];
        g.globalAlpha = s.highlightIf && !hi ? 0.35 : 0.8;
        g.fillRect(Math.min(a, b) + 0.5, Math.min(top, base), Math.max(1, Math.abs(b - a) - 1), Math.abs(base - top));
      }
      g.globalAlpha = 1;
      return;
    }
    if (s.kind === 'points') {
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(s.x[i]) || !Number.isFinite(s.y[i])) continue;
        g.beginPath(); g.arc(m.px(s.x[i]), clampY(m.py(s.y[i])), s.highlight ? 5 : 3.5, 0, 2 * Math.PI);
        if (s.highlight) { g.lineWidth = 2.5; g.stroke(); } else g.fill();
      }
      return;
    }
    // line and area
    if (s.dashed) g.setLineDash([6, 4]);
    g.beginPath();
    let pen = false;
    for (let i = 0; i < n; i++) {
      const x = s.x[i]; const y = s.y[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) { pen = false; continue; }
      const X = m.px(x); const Y = clampY(m.py(y));
      if (pen) g.lineTo(X, Y); else g.moveTo(X, Y);
      pen = true;
    }
    g.stroke(); g.setLineDash([]);
    if (s.markers) for (let i = 0; i < n; i++) { g.beginPath(); g.arc(m.px(s.x[i]), clampY(m.py(s.y[i])), 2.5, 0, 2 * Math.PI); g.fill(); }
    if (s.kind === 'area') {
      g.globalAlpha = 0.25;
      g.beginPath();
      let started = false; let firstX = 0; let lastX = 0;
      for (let i = 0; i < n; i++) {
        const x = s.x[i]; const y = s.y[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const X = m.px(x); const Y = clampY(m.py(y));
        if (!started) { g.moveTo(X, m.py(0)); g.lineTo(X, Y); firstX = X; started = true; } else g.lineTo(X, Y);
        lastX = X;
      }
      if (started) { g.lineTo(lastX, m.py(0)); g.lineTo(firstX, m.py(0)); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
      if (s.straight) {
        // Vertical panel edges (trapezoids).
        g.lineWidth = 1; g.beginPath();
        for (let i = 0; i < n; i++) if (Number.isFinite(s.y[i])) { g.moveTo(m.px(s.x[i]), m.py(0)); g.lineTo(m.px(s.x[i]), clampY(m.py(s.y[i]))); }
        g.stroke();
      }
    }
  }

  /** The data point nearest to a canvas position. */
  #nearest(px, py) {
    const m = this.#map();
    let best = null; let bd = Infinity;
    this.spec.series.forEach((s) => {
      const n = Math.min(s.x.length, s.y.length);
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(s.x[i]) || !Number.isFinite(s.y[i])) continue;
        const d = (m.px(s.x[i]) - px) ** 2 + (m.py(s.y[i]) - py) ** 2 * (s.kind === 'bars' ? 0.05 : 1);
        if (d < bd) { bd = d; best = { s, i, x: s.x[i], y: s.y[i] }; }
      }
    });
    return best;
  }

  #tap(p) {
    const hit = this.#nearest(p.x, p.y);
    if (!hit) return;
    this.cursor = { x: hit.x, y: hit.y };
    const xl = this.spec.xLabel || 'x'; const yl = this.spec.yLabel || 'y';
    this.readout.textContent = `${hit.s.name ? `${hit.s.name}: ` : ''}${xl} = ${fmtRead(hit.x)}, ${hit.s.kind === 'bars' ? (yl || 'value') : yl} = ${fmtRead(hit.y)}`;
    this.draw();
  }

  reset() { this.view = { ...this.home }; this.cursor = null; this.readout.textContent = 'Tap the chart to read a point'; this.draw(); }

  #bind() {
    const cv = this.canvas;
    const pts = new Map();
    let start = null; let moved = false; let lastTap = 0;
    const local = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture?.(e.pointerId);
      pts.set(e.pointerId, local(e));
      start = { view: { ...this.view }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])) };
      moved = false;
    });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, local(e));
      const m = this.#map();
      const v0 = start.view;
      const sxPer = (v0.x1 - v0.x0) / m.pw; const syPer = (v0.y1 - v0.y0) / m.ph;
      const ids = [...pts.keys()].filter((k) => start.pts.has(k));
      if (ids.length >= 2) {
        const [a, b] = ids;
        const p0 = start.pts.get(a); const p1 = start.pts.get(b); const q0 = pts.get(a); const q1 = pts.get(b);
        const fx = Math.abs(p1.x - p0.x) > 30 ? Math.abs(q1.x - q0.x) / Math.abs(p1.x - p0.x) : 1;
        const fy = Math.abs(p1.y - p0.y) > 30 ? Math.abs(q1.y - q0.y) / Math.abs(p1.y - p0.y) : 1;
        const cx0 = (p0.x + p1.x) / 2; const cy0 = (p0.y + p1.y) / 2; const cx1 = (q0.x + q1.x) / 2; const cy1 = (q0.y + q1.y) / 2;
        const X = v0.x0 + (cx0 - PAD.l) * sxPer; const Y = v0.y1 - (cy0 - PAD.t) * syPer;
        const wx = (v0.x1 - v0.x0) / Math.max(0.05, fx); const wy = (v0.y1 - v0.y0) / Math.max(0.05, fy);
        const x0 = X - (cx1 - PAD.l) / m.pw * wx; const y1 = Y + (cy1 - PAD.t) / m.ph * wy;
        this.view = { x0, x1: x0 + wx, y0: y1 - wy, y1 };
        moved = true;
      } else {
        const p0 = start.pts.get(ids[0]); const q = pts.get(ids[0]);
        if (!p0) return;
        const dx = q.x - p0.x; const dy = q.y - p0.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        this.view = { x0: v0.x0 - dx * sxPer, x1: v0.x1 - dx * sxPer, y0: v0.y0 + dy * syPer, y1: v0.y1 + dy * syPer };
      }
      e.preventDefault();
      this.draw();
    });
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (!moved && pts.size === 0 && e.type === 'pointerup') {
        const now = Date.now();
        if (now - lastTap < 320) { this.reset(); lastTap = 0; } else { this.#tap(p); lastTap = now; }
      }
      start = pts.size ? { view: { ...this.view }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])) } : null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = local(e); const m = this.#map();
      const X = m.ix(p.x); const Y = m.iy(p.y); const f = e.deltaY < 0 ? 1 / 1.2 : 1.2;
      const v = this.view;
      this.view = { x0: X - (X - v.x0) * f, x1: X + (v.x1 - X) * f, y0: Y - (Y - v.y0) * f, y1: Y + (v.y1 - Y) * f };
      this.draw();
    }, { passive: false });
  }
}
