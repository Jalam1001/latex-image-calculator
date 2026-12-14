// The graph mode of the calculator, laid out like a graphing calculator:
// Y= (up to six functions, each with its colour and on/off), WINDOW,
// ZOOM, TRACE, CALC (value, zero, minimum, maximum, intersect, dy/dx,
// ∫f(x)dx), TABLE and GRAPH. Drag to move the graph, pinch or scroll to
// zoom. Functions are read by the calculator's engine (in its worker) and
// compiled to fast JavaScript here.

import { compileFunction } from './compile.js';
import { drawGraph, CURVE_COLORS } from './plotter.js';
import {
  STANDARD, TRACE_STEPS, copyWindow, windowProblem, label as windowLabel, mapping, zoomAt, pan,
  trigWindow, decimalWindow, integerWindow, squareWindow, fitWindow, fmt,
} from './view.js';
import { findZeros, findExtrema, findIntersections, derivative, integrate } from './analyze.js';
import { renderLatex } from '../latex/render.js';

export const SLOTS = 6;
const STORE = 'lic-graph';

export const ZOOM_ITEMS = Object.freeze([
  ['in', 'Zoom In'], ['out', 'Zoom Out'], ['standard', 'ZStandard'], ['trig', 'ZTrig'],
  ['decimal', 'ZDecimal'], ['square', 'ZSquare'], ['integer', 'ZInteger'], ['fit', 'ZoomFit'],
]);
export const CALC_ITEMS = Object.freeze([
  ['value', 'value'], ['zero', 'zero'], ['minimum', 'minimum'], ['maximum', 'maximum'],
  ['intersect', 'intersect'], ['dydx', 'dy/dx'], ['integral', '∫f(x)dx'],
]);

