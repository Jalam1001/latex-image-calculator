// Samples a function across the window for drawing: one or more connected
// pieces of curve, broken where the function is undefined (a gap) or jumps
// (an asymptote such as tan x at π/2). The ends of a piece are found by
// bisection, so √x starts exactly at 0 and tan x reaches the edge.

const BISECT = 40;

/** Is the jump between (xa, ya) and (xb, yb) a break rather than a steep rise? */
export function isBreak(f, xa, ya, xb, yb, yrange) {
  let a = xa; let fa = ya; let b = xb; let fb = yb;
  for (let k = 0; k < 14; k++) {
    const m = (a + b) / 2;
    if (m === a || m === b) break;
    const fm = f(m);
    if (!Number.isFinite(fm)) return { at: m, left: [a, fa], right: [b, fb] };
    if (Math.abs(fm - fa) >= Math.abs(fb - fm)) { b = m; fb = fm; } else { a = m; fa = fm; }
    // A continuous curve's jump shrinks as the interval does.
    if (Math.abs(fb - fa) < yrange * 0.05) return null;
  }
  return Math.abs(fb - fa) > yrange * 0.05 ? { at: (a + b) / 2, left: [a, fa], right: [b, fb] } : null;
}

/** Last x in [a, b] where f is finite, given f(a) finite and f(b) not (or the reverse). */
function edge(f, good, bad) {
  let g = good; let bd = bad;
  for (let k = 0; k < BISECT; k++) {
    const m = (g + bd) / 2;
    if (m === g || m === bd) break;
    if (Number.isFinite(f(m))) g = m; else bd = m;
  }
  return g;
}

/**
 * @param {(x:number)=>number} f
 * @param {{xmin:number,xmax:number,ymin:number,ymax:number}} w
 * @param {number} n  number of intervals (about two per pixel)
 * @returns {number[][]} pieces, each a flat list x0, y0, x1, y1, …
 */
export function sampleCurve(f, w, n) {
  const pieces = [];
  let cur = null;
  const yrange = w.ymax - w.ymin;
  const dx = (w.xmax - w.xmin) / n;
  let px = NaN; let py = NaN;
  const close = () => { if (cur && cur.length >= 2) pieces.push(cur); cur = null; };
  for (let i = 0; i <= n; i++) {
    const x = w.xmin + i * dx;
    const y = f(x);
    const ok = Number.isFinite(y);
    const pok = i > 0 && Number.isFinite(py);
    if (ok && pok) {
      if (Math.abs(y - py) > yrange * 0.5) {
        const br = isBreak(f, px, py, x, y, yrange);
        if (br) {
          cur.push(br.left[0], br.left[1]);
          close();
          cur = [br.right[0], br.right[1]];
        }
      }
      cur.push(x, y);
    } else if (ok && !pok) {
      cur = [];
      if (i > 0) { const e = edge(f, x, px); cur.push(e, f(e)); }
      cur.push(x, y);
    } else if (!ok && pok) {
      const e = edge(f, px, x);
      if (e !== px) cur.push(e, f(e));
      close();
    }
    px = x; py = y;
  }
  close();
  return pieces;
}
