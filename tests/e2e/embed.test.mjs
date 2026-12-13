// The minimal integration example (examples/embed.html) works in a browser,
// with and without cross-origin isolation.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { startServer } from '../../scripts/serve.mjs';
import { launchBrowser } from '../../eval/browser.mjs';
import { ROOT } from '../helpers/load.mjs';

for (const coi of [true, false]) {
  test(`examples/embed.html recognizes p12 (${coi ? 'isolated, threads' : 'not isolated, single'})`, async () => {
    const srv = await startServer({ port: 0, root: ROOT, coi });
    const browser = await launchBrowser({});
    try {
      const page = await (await browser.newContext()).newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${srv.address().port}/examples/embed.html`);
      await page.waitForFunction(() => /ready/i.test(document.getElementById('status').textContent), null, { timeout: 120000 });
      assert.match(await page.textContent('#status'), coi ? /threads/ : /single, 1 thread/);
      await page.setInputFiles('#file', path.join(ROOT, 'web/bench/data/printed/p12.png'));
      await page.waitForFunction(() => document.getElementById('out').textContent.length > 0, null, { timeout: 120000 });
      assert.equal((await page.textContent('#out')).split('\n')[0], String.raw`x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}`);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      srv.close();
    }
  });
}
