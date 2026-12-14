// End-to-end tests of graph mode (version 0.3) in headless Chromium: the
// Y= list, GRAPH, TRACE, CALC, TABLE, WINDOW, ZOOM, examples, the keys in
// graph mode, and graphing a function of x from the calculator.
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

async function openGraph(viewport = { width: 412, height: 915 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.BASE_URL || `http://127.0.0.1:${srv.address().port}/`);
  await settle(page);
  await page.waitForSelector('#keypad .key');
  await page.click('#btn-graph');
  await page.waitForSelector('#graph-panel:not([hidden])');
  return { page, context, errors };
}

const readout = (page) => page.evaluate(() => document.getElementById('g-readout').textContent.replace(/\s+/g, ' '));
const curves = (page, n) => page.waitForFunction((k) => document.getElementById('graph-canvas').dataset.curves === String(k), n, { timeout: 30000 });
const vals = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#g-readout .g-kv')].map((s) => [s.querySelector('b').textContent.replace('=', ''), s.querySelector('.g-v').textContent])));

/** Count canvas pixels close to a colour, to check a curve was drawn. */
const colourPixels = (page, hex) => page.evaluate((h) => {
  const cv = document.getElementById('graph-canvas');
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 40) n++;
  return n;
}, hex);

async function enterY(page, slot, latex) {
  await page.click('#gk-y');
  await page.fill(`#y${slot}`, latex);
}

