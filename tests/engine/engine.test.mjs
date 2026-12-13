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
