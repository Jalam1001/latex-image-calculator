import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toGray, quantile, otsu, ensureDarkOnLight, flattenIllumination, stretchContrast,
  contentBox, cropGray, limitSize, preprocess,
} from '../../web/js/preprocess/image-ops.js';

function gray(w, h, fill = 255) {
  return { width: w, height: h, data: new Uint8Array(w * h).fill(fill) };
}
function rect(g, x0, y0, w, h, v) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) g.data[y * g.width + x] = v;
  return g;
}

test('toGray converts RGBA with BT.601 weights and treats transparency as white', () => {
  const rgba = { width: 3, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 0]) };
  const g = toGray(rgba);
  assert.deepEqual(Array.from(g.data), [76, 0, 255]);
});

test('quantile and otsu on a two-level image', () => {
  const g = rect(gray(10, 10, 240), 0, 0, 10, 3, 20); // 30% dark
  assert.equal(quantile(g, 0.1), 20);
  assert.equal(quantile(g, 0.9), 240);
  const t = otsu(g);
  assert.ok(t >= 20 && t < 240, `threshold ${t}`);
});

test('ensureDarkOnLight inverts light-on-dark images only', () => {
  const dark = rect(gray(20, 20, 10), 5, 5, 4, 4, 250);
  const r = ensureDarkOnLight(dark);
  assert.equal(r.inverted, true);
  assert.equal(r.image.data[0], 245);
  const light = rect(gray(20, 20, 250), 5, 5, 4, 4, 10);
  assert.equal(ensureDarkOnLight(light).inverted, false);
});

test('flattenIllumination evens out a lighting gradient but keeps ink dark', () => {
  const w = 480, h = 240;
  const g = gray(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g.data[y * w + x] = 120 + Math.round((x / w) * 120);
  rect(g, 40, 100, 12, 12, 30);
  rect(g, 400, 100, 12, 12, 60);
  const f = flattenIllumination(g);
  const bgLeft = f.data[5 * w + 5], bgRight = f.data[5 * w + w - 5];
  assert.ok(Math.abs(bgLeft - bgRight) < 25, `background ${bgLeft} vs ${bgRight}`);
  assert.ok(f.data[105 * w + 45] < 120 && f.data[105 * w + 405] < 120, 'ink stays dark');
});

test('stretchContrast maps the range to full scale', () => {
  const g = rect(gray(10, 10, 180), 0, 0, 10, 2, 90);
  const s = stretchContrast(g);
  assert.equal(s.data[0], 0);
  assert.equal(s.data[99], 255);
});

test('contentBox finds the ink and ignores blank images', () => {
  const g = rect(gray(50, 40), 10, 12, 20, 5, 0);
  assert.deepEqual(contentBox(g, 128), { x: 10, y: 12, width: 20, height: 5 });
  assert.equal(contentBox(gray(50, 40), 128), null);
});

test('cropGray pads with white outside the image', () => {
  const g = rect(gray(4, 4, 0), 0, 0, 1, 1, 0);
  const c = cropGray(g, { x: 0, y: 0, width: 2, height: 2 }, 1);
  assert.equal(c.width, 4);
  assert.equal(c.height, 4);
  assert.equal(c.data[0], 255);
  assert.equal(c.data[1 * 4 + 1], 0);
});

test('limitSize downsizes by area averaging and keeps small images', () => {
  const g = rect(gray(400, 200), 0, 0, 200, 200, 0);
  const s = limitSize(g, 100);
  assert.equal(s.width, 100);
  assert.equal(s.height, 50);
  assert.equal(s.data[10], 0);
  assert.equal(s.data[90], 255);
  assert.equal(limitSize(gray(50, 50), 100).width, 50);
});

test('preprocess trims to the ink with a margin and reports its steps', () => {
  const img = rect(gray(300, 200), 100, 80, 60, 20, 0);
  const r = preprocess(img);
  assert.ok(r.steps.includes('trim'));
  assert.ok(r.image.width > 60 && r.image.width < 100, `width ${r.image.width}`);
  assert.ok(r.image.height > 20 && r.image.height < 50, `height ${r.image.height}`);
});

test('preprocess rejects an empty crop with a clear message', () => {
  assert.throws(() => preprocess(gray(100, 100)), (e) => e.code === 'EMPTY_IMAGE' && /No writing found/.test(e.message));
});
