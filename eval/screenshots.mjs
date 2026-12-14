// Screenshots of the web app in headless Chromium: a common Android phone
// (412 x 915 CSS pixels), a small phone with large text, and a Samsung Galaxy Tab A9 held
// upright (800 x 1340) and sideways (1340 x 800). Used by CI to show each
// stage; these are not screenshots from a physical device.
//   node eval/screenshots.mjs <output-dir> [--log]
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from '../scripts/serve.mjs';
import { launchBrowser } from './browser.mjs';

const WEB = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../web');
const out = path.resolve(process.argv[2] || 'screenshots');
fs.mkdirSync(out, { recursive: true });
const LOG = process.argv.includes('--log');

const srv = await startServer({ port: 0, root: WEB, coi: true });
const url = `http://127.0.0.1:${srv.address().port}/`;
const browser = await launchBrowser();
const errors = [];

const SIZES = [
  { name: 'phone', viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 },
  // A 320 px wide phone with the system text size at 150%, as Android's
  // large text setting enlarges text but not the rest of the page.
  { name: 'phone-bigtext', viewport: { width: 320, height: 711 }, deviceScaleFactor: 2.25, fontScale: 1.5 },
  { name: 'tablet', viewport: { width: 800, height: 1340 }, deviceScaleFactor: 1.5 },
  { name: 'landscape', viewport: { width: 1340, height: 800 }, deviceScaleFactor: 1.5 },
];

