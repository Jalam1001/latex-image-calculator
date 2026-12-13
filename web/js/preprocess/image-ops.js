// Pure image preprocessing for math recognition. No DOM access, so the same
// code runs in the page, in the benchmark and in Node tests.
//
// Images are plain objects: { width, height, data } where data is a
// Uint8ClampedArray/Uint8Array. RGBA images have 4 bytes per pixel,
// grayscale images 1 byte per pixel.

/** RGBA -> grayscale (BT.601 luma). Transparent pixels count as white. */
export function toGray(rgba) {
  const { width, height, data } = rgba;
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const a = data[p + 3] / 255;
    const y = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    out[i] = Math.round(y * a + 255 * (1 - a));
  }
  return { width, height, data: out };
}

/** Value at quantile q (0..1) of a grayscale image, via histogram. */
export function quantile(gray, q) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.data.length; i++) hist[gray.data[i]]++;
  const target = q * (gray.data.length - 1);
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc > target) return v;
  }
  return 255;
}

/** Otsu threshold of a grayscale image. */
export function otsu(gray) {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.data.length; i++) hist[gray.data[i]]++;
  const total = gray.data.length;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 127;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += v * hist[v];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = v; }
  }
  return thr;
}

/** Invert when the background is darker than the ink (chalkboard, dark mode). */
export function ensureDarkOnLight(gray) {
  // The background is the majority of pixels, so the median tells us which it is.
  if (quantile(gray, 0.5) >= 128) return { image: gray, inverted: false };
  const out = new Uint8Array(gray.data.length);
  for (let i = 0; i < out.length; i++) out[i] = 255 - gray.data[i];
  return { image: { width: gray.width, height: gray.height, data: out }, inverted: true };
}

/**
 * Flatten uneven lighting (shadows, vignetting in camera photos).
 * Estimates the paper brightness on a coarse grid (a high percentile per
 * cell), interpolates it bilinearly, and divides it out.
 */
export function flattenIllumination(gray, cells = 12) {
  const { width: w, height: h, data } = gray;
  // Cells must be much larger than a pen stroke, or a thick stroke that
  // fills a whole cell would be mistaken for paper and erased.
  const minCell = 32;
  const gx = Math.max(1, Math.min(cells, Math.floor(w / minCell)));
  const gy = Math.max(1, Math.min(cells, Math.floor(h / minCell)));
  const bg = new Float32Array(gx * gy);
  const hist = new Uint32Array(256);
  for (let cy = 0; cy < gy; cy++) {
    for (let cx = 0; cx < gx; cx++) {
      const x0 = Math.floor((cx * w) / gx), x1 = Math.floor(((cx + 1) * w) / gx);
      const y0 = Math.floor((cy * h) / gy), y1 = Math.floor(((cy + 1) * h) / gy);
      hist.fill(0);
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { hist[data[y * w + x]]++; n++; }
      // 90th percentile ~ paper level even when a cell holds ink.
      let acc = 0, v = 0;
      const target = 0.9 * n;
      for (; v < 255; v++) { acc += hist[v]; if (acc >= target) break; }
      bg[cy * gx + cx] = Math.max(v, 1);
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(Math.max(((y + 0.5) * gy) / h - 0.5, 0), gy - 1);
    const y0 = Math.floor(fy), y1 = Math.min(y0 + 1, gy - 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(Math.max(((x + 0.5) * gx) / w - 0.5, 0), gx - 1);
      const x0 = Math.floor(fx), x1 = Math.min(x0 + 1, gx - 1), tx = fx - x0;
      const b = (bg[y0 * gx + x0] * (1 - tx) + bg[y0 * gx + x1] * tx) * (1 - ty)
        + (bg[y1 * gx + x0] * (1 - tx) + bg[y1 * gx + x1] * tx) * ty;
      out[y * w + x] = Math.min(255, Math.round((data[y * w + x] / b) * 255));
    }
  }
  return { width: w, height: h, data: out };
}

/** Linear contrast stretch so ink maps near 0 and paper to 255. */
export function stretchContrast(gray, lowQ = 0.01, highQ = 0.95) {
  const lo = quantile(gray, lowQ);
  const hi = quantile(gray, highQ);
  if (hi - lo < 16) return gray; // nearly uniform: leave as is
  const out = new Uint8Array(gray.data.length);
  const k = 255 / (hi - lo);
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round((gray.data[i] - lo) * k)));
  }
  return { width: gray.width, height: gray.height, data: out };
}

