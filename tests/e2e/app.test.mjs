// End-to-end tests of the real app in headless Chromium: real WebAssembly
// engine, real model, real KaTeX. The camera test uses Chromium's built-in
// fake camera, so it checks the capture flow, not a physical camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../../scripts/serve.mjs';
import { launchBrowser } from '../../eval/browser.mjs';
import { score } from '../../web/js/latex/normalize.js';
import { WEB, readManifest } from '../helpers/load.mjs';

const printed = readManifest('printed');
const item = (id) => printed.find((x) => x.id === id);
const imgPath = (id) => path.join(WEB, 'bench/data/printed', item(id).file);

let browser, isolated, plain;
test.before(async () => {
  isolated = await startServer({ port: 0, root: WEB, coi: true });
  plain = await startServer({ port: 0, root: WEB, coi: false });
  browser = await launchBrowser({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
});
test.after(async () => {
  await browser?.close();
  isolated?.close();
  plain?.close();
});

const urlOf = (srv) => `http://127.0.0.1:${srv.address().port}/`;

async function openApp(srv, { permissions = [] } = {}) {
  const context = await browser.newContext({ permissions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('crash', () => errors.push('the page crashed'));
  await page.goto(urlOf(srv));
  return { page, context, errors };
}

async function recognize(page, file) {
  await page.setInputFiles('#file-input', file);
  await page.waitForSelector('#crop-panel:not([hidden])');
  await page.waitForFunction(() => /ready/i.test(document.getElementById('engine-status').textContent), null, { timeout: 120000 });
  await page.click('#btn-recognize');
  await page.waitForFunction(() => document.getElementById('btn-recognize').textContent === 'Recognize'
    && (document.getElementById('latex').value || document.getElementById('message').textContent), null, { timeout: 120000 });
  return page.inputValue('#latex');
}

test('upload, crop, recognize and render a printed formula (multithreaded engine)', async () => {
  const { page, context, errors } = await openApp(isolated);
  assert.equal(await page.evaluate(() => crossOriginIsolated), true);
  const latex = await recognize(page, imgPath('p12'));
  assert.ok(score(latex, item('p12').latex).normalized, `got ${latex}`);
  // The thread count depends on the machine's cores; the build must be the threaded one.
  assert.match(await page.textContent('#engine-details'), /multithreaded build/);
  assert.match(await page.textContent('#timing'), /Recognized in .* \(model /);
  await page.waitForSelector('#rendered .katex');
  assert.deepEqual(errors, []);
  await context.close();
});

test('falls back to the single-threaded engine without cross-origin isolation', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(urlOf(plain) + '?nocoi');
  assert.equal(await page.evaluate(() => crossOriginIsolated), false);
  const latex = await recognize(page, imgPath('p05'));
  assert.ok(score(latex, item('p05').latex).normalized, `got ${latex}`);
  assert.match(await page.textContent('#engine-status'), /1 thread\)/);
  assert.match(await page.textContent('#engine-details'), /single-threaded build/);
  await context.close();
});

test('dragging a crop corner resizes the box, and the crop limits what is recognized', async () => {
  const { page, context } = await openApp(isolated);
  await recognize(page, imgPath('p09'));
  const before = await page.evaluate(() => ({ ...window.__lic.cropper.rect }));
  // Drag the bottom-right corner up and left with the mouse.
  const t = await page.evaluate(() => {
    const c = window.__lic.cropper; const b = c.canvas.getBoundingClientRect();
    const k = b.width / c.canvas.width;
    return { x: b.left + (c.t.offsetX + (c.rect.x + c.rect.width) * c.t.scale) * k, y: b.top + (c.t.offsetY + (c.rect.y + c.rect.height) * c.t.scale) * k };
  });
  await page.mouse.move(t.x - 1, t.y - 1);
  await page.mouse.down();
  await page.mouse.move(t.x - 60, t.y - 30, { steps: 5 });
  await page.mouse.up();
  const after = await page.evaluate(() => ({ ...window.__lic.cropper.rect }));
  assert.ok(after.width < before.width && after.height < before.height, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  assert.equal(after.x, before.x);
  // Shrink the crop to an empty corner: preprocessing must report it.
  await page.evaluate(() => window.__lic.cropper.setRect({ x: 0, y: 0, width: 10, height: 10 }));
  await page.click('#btn-recognize');
  await page.waitForFunction(() => /No writing found/.test(document.getElementById('message').textContent), null, { timeout: 30000 });
  await context.close();
});

test('direct LaTeX input renders, and invalid LaTeX shows one short message with details folded away', { timeout: 90000 }, async () => {
  const { page, context, errors } = await openApp(isolated);
  const state = () => Promise.race([new Promise((r) => setTimeout(() => r('(page not responding)'), 3000)), page.evaluate(() => ({
    latex: document.getElementById('latex').value,
    rendered: document.getElementById('rendered').innerHTML.slice(0, 200),
    result: document.getElementById('result').innerHTML.slice(0, 400),
    message: document.getElementById('message').textContent,
  }))]);
  const step = async (what, fn) => {
    try { return await fn(); } catch (e) { throw new Error(`${what}: ${e.message.split('\n')[0]} | page ${JSON.stringify(await state())} | errors ${errors.join('; ')}`); }
  };
  await page.fill('#latex', '\\int_0^1 x^2\\,dx=\\frac{1}{3}');
  await step('render a valid formula', () => page.waitForSelector('#rendered .katex', { timeout: 15000 }));
  await page.fill('#latex', '\\frac{1}{');
  await step('short error for invalid LaTeX', () => page.waitForSelector('#result .result-error', { timeout: 15000 }));
  assert.equal(await page.$('#rendered .katex'), null);
  // One short line in the display, the reasons inside a closed "Why".
  assert.ok((await page.textContent('#result .result-error')).length < 80);
  assert.equal(await page.$eval('#result .result-why', (d) => d.open), false);
  assert.equal(await page.$eval('#message', (m) => m.hidden), true);
  await page.fill('#latex', 'x+1');
  await step('render after the fix', () => page.waitForSelector('#rendered .katex', { timeout: 15000 }));
  await context.close();
});

test('copy puts the LaTeX on the clipboard', async () => {
  const { page, context } = await openApp(isolated, { permissions: ['clipboard-read', 'clipboard-write'] });
  await page.fill('#latex', 'e^{i\\pi}+1=0');
  await page.click('#btn-copy');
  await page.waitForFunction(() => /copied/.test(document.getElementById('message').textContent));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'e^{i\\pi}+1=0');
  await context.close();
});

test('clear resets the image, LaTeX, rendering and timing', async () => {
  const { page, context } = await openApp(isolated);
  await recognize(page, imgPath('p01'));
  await page.click('#btn-clear');
  assert.equal(await page.inputValue('#latex'), '');
  assert.equal(await page.textContent('#rendered'), '');
  assert.equal(await page.textContent('#timing'), '');
  assert.equal(await page.isHidden('#crop-panel'), true);
  await context.close();
});

test('a file that is not an image gives a meaningful error', async () => {
  const { page, context } = await openApp(isolated);
  const bad = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lic-')), 'notes.png');
  fs.writeFileSync(bad, 'this is not an image');
  await page.setInputFiles('#file-input', bad);
  await page.waitForFunction(() => document.getElementById('message').textContent.length > 0);
  assert.match(await page.textContent('#message'), /image/i);
  await context.close();
});

test('camera capture opens the crop step (Chromium fake camera)', async () => {
  const { page, context } = await openApp(isolated, { permissions: ['camera'] });
  await page.click('#btn-camera');
  await page.waitForSelector('#camera-panel:not([hidden])');
  await page.waitForFunction(() => document.getElementById('camera-video').videoWidth > 0, null, { timeout: 20000 });
  await page.click('#btn-capture');
  await page.waitForSelector('#crop-panel:not([hidden])');
  assert.equal(await page.isHidden('#camera-panel'), true);
  await context.close();
});
