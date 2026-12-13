import test from 'node:test';
import assert from 'node:assert/strict';
import { clampRect, hitTest, dragRect, rectFromPoints, fitTransform, defaultRect, MIN_SIZE } from '../../web/js/crop/crop-math.js';

test('clampRect keeps the box inside the image and at least MIN_SIZE', () => {
  assert.deepEqual(clampRect({ x: -10, y: -5, width: 50, height: 50 }, 100, 100), { x: 0, y: 0, width: 50, height: 50 });
  assert.deepEqual(clampRect({ x: 90, y: 90, width: 50, height: 50 }, 100, 100), { x: 50, y: 50, width: 50, height: 50 });
  assert.deepEqual(clampRect({ x: 10, y: 10, width: 2, height: 2 }, 100, 100), { x: 10, y: 10, width: MIN_SIZE, height: MIN_SIZE });
  assert.deepEqual(clampRect({ x: 50, y: 50, width: -20, height: -10 }, 100, 100), { x: 30, y: 40, width: 20, height: 10 });
});

test('hitTest finds corners, edges, inside and outside', () => {
  const r = { x: 10, y: 10, width: 80, height: 40 };
  assert.equal(hitTest(r, 10, 10, 4), 'nw');
  assert.equal(hitTest(r, 90, 50, 4), 'se');
  assert.equal(hitTest(r, 50, 10, 4), 'n');
  assert.equal(hitTest(r, 89, 30, 4), 'e');
  assert.equal(hitTest(r, 50, 30, 4), 'move');
  assert.equal(hitTest(r, 0, 0, 4), null);
});

test('dragRect moves and resizes within bounds', () => {
  const r = { x: 10, y: 10, width: 40, height: 20 };
  assert.deepEqual(dragRect(r, 'move', 100, 0, 100, 100), { x: 60, y: 10, width: 40, height: 20 });
  assert.deepEqual(dragRect(r, 'se', 10, 5, 100, 100), { x: 10, y: 10, width: 50, height: 25 });
  assert.deepEqual(dragRect(r, 'nw', -20, -20, 100, 100), { x: 0, y: 0, width: 50, height: 30 });
  const tiny = dragRect(r, 'e', -100, 0, 100, 100);
  assert.equal(tiny.width, MIN_SIZE);
});

test('rectFromPoints, fitTransform and defaultRect', () => {
  assert.deepEqual(rectFromPoints(40, 30, 10, 5, 100, 100), { x: 10, y: 5, width: 30, height: 25 });
  const t = fitTransform(200, 100, 100, 100);
  assert.equal(t.scale, 0.5);
  assert.equal(t.offsetX, 0);
  assert.equal(t.offsetY, 25);
  assert.deepEqual(defaultRect(30, 20), { x: 0, y: 0, width: 30, height: 20 });
});