test('Y= and GRAPH draw a function; the = sign turns it on and off', async () => {
  const { page, context, errors } = await openGraph();
  await enterY(page, 1, 'x^2-4');
  await page.click('#gk-graph');
  await curves(page, 1);
  await page.waitForTimeout(100);
  assert.ok(await colourPixels(page, '#1f4fa8') > 200, 'Y1 is drawn in blue');
  await page.click('#gk-y');
  await page.click('.y-row:first-child .y-on');
  await page.click('#gk-graph');
  await curves(page, 0);
  await page.click('#gk-y');
  await page.click('.y-row:first-child .y-on');
  await page.click('#gk-graph');
  await curves(page, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('TRACE moves along the curve in steps of Δx/100', async () => {
  const { page, context } = await openGraph();
  await enterY(page, 1, 'x^2-4');
  await page.click('#gk-graph');
  await curves(page, 1);
  await page.click('#gk-trace');
  await page.waitForSelector('#g-readout .g-kv');
  assert.deepEqual(await vals(page), { X: '0', Y: '−4' });
  await page.click('#g-arrows [data-dir="right"]');
  await page.waitForFunction(() => /0\.2/.test(document.getElementById('g-readout').textContent));
  assert.deepEqual(await vals(page), { X: '0.2', Y: '−3.96' });
  await context.close();
});

test('CALC finds zeros, minimum, intersection, dy/dx and the integral', async () => {
  const { page, context } = await openGraph();
  await enterY(page, 1, 'x^2-4');
  await enterY(page, 2, 'x+2');
  await page.click('#gk-graph');
  await curves(page, 2);
  const calc = async (item) => { await page.click('#gk-calc'); await page.click(`[data-item="${item}"]`); };

  await calc('zero');
  await page.waitForFunction(() => /of 2/.test(document.getElementById('g-readout').textContent));
  const z1 = (await vals(page)).X;
  await page.click('#g-arrows [data-dir="right"]');
  await page.waitForTimeout(100);
  const z2 = (await vals(page)).X;
  assert.deepEqual([z1, z2].sort(), ['2', '−2']);

  await calc('minimum');
  await page.waitForFunction(() => /MINIMUM|Minimum/.test(document.getElementById('g-readout').textContent));
  assert.deepEqual(await vals(page), { X: '0', Y: '−4' });

  await calc('intersect');
  await page.waitForFunction(() => /Intersection/.test(document.getElementById('g-readout').textContent));
  const xs = [(await vals(page)).X];
  await page.click('#g-arrows [data-dir="right"]');
  await page.waitForTimeout(100);
  xs.push((await vals(page)).X);
  assert.deepEqual(xs.sort(), ['3', '−2']);

  await calc('minimum'); // puts the cursor at x = 0
  await page.waitForSelector('#g-readout .g-kv');
  await calc('dydx');
  await page.waitForFunction(() => /dy\/dx=/.test(document.getElementById('g-readout').textContent));
  assert.equal((await vals(page))['dy/dx'], '0');

  await calc('integral');
  await page.fill('#g-ask-1', '0');
  await page.fill('#g-ask-2', '3');
  await page.click('.g-go');
  await page.waitForFunction(() => /from 0 to 3/.test(document.getElementById('g-readout').textContent));
  assert.equal((await vals(page))['∫f(x)dx'], '−3');

  await calc('value');
  await page.fill('#g-ask-1', '1.5');
  await page.click('.g-go');
  await page.waitForFunction(() => /1\.5/.test(document.querySelector('#g-readout .g-info').textContent));
  assert.deepEqual(await vals(page), { X: '1.5', Y: '−1.75' });
  await context.close();
});

test('TABLE lists X and Y values from TblStart in steps of ΔTbl', async () => {
  const { page, context } = await openGraph();
  await enterY(page, 1, 'x^2-4');
  await page.click('#gk-table');
  await page.waitForFunction(() => document.querySelectorAll('.g-tbl thead th').length === 2, null, { timeout: 30000 });
  const row = (k) => page.evaluate((i) => [...document.querySelectorAll('.g-tbl tbody tr')[i].children].map((c) => c.textContent), k);
  assert.deepEqual(await row(0), ['0', '−4']);
  assert.deepEqual(await row(3), ['3', '5']);
  await page.fill('#tbl-step', '0.5');
  await page.press('#tbl-step', 'Enter');
  await page.click('#tbl-start'); // the change is applied when leaving the field
  await page.waitForFunction(() => document.querySelectorAll('.g-tbl tbody tr')[1]?.firstChild.textContent === '0.5');
  assert.deepEqual(await row(1), ['0.5', '−3.75']);
  await context.close();
});

test('WINDOW, ZOOM and dragging change the window', async () => {
  const { page, context } = await openGraph();
  await enterY(page, 1, '\\sin(x)');
  await page.click('#gk-window');
  await page.fill('#win-xmax', '2\\pi');
  await page.fill('#win-xmin', '0');
  await page.click('#gk-graph');
  await page.waitForFunction(() => Math.abs(window.__lic.graph.win.xmax - 2 * Math.PI) < 1e-12 && window.__lic.graph.win.xmin === 0);
  await page.click('#gk-zoom');
  await page.click('[data-item="standard"]');
  assert.deepEqual(await page.evaluate(() => [window.__lic.graph.win.xmin, window.__lic.graph.win.xmax]), [-10, 10]);
  await page.click('#gk-zoom');
  await page.click('[data-item="in"]');
  assert.deepEqual(await page.evaluate(() => [window.__lic.graph.win.xmin, window.__lic.graph.win.xmax]), [-5, 5]);
  // Drag the graph to the left with the mouse.
  const box = await page.locator('#graph-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const x0 = await page.evaluate(() => window.__lic.graph.win.xmin);
  assert.ok(x0 > -5 + 1.5 && x0 < -5 + 2.5, `xmin after drag ${x0}`);
  // A bad window is refused with a reason.
  await page.click('#gk-window');
  await page.fill('#win-ymin', '50');
  await page.press('#win-ymin', 'Enter');
  await page.waitForFunction(() => /Ymax must be larger/.test(document.querySelector('.w-msg').textContent));
  await context.close();
});

test('the keys type x into a Y= line; AC clears it; = graphs', async () => {
  const { page, context } = await openGraph();
  await page.click('#gk-y');
  await page.waitForSelector('#keys-panel:not([hidden])');
  await page.click('#y1');
  await page.locator('#keypad .key', { hasText: /^x$/ }).click();
  await page.locator('#keypad .key', { hasText: /^x²$/ }).click();
  await page.locator('#keypad .key', { hasText: /^−$/ }).click();
  await page.locator('#keypad .key', { hasText: /^1$/ }).click();
  assert.equal(await page.inputValue('#y1'), 'x^{2}-1');
  await page.click('#btn-calc');
  await curves(page, 1);
  assert.ok(await page.isHidden('#keys-panel'), 'the keys hide on the graph screen');
  await page.click('#gk-y');
  await page.click('#y1');
  await page.click('#btn-clear');
  assert.equal(await page.inputValue('#y1'), '');
  // The i key is back outside graph mode.
  await page.click('#btn-keys');
  assert.equal(await page.locator('#keypad .key[data-alt]').textContent(), 'i');
  await context.close();
});

test('a function of x from the calculator can be graphed', async () => {
  const { page, context } = await openGraph();
  await page.click('#btn-keys');
  await page.fill('#latex', 'y=\\sin x');
  await page.waitForSelector('#btn-graph-it', { timeout: 30000 });
  await page.click('#btn-graph-it');
  await page.waitForSelector('#graph-panel:not([hidden])');
  await curves(page, 1);
  assert.ok((await page.evaluate(() => window.__lic.graph.fns.map((f) => f.latex))).includes('\\sin x'));
  await context.close();
});

test('graph examples load their functions and window; errors are shown on the Y= line', async () => {
  const { page, context, errors } = await openGraph();
  await page.click('#btn-examples');
  await page.getByText('sin x and cos x', { exact: true }).click();
  await curves(page, 2);
  assert.ok(Math.abs(await page.evaluate(() => window.__lic.graph.win.xscl) - Math.PI / 2) < 1e-12);
  await page.click('#btn-examples');
  await page.getByText('tan x and its asymptotes', { exact: true }).click();
  await curves(page, 1);
  await enterY(page, 2, 'a x^2');
  await page.waitForSelector('.y-row.has-error .y-err');
  assert.match(await page.textContent('.y-row.has-error .y-err'), /Use x as the variable/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('graph mode fits a phone, a tablet and a tablet held sideways', async () => {
  for (const viewport of [{ width: 360, height: 760 }, { width: 800, height: 1340 }, { width: 1340, height: 800 }]) {
    const { page, context } = await openGraph(viewport);
    await page.click('#btn-examples');
    await page.getByText('sin x and cos x', { exact: true }).click();
    await curves(page, 2);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 0, `${viewport.width}px wide: page is ${over}px too wide`);
    const cv = await page.locator('#graph-canvas').boundingBox();
    assert.ok(cv.width > viewport.width * 0.4 && cv.height > 200, `${viewport.width}: canvas ${cv.width}x${cv.height}`);
    await context.close();
  }
});
