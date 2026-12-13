// Interactive crop box on a <canvas>. Touch, pen and mouse via pointer
// events: drag inside to move, drag an edge or corner to resize, drag
// outside the box to draw a new one. Keyboard: arrows move, Shift+arrows resize.

import { clampRect, dragRect, fitTransform, hitTest, rectFromPoints, defaultRect } from './crop-math.js';

const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', move: 'move' };

export class Cropper {
  constructor(canvas, { onChange } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onChange = onChange;
    this.source = null; // ImageBitmap or canvas holding the (rotated) image
    this.rect = null;
    this.drag = null;
    this.t = { scale: 1, offsetX: 0, offsetY: 0 };
    canvas.addEventListener('pointerdown', (e) => this.#down(e));
    canvas.addEventListener('pointermove', (e) => this.#move(e));
    canvas.addEventListener('pointerup', (e) => this.#up(e));
    canvas.addEventListener('pointercancel', (e) => this.#up(e));
    canvas.addEventListener('keydown', (e) => this.#key(e));
    canvas.tabIndex = 0;
    // On a touch screen only touches on the picture (and just around it, so
    // handles on its edge stay easy to grab) move the crop. A touch on the dark
    // space beside the picture or on the frame's side margins scrolls the page.
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1 && this.#onImage(e.touches[0].clientX, e.touches[0].clientY)) e.preventDefault();
    }, { passive: false });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  get width() { return this.source?.width ?? 0; }
  get height() { return this.source?.height ?? 0; }

  setImage(source) {
    this.source = source;
    this.rect = defaultRect(source.width, source.height);
    this.draw();
    this.onChange?.(this.rect);
  }

  clear() {
    this.source = null;
    this.rect = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Set the crop box in image pixels (clamped to the image). */
  setRect(r) {
    if (!this.source) return;
    this.rect = clampRect(r, this.width, this.height);
    this.draw();
    this.onChange?.(this.rect);
  }

  resetRect() {
    if (!this.source) return;
    this.rect = defaultRect(this.width, this.height);
    this.draw();
    this.onChange?.(this.rect);
  }

  /** Rotate the image 90 degrees clockwise. */
  rotate() {
    if (!this.source) return;
    const c = document.createElement('canvas');
    c.width = this.height;
    c.height = this.width;
    const g = c.getContext('2d');
    g.translate(c.width, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(this.source, 0, 0);
    this.setImage(c);
  }

  /** RGBA pixels of the current crop as an ImageData. */
  getCropImageData() {
    if (!this.source || !this.rect) throw new Error('No image to crop.');
    const { x, y, width, height } = this.rect;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, width, height);
    g.drawImage(this.source, x, y, width, height, 0, 0, width, height);
    return g.getImageData(0, 0, width, height);
  }

  #toImage(e) {
    const b = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / b.width;
    const vx = (e.clientX - b.left) * dpr;
    const vy = (e.clientY - b.top) * dpr;
    return { x: (vx - this.t.offsetX) / this.t.scale, y: (vy - this.t.offsetY) / this.t.scale };
  }

  #tolerance() {
    // ~22 CSS px grab radius, large enough for fingers.
    const b = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / Math.max(1, b.width);
    return (22 * dpr) / this.t.scale;
  }

  /** Whether a point on the screen is on the picture, or within a finger's reach of it. */
  #onImage(clientX, clientY) {
    if (!this.source) return false;
    const b = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / Math.max(1, b.width);
    const x = (clientX - b.left) * dpr, y = (clientY - b.top) * dpr;
    const { scale: s, offsetX: ox, offsetY: oy } = this.t;
    const pad = 16 * dpr;
    return x >= ox - pad && x <= ox + this.width * s + pad && y >= oy - pad && y <= oy + this.height * s + pad;
  }

  #down(e) {
    if (!this.source) return;
    if (e.pointerType !== 'mouse' && !this.#onImage(e.clientX, e.clientY)) return; // let the page scroll
    const p = this.#toImage(e);
    const handle = hitTest(this.rect, p.x, p.y, this.#tolerance()) || 'new';
    this.drag = { handle, start: { ...this.rect }, px: p.x, py: p.y };
    this.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  #move(e) {
    if (!this.source) return;
    const p = this.#toImage(e);
    if (!this.drag) {
      const h = hitTest(this.rect, p.x, p.y, this.#tolerance());
      this.canvas.style.cursor = h ? CURSORS[h] : 'crosshair';
      return;
    }
    const { handle, start, px, py } = this.drag;
    this.rect = handle === 'new'
      ? rectFromPoints(px, py, p.x, p.y, this.width, this.height)
      : dragRect(start, handle, p.x - px, p.y - py, this.width, this.height);
    this.draw();
    e.preventDefault();
  }

  #up(e) {
    if (!this.drag) return;
    // A tap without movement on 'new' would make a tiny box: keep the old one.
    if (this.drag.handle === 'new' && (this.rect.width < 12 || this.rect.height < 12)) this.rect = this.drag.start;
    this.drag = null;
    try { this.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    this.draw();
    this.onChange?.(this.rect);
  }

  #key(e) {
    if (!this.rect) return;
    const step = Math.max(1, Math.round(Math.max(this.width, this.height) / 100));
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    this.rect = e.shiftKey
      ? dragRect(this.rect, 'se', d[0], d[1], this.width, this.height)
      : clampRect({ ...this.rect, x: this.rect.x + d[0], y: this.rect.y + d[1] }, this.width, this.height);
    this.draw();
    this.onChange?.(this.rect);
    e.preventDefault();
  }

  draw() {
    const c = this.canvas;
    const b = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(b.width * dpr));
    const H = Math.max(1, Math.round(b.height * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = this.ctx;
    g.clearRect(0, 0, W, H);
    if (!this.source) return;
    this.t = fitTransform(this.width, this.height, W, H);
    const { scale: s, offsetX: ox, offsetY: oy } = this.t;
    g.drawImage(this.source, ox, oy, this.width * s, this.height * s);
    const r = this.rect;
    const rx = ox + r.x * s, ry = oy + r.y * s, rw = r.width * s, rh = r.height * s;
    // Dim outside the crop.
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath();
    g.rect(ox, oy, this.width * s, this.height * s);
    g.rect(rx, ry, rw, rh);
    g.fill('evenodd');
    // A thin outline with short corner brackets and edge ticks: easy to see
    // and to grab (the grab area is larger than what is drawn), without
    // covering the formula.
    g.strokeStyle = '#e2aa3c';
    g.lineWidth = 1.5 * dpr;
    g.strokeRect(rx, ry, rw, rh);
    g.fillStyle = '#e2aa3c';
    // Marks sit just inside the box, so they show even when it fills the image.
    const t = 4 * dpr;
    const L = Math.min(18 * dpr, rw / 3, rh / 3);
    for (const [cx, cy, sx, sy] of [[rx, ry, 1, 1], [rx + rw, ry, -1, 1], [rx, ry + rh, 1, -1], [rx + rw, ry + rh, -1, -1]]) {
      g.fillRect(sx > 0 ? cx : cx - L, sy > 0 ? cy : cy - t, L, t);
      g.fillRect(sx > 0 ? cx : cx - t, sy > 0 ? cy : cy - L, t, L);
    }
    const m = Math.min(14 * dpr, rw / 4, rh / 4);
    g.fillRect(rx + rw / 2 - m / 2, ry, m, t);
    g.fillRect(rx + rw / 2 - m / 2, ry + rh - t, m, t);
    g.fillRect(rx, ry + rh / 2 - m / 2, t, m);
    g.fillRect(rx + rw - t, ry + rh / 2 - m / 2, t, m);
  }
}
