// Interactive 3D plots for 0.5: surfaces z = f(x, y), parametric surfaces,
// parametric space curves and 3D scatter plots. Canvas 2D with a painter's
// algorithm (far faces first), so it needs no WebGL and runs the same in the
// Android WebView, the PWA and a desktop browser.
//
// Touch: one finger rotates, two fingers zoom (pinch) and move, double tap
// resets. Mouse: drag rotates, wheel zooms, shift-drag moves.
//
// spec = {
//   title, labels: ['x','y','z'],
//   surface?: { nu, nv, X: Float64Array|number[], Y, Z }   (row-major, nu × nv points)
//   curve?:   { X, Y, Z }
//   points?:  { X, Y, Z }
// }

const TAU = Math.PI * 2;

/** Colour along a height ramp (blue → teal → green → amber → red). */
function ramp(t) {
  const stops = [[38, 70, 160], [30, 130, 150], [60, 150, 70], [220, 160, 40], [190, 50, 40]];
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x)); const f = x - i;
  return stops[i].map((c, k) => c + (stops[i + 1][k] - c) * f);
}

function fmt(v) {
  if (!Number.isFinite(v)) return '';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e4 || a < 1e-2)) return v.toExponential(1).replace('e+', 'e').replace('-', '−');
  return String(Number(v.toPrecision(3))).replace('-', '−');
}

