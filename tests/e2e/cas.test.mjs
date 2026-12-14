// End-to-end tests of the version 0.4 algebra, calculus and matrix features
// in headless Chromium: key pages, result badges, variables and Ans, examples,
// and the 0.5 numerical results, charts and 3D plots.
import { settle } from '../helpers/live.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../../scripts/serve.mjs';
import { launchBrowser } from '../../eval/browser.mjs';
import { WEB } from '../helpers/load.mjs';

let browser, srv;
test.before(async () => {
  srv = await startServer({ port: 0, root: WEB, coi: true });
  browser = await launchBrowser();
});
test.after(async () => { await browser?.close(); srv?.close(); });

async function openApp(viewport = { width: 412, height: 915 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.BASE_URL || `http://127.0.0.1:${srv.address().port}/`);
  await settle(page);
  return { page, context, errors };
}

// Type LaTeX and wait until the result's main line matches `want` (an
// earlier result may still be on the screen), then return what is shown.
async function symbolic(page, latex, want) {
  await page.fill('#latex', latex);
  await page.waitForFunction((src) => {
    const tex = [...document.querySelectorAll('#result .result-sym annotation')].map((a) => a.textContent).join(' ');
    return new RegExp(src).test(tex);
  }, want.source, { timeout: 30000 }).catch(() => {});
  return page.evaluate(() => ({
    badge: document.querySelector('#result .badge')?.textContent ?? null,
    title: document.querySelector('#result .result-title')?.textContent ?? null,
    tex: [...document.querySelectorAll('#result .result-sym annotation')].map((a) => a.textContent).join(' ') || null,
  }));
}

test('algebra, calculus and matrices show exact results with a badge', async () => {
  const { page, context, errors } = await openApp();
  let r = await symbolic(page, '\\operatorname{factor}(x^2-5x+6)', /\(x-3\)\(x-2\)|\(x-2\)\(x-3\)/);
  assert.equal(r.badge, 'Exact');
  assert.match(r.tex, /\(x-3\)\(x-2\)|\(x-2\)\(x-3\)/);
  r = await symbolic(page, 'x^2-5x+6=0', /x=2/);
  assert.match(r.tex, /x=2/);
  assert.match(r.tex, /x=3/);
  assert.equal(r.badge, 'Exact');
  r = await symbolic(page, '\\frac{d}{dx}\\sin(x^2)', /\\cos/);
  assert.match(r.tex, /\\cos/);
  r = await symbolic(page, '\\det\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', /-2/);
  assert.match(r.tex, /-2/);
  r = await symbolic(page, 'x^5+x+1=3', /approx/);
  assert.equal(r.badge, 'Numerical');
  assert.deepEqual(errors, []);
  await context.close();
});

test('unsupported input says so plainly', async () => {
  const { page, context } = await openApp();
  await page.fill('#latex', '\\int\\sin(\\sin(x))\\,dx');
  await page.waitForSelector('#result .badge-unsupported', { timeout: 30000 });
  const text = await page.textContent('#result');
  assert.match(text, /Not supported/);
  await context.close();
});