/**
 * Bounding box of the ink. Rows/columns need at least `minInk` ink pixels,
 * which ignores isolated specks of noise. Returns null for a blank image.
 */
export function contentBox(gray, threshold, minInk = 2) {
  const { width: w, height: h, data } = gray;
  const rows = new Uint32Array(h);
  const cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[y * w + x] < threshold) { rows[y]++; cols[x]++; }
    }
  }
  const need = Math.min(minInk, 1 + Math.floor(Math.min(w, h) / 200));
  let top = 0; while (top < h && rows[top] < need) top++;
  if (top === h) return null;
  let bottom = h - 1; while (bottom > top && rows[bottom] < need) bottom--;
  let left = 0; while (left < w && cols[left] < need) left++;
  let right = w - 1; while (right > left && cols[right] < need) right--;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Dark areas along the edges of a crop (a phone bezel, the background
 * around a photographed screen) wreck the global contrast and threshold, so
 * the expression itself can vanish. Looks at the image before any cleanup:
 * from each border inwards, rows or columns where most pixels are dark are
 * cut off, but only when the strip is thick
 * (at least 4% of that side), so the stroke of a bracket at the edge stays.
 * Returns the remaining rectangle, or null when nothing is cut.
 */
export function darkBorderRect(gray, fraction = 0.6) {
  const { width: w, height: h, data } = gray;
  // Dark means on the dark side of Otsu's threshold and under half the
  // brightness of the background, so a soft shadow does not count.
  const t = Math.min(otsu(gray), Math.floor(0.5 * quantile(gray, 0.9)));
  const rows = new Uint32Array(h);
  const cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[y * w + x] <= t) { rows[y]++; cols[x]++; }
  const minW = Math.max(4, Math.round(0.04 * w));
  const minH = Math.max(4, Math.round(0.04 * h));
  let top = 0; while (top < h && rows[top] > fraction * w) top++;
  let bottom = h; while (bottom > top && rows[bottom - 1] > fraction * w) bottom--;
  let left = 0; while (left < w && cols[left] > fraction * h) left++;
  let right = w; while (right > left && cols[right - 1] > fraction * h) right--;
  if (top < minH) top = 0;
  if (h - bottom < minH) bottom = h;
  if (left < minW) left = 0;
  if (w - right < minW) right = w;
  if (top === 0 && bottom === h && left === 0 && right === w) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Find the main expression in a crop that also caught other things: lines
 * along the crop's edge (a phone bezel, the edge of a photographed screen),
 * and separate rows or blocks of other content (toolbar icons, a
 * neighbouring line of text).
 *
 * Works on a cleaned image and its ink threshold:
 *  1. Long thin lines that hug and touch an edge of the crop are ignored.
 *  2. The remaining ink rows are grouped into bands. The expression is the
 *     band at the middle of the crop (people centre the box on what they
 *     want), or the nearest one. Neighbouring bands are kept when the gap to
 *     them is at most half that band's height, so the rows of a multi-line
 *     expression stay together.
 *  3. Within those rows, blocks of columns far from the rest that hold
 *     little ink are dropped.
 * Returns the rectangle to keep, or null when everything should stay.
 */
