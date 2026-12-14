// End-to-end tests of the real app in headless Chromium: real WebAssembly
// engine, real model, real KaTeX. The camera test uses Chromium's built-in
// fake camera, so it checks the capture flow, not a physical camera.
import { settle } from '../helpers/live.mjs';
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

// BASE_URL runs these against a deployed copy (the live site) instead.
const urlOf = (srv) => process.env.BASE_URL || `http://127.0.0.1:${srv.address().port}/`;

async function openApp(srv, { permissions = [] } = {}) {
  const context = await browser.newContext({ permissions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('crash', () => errors.push('the page crashed'));
  await page.goto(urlOf(srv));
  await settle(page);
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

test('on a touch screen, the frame margins and the space beside the picture are left to page scrolling; the picture takes the touch', async () => {
  // Headless Chromium does not turn synthetic touch into scrolling, so this
  // checks the app's side of it: where a touch lands, and whether the app
  // stops the browser from scrolling there.
  const context = await browser.newContext({ viewport: { width: 412, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(urlOf(isolated));
  await settle(page);
  await page.click('#btn-image');
  await page.setInputFiles('#file-input', imgPath('p09'));
  await page.waitForSelector('#crop-panel:not([hidden])');
  const r = await page.evaluate(() => {
    const c = window.__lic.cropper; const cv = c.canvas;
    const b = cv.getBoundingClientRect(); const f = cv.parentElement.getBoundingClientRect();
    const k = b.width / cv.width;
    const img = { left: b.left + c.t.offsetX * k, top: b.top + c.t.offsetY * k, w: c.width * c.t.scale * k, h: c.height * c.t.scale * k };
    const touch = (x, y) => {
      const t = new Touch({ identifier: 1, target: cv, clientX: x, clientY: y });
      const e = new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true, cancelable: true });
      cv.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const down = (x, y) => {
      cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true }));
      const started = !!c.drag;
      cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      return started;
    };
    const midY = b.top + b.height / 2;
    const marginX = (f.left + b.left) / 2;
    const out = {
      margin: b.left - f.left,
      marginHit: document.elementFromPoint(marginX, midY) === cv,
      touchAction: getComputedStyle(cv).touchAction,
      picture: touch(img.left + img.w / 2, img.top + img.h / 2),
      pictureDrag: down(img.left + img.w / 2, img.top + img.h / 2),
    };
    // The dark space beside the picture, where the picture does not fill the frame.
    if (img.top - b.top > 40) {
      out.beside = touch(b.left + b.width / 2, b.top + 4);
      out.besideDrag = down(b.left + b.width / 2, b.top + 4);
    } else if (img.left - b.left > 40) {
      out.beside = touch(b.left + 4, midY);
      out.besideDrag = down(b.left + 4, midY);
    }
    return out;
  });
  assert.ok(r.margin >= 12, `the frame has side margins on a touch screen: ${JSON.stringify(r)}`);
  assert.equal(r.marginHit, false, 'a touch on the margin does not reach the crop area');
  assert.match(r.touchAction, /pan-y/, 'vertical swipes may scroll unless the app stops them');
  assert.equal(r.picture, true, 'a touch on the picture is kept for the crop');
  assert.equal(r.pictureDrag, true, 'a touch on the picture moves the crop');
  if ('beside' in r) {
    assert.equal(r.beside, false, 'a touch beside the picture is left to scrolling');
    assert.equal(r.besideDrag, false, 'a touch beside the picture does not move the crop');
  }
  await context.close();
});

test('direct LaTeX input renders, and invalid LaTeX shows one short message with details folded away', async () => {
  const { page, context } = await openApp(isolated);
  await page.fill('#latex', '\\int_0^1 x^2\\,dx');
  await page.waitForSelector('#rendered .katex');
  await page.waitForSelector('#result .result-value');
  await page.fill('#latex', '\\frac{1}{');
  // Wait for this edit's own result (edits are applied after a short pause).
  await page.waitForFunction(() => !document.querySelector('#rendered .katex')
    && /Check the LaTeX/.test(document.querySelector('#result .result-error')?.textContent || ''));
  // One short line in the display, the reasons inside a closed "Why".
  assert.ok((await page.textContent('#result .result-error')).length < 80);
  assert.equal(await page.$eval('#result .result-why', (d) => d.open), false);
  assert.equal(await page.$eval('#message', (m) => m.hidden), true);
  await page.fill('#latex', '1+1');
  await page.waitForSelector('#rendered .katex');
  await page.waitForSelector('#result .result-value');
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
