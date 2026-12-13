// Finding root signs and their small index in a picture, without the model.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { decodeImageFile, ROOT, WEB } from '../helpers/load.mjs';
import { preprocess } from '../../web/js/preprocess/image-ops.js';
import { findRoots } from '../../web/js/preprocess/radicals.js';

const roots = (file) => findRoots(preprocess(decodeImageFile(file)).image);

test('the fourth root and the cube root from the phone tests: one root sign each, with an index mark', () => {
  for (const f of ['fourth-root-wide.png', 'cube-root-wide.png']) {
    const r = roots(path.join(ROOT, 'tests/fixtures', f));
    assert.equal(r.length, 1, f);
    assert.ok(r[0].index, f);
    // The mark sits above the check mark, left of where the top bar starts.
    assert.ok(r[0].index.x1 < r[0].barStart && r[0].index.y1 < (r[0].box.y0 + r[0].box.y1) / 2, f);
  }
});

test('printed square roots have no index mark; the printed cube root has one', () => {
  for (const set of [['printed', 'png'], ['printed-photo', 'jpg']]) {
    const dir = path.join(WEB, 'bench/data', set[0]);
    for (const n of ['p11', 'p12']) {
      const r = roots(path.join(dir, `${n}.${set[1]}`));
      assert.equal(r.length, 1, `${set[0]}/${n}`);
      assert.equal(r[0].index, null, `${set[0]}/${n}`);
    }
    const r = roots(path.join(dir, `p13.${set[1]}`));
    assert.equal(r.length, 1);
    assert.ok(r[0].index, `${set[0]}/p13`);
  }
});

test('a fraction bar, a minus sign and letters are not taken for root signs', () => {
  const r = roots(path.join(WEB, 'bench/data/printed/p01.png'));
  assert.equal(r.length, 0);
});