export function isolateMain(gray, threshold) {
  const { width: w, height: h, data } = gray;
  const n = w * h;
  const label = new Int32Array(n).fill(-1);
  const boxes = [];
  const stack = new Int32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (label[i] !== -1 || data[i] >= threshold) continue;
    let sp = 0;
    const b = { x0: w, y0: h, x1: -1, y1: -1 };
    stack[sp++] = i; label[i] = count;
    while (sp) {
      const j = stack[--sp];
      const x = j % w, y = (j - x) / w;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const k = yy * w + xx;
          if (label[k] === -1 && data[k] < threshold) { label[k] = count; stack[sp++] = k; }
        }
      }
    }
    boxes.push(b);
    count++;
  }
  if (!count) return null;
  // A long thin line hugging an edge of the crop and touching it (a bezel,
  // the edge of a photographed screen) is not part of the expression.
  const edgeLine = boxes.map((b) => {
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    const touches = b.x0 === 0 || b.y0 === 0 || b.x1 === w - 1 || b.y1 === h - 1;
    const vertical = bh >= 0.33 * h && bh >= 6 * bw && (b.x0 <= 0.02 * w || b.x1 >= 0.98 * w - 1);
    const horizontal = bw >= 0.33 * w && bw >= 6 * bh && (b.y0 <= 0.02 * h || b.y1 >= 0.98 * h - 1);
    return touches && (vertical || horizontal);
  });
  // A frame around the content (a box drawn around an answer, the border of
  // a card in a screenshot): a large, hollow shape with ink along at least
  // three sides of its bounding box. Only its inside is kept.
  const frame = boxes.map((b, k) => (edgeLine[k] ? null : frameInterior(label, w, b, k)));
  const isFrameRect = frame.some(Boolean) && !boxes.every((_, k) => frame[k] || edgeLine[k]);
  const dropEdge = edgeLine.some(Boolean) && !edgeLine.every(Boolean);
  const skip = boxes.map((_, k) => (dropEdge && edgeLine[k]) || (isFrameRect && !!frame[k]));
  const isInk = (i) => label[i] !== -1 && !skip[label[i]];
  let inner = { x0: 0, y0: 0, x1: w, y1: h };
  if (isFrameRect) {
    for (const f of frame) {
      if (!f) continue;
      inner = { x0: Math.max(inner.x0, f.x0), y0: Math.max(inner.y0, f.y0), x1: Math.min(inner.x1, f.x1), y1: Math.min(inner.y1, f.y1) };
    }
  }

  const need = 1 + Math.floor(Math.min(w, h) / 200);
  const rows = new Uint32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows[y] += isInk(y * w + x) ? 1 : 0;
  let bands = groups(rows, need, Math.max(1, Math.round(h * 0.01)));
  if (!bands.length) return null;
  // Neighbouring rows join the expression when they are close. A much
  // smaller row with a clear gap (a label such as "Answer" above a result,
  // a caption below) does not.
  const span = keepAround(bands, h / 2, (gap, main, nb) => {
    const mh = main.end - main.start, nh = nb.end - nb.start;
    // A fraction bar is far thinner than a label and sits close, so it stays;
    // a label cut off by the edge of the crop can be as thin, so it goes.
    const cutOff = nb.start === 0 || nb.end === h;
    if (nh < 0.45 * mh && (nh >= 0.15 * mh || cutOff) && gap > 0.6 * nh && gap >= 0.15 * mh) return false;
    return gap <= 0.5 * mh;
  });

  const cols = new Uint32Array(w);
  for (let y = span.start; y < span.end; y++) for (let x = 0; x < w; x++) cols[x] += isInk(y * w + x) ? 1 : 0;
  const blocks = groups(cols, need, Math.max(1, Math.round((span.end - span.start) * 0.3)));
  if (!blocks.length) return null;
  let kept = blocks;
  if (blocks.length > 1) {
    const total = blocks.reduce((a, g) => a + g.mass, 0);
    const keep = keepAround(blocks, w / 2, (gap) => gap <= span.end - span.start);
    kept = blocks.filter((g) => (g.start >= keep.start && g.end <= keep.end) || g.mass >= 0.15 * total);
  }
  // A margin around what was found, so faint strokes at its ends survive.
  const H = span.end - span.start;
  const px = Math.round(0.4 * H), py = Math.round(0.15 * H);
  const rx0 = Math.max(inner.x0, kept[0].start - px), rx1 = Math.min(inner.x1, kept[kept.length - 1].end + px);
  // The margin stops halfway to rows that were left out (a label above or below).
  let ry0 = Math.max(inner.y0, span.start - py), ry1 = Math.min(inner.y1, span.end + py);
  for (const b of bands) {
    if (b.end <= span.start) ry0 = Math.max(ry0, Math.ceil((b.end + span.start) / 2));
    if (b.start >= span.end) ry1 = Math.min(ry1, Math.floor((span.end + b.start) / 2));
  }
  const rect = { x: rx0, y: ry0, width: rx1 - rx0, height: ry1 - ry0 };
  // Nothing removed: let the normal trim handle it.
  const everything = !dropEdge && !isFrameRect && span.start === bands[0].start && span.end === bands[bands.length - 1].end && kept.length === blocks.length;
  return everything ? null : rect;
}

