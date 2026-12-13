/**
 * Find root signs in a prepared (dark on light) grayscale picture, and the
 * small index written in the crook of each one.
 *
 * Why: the recognition model squeezes the whole picture to 384x384, so a
 * small root index (the 3 or 4 in a cube or fourth root) often vanishes and a
 * fourth root is read as a square root. Looking at the picture itself, a
 * root sign is easy to tell apart: one connected stroke that is a long bar at
 * the top on the right and a check mark at the bottom on the left. An index is
 * a separate small mark above the left part of the check mark. When one is
 * there, the app reads a close-up of that root (see recognition/read.js).
 */

const INK = 128;

/** Connected components (8-neighbour) of the dark pixels, with their boxes. */
export function components(gray, threshold = INK) {
  const { width: w, height: h, data } = gray;
  const label = new Int32Array(w * h).fill(-1);
  const comps = [];
  const stack = [];
  for (let start = 0; start < w * h; start++) {
    if (data[start] >= threshold || label[start] !== -1) continue;
    const id = comps.length;
    const c = { id, x0: w, y0: h, x1: -1, y1: -1, n: 0 };
    label[start] = id;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop();
      const x = p % w, y = (p - x) / w;
      c.n++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (label[q] === -1 && data[q] < threshold) { label[q] = id; stack.push(q); }
        }
      }
    }
    comps.push(c);
  }
  return { comps, label };
}

/** Is component c a root sign? Returns where its top bar starts, or null. */
function rootShape(c, label, w) {
  const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1;
  if (ch < 10 || cw < 0.8 * ch) return null;
  const band = Math.max(2, Math.round(0.12 * ch));
  const has = (x, y) => label[y * w + x] === c.id;
  const colIn = (x, ya, yb) => { for (let y = ya; y <= yb; y++) if (has(x, y)) return true; return false; };
  // The top bar: columns with ink in the top band, one run out to the right edge.
  let barStart = -1;
  for (let x = c.x1; x >= c.x0; x--) {
    if (colIn(x, c.y0, c.y0 + band)) barStart = x; else break;
  }
  if (barStart < 0) return null;
  const barLen = c.x1 - barStart + 1;
  if (barLen < 0.35 * cw || barStart - c.x0 < 0.25 * ch) return null;
  // Under the bar there is no ink of this stroke (the radicand is separate).
  let under = 0, area = 0;
  for (let y = c.y0 + band + 2; y <= c.y1; y++) {
    for (let x = barStart + 3; x <= c.x1; x++) { area++; if (has(x, y)) under++; }
  }
  if (area > 0 && under / area > 0.03) return null;
  // The bottom of the check mark is on the left, below the bar's start.
  let bottomRight = -1;
  for (let x = c.x0; x <= c.x1; x++) if (colIn(x, c.y1 - band, c.y1)) bottomRight = x;
  if (bottomRight > barStart + 2) return null;
  // The short left tick starts well below the top.
  let leftTop = c.y1;
  for (let y = c.y0; y <= c.y1; y++) if (has(c.x0, y)) { leftTop = y; break; }
  if (leftTop < c.y0 + 0.25 * ch) return null;
  return barStart;
}

/**
 * Root signs in reading order (left to right), each with the box of the
 * index marks found in its crook (or null when it has none).
 * @returns {{box:{x0,y0,x1,y1}, barStart:number, index:{x0,y0,x1,y1}|null}[]}
 */
export function findRoots(gray, threshold = INK) {
  const { comps, label } = components(gray, threshold);
  const roots = [];
  for (const c of comps) {
    const barStart = rootShape(c, label, gray.width);
    if (barStart == null) continue;
    const ch = c.y1 - c.y0 + 1;
    let index = null;
    for (const m of comps) {
      if (m === c || m.n < 3) continue;
      const mh = m.y1 - m.y0 + 1;
      const cx = (m.x0 + m.x1) / 2;
      if (mh > 0.6 * ch || mh < Math.max(4, 0.15 * ch)) continue;
      if (cx < c.x0 || cx > barStart) continue;
      if (m.y1 > c.y0 + 0.62 * ch || m.y0 < c.y0 - 0.5 * ch) continue;
      index = index
        ? { x0: Math.min(index.x0, m.x0), y0: Math.min(index.y0, m.y0), x1: Math.max(index.x1, m.x1), y1: Math.max(index.y1, m.y1) }
        : { x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1 };
    }
    roots.push({ box: { x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 }, barStart, index });
  }
  return roots.sort((a, b) => a.box.x0 - b.box.x0);
}
