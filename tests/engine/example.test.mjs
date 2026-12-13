// The Node integration example (examples/node-recognize.mjs) runs and
// prints the right LaTeX.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { ROOT } from '../helpers/load.mjs';

test('examples/node-recognize.mjs prints the LaTeX for p12', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'examples/node-recognize.mjs'), path.join(ROOT, 'web/bench/data/printed/p12.png')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  assert.equal(out.trim(), String.raw`x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}`);
});