test('variables and functions are kept, listed and used', async () => {
  const { page, context, errors } = await openApp();
  await page.evaluate(() => localStorage.removeItem('lic-env'));
  // The Variables sheet sits with History below the keys, not above the tabs.
  const order = await page.evaluate(() => {
    const top = (sel) => document.querySelector(sel).getBoundingClientRect().top;
    return { mem: top('#memory-card'), keys: top('#keypad'), hist: top('#history-card'), tabs: top('.modes') };
  });
  assert.ok(order.mem > order.keys && order.mem > order.tabs, `Variables sheet is above the keys (${JSON.stringify(order)})`);
  assert.ok(order.mem <= order.hist, `Variables sheet is below History (${JSON.stringify(order)})`);
  await page.fill('#latex', 'a:=5');
  await page.click('#btn-calc');
  await page.waitForFunction(() => document.querySelector('#result .badge')?.textContent === 'Stored', null, { timeout: 30000 });
  await page.fill('#latex', 'f(x):=x^2+1');
  await page.click('#btn-calc');
  await page.waitForFunction(() => document.querySelectorAll('#memory-list .memory-item').length === 2, null, { timeout: 30000 });
  await page.fill('#latex', 'f(a)+1');
  await page.waitForFunction(() => document.querySelector('#result .result-value')?.dataset.text === '27', null, { timeout: 30000 });
  // Ans holds the last answer after =.
  await page.click('#btn-calc');
  await page.fill('#latex', '\\operatorname{Ans}\\cdot 2');
  await page.waitForFunction(() => document.querySelector('#result .result-value')?.dataset.text === '54', null, { timeout: 30000 });
  // Delete one.
  await page.click('#memory-details summary');
  await page.click('#memory-list .memory-del >> nth=0');
  const count = await page.evaluate(() => document.querySelectorAll('#memory-list .memory-item').length);
  assert.equal(count, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('key pages switch and type commands', async () => {
  const { page, context, errors } = await openApp();
  await page.fill('#latex', '');
  for (const p of ['MAIN', 'ALG', 'CALC', 'MATRIX', 'NUM', 'STAT', '3D']) {
    assert.equal(await page.locator('#kp-pages button', { hasText: p }).count(), 1);
  }
  await page.click('#kp-pages button:has-text("ALG")');
  await page.click('#keypad button:has-text("factor")');
  const v = await page.inputValue('#latex');
  assert.match(v, /\\operatorname\{factor\}\(/);
  await page.click('#kp-pages button:has-text("MATRIX")');
  assert.equal(await page.locator('#keypad button:has-text("det")').count(), 1);
  // Graph mode keeps the main keys and hides the pages.
  await page.click('#btn-graph');
  assert.equal(await page.isHidden('#kp-pages'), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test('every example in every area gives a result', async () => {
  const { page, context, errors } = await openApp();
  await page.click('#btn-examples');
  const areas = await page.locator('#cas-examples .ex-area').allTextContents();
  assert.deepEqual(areas, ['Algebra', 'Numerical', 'ODEs', 'Optimization', 'Statistics', '3D', 'Words']);
  const bad = []; let total = 0;
  for (const area of areas) {
    if (await page.isHidden('#examples-panel')) await page.click('#btn-examples');
    await page.click(`#cas-examples .ex-area[data-area="${area}"]`);
    const sel = `#cas-examples .ex-area-box[data-area="${area}"] .chip.example`;
    const n = await page.locator(sel).count();
    assert.ok(n >= 4, `only ${n} examples in ${area}`);
    total += n;
    for (let i = 0; i < n; i++) {
      if (await page.isHidden('#examples-panel')) await page.click('#btn-examples');
      const chip = page.locator(sel).nth(i);
      const label = await chip.textContent();
      await chip.click();
      await page.waitForFunction(() => {
        const r = document.querySelector('#result');
        return r && !r.classList.contains('is-empty') && !document.querySelector('#btn-calc')?.classList.contains('busy') && r.textContent.trim().length > 0;
      }, null, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(150);
      const bad1 = await page.evaluate(() => document.querySelector('#result')?.classList.contains('is-error'));
      if (bad1) bad.push(`${area}: ${label}`);
    }
  }
  assert.ok(total >= 90, `only ${total} examples`);
  assert.deepEqual(bad, []);
  assert.deepEqual(errors, []);
  await context.close();
});

test('numerical results show their method, a chart, and a 3D plot that turns and zooms (0.5)', async () => {
  const { page, context, errors } = await openApp();
  let r = await symbolic(page, '\\operatorname{newton}(x^3-2x-5, x, 2)', /2\.094/);
  assert.equal(r.badge, 'Numerical');
  assert.match(r.tex, /2\.094/);
  assert.match(await page.textContent('#result'), /Newton/);
  r = await symbolic(page, "\\operatorname{ode}(y''=-0.4y'-9y, y(0)=1, y'(0)=0, t, 10)", /y\(10\)/);
  assert.equal(r.badge, 'Numerical');
  assert.ok(await page.locator('#result .result-chart canvas').count() >= 1, 'ODE chart drawn');
  r = await symbolic(page, '\\operatorname{normalcdf}(-1.96, 1.96)', /0\.950/);
  assert.match(r.tex, /0\.950\\,?004/);

  r = await symbolic(page, '\\operatorname{plot3d}(\\sin(x)\\cos(y))', /z=/);
  const cv = page.locator('#result .plot3d-canvas');
  await cv.waitFor({ timeout: 10000 });
  const pixels = () => cv.evaluate((c) => c.toDataURL());
  await page.waitForTimeout(200);
  const before = await pixels();
  assert.ok(before.length > 2000, '3D canvas has a picture');
  const box = await cv.boundingBox();
  assert.ok(box.width <= 412 && box.width > 250, `3D plot fits the phone (${box.width}px)`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * 8, box.y + box.height / 2 + i * 2);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const turned = await pixels();
  assert.notEqual(turned, before, 'a drag turns the 3D plot');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(200);
  assert.notEqual(await pixels(), turned, 'the wheel zooms the 3D plot');
  const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(scrollW <= 412, `nothing wider than the phone (${scrollW}px)`);
  assert.deepEqual(errors, []);
  await context.close();
});