export class Plot3D {
  constructor(host, spec) {
    this.host = host; this.spec = spec;
    host.classList.add('chart', 'plot3d');
    if (spec.title) { const t = document.createElement('div'); t.className = 'chart-title'; t.textContent = spec.title; host.append(t); }
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'chart-canvas plot3d-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', `${spec.title || '3D plot'}. Drag to rotate, pinch to zoom.`);
    host.append(this.canvas);
    const foot = document.createElement('div'); foot.className = 'chart-foot';
    this.info = document.createElement('div'); this.info.className = 'chart-readout';
    this.info.textContent = 'Drag to rotate · pinch to zoom · double tap to reset';
    const btns = document.createElement('div'); btns.className = 'plot3d-tools';
    const mk = (label, aria, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip plot3d-btn'; b.textContent = label; b.setAttribute('aria-label', aria); b.addEventListener('click', fn); btns.append(b); return b; };
    mk('Reset', 'Reset the view', () => this.reset());
    mk('Top', 'View from above', () => { this.az = 0; this.el = Math.PI / 2 - 0.001; this.draw(); });
    this.wireBtn = mk('Mesh', 'Show or hide the mesh lines', () => { this.wire = !this.wire; this.draw(); });
    foot.append(this.info, btns);
    host.append(foot);
    this.#prepare();
    this.reset();
    this.#bind();
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.draw()) : null;
    this.ro?.observe(this.canvas);
  }

  destroy() { this.ro?.disconnect(); if (this.frame) cancelAnimationFrame(this.frame); this.frame = 0; }

  reset() { this.az = -Math.PI / 4 - 0.35; this.el = 0.5; this.zoom = 1; this.pan = { x: 0, y: 0 }; this.wire = true; this.draw(); }

  /** Data bounds and normalized coordinates in [−1, 1]³. */
  #prepare() {
    const s = this.spec;
    const all = [s.surface, s.curve, s.points].filter(Boolean);
    const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
    for (const d of all) {
      [d.X, d.Y, d.Z].forEach((arr, k) => {
        for (const v of arr) if (Number.isFinite(v)) { if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
      });
    }
    for (let k = 0; k < 3; k++) {
      if (!Number.isFinite(lo[k])) { lo[k] = -1; hi[k] = 1; }
      if (hi[k] - lo[k] < 1e-12 * Math.max(1, Math.abs(lo[k]))) { lo[k] -= 1; hi[k] += 1; }
    }
    if (s.zRange) { lo[2] = s.zRange[0]; hi[2] = s.zRange[1]; }
    // Shapes in space (a torus, a helix) keep their proportions; a surface
    // z = f(x, y) is stretched to fill the box, as graphing calculators do.
    if (s.equalAspect) {
      const half = Math.max(...[0, 1, 2].map((k) => (hi[k] - lo[k]) / 2));
      for (let k = 0; k < 3; k++) { const c = (hi[k] + lo[k]) / 2; lo[k] = c - half; hi[k] = c + half; }
    }
    this.lo = lo; this.hi = hi;
    const n = (v, k) => (Number.isFinite(v) ? ((v - lo[k]) / (hi[k] - lo[k])) * 2 - 1 : NaN);
    const norm = (d) => ({ x: Array.from(d.X, (v) => n(v, 0)), y: Array.from(d.Y, (v) => n(v, 1)), z: Array.from(d.Z, (v) => Math.max(-1.6, Math.min(1.6, n(v, 2)))), zr: Array.from(d.Z) });
    this.surf = s.surface ? { ...norm(s.surface), nu: s.surface.nu, nv: s.surface.nv } : null;
    this.curve = s.curve ? norm(s.curve) : null;
    this.pts = s.points ? norm(s.points) : null;
  }

  /** Draw at once (the benchmark times this); draw() waits for the next frame. */
  drawNow() { if (this.frame) cancelAnimationFrame(this.frame); this.frame = 0; this.#draw(); }

  draw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.#draw(); });
  }

  /** Project a normalized point: returns [sx, sy, depth]. */
  #proj() {
    const ca = Math.cos(this.az); const sa = Math.sin(this.az); const ce = Math.cos(this.el); const se = Math.sin(this.el);
    const W = this.W; const H = this.H;
    const scale = Math.min(W, H) * 0.29 * this.zoom;
    const cx = W / 2 + this.pan.x; const cy = H / 2 + this.pan.y;
    return (x, y, z) => {
      // Rotate about z (azimuth), then tilt (elevation); z is up.
      // Camera sits at elevation el, looking toward +y1; depth grows away from it.
      const x1 = x * ca - y * sa; const y1 = x * sa + y * ca;
      const depth = y1 * ce - z * se;
      const up = z * ce + y1 * se;
      return [cx + x1 * scale, cy - up * scale, depth];
    };
  }

  #draw() {
    const cv = this.canvas;
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.W = r.width; this.H = r.height;
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.documentElement);
    const bg = cs.getPropertyValue('--lcd').trim() || '#b6c3a2';
    const ink = cs.getPropertyValue('--ink').trim() || '#1b2416';
    const muted = cs.getPropertyValue('--ink-muted').trim() || '#4c5a42';
    g.fillStyle = bg; g.fillRect(0, 0, this.W, this.H);
    const P = this.#proj();
    const font = this.W >= 560 ? 11 : 10;
    g.font = `${font}px system-ui, sans-serif`;

    // Bounding box: back edges first.
    const corners = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);
    const edges = [];
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      const a = corners[i]; const b = corners[j];
      if ((a[0] !== b[0]) + (a[1] !== b[1]) + (a[2] !== b[2]) === 1) edges.push([a, b]);
    }
    const drawEdges = (front) => {
      g.strokeStyle = front ? 'rgba(27,36,22,0.35)' : 'rgba(27,36,22,0.18)'; g.lineWidth = 1;
      g.beginPath();
      for (const [a, b] of edges) {
        const pa = P(...a); const pb = P(...b);
        const isFront = (pa[2] + pb[2]) / 2 < 0;
        if (isFront !== front) continue;
        g.moveTo(pa[0], pa[1]); g.lineTo(pb[0], pb[1]);
      }
      g.stroke();
    };
    drawEdges(false);
    // Floor grid.
    g.strokeStyle = 'rgba(27,36,22,0.10)'; g.beginPath();
    for (let k = -1; k <= 1; k += 0.5) {
      let p = P(k, -1, -1); let q = P(k, 1, -1); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]);
      p = P(-1, k, -1); q = P(1, k, -1); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]);
    }
    g.stroke();

    // Surface quads, far to near.
    if (this.surf) {
      const { nu, nv, x, y, z } = this.surf;
      const quads = [];
      const pr = new Array(nu * nv);
      for (let i = 0; i < nu * nv; i++) pr[i] = Number.isFinite(z[i]) && Number.isFinite(x[i]) && Number.isFinite(y[i]) ? P(x[i], y[i], z[i]) : null;
      const L = [0.35, -0.45, 0.82]; // light direction
      for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
        const a = i * nv + j; const b = a + 1; const c = a + nv + 1; const d = a + nv;
        if (!pr[a] || !pr[b] || !pr[c] || !pr[d]) continue;
        const depth = (pr[a][2] + pr[b][2] + pr[c][2] + pr[d][2]) / 4;
        // Normal for shading.
        const ux = x[c] - x[a]; const uy = y[c] - y[a]; const uz = z[c] - z[a];
        const vx = x[d] - x[b]; const vy = y[d] - y[b]; const vz = z[d] - z[b];
        const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const shade = Math.abs((nx * L[0] + ny * L[1] + nz * L[2]) / nl);
        const t = ((z[a] + z[b] + z[c] + z[d]) / 4 + 1) / 2;
        quads.push({ a, b, c, d, depth, shade, t });
      }
      quads.sort((p, q) => q.depth - p.depth);
      g.lineWidth = 0.6;
      for (const qd of quads) {
        const col = ramp(qd.t).map((v) => Math.round(v * (0.55 + 0.45 * qd.shade)));
        g.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        g.beginPath();
        g.moveTo(pr[qd.a][0], pr[qd.a][1]); g.lineTo(pr[qd.b][0], pr[qd.b][1]); g.lineTo(pr[qd.c][0], pr[qd.c][1]); g.lineTo(pr[qd.d][0], pr[qd.d][1]);
        g.closePath(); g.fill();
        if (this.wire) { g.strokeStyle = 'rgba(20,25,15,0.35)'; g.stroke(); } else { g.strokeStyle = g.fillStyle; g.stroke(); }
      }
    }
    if (this.curve) {
      const { x, y, z } = this.curve;
      g.lineWidth = 2.2; g.strokeStyle = '#1f4fa8'; g.beginPath();
      let pen = false;
      for (let i = 0; i < x.length; i++) {
        if (!Number.isFinite(x[i] + y[i] + z[i])) { pen = false; continue; }
        const p = P(x[i], y[i], z[i]);
        if (pen) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]);
        pen = true;
      }
      g.stroke();
    }
    if (this.pts) {
      const { x, y, z } = this.pts;
      const order = x.map((_, i) => i).filter((i) => Number.isFinite(x[i] + y[i] + z[i])).map((i) => ({ i, p: P(x[i], y[i], z[i]) })).sort((a, b) => b.p[2] - a.p[2]);
      for (const { i, p } of order) {
        const col = ramp((z[i] + 1) / 2);
        g.fillStyle = `rgb(${col.map(Math.round).join(',')})`;
        g.beginPath(); g.arc(p[0], p[1], 4, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(20,25,15,0.6)'; g.lineWidth = 0.8; g.stroke();
      }
    }
    drawEdges(true);

    // Axis labels on three edges nearest the viewer.
    const labels = this.spec.labels || ['x', 'y', 'z'];
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    const pick = (cands) => cands.map((c) => ({ c, p: P(...c) })).sort((a, b) => a.p[2] - b.p[2])[0].c;
    const xe = pick([[0, -1, -1], [0, 1, -1]]); const ye = pick([[-1, 0, -1], [1, 0, -1]]);
    const ze = pick([[-1, -1, 0], [1, -1, 0], [-1, 1, 0], [1, 1, 0]]);
    const tick = (k, at, offset) => {
      const lo = [...at]; const hi = [...at]; lo[k] = -1; hi[k] = 1;
      const pl = P(...lo); const ph = P(...hi); const pm = P(...at);
      g.fillStyle = muted;
      g.fillText(fmt(this.lo[k]), pl[0] + offset[0], pl[1] + offset[1]);
      g.fillText(fmt(this.hi[k]), ph[0] + offset[0], ph[1] + offset[1]);
      g.fillStyle = ink; g.font = `bold ${font + 1}px system-ui, sans-serif`;
      g.fillText(labels[k], pm[0] + offset[0] * 1.6, pm[1] + offset[1] * 1.6);
      g.font = `${font}px system-ui, sans-serif`;
    };
    const out = (pt) => { const p = P(...pt); const c = P(0, 0, pt[2]); const dx = p[0] - c[0]; const dy = p[1] - c[1]; const l = Math.hypot(dx, dy) || 1; return [dx / l * 14, dy / l * 14]; };
    tick(0, xe, out(xe)); tick(1, ye, out(ye)); tick(2, ze, [P(...ze)[0] < this.W / 2 ? -18 : 18, 0]);
  }

  #bind() {
    const cv = this.canvas;
    const pts = new Map(); let start = null; let lastTap = 0; let moved = false;
    const local = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const snapshot = () => ({ az: this.az, el: this.el, zoom: this.zoom, pan: { ...this.pan }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])) });
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, local(e)); start = snapshot(); moved = false; });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, local(e));
      const ids = [...pts.keys()].filter((k) => start.pts.has(k));
      if (ids.length >= 2) {
        const [a, b] = ids;
        const d0 = Math.hypot(start.pts.get(a).x - start.pts.get(b).x, start.pts.get(a).y - start.pts.get(b).y);
        const d1 = Math.hypot(pts.get(a).x - pts.get(b).x, pts.get(a).y - pts.get(b).y);
        this.zoom = Math.max(0.3, Math.min(8, start.zoom * (d1 / Math.max(20, d0))));
        const m0 = { x: (start.pts.get(a).x + start.pts.get(b).x) / 2, y: (start.pts.get(a).y + start.pts.get(b).y) / 2 };
        const m1 = { x: (pts.get(a).x + pts.get(b).x) / 2, y: (pts.get(a).y + pts.get(b).y) / 2 };
        this.pan = { x: start.pan.x + m1.x - m0.x, y: start.pan.y + m1.y - m0.y };
        moved = true;
      } else {
        const p0 = start.pts.get(ids[0]); const q = pts.get(ids[0]);
        if (!p0) return;
        const dx = q.x - p0.x; const dy = q.y - p0.y;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true;
        if (e.shiftKey) this.pan = { x: start.pan.x + dx, y: start.pan.y + dy };
        else {
          this.az = start.az - dx * 0.01;
          this.el = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.001, start.el + dy * 0.01));
        }
      }
      e.preventDefault();
      this.draw();
    });
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (!moved && pts.size === 0 && e.type === 'pointerup') {
        const now = Date.now();
        if (now - lastTap < 320) { this.reset(); lastTap = 0; } else lastTap = now;
      }
      start = pts.size ? snapshot() : null;
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.3, Math.min(8, this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); this.draw(); }, { passive: false });
  }
}
