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
  trim: true,         // crop to the ink with a margin
  marginRatio: 0.12,  // margin as a fraction of the ink height
});

/**
 * Full preprocessing: RGBA (or gray) crop -> clean grayscale image for the
 * recognizer. Returns { image, steps, inverted, box }.
 */
export function preprocess(input, options = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const steps = [];
  let g = input.data.length === input.width * input.height * 4 ? toGray(input) : input;
  g = limitSize(g, o.maxSide);
  const inv = ensureDarkOnLight(g);
  g = inv.image;
  if (inv.inverted) steps.push('inverted');
  if (o.flatten && g.width >= 16 && g.height >= 16) { g = flattenIllumination(g); steps.push('flatten'); }
  g = stretchContrast(g);
  steps.push('contrast');
  let box = null;
  if (o.trim) {
    // otsu() returns the last background-side level; ink is strictly darker than thr.
    const thr = Math.min(otsu(g), 200) + 1;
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
