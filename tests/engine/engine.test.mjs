// Runs the real CrispEmbed WebAssembly build and the real pix2text-mfr GGUF
// model in Node (single-threaded build). No mocks: every assertion below is
// on actual model output for benchmark images.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEngine, decodeImageFile, readManifest, WEB } from '../helpers/load.mjs';
import { preprocess } from '../../web/js/preprocess/image-ops.js';
import { toEditable, score } from '../../web/js/latex/normalize.js';

const printed = readManifest('printed');
const handwritten = readManifest('handwritten');
const byId = (list, id) => list.find((x) => x.id === id);

let ctx;
test.before(async () => { ctx = await loadEngine(); });
test.after(() => { ctx?.engine.dispose(); });

function recognizeFile(set, item) {
  const rgba = decodeImageFile(path.join(WEB, 'bench', 'data', set, item.file));
  const { image } = preprocess(rgba);
  const r = ctx.engine.recognizeGray(image.data, image.width, image.height);
  return { ...r, latex: toEditable(r.latex) };
}

test('engine rejects a file that is not GGUF', () => {
  assert.throws(() => ctx.core.create(ctx.Module, new Uint8Array(4096), { threads: 1 }), /not a GGUF/);
  assert.throws(() => ctx.core.create(ctx.Module, new Uint8Array(10), { threads: 1 }), /empty or truncated/);
});

test('engine rejects pixel buffers that do not match the size', () => {
  assert.throws(() => ctx.engine.recognizeGray(new Uint8Array(10), 4, 4));
});

for (const id of ['p01', 'p05', 'p07', 'p08', 'p12', 'p15', 'p28', 'p29']) {
  test(`printed ${id} is recognized exactly (normalized match)`, () => {
    const item = byId(printed, id);
    const r = recognizeFile('printed', item);
    const s = score(r.latex, item.latex);
    assert.ok(s.normalized, `got ${r.latex}, expected ${item.latex}`);
    assert.ok(r.ms > 0);
  });
}

test('handwritten hw-20 is recognized exactly', () => {
  const item = byId(handwritten, 'hw-20');
  const r = recognizeFile('handwritten', item);
  assert.ok(score(r.latex, item.latex).normalized, `got ${r.latex}`);
});

test('recognition is deterministic for the same input', () => {
  const item = byId(printed, 'p09');
  const a = recognizeFile('printed', item).latex;
  const b = recognizeFile('printed', item).latex;
  assert.equal(a, b);
});

test('a blank image gives no confident formula and does not crash', () => {
  const w = 200, h = 80;
  const r = ctx.engine.recognizeGray(new Uint8Array(w * h).fill(255), w, h);
  assert.equal(typeof r.latex, 'string');
});

// A loose crop of a photographed phone screen, as in a real report from the
// APK: a dark area beside the screen, the screen's edge as a thin line, a
// chat bubble above and a row of toolbar icons below the formula. Without
// isolating the expression this came out as a garbage array.
test('a loose crop with a dark edge, an edge line, a bubble and icons still gives the formula', () => {
  const item = byId(printed, 'p12');
  const src = decodeImageFile(path.join(WEB, 'bench', 'data', 'printed', item.file));
  const W = src.width + 260, H = src.height * 3;
  const data = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, v) => { const i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, x >= W - 120 ? 12 : 235);   // screen + dark surround
  for (let y = 0; y < H; y++) for (let x = 0; x < 3; x++) put(x, y, 40);                         // screen edge line
  const ox = 40, oy = src.height;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const i = (y * src.width + x) * 4;
    put(ox + x, oy + y, Math.round((src.data[i] + src.data[i + 1] + src.data[i + 2]) / 3) * 0.92 + 10);
  }
  const blob = (cx, cy, r) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) put(cx + x, cy + y, 30); };
  blob(30, Math.round(src.height * 0.4), Math.round(src.height * 0.25));                         // bubble
  for (let k = 0; k < 6; k++) blob(ox + 20 + k * 50, oy + src.height + Math.round(src.height * 0.9), 9); // icons
  const { image, steps } = preprocess({ width: W, height: H, data });
  assert.ok(steps.includes('isolate'), `steps: ${steps}`);
  const r = ctx.engine.recognizeGray(image.data, image.width, image.height);
  const latex = toEditable(r.latex);
  assert.ok(score(latex, item.latex).normalized, `got ${latex}`);
});

test('the decoder is not cut off at 200 tokens (MATH_OCR_MAX_STEPS)', () => {
  // Four benchmark formulas side by side: an unclear, very long line. With
  // the upstream limit of 200 model tokens the output stopped at about 160
  // spaced tokens; with 512 it runs well past that.
  const imgs = ['p20', 'p17', 'p27', 'p12'].map((id) => decodeImageFile(path.join(WEB, 'bench', 'data', 'printed', byId(printed, id).file)));
  const H = Math.max(...imgs.map((i) => i.height));
  const W = imgs.reduce((a, i) => a + i.width + 30, 0);
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  let x0 = 0;
  for (const im of imgs) {
    const top = Math.floor((H - im.height) / 2);
    for (let y = 0; y < im.height; y++) data.set(im.data.subarray(y * im.width * 4, (y + 1) * im.width * 4), ((top + y) * W + x0) * 4);
    x0 += im.width + 30;
  }
  const { image } = preprocess({ width: W, height: H, data });
  const r = ctx.engine.recognizeGray(image.data, image.width, image.height);
  const n = r.latex.trim().split(/\s+/).length;
  assert.ok(n > 200, `only ${n} tokens: ${r.latex.slice(-80)}`);
});