/**
 * If component `k` (bounding box `b`) is a frame, return the rectangle
 * inside its lines ({x0, y0, x1, y1}, end exclusive); otherwise null.
 * A frame is large (at least 60% of the crop wide and 45% high), hollow
 * (ink covers under a third of its box) and has ink along at least three
 * sides, or two that lie on the edge of the crop: an edge counts when the strip along it holds ink over 70% of its
 * length. A big bracket or a radical sign fails at least one of these.
 */
function frameInterior(label, w, b, k) {
  const h = label.length / w;
  const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
  if (bw < 0.6 * w || bh < 0.45 * h || bw < 24 || bh < 24) return null;
  let mass = 0;
  const rowHits = new Uint32Array(bh), colHits = new Uint32Array(bw);
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) {
      if (label[y * w + x] === k) { mass++; rowHits[y - b.y0]++; colHits[x - b.x0]++; }
    }
  }
  if (mass > 0.33 * bw * bh) return null;
  const t = Math.max(2, Math.round(0.06 * Math.min(bw, bh)));
  const covered = (alongX, from, to) => {
    // Fraction of positions along the side with ink within the strip.
    let hit = 0;
    const len = alongX ? bw : bh;
    for (let i = 0; i < len; i++) {
      let any = false;
      for (let d = from; d !== to && !any; d += from < to ? 1 : -1) {
        const x = alongX ? b.x0 + i : b.x0 + d, y = alongX ? b.y0 + d : b.y0 + i;
        if (label[y * w + x] === k) any = true;
      }
      if (any) hit++;
    }
    return hit / len;
  };
  const top = covered(true, 0, t) >= 0.7;
  const bottom = covered(true, bh - 1, bh - 1 - t) >= 0.7;
  const left = covered(false, 0, t) >= 0.7;
  const right = covered(false, bw - 1, bw - 1 - t) >= 0.7;
  // Two sides are enough when both lie on the edge of the crop: the dark
  // surround of a card whose other edges were cropped away.
  const sides = top + bottom + left + right;
  const onEdge = (!top || b.y0 === 0) && (!bottom || b.y1 === h - 1) && (!left || b.x0 === 0) && (!right || b.x1 === w - 1);
  if (sides < 3 && !(sides === 2 && onEdge)) return null;
  // Step inside the lines: past the rows/columns mostly covered by the frame.
  let y0 = 0, y1 = bh, x0 = 0, x1 = bw;
  if (top) while (y0 < bh / 2 && rowHits[y0] >= 0.5 * bw) y0++;
  if (bottom) while (y1 > bh / 2 && rowHits[y1 - 1] >= 0.5 * bw) y1--;
  if (left) while (x0 < bw / 2 && colHits[x0] >= 0.5 * bh) x0++;
  if (right) while (x1 > bw / 2 && colHits[x1 - 1] >= 0.5 * bh) x1--;
  // A little more, past anti-aliasing and the inside of rounded corners.
  const m = Math.max(1, Math.round(0.02 * Math.min(bw, bh)));
  return { x0: b.x0 + x0 + (left ? m : 0), y0: b.y0 + y0 + (top ? m : 0), x1: b.x0 + x1 - (right ? m : 0), y1: b.y0 + y1 - (bottom ? m : 0) };
}