for (const size of SIZES) {
  const context = await browser.newContext({ viewport: size.viewport, deviceScaleFactor: size.deviceScaleFactor, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${size.name}: ${e.message}`));
  await page.goto(url);
  await page.waitForSelector('#keypad .key');
  if (size.fontScale) {
    await page.evaluate((f) => {
      const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
      document.documentElement.style.fontSize = `${px * f}px`;
    }, size.fontScale);
  }

  const shot = async (name, selector) => {
    if (selector) await page.locator(selector).scrollIntoViewIfNeeded();
    else await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    const file = `${size.name}-${name}`;
    await page.screenshot({ path: path.join(out, `${file}.png`) });
    console.log(`${file}.png`);
    if (LOG) {
      // A small JPEG copy in the log, for reviewers who cannot download artifacts.
      const jpg = await page.screenshot({ type: 'jpeg', quality: 60, scale: 'css' });
      console.log(`SHOT ${file} ${jpg.toString('base64')}`);
    }
  };
  const waitResult = () => page.waitForSelector('#result .result-value, #result .result-error', { timeout: 30000 });

  await shot('01-start');

  await page.fill('#latex', '\\frac{\\sqrt{8}}{3}+\\frac{1}{2}');
  await waitResult();
  await page.waitForTimeout(500); // the exact form follows the decimal
  await shot('02-keys-result');

  await page.click('#btn-words');
  await page.fill('#words', 'square root of 2 plus 3');
  await page.click('#btn-words-go');
  await waitResult();
  await page.click('#btn-examples');
  await shot('03-words');

  await page.click('#angle-deg');
  await page.fill('#latex', 'e^{i\\pi/3}\\cdot(2+i)+\\sin(30)');
  await waitResult();
  await page.click('#btn-image');
  await page.setInputFiles('#file-input', path.join(WEB, 'bench/data/printed/p08.png'));
  await page.waitForSelector('#crop-panel:not([hidden])');
  await page.waitForFunction(() => /ready/i.test(document.getElementById('engine-status').textContent), null, { timeout: 180000 });
  await shot('04-image-crop', size.name.startsWith('phone') ? '#crop-panel' : undefined);
  await page.click('#btn-recognize');
  await page.waitForFunction(() => document.getElementById('btn-recognize').textContent === 'Recognize' && document.getElementById('latex').value.includes('frac'), null, { timeout: 180000 });
  await waitResult();
  await shot('05-image-result');

  await page.click('#btn-show-history');
  await page.waitForTimeout(600);
  await shot('06-history', '#history-card');

  await page.fill('#latex', '\\fbox{\\begin{array}{l}{\\textsc{note}}\\\\{x+');
  await page.waitForSelector('#result .result-error');
  await shot('07-error');

  // Graph mode (version 0.3).
  await page.click('#angle-rad');
  await page.click('#btn-graph');
  await page.click('#btn-examples');
  await shot('08-graph-examples');
  await page.getByText('sin x and cos x', { exact: true }).click();
  await page.waitForFunction(() => document.getElementById('graph-canvas').dataset.curves === '2');
  await page.click('#gk-trace');
  for (let k = 0; k < 8; k++) await page.click('#g-arrows [data-dir="right"]');
  await shot('09-graph-trace', '#graph-panel');
  await page.click('#btn-examples');
  await page.getByText('Parabola and its roots: x² − 4', { exact: true }).click();
  await page.waitForFunction(() => /ZERO/i.test(document.getElementById('g-readout').textContent));
  await shot('10-graph-zero', '#graph-panel');
  await page.click('#gk-y');
  await page.click('#y2');
  await page.fill('#y2', '2x+1');
  await page.waitForTimeout(400);
  await shot('11-graph-yeq', '#graph-panel');
  await page.click('#gk-table');
  await shot('12-graph-table', '#graph-panel');
  await page.click('#gk-window');
  await shot('13-graph-window', '#graph-panel');
  await page.click('#gk-calc');
  await shot('14-graph-calc', '#graph-panel');

  // Algebra, calculus and matrices (0.4).
  await page.click('#btn-keys');
  const sym = async (latex, want, name, selector) => {
    await page.fill('#latex', latex);
    await page.waitForFunction((src) => new RegExp(src).test([...document.querySelectorAll('#result .result-sym annotation')].map((a) => a.textContent).join(' ')), want, { timeout: 30000 });
    await shot(name, selector);
  };
  await page.click('#kp-pages button[data-page="alg"]');
  await sym('x^3-6x^2+11x-6=0', 'x=3', '15-alg-solve');
  await page.click('#kp-pages button[data-page="calc"]');
  await sym('\\int x\\cos(x)\\,dx', 'sin', '16-calc-integral');
  await page.click('#kp-pages button[data-page="mat"]');
  await sym('\\operatorname{eigenvalues}\\begin{pmatrix}2&1\\\\1&2\\end{pmatrix}', 'lambda', '17-matrix-eigen');
  await sym('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}^{-1}', 'frac', '18-matrix-inverse');
  await page.fill('#latex', 'a:=5');
  await page.click('#btn-calc');
  await page.waitForFunction(() => document.querySelector('#result .badge')?.textContent === 'Stored');
  await page.fill('#latex', 'f(x):=x^2+1');
  await page.click('#btn-calc');
  await page.waitForFunction(() => document.querySelectorAll('#memory-list .memory-item').length >= 2);
  await page.evaluate(() => { document.getElementById('memory-details').open = true; });
  await page.fill('#latex', 'f(a)+1');
  await waitResult();
  await shot('19-variables', '#memory-card');
  await page.click('#btn-examples');
  await shot('20-algebra-examples', '#examples-panel');
  await page.click('#btn-examples');

  // Numerical methods, ODEs, optimization, statistics and 3D (0.5).
  const numeric = async (latex, title, name, selector = '#result') => {
    await page.fill('#latex', latex);
    await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#result .result-title')?.textContent || ''), title, { timeout: 30000 });
    await page.waitForTimeout(400); // charts draw on the next frame
    await shot(name, selector);
  };
  await page.click('#kp-pages button[data-page="num"]');
  await numeric("\\operatorname{ode}(y''=-0.4y'-9y, y(0)=1, y'(0)=0, t, 10)", 'Differential equation', '21-ode-damped');
  await numeric('\\operatorname{newton}(x^3-2x-5, x, 2)', 'Newton', '22-newton');
  await numeric('\\operatorname{minimize}((1-x)^2+100(y-x^2)^2, (x,y), (-1.2,1))', 'Minimum', '23-minimize');
  await page.click('#kp-pages button[data-page="stat"]');
  await numeric('\\operatorname{normalcdf}(-1.96, 1.96)', 'Normal', '24-normalcdf');
  await numeric('\\operatorname{linreg}(\\{(1,2.1),(2,3.9),(3,6.2),(4,7.8),(5,10.1)\\})', 'regression', '25-linreg');
  await page.click('#kp-pages button[data-page="p3d"]');
  await numeric('\\operatorname{plot3d}(\\sin(\\sqrt{x^2+y^2}), x, -8, 8, y, -8, 8)', 'Surface', '26-3d-surface');
  await numeric('\\operatorname{contour}(x^2+2y^2)', 'Contour', '27-contour');
  await numeric('\\operatorname{paramsurf}(((2+\\cos v)\\cos u, (2+\\cos v)\\sin u, \\sin v), u, 0, 2\\pi, v, 0, 2\\pi)', 'Parametric surface', '28-torus');
  await page.click('#btn-examples');
  await page.click('#cas-examples .ex-area[data-area="ODEs"]');
  await shot('29-ode-examples', '#examples-panel');
  await page.click('#btn-examples');
  await context.close();
}

await browser.close();
srv.close();
if (errors.length) { console.error('page errors:', errors); process.exit(1); }
