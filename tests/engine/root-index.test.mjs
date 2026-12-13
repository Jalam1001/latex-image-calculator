// A wide formula with a cube root, from a test on a phone: ln(25)/ln(5) plus
// the cube root of 125 plus 7!/(5! 2!) is 28. The model alone read the cube
// root as a square root (34.18...); the second look must find the 3.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEngine, decodeImageFile, readManifest, ROOT, WEB } from '../helpers/load.mjs';
import { preprocess } from '../../web/js/preprocess/image-ops.js';
import { readFormula } from '../../web/js/recognition/read.js';
import { Calculator } from '../../web/js/compute/calculator.js';

let ctx;
test.before(async () => { ctx = await loadEngine(); });
test.after(() => ctx?.engine.dispose());

const read = (file) => {
  const pre = preprocess(decodeImageFile(file));
  return readFormula(pre.image, async (img) => ctx.engine.recognizeGray(img.data, img.width, img.height));
};

test('a small cube-root index in a wide formula is found on a second look, and the answer is 28', async () => {
  const r = await read(path.join(ROOT, 'tests/fixtures/cube-root-wide.png'));
  assert.ok(r.looks >= 2);
  assert.match(r.latex, /\\sqrt\[3\]\{125\}/, r.latex);
  const calc = await new Calculator({ digits: 15 }).evaluate(r.latex);
  assert.ok(calc.ok, JSON.stringify(calc));
  assert.equal(calc.approxText, '28');
});

test('a fourth root from a phone test is read from the picture: the fourth root of 625 is 5, and the answer is 34.571...', async () => {
  const r = await read(path.join(ROOT, 'tests/fixtures/fourth-root-wide.png'));
  assert.match(r.latex, /\\sqrt\[4\]\{625\}/, r.latex);
  assert.equal(r.rootIndex, 1);
  const calc = await new Calculator({ digits: 15 }).evaluate(r.latex);
  assert.ok(calc.ok, JSON.stringify(calc));
  assert.equal(calc.approxText, '34.5714285714286');
});

test('square roots in the test pictures stay square roots', async () => {
  for (const set of ['printed', 'printed-photo']) {
    for (const item of readManifest(set).filter((x) => /\\sqrt\{/.test(x.latex))) {
      const r = await read(path.join(WEB, 'bench/data', set, item.file));
      assert.doesNotMatch(r.latex, /\\sqrt\[/, `${set}/${item.file}: ${r.latex}`);
    }
  }
});