/** Runs of indices whose count >= need, joined across gaps <= maxGap. */
function groups(counts, need, maxGap) {
  const out = [];
  let cur = null;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] >= need) {
      if (cur && i - cur.end <= maxGap) { cur.end = i + 1; cur.mass += counts[i]; }
      else { cur = { start: i, end: i + 1, mass: counts[i] }; out.push(cur); }
    }
  }
  return out;
}

/**
 * Start from the group at `centre` (or the nearest one) and add neighbours
 * while ok(gap, main) holds.
 */
function keepAround(gs, centre, ok) {
  let mi = 0, best = Infinity;
  for (let i = 0; i < gs.length; i++) {
    const d = centre < gs[i].start ? gs[i].start - centre : centre >= gs[i].end ? centre - gs[i].end + 1 : 0;
    if (d < best) { best = d; mi = i; }
  }
  const main = gs[mi];
  let lo = mi, hi = mi;
  for (let grew = true; grew;) {
    grew = false;
    if (lo > 0 && ok(gs[lo].start - gs[lo - 1].end, main, gs[lo - 1])) { lo--; grew = true; }
    if (hi < gs.length - 1 && ok(gs[hi + 1].start - gs[hi].end, main, gs[hi + 1])) { hi++; grew = true; }
  }
  return { start: gs[lo].start, end: gs[hi].end };
}

/** Copy a rectangle out of a grayscale image, padding outside areas with white. */
export function cropGray(gray, box, pad = 0) {
  const W = box.width + 2 * pad;
  const H = box.height + 2 * pad;
  const out = new Uint8Array(W * H).fill(255);
  for (let y = 0; y < box.height; y++) {
    const sy = box.y + y;
    if (sy < 0 || sy >= gray.height) continue;
    for (let x = 0; x < box.width; x++) {
      const sx = box.x + x;
      if (sx < 0 || sx >= gray.width) continue;
      out[(y + pad) * W + x + pad] = gray.data[sy * gray.width + sx];
    }
  }
  return { width: W, height: H, data: out };
}

/** Area-averaging downscale of a grayscale image so its longest side <= maxSide. */
export function limitSize(gray, maxSide) {
  const { width: w, height: h } = gray;
  const s = Math.max(w, h);
  if (s <= maxSide) return gray;
  const f = maxSide / s;
  const W = Math.max(1, Math.round(w * f));
  const H = Math.max(1, Math.round(h * f));
  const out = new Uint8Array(W * H);
  for (let Y = 0; Y < H; Y++) {
    const y0 = Math.floor((Y * h) / H), y1 = Math.max(y0 + 1, Math.floor(((Y + 1) * h) / H));
    for (let X = 0; X < W; X++) {
      const x0 = Math.floor((X * w) / W), x1 = Math.max(x0 + 1, Math.floor(((X + 1) * w) / W));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += gray.data[y * w + x];
      out[Y * W + X] = Math.round(sum / ((y1 - y0) * (x1 - x0)));
    }
  }
  return { width: W, height: H, data: out };
}

export const DEFAULT_OPTIONS = Object.freeze({
  maxSide: 1600,      // cap work on huge camera frames
  flatten: true,      // remove shadows / uneven lighting
  isolate: true,      // drop edge strips and separate rows/blocks around the expression
  trim: true,         // crop to the ink with a margin
  marginRatio: 0.12,  // margin as a fraction of the ink height
});

/**
 * Full preprocessing: RGBA (or gray) crop -> clean grayscale image for the
 * recognizer. Returns { image, steps, inverted, box }.
 */
