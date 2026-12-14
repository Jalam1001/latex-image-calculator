// End-to-end tests of the version 0.2 calculator in headless Chromium:
// LaTeX, plain English, the math keys, degrees and digits settings, history,
// and recognition feeding the calculator.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { startServer } from '../../scripts/serve.mjs';
import { launchBrowser } from '../../eval/browser.mjs';
import { WEB } from '../helpers/load.mjs';

let browser, srv, pages;
test.before(async () => {
  srv = await startServer({ port: 0, root: WEB, coi: true });
  // Like GitHub Pages: no isolation headers, so the service worker is used.
  pages = await startServer({ port: 0, root: WEB, coi: false });
  browser = await launchBrowser();
});
test.after(async () => { await browser?.close(); srv?.close(); pages?.close(); });

async function openApp() {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  return { page, context, errors };
}
const resultText = (page) => page.waitForFunction(() => {
  const v = document.querySelector('#result .result-value');
  return v ? v.dataset.text : null;
}, null, { timeout: 30000 }).then((h) => h.jsonValue());

// Fill the LaTeX box and wait for the result to show `want` (an earlier,
// slower calculation may still be painting). Returns what is shown.
async function resultFor(page, latex, want) {
  await page.fill('#latex', latex);
  if (want === undefined) return resultText(page);
  try {
    await page.waitForFunction((w) => document.querySelector('#result .result-value')?.dataset.text === w, want, { timeout: 30000 });
  } catch (_) { /* report what is shown instead */ }
  return page.evaluate(() => document.querySelector('#result .result-value')?.dataset.text ?? document.querySelector('#result')?.textContent);
}

test('typed LaTeX is calculated as you type, with exact and decimal forms', async () => {
  const { page, context, errors } = await openApp();
  assert.equal(await resultFor(page, '\\frac{1}{3}+\\frac{1}{6}', '0.5'), '0.5');
  assert.equal(await resultFor(page, '\\sqrt{8}', '2.82842712474619'), '2.82842712474619');
  await page.waitForSelector('#result .result-exact .katex');
  assert.equal(await resultFor(page, '(1+2i)(3-i)', '5 + 5i'), '5 + 5i');
  assert.deepEqual(errors, []);
  await context.close();
});

test('degrees and more digits', async () => {
  const { page, context } = await openApp();
  await page.click('#angle-deg');
  assert.equal(await resultFor(page, '\\sin(30)', '0.5'), '0.5');
  await page.selectOption('#sel-digits', '30');
  assert.equal(await resultFor(page, '\\sqrt{2}', '1.41421356237309504880168872421'), '1.41421356237309504880168872421');
  // Settings are kept on the device.
  await page.reload();
  assert.equal(await page.getAttribute('#angle-deg', 'aria-checked'), 'true');
  assert.equal(await page.inputValue('#sel-digits'), '30');
  await context.close();
});

test('plain English input fills the LaTeX box and calculates', async () => {
  const { page, context } = await openApp();
  await page.click('#btn-words');
  await page.fill('#words', 'square root of 2 plus 3');
  await page.click('#btn-words-go');
  assert.equal(await resultText(page), '4.41421356237310'.replace(/0$/, ''));
  assert.equal((await page.inputValue('#latex')).replace(/\s/g, ''), '\\sqrt{2}+3');
  await page.fill('#words', 'blorp of 7');
  await page.click('#btn-words-go');
  await page.waitForFunction(() => /not understood/.test(document.getElementById('message').textContent));
  await context.close();
});

test('math keys insert LaTeX at the cursor', async () => {
  const { page, context } = await openApp();
  await page.click('#btn-keys');
  await page.click('#keypad button[aria-label="square root"]');
  await page.locator('#keypad button', { hasText: /^9$/ }).click();
  assert.equal(await page.inputValue('#latex'), '\\sqrt{9}');
  assert.equal(await resultText(page), '3');
  await context.close();
});

test('errors are explained, and history keeps finished calculations', async () => {
  const { page, context } = await openApp();
  // Since 0.4 letters are algebra: a^2+1 is kept as an exact expression.
  await page.fill('#latex', 'a^2+1');
  await page.waitForFunction(() => document.querySelector('#result .badge')?.textContent === 'Exact');
  await page.fill('#latex', '\\sin');
  await page.waitForFunction(() => /missing its argument/.test(document.querySelector('#result').textContent));
  await page.fill('#latex', '2^{10}');
  await page.click('#btn-calc');
  assert.equal(await resultText(page), '1024');
  await page.click('#history-details summary');
  await page.waitForSelector('#history .history-item');
  assert.match(await page.textContent('#history'), /1024/);
  await context.close();
});

test('a recognized image is calculated straight away', async () => {
  const { page, context } = await openApp();
  await page.setInputFiles('#file-input', path.join(WEB, 'bench/data/printed/p01.png'));
  await page.waitForSelector('#crop-panel:not([hidden])');
  await page.waitForFunction(() => /ready/i.test(document.getElementById('engine-status').textContent), null, { timeout: 120000 });
  await page.click('#btn-recognize');
  await page.waitForFunction(() => document.getElementById('latex').value.length > 0, null, { timeout: 120000 });
  // The printed image says 3 + 4 × 5 = 23, which is a true statement.
  assert.equal(await resultText(page), 'True');
  await context.close();
});

test('installable and offline: the service worker saves the app, which then calculates without a connection', async () => {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const page = await context.newPage();
  const url = `http://127.0.0.1:${pages.address().port}/`;
  await page.goto(url);
  // First visit: the service worker installs and the page reloads once, isolated.
  await page.waitForFunction(() => self.crossOriginIsolated && navigator.serviceWorker.controller, null, { timeout: 30000 });
  await page.waitForFunction(() => /Saved on this device/.test(document.getElementById('offline-status').textContent), null, { timeout: 120000 });
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  assert.equal(manifest.display, 'standalone');
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#latex');
  assert.equal(await resultFor(page, '\\sqrt{2}\\times\\sqrt{8}', '4'), '4');
  await context.close();
});