const sub = (n) => String(n).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]);
export const slotName = (i) => `Y${sub(i + 1)}`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class GraphUI {
  /**
   * @param {object} o
   * @param {object} o.ui        elements: panel, canvas, screens{graph,y,window,table,menu}, readout, arrows, softkeys
   * @param {object} o.compute   ComputeClient (functionOf)
   * @param {() => 'rad'|'deg'} o.angle
   * @param {(on:boolean) => void} o.onKeysWanted  show or hide the keypad under the screen
   */
  constructor({ ui, compute, angle, onKeysWanted }) {
    this.ui = ui;
    this.compute = compute;
    this.angle = angle;
    this.onKeysWanted = onKeysWanted;
    this.fns = Array.from({ length: SLOTS }, () => ({ latex: '', on: true }));
    this.win = { ...STANDARD };
    this.tbl = { start: 0, step: 1 };
    this.screen = 'graph';
    this.tool = null; // TRACE or a CALC result
    this.compiled = Array.from({ length: SLOTS }, () => ({ key: '', f: null, error: '' }));
    this.target = null; // the Y= or WINDOW field the keypad types into
    this.active = false;
    this.frame = 0;
    this.info = el('div', 'g-info');
    this.askSlot = el('div', 'g-ask-slot');
    ui.readout.append(this.info, this.askSlot);
    this.#load();
    this.#buildY();
    this.#buildWindow();
    this.#buildMenus();
    this.#buildTable();
    this.#wireSoftkeys();
    this.#wireArrows();
    this.#wireGestures();
    new ResizeObserver(() => this.redraw()).observe(ui.canvas);
  }

  // ---------- state ----------
  #load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (s?.fns) s.fns.slice(0, SLOTS).forEach((f, i) => { this.fns[i] = { latex: String(f.latex || ''), on: f.on !== false }; });
      if (s?.win && !windowProblem(s.win)) this.win = copyWindow(s.win);
      if (s?.tbl && Number.isFinite(s.tbl.start) && s.tbl.step > 0) this.tbl = { start: s.tbl.start, step: s.tbl.step };
    } catch (_) { /* start fresh */ }
  }

  #save() {
    try { localStorage.setItem(STORE, JSON.stringify({ fns: this.fns, win: this.win, tbl: this.tbl })); } catch (_) { /* private mode */ }
  }

  /** Functions that are on and compiled, with their slot and colour. */
  curves() {
    const out = [];
    this.fns.forEach((fn, i) => {
      const c = this.compiled[i];
      if (fn.on && fn.latex.trim() && c.f) out.push({ i, f: c.f, color: CURVE_COLORS[i], latex: fn.latex });
    });
    return out;
  }

  /** Read every function again (after an edit, or when Rad/Deg changes). */
  async compileAll() {
    const angle = this.angle();
    await Promise.all(this.fns.map(async (fn, i) => {
      const latex = fn.latex.trim();
      const key = `${angle}|${latex}`;
      const c = this.compiled[i];
      if (c.key === key) return;
      c.key = key;
      if (!latex) { c.f = null; c.error = ''; return; }
      let r;
      try { r = await this.compute.functionOf(latex); } catch (e) { r = { ok: false, message: e.message }; }
      if (c.key !== key) return; // edited again meanwhile
      if (!r.ok) { c.f = null; c.error = r.message; return; }
      try { c.f = compileFunction(r.json, { angle }); c.error = ''; } catch (e) { c.f = null; c.error = e.message; }
    }));
    this.#showErrors();
    if (this.tool && this.tool.kind !== 'trace' && this.tool.kind !== 'value') this.#recalc();
    this.redraw();
    if (this.screen === 'table') this.#fillTable();
  }

  // ---------- screens ----------
  setActive(on) {
    this.active = on;
    this.ui.panel.hidden = !on;
    if (on) { this.compileAll(); this.show(this.screen); } else this.onKeysWanted(false);
  }

  #markKeys() {
    const screen = this.screen;
    const toolKey = this.tool && this.tool.kind !== 'none' ? (this.tool.kind === 'trace' ? 'trace' : 'calc') : 'graph';
    for (const b of this.ui.softkeys) {
      const on = screen === 'graph' ? b.dataset.screen === toolKey : b.dataset.screen === screen;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }

  show(screen) {
    this.screen = screen;
    const views = this.ui.screens;
    const view = screen === 'zoom' || screen === 'calc' ? 'menu' : screen;
    for (const [name, node] of Object.entries(views)) node.hidden = name !== view;
    this.#markKeys();
    this.ui.arrows.hidden = !(screen === 'graph' || screen === 'table');
    this.ui.readout.hidden = screen !== 'graph';
    if (screen === 'zoom' || screen === 'calc') this.#fillMenu(screen);
    if (screen === 'table') this.#fillTable();
    if (screen === 'window') this.#fillWindow();
    if (screen === 'y' && !this.target) this.target = this.yInputs.find((x) => !x.value.trim()) || this.yInputs[0];
    if (screen === 'window' && !(this.target && this.target.dataset.win)) this.target = this.winInputs.xmin;
    this.onKeysWanted(screen === 'y' || screen === 'window');
    if (screen === 'graph') this.redraw();
  }

  // ---------- Y= ----------
  #buildY() {
    const list = this.ui.screens.y;
    this.yInputs = [];
    this.yRows = [];
    this.fns.forEach((fn, i) => {
      const row = el('div', 'y-row');
      row.style.setProperty('--curve', CURVE_COLORS[i]);
      const toggle = el('button', 'y-on');
      toggle.type = 'button';
      toggle.innerHTML = `<span class="y-swatch" aria-hidden="true"></span><span class="y-name">${slotName(i)}</span><span class="y-eq">=</span>`;
      toggle.setAttribute('aria-pressed', String(fn.on));
      toggle.setAttribute('aria-label', `Y${i + 1} on or off`);
      toggle.addEventListener('click', () => {
        fn.on = !fn.on;
        toggle.setAttribute('aria-pressed', String(fn.on));
        this.#save();
        this.redraw();
      });
      const input = el('input', 'y-in');
      input.type = 'text';
      input.value = fn.latex;
      input.id = `y${i + 1}`;
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('aria-label', `Y${i + 1}, a function of x in LaTeX`);
      input.placeholder = i === 0 ? 'x^2-4' : '';
      input.addEventListener('focus', () => { this.target = input; });
      input.addEventListener('input', () => this.#edited(i));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.show('graph'); } });
      const tex = el('div', 'y-tex');
      const err = el('p', 'y-err');
      err.hidden = true;
      const main = el('div', 'y-main');
      main.append(input, tex, err);
      row.append(toggle, main);
      list.append(row);
      this.yInputs.push(input);
      this.yRows.push({ row, toggle, input, tex, err });
      this.#preview(i);
    });
  }

  #preview(i) {
    const r = this.yRows[i];
    if (!r) return;
    const latex = this.fns[i].latex.trim();
    if (!latex) { r.tex.textContent = ''; return; }
    if (!renderLatex(latex, r.tex).ok) r.tex.textContent = '';
  }

  #edited(i) {
    this.fns[i].latex = this.yInputs[i].value;
    this.#save();
    this.#preview(i);
    clearTimeout(this.editTimer);
    this.editTimer = setTimeout(() => this.compileAll(), 250);
  }

  #showErrors() {
    this.yRows?.forEach((r, i) => {
      const e = this.compiled[i].error;
      r.err.hidden = !e;
      r.err.textContent = e;
      r.row.classList.toggle('has-error', !!e);
      r.toggle.setAttribute('aria-pressed', String(this.fns[i].on));
    });
  }

  /** Put a function into the first empty Y= line (or the last line) and graph it. */
  addFunction(latex) {
    let i = this.fns.findIndex((f) => !f.latex.trim());
    if (this.fns.some((f) => f.latex.trim() === latex.trim())) i = this.fns.findIndex((f) => f.latex.trim() === latex.trim());
    if (i < 0) i = SLOTS - 1;
    this.#setSlot(i, latex, true);
    this.tool = null;
    this.compileAll();
    return i;
  }

  #setSlot(i, latex, on) {
    this.fns[i] = { latex, on };
    this.yInputs[i].value = latex;
    this.#preview(i);
    this.#save();
  }

  /** Load an example: its functions and its window. */
  async loadExample(ex) {
    for (let i = 0; i < SLOTS; i++) this.#setSlot(i, ex.fns[i] || '', true);
    this.tool = null;
    if (ex.win) this.win = { ...ex.win };
    await this.compileAll();
    if (ex.zoom) this.zoom(ex.zoom);
    this.show('graph');
    if (ex.calc) this.calc(ex.calc);
    this.#save();
  }

  // ---------- keypad, AC, delete, = while in Y= or WINDOW ----------
  keypadTarget() { return this.screen === 'y' || this.screen === 'window' ? this.target : null; }

  /** The field the keypad changed. */
  typed(input) {
    if (!input) return;
    const i = this.yInputs.indexOf(input);
    if (i >= 0) this.#edited(i);
  }

  clearTarget() {
    if (!this.target) return;
    this.target.value = '';
    this.typed(this.target);
  }

  enter() {
    if (this.screen === 'window') this.#applyWindow();
    this.show('graph');
  }

  // ---------- WINDOW ----------
  #buildWindow() {
    const form = this.ui.screens.window;
    this.winInputs = {};
    for (const k of ['xmin', 'xmax', 'xscl', 'ymin', 'ymax', 'yscl']) {
      const lab = el('label', 'w-row');
      lab.append(el('span', 'w-name', `${windowLabel(k)}=`));
      const input = el('input', 'w-in');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.dataset.win = k;
      input.id = `win-${k}`;
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.addEventListener('focus', () => { this.target = input; });
      input.addEventListener('change', () => this.#applyWindow());
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.#applyWindow(); } });
      lab.append(input);
      form.append(lab);
      this.winInputs[k] = input;
    }
    this.winMsg = el('p', 'w-msg');
    this.winMsg.hidden = true;
    form.append(this.winMsg);
  }

  #fillWindow() {
    for (const [k, input] of Object.entries(this.winInputs)) {
      if (document.activeElement !== input) input.value = fmt(this.win[k], 10).replace('−', '-');
    }
    this.winMsg.hidden = true;
  }

  /** Read the WINDOW fields; each may be a number or an expression such as 2\pi. */
  async #applyWindow() {
    const next = { ...this.win };
    for (const [k, input] of Object.entries(this.winInputs)) {
      const src = input.value.trim().replace(/−/g, '-');
      let v = Number(src);
      if (!src || !Number.isFinite(v)) {
        const r = await this.compute.functionOf(src || 'NaN');
        v = r.ok && !r.usesX ? compileFunction(r.json)(0) : NaN;
      }
      next[k] = v;
    }
    const problem = windowProblem(next);
    this.winMsg.hidden = !problem;
    this.winMsg.textContent = problem;
    if (problem) return false;
    this.win = next;
    this.#save();
    this.redraw();
    return true;
  }

  // ---------- ZOOM and CALC menus ----------
  #buildMenus() {
    this.menu = el('ol', 'g-menu');
    this.menuTitle = el('p', 'g-menu-title');
    this.ui.screens.menu.append(this.menuTitle, this.menu);
  }

  #fillMenu(which) {
    this.menuTitle.textContent = which === 'zoom' ? 'ZOOM' : 'CALCULATE';
    this.menu.textContent = '';
    const items = which === 'zoom' ? ZOOM_ITEMS : CALC_ITEMS;
    items.forEach(([id, text], n) => {
      const li = el('li');
      const b = el('button', 'g-item');
      b.type = 'button';
      b.dataset.item = id;
      b.append(el('span', 'g-num', `${n + 1}:`), el('span', '', text));
      b.addEventListener('click', () => {
        if (which === 'zoom') { this.zoom(id); this.show('graph'); } else { this.show('graph'); this.calc(id); }
      });
      li.append(b);
      this.menu.append(li);
    });
  }

  #size() {
    const r = this.ui.canvas.getBoundingClientRect();
    return { width: Math.max(1, r.width || 320), height: Math.max(1, r.height || 240) };
  }

  zoom(kind) {
    const { width, height } = this.#size();
    const w = this.win;
    const cx = this.tool?.kind === 'trace' && Number.isFinite(this.tool.x) ? this.tool.x : (w.xmin + w.xmax) / 2;
    const cy = (w.ymin + w.ymax) / 2;
    switch (kind) {
      case 'in': this.win = zoomAt(w, cx, cy, 2); break;
      case 'out': this.win = zoomAt(w, cx, cy, 0.5); break;
      case 'standard': this.win = { ...STANDARD }; break;
      case 'trig': this.win = trigWindow(this.angle()); break;
      case 'decimal': this.win = decimalWindow(width, height); break;
      case 'square': this.win = squareWindow(w, width, height); break;
      case 'integer': this.win = integerWindow(width, height, cx, cy); break;
      case 'fit': this.win = fitWindow(w, this.curves().map((c) => c.f)); break;
      default: return;
    }
    this.#save();
    if (this.tool && this.tool.kind !== 'trace' && this.tool.kind !== 'value') this.#recalc();
    this.redraw();
  }

  // ---------- TRACE ----------
  #step() { return (this.win.xmax - this.win.xmin) / TRACE_STEPS; }

  #snap(x) { const s = this.#step(); return this.win.xmin + Math.round((x - this.win.xmin) / s) * s; }

  trace() {
    const cs = this.curves();
    if (!cs.length) { this.tool = { kind: 'none' }; this.redraw(); return; }
    const keep = this.tool && Number.isFinite(this.tool.x) ? this.tool.x : (this.win.xmin + this.win.xmax) / 2;
    const ci = Math.min(this.tool?.ci ?? 0, cs.length - 1);
    this.tool = { kind: 'trace', ci: Math.max(0, ci), x: this.#snap(keep) };
    this.#keepInView();
    this.redraw();
  }

  #keepInView() {
    const t = this.tool;
    if (!t || !Number.isFinite(t.x)) return;
    const w = this.win; const dx = w.xmax - w.xmin;
    if (t.x < w.xmin || t.x > w.xmax) {
      const shift = t.x < w.xmin ? t.x - w.xmin - dx / 4 : t.x - w.xmax + dx / 4;
      this.win = pan(w, shift, 0);
      this.#save();
    }
  }

  // ---------- CALC ----------
  calc(kind) {
    const cs = this.curves();
    if (!cs.length) { this.tool = { kind: 'none' }; this.redraw(); return; }
    const ci = Math.min(Math.max(0, this.tool?.ci ?? 0), cs.length - 1);
    const x0 = Number.isFinite(this.tool?.x) ? this.tool.x : (this.win.xmin + this.win.xmax) / 2;
    if (kind === 'value') { this.tool = { kind, ci, x: x0, ask: true }; this.redraw(); this.#ask(); return; }
    if (kind === 'dydx') { this.tool = { kind, ci, x: this.#snap(x0) }; this.redraw(); return; }
    if (kind === 'integral') {
      const span = this.win.xmax - this.win.xmin;
      const a = this.win.xmin <= 0 && this.win.xmax >= 0 ? 0 : Math.round(this.win.xmin + span / 4);
      const b = Math.round((a + span / 4) * 100) / 100;
      this.tool = { kind, ci, a, b, ask: true };
      this.#integral();
      this.redraw();
      this.#ask();
      return;
    }
    if (kind === 'intersect' && cs.length < 2) {
      this.tool = { kind, ci, points: [], idx: 0, message: 'Intersect needs two functions turned on.' };
      this.redraw();
      return;
    }
    this.tool = { kind, ci, points: [], idx: 0, x: x0 };
    this.#recalc();
    this.redraw();
  }

  /** Find the points for zero, minimum, maximum or intersect over the window. */
  #recalc() {
    const t = this.tool;
    if (!t) return;
    const cs = this.curves();
    if (!cs.length) { this.tool = { kind: 'none' }; return; }
    t.ci = Math.min(t.ci, cs.length - 1);
    const c = cs[t.ci];
    const { xmin, xmax } = this.win;
    if (t.kind === 'integral') { this.#integral(); return; }
    if (!['zero', 'minimum', 'maximum', 'intersect'].includes(t.kind)) return;
    let pts = [];
    if (t.kind === 'zero') pts = findZeros(c.f, xmin, xmax);
    else if (t.kind === 'minimum') pts = findExtrema(c.f, xmin, xmax, 'min');
    else if (t.kind === 'maximum') pts = findExtrema(c.f, xmin, xmax, 'max');
    else if (t.kind === 'intersect') {
      if (cs.length < 2) { t.points = []; t.message = 'Intersect needs two functions turned on.'; return; }
      t.other = (t.ci + 1) % cs.length;
      pts = findIntersections(c.f, cs[t.other].f, xmin, xmax);
    }
    t.message = '';
    t.points = pts;
    // Start at the point nearest the cursor.
    const x0 = Number.isFinite(t.x) ? t.x : (xmin + xmax) / 2;
    let best = 0;
    pts.forEach((p, k) => { if (Math.abs(p.x - x0) < Math.abs(pts[best].x - x0)) best = k; });
    t.idx = pts.length ? best : 0;
    if (pts.length) t.x = pts[t.idx].x;
  }

  #integral() {
    const t = this.tool; const c = this.curves()[t.ci];
    if (!c) return;
    t.result = integrate(c.f, t.a, t.b);
  }

  /** The small form under the graph for CALC value (X=) and ∫ (lower, upper). */
  #ask() {
    const t = this.tool;
    const form = el('form', 'g-ask');
    const field = (name, value) => {
      const lab = el('label', 'g-ask-f');
      lab.append(el('span', '', `${name}=`));
      const input = el('input', 'w-in');
      input.type = 'text'; input.inputMode = 'decimal'; input.value = fmt(value, 10).replace('−', '-');
      input.autocomplete = 'off';
      lab.append(input);
      form.append(lab);
      return input;
    };
    const inputs = t.kind === 'value' ? [field('X', t.x)] : [field('Lower', t.a), field('Upper', t.b)];
    inputs[0].id = 'g-ask-1';
    if (inputs[1]) inputs[1].id = 'g-ask-2';
    const go = el('button', 'g-go', 'Go');
    go.type = 'submit';
    form.append(go);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const vals = [];
      for (const input of inputs) {
        const src = input.value.trim().replace(/−/g, '-');
        let v = Number(src);
        if (!src || !Number.isFinite(v)) {
          const r = await this.compute.functionOf(src || 'NaN');
          v = r.ok && !r.usesX ? compileFunction(r.json)(0) : NaN;
        }
        vals.push(v);
      }
      this.#askMsg('');
      if (vals.some((v) => !Number.isFinite(v))) { this.#askMsg('Enter a number.'); return; }
      if (t.kind === 'value') {
        t.x = vals[0];
        if (t.x < this.win.xmin || t.x > this.win.xmax) this.#askMsg('X is outside the window; its value is shown above.');
      } else {
        [t.a, t.b] = vals;
        this.#integral();
      }
      this.redraw();
    });
    this.askInputs = inputs;
    this.askSlot.textContent = '';
    this.askSlot.append(form);
    if (!matchMedia('(pointer: coarse)').matches) inputs[0].focus();
  }

  #askMsg(text) {
    let p = this.askSlot.querySelector('.g-ask-msg');
    if (!p) { p = el('p', 'g-ask-msg'); this.askSlot.append(p); }
    p.textContent = text;
  }

  // ---------- arrows ----------
  #wireArrows() {
    const on = (dir, fn) => this.ui.arrows.querySelector(`[data-dir="${dir}"]`).addEventListener('click', fn);
    on('left', () => this.arrow(-1, 0));
    on('right', () => this.arrow(1, 0));
    on('up', () => this.arrow(0, 1));
    on('down', () => this.arrow(0, -1));
    for (const b of this.ui.arrows.querySelectorAll('button')) b.addEventListener('pointerdown', (e) => e.preventDefault());
  }

  arrow(dx, dy) {
    if (this.screen === 'table') {
      if (dy) { this.tbl.start -= dy * 10 * this.tbl.step; this.#save(); this.#fillTable(); }
      return;
    }
    if (!this.tool || this.tool.kind === 'none') {
      if (dx || dy) this.trace();
      return;
    }
    const t = this.tool;
    const n = this.curves().length;
    if (dy && n) {
      t.ci = ((t.ci ?? 0) - dy + n) % n; // up goes to the previous function, as on a calculator
      if (t.points) this.#recalc();
      if (t.kind === 'integral') this.#integral();
    }
    if (dx) {
      if (t.points) {
        if (t.points.length) { t.idx = (t.idx + dx + t.points.length) % t.points.length; t.x = t.points[t.idx].x; }
      } else if (t.kind !== 'integral') {
        t.x = this.#snap((Number.isFinite(t.x) ? t.x : 0) + dx * this.#step());
        this.#keepInView();
      }
    }
    this.redraw();
  }

  // ---------- TABLE ----------
  #buildTable() {
    const box = this.ui.screens.table;
    const set = el('div', 'tbl-set');
    const mk = (name, key) => {
      const lab = el('label', 'g-ask-f');
      lab.append(el('span', '', name));
      const input = el('input', 'w-in');
      input.type = 'text'; input.inputMode = 'decimal'; input.id = `tbl-${key}`; input.autocomplete = 'off';
      input.addEventListener('change', () => {
        const v = Number(input.value.replace(/−/g, '-'));
        if (Number.isFinite(v) && (key !== 'step' || v > 0)) { this.tbl[key] = v; this.#save(); }
        this.#fillTable();
      });
      lab.append(input);
      set.append(lab);
      return input;
    };
    this.tblStart = mk('TblStart=', 'start');
    this.tblStep = mk('ΔTbl=', 'step');
    this.table = el('table', 'g-tbl');
    const wrap = el('div', 'g-tbl-wrap');
    wrap.append(this.table);
    box.append(set, wrap);
  }

  #fillTable() {
    if (document.activeElement !== this.tblStart) this.tblStart.value = fmt(this.tbl.start, 10).replace('−', '-');
    if (document.activeElement !== this.tblStep) this.tblStep.value = fmt(this.tbl.step, 10).replace('−', '-');
    const cs = this.curves();
    this.table.textContent = '';
    const head = el('tr');
    head.append(el('th', '', 'X'));
    for (const c of cs) { const th = el('th', '', slotName(c.i)); th.style.color = c.color; head.append(th); }
    const thead = el('thead'); thead.append(head);
    const body = el('tbody');
    for (let r = 0; r < 20; r++) {
      const x = this.tbl.start + r * this.tbl.step;
      const xr = Math.abs(x) < 1e-12 * Math.max(1, Math.abs(this.tbl.step)) ? 0 : x;
      const tr = el('tr');
      tr.append(el('td', '', fmt(xr, 8)));
      for (const c of cs) tr.append(el('td', '', fmt(c.f(xr), 8)));
      body.append(tr);
    }
    this.table.append(thead, body);
    if (!cs.length) this.table.append(el('caption', '', 'Turn on a function on the Y= screen.'));
  }

  // ---------- soft keys ----------
  #wireSoftkeys() {
    for (const b of this.ui.softkeys) {
      b.addEventListener('click', () => {
        const s = b.dataset.screen;
        if (s === 'trace') { this.show('graph'); this.trace(); this.show('graph'); return; }
        if (s === 'graph') { if (this.screen === 'window') this.#applyWindow(); this.tool = null; this.show('graph'); return; }
        if (this.screen === 'window' && s !== 'window') this.#applyWindow();
        this.show(s);
      });
    }
  }

  // ---------- drag, pinch and wheel ----------
  #wireGestures() {
    const cv = this.ui.canvas;
    const pts = new Map();
    let start = null; let moved = false;
    const local = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture?.(e.pointerId);
      pts.set(e.pointerId, local(e));
      start = { win: { ...this.win }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])) };
      moved = false;
    });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, local(e));
      const { width, height } = this.#size();
      const m0 = mapping(start.win, width, height);
      if (pts.size === 1 && start.pts.size === 1) {
        const [p] = pts.values(); const [p0] = start.pts.values();
        const dx = p.x - p0.x; const dy = p.y - p0.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        this.win = pan(start.win, -dx / m0.sx, dy / m0.sy);
      } else if (pts.size >= 2 && start.pts.size >= 2) {
        const [a, b] = [...pts.values()]; const [a0, b0] = [...start.pts.values()];
        const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y); const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d0 < 10) return;
        moved = true;
        const c0 = { x: m0.x((a0.x + b0.x) / 2), y: m0.y((a0.y + b0.y) / 2) };
        let w = zoomAt(start.win, c0.x, c0.y, d / d0);
        // Keep the point under the fingers under the fingers.
        const m1 = mapping(w, width, height);
        w = pan(w, c0.x - m1.x((a.x + b.x) / 2), c0.y - m1.y((a.y + b.y) / 2));
        this.win = w;
      }
      this.redraw();
    });
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (!moved && pts.size === 0 && e.type === 'pointerup') this.#tap(p);
      if (moved && pts.size === 0) {
        this.#save();
        if (this.tool?.points) this.#recalc();
        this.redraw();
      }
      start = pts.size ? { win: { ...this.win }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])) } : null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const { width, height } = this.#size();
      const m = mapping(this.win, width, height);
      const p = local(e);
      this.win = zoomAt(this.win, m.x(p.x), m.y(p.y), e.deltaY < 0 ? 1.25 : 0.8);
      clearTimeout(this.wheelTimer);
      this.wheelTimer = setTimeout(() => { this.#save(); if (this.tool?.points) { this.#recalc(); this.redraw(); } }, 250);
      this.redraw();
    }, { passive: false });
  }

  /** A tap on the graph moves the TRACE cursor there (or picks the nearest found point). */
  #tap(p) {
    const { width, height } = this.#size();
    const m = mapping(this.win, width, height);
    const x = m.x(p.x);
    const t = this.tool;
    if (t?.points?.length) {
      let best = 0;
      t.points.forEach((q, k) => { if (Math.abs(q.x - x) < Math.abs(t.points[best].x - x)) best = k; });
      t.idx = best; t.x = t.points[best].x;
    } else if (t && (t.kind === 'trace' || t.kind === 'dydx' || t.kind === 'value')) {
      // Move to the curve nearest the tap, then to the tapped x.
      const cs = this.curves();
      const y = m.y(p.y);
      let best = t.ci ?? 0; let bestD = Infinity;
      cs.forEach((c, k) => { const d = Math.abs(c.f(x) - y); if (d < bestD) { bestD = d; best = k; } });
      t.ci = best;
      t.x = t.kind === 'value' ? x : this.#snap(x);
      if (t.kind === 'value' && this.askInputs?.[0]) this.askInputs[0].value = fmt(t.x, 10).replace('−', '-');
    } else {
      this.tool = null;
      this.trace();
      if (this.tool?.kind === 'trace') { this.tool.x = this.#snap(x); }
    }
    this.redraw();
  }

  // ---------- drawing ----------
  redraw() {
    if (!this.active || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.#draw(); });
  }

  #colors() {
    if (!this.colorCache) {
      const cs = getComputedStyle(document.documentElement);
      const v = (n, d) => cs.getPropertyValue(n).trim() || d;
      this.colorCache = { bg: v('--lcd', '#b6c3a2'), ink: v('--ink', '#1b2416'), muted: v('--ink-muted', '#4c5a42'), grid: 'rgba(27, 36, 22, 0.13)' };
    }
    return this.colorCache;
  }

  #draw() {
    if (this.screen !== 'graph') return;
    const cv = this.ui.canvas;
    const { width, height } = this.#size();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const W = Math.round(width * dpr); const H = Math.round(height * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = this.curves();
    const t = this.tool;
    const cur = t && cs.length ? cs[Math.min(t.ci ?? 0, cs.length - 1)] : null;
    let cursor = null; let marks = []; let shade = null;
    if (t && cur && Number.isFinite(t.x) && t.kind !== 'integral') cursor = { x: t.x, y: cur.f(t.x), color: cur.color };
    if (t?.points) marks = t.points.map((p) => ({ ...p, color: cur?.color }));
    if (t?.kind === 'integral' && cur) shade = { f: cur.f, a: t.a, b: t.b, color: cur.color };
    drawGraph(g, { win: this.win, width, height, curves: cs.map((c) => ({ f: c.f, color: c.color })), cursor, marks, shade, colors: this.#colors() });
    cv.dataset.curves = String(cs.length);
    this.#readout(cs, cur);
  }

  #readout(cs, cur) {
    const box = this.info;
    const t = this.tool;
    if (!t?.ask && this.askSlot.firstChild) this.askSlot.textContent = '';
    box.textContent = '';
    this.#markKeys();
    const line = (cls, text) => { const p = el('p', cls, text); box.append(p); return p; };
    if (!cs.length) {
      const errs = this.compiled.map((c, i) => (c.error && this.fns[i].on ? `${slotName(i)}: ${c.error}` : '')).filter(Boolean);
      line('g-hint', errs.length ? errs[0] : 'No function to draw yet. Press Y= and enter one, such as x^2-4, or pick an example.');
      return;
    }
    if (!t || t.kind === 'none') {
      line('g-hint', 'Drag to move, pinch to zoom. TRACE reads points; CALC finds zeros, minima and more.');
      return;
    }
    const head = el('p', 'g-fn');
    const sw = el('span', 'g-sw'); sw.style.background = cur.color;
    head.append(sw, el('span', 'g-fn-name', `${slotName(cur.i)}=`));
    const tex = el('span', 'g-fn-tex');
    if (!renderLatex(cur.latex, tex).ok) tex.textContent = cur.latex;
    head.append(tex);
    box.append(head);
    const kv = (pairs) => {
      const p = el('p', 'g-vals');
      for (const [k, v] of pairs) { const s = el('span', 'g-kv'); s.append(el('b', '', `${k}=`), el('span', 'g-v', v)); p.append(s); }
      box.append(p);
      return p;
    };
    const titles = { trace: '', value: 'Value', zero: 'Zero', minimum: 'Minimum', maximum: 'Maximum', intersect: 'Intersection', dydx: 'dy/dx', integral: '∫f(x)dx' };
    if (t.kind === 'integral') {
      const r = t.result;
      line('g-title', `∫f(x)dx from ${fmt(t.a, 8)} to ${fmt(t.b, 8)}`);
      kv([['∫f(x)dx', r && Number.isFinite(r.value) ? fmt(r.value, 12) : 'undefined']]);
      if (r && !r.ok) line('g-note', 'This integral does not settle to a number here (the function is undefined or infinite in the interval).');
      return;
    }
    if (t.points) {
      const other = t.kind === 'intersect' && cs.length > 1 ? cs[t.other ?? (t.ci + 1) % cs.length] : null;
      const count = t.points.length ? `${t.idx + 1} of ${t.points.length}` : '';
      line('g-title', [titles[t.kind] + (other ? ` of ${slotName(cur.i)} and ${slotName(other.i)}` : ''), count].filter(Boolean).join(' · '));
      if (t.message) { line('g-note', t.message); return; }
      if (!t.points.length) { line('g-note', `None in this window. Zoom out or move the graph to look further.`); return; }
      const p = t.points[t.idx];
      kv([['X', fmt(p.x, 12)], ['Y', fmt(p.y, 12)]]);
      return;
    }
    const y = cur.f(t.x);
    if (titles[t.kind]) line('g-title', titles[t.kind]);
    const pairs = [['X', fmt(t.x, 12)], ['Y', fmt(y, 12)]];
    if (t.kind === 'dydx') pairs.push(['dy/dx', fmt(derivative(cur.f, t.x), 10)]);
    kv(pairs);
  }
}