/** Bilinear enlargement so the picture is `height` pixels tall (never shrinks). */
export function scaleUpTo(gray, height) {
  const { width: w, height: h, data } = gray;
  if (h >= height) return gray;
  const f = height / h;
  const W = Math.max(1, Math.round(w * f)), H = height;
  const out = new Uint8Array(W * H);
  const at = (x, y) => data[Math.min(h - 1, y) * w + Math.min(w - 1, x)];
  for (let y = 0; y < H; y++) {
    const sy = Math.max(0, (y + 0.5) / f - 0.5), y0 = Math.floor(sy), ay = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = Math.max(0, (x + 0.5) / f - 0.5), x0 = Math.floor(sx), ax = sx - x0;
      out[y * W + x] = Math.round((at(x0, y0) * (1 - ax) + at(x0 + 1, y0) * ax) * (1 - ay)
        + (at(x0, y0 + 1) * (1 - ax) + at(x0 + 1, y0 + 1) * ax) * ay);
    }
  }
  return { width: W, height: H, data: out };
}

/** White margins added so the picture is square. */
export function padToSquare(gray) {
  const S = Math.max(gray.width, gray.height);
  return cropGray(gray, { x: -Math.floor((S - gray.width) / 2), y: -Math.floor((S - gray.height) / 2), width: S, height: S });
}

/**
 * White space added above and below so the picture is no wider than
 * `aspect` times its height. The model squeezes pictures into a square, so
 * this keeps small parts of a wide formula (a root's index) from vanishing.
 */
export function padToAspect(gray, aspect) {
  const { width: w, height: h } = gray;
  const H = Math.ceil(w / aspect);
  if (H <= h) return gray;
  const data = new Uint8Array(w * H).fill(255);
  data.set(gray.data, Math.floor((H - h) / 2) * w);
  return { width: w, height: H, data };
}

export function preprocess(input, options = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const steps = [];
  let g = input.data.length === input.width * input.height * 4 ? toGray(input) : input;
  g = limitSize(g, o.maxSide);
  const g0 = g;
  let inv = ensureDarkOnLight(g);
  let src = inv.image;
  const clean = (img) => stretchContrast(o.flatten && img.width >= 16 && img.height >= 16 ? flattenIllumination(img) : img);
  // otsu() returns the last background-side level; ink is strictly darker than thr.
  const thresholdOf = (img) => Math.min(otsu(img), 200) + 1;
  g = clean(src);
  let thr = thresholdOf(g);
  if (o.isolate) {
    // Cut dark edges off the source and redo the cleanup without them.
    // Dark edges are measured on the image as given (before inversion).
    let raw = g0;
    for (let pass = 0; pass < 3; pass++) {
      const r = darkBorderRect(raw);
      if (!r || r.width < 16 || r.height < 16) break;
      raw = cropGray(raw, r);
      if (!steps.includes('edges')) steps.push('edges');
    }
    if (raw !== g0) {
      inv = ensureDarkOnLight(raw);
      src = inv.image;
      g = clean(src);
      thr = thresholdOf(g);
    }
  }
  if (inv.inverted) steps.push('inverted');
  if (o.flatten) steps.push('flatten');
  steps.push('contrast');
  let box = null;
  if (o.trim) {
    if (o.isolate) {
      // Keep only the expression, then redo the cleanup on it alone so
      // whatever was cut off no longer skews contrast and threshold.
      const r = isolateMain(g, thr);
      if (r && r.width >= 8 && r.height >= 8) {
        src = cropGray(src, r);
        g = clean(src);
        thr = thresholdOf(g);
        steps.push('isolate');
      }
    }
    box = contentBox(g, thr);
    if (!box) {
      const err = new Error('No writing found in the selected area. Adjust the crop so it covers the equation.');
      err.code = 'EMPTY_IMAGE';
      throw err;
    }
    const pad = Math.max(4, Math.round(box.height * o.marginRatio));
    g = cropGray(g, box, pad);
    steps.push('trim');
  }
  return { image: g, steps, inverted: inv.inverted, box };
}
