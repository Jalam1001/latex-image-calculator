// End-to-end tests of the version 0.2 calculator in headless Chromium:
// LaTeX, plain English, the math keys, degrees and digits settings, history,
// and recognition feeding the calculator.
import { settle } from '../helpers/live.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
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
  await page.goto(process.env.BASE_URL || `http://127.0.0.1:${srv.address().port}/`);
  await settle(page);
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

test('plain English typed in the LaTeX box calculates and shows its LaTeX', async () => {
  const { page, context } = await openApp();
  // 0.5.1: one box for LaTeX, plain text and English; there is no Words tab.
  assert.equal(await page.$('#btn-words'), null);
  // While typing, the formula line draws what the words were read as.
  await page.fill('#latex', 'Find the root of x^3 - 3x - 7 near 3');
  await page.waitForFunction(() => /newton/.test(document.querySelector('#rendered annotation')?.textContent || ''), null, { timeout: 30000 });
  assert.equal(await page.inputValue('#latex'), 'Find the root of x^3 - 3x - 7 near 3', 'the box keeps the words until = is pressed');
  await page.fill('#latex', 'square root of 2 plus 3');
  await page.click('#btn-calc');
  assert.equal(await resultText(page), '4.4142135623731');
  await page.waitForFunction(() => document.getElementById('latex').value.replace(/\s/g, '') === '\\sqrt{2}+3', null, { timeout: 10000 });
  assert.match(await page.textContent('#timing'), /Read “square root of 2 plus 3”/);
  await page.fill('#latex', 'blorp of 7');
  await page.click('#btn-calc');
  await page.waitForSelector('#result.is-error', { timeout: 30000 });
  assert.match(await page.textContent('#result'), /words, not math/);
  await context.close();
});

test('a word example is typed into the LaTeX box, and only the Examples tab is lit', async () => {
  const { page, context, errors } = await openApp();
  await page.click('#btn-examples');
  // With Examples open, Keys is no longer shown as the chosen tab (0.5.0 lit both).
  const lit = await page.evaluate(() => [...document.querySelectorAll('.modes .mode')]
    .filter((b) => getComputedStyle(b).backgroundColor === getComputedStyle(document.getElementById('btn-examples')).backgroundColor).map((b) => b.id));
  assert.deepEqual(lit, ['btn-examples']);
  await page.click('.ex-area[data-area="Words"]');
  const chip = page.locator('#word-examples .chip').first();
  const sentence = await chip.textContent();
  await chip.click();
  await page.waitForFunction(() => document.querySelector('#result .result-value, #result .result-sym'), null, { timeout: 30000 });
  assert.match(await page.textContent('#timing'), new RegExp(`Read “${sentence.slice(0, 10).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.equal(await page.isHidden('#examples-panel'), true);
  assert.deepEqual(errors, []);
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
  // Since 0.5.1 letters with nothing to calculate are refused, not shown as a result.
  await page.fill('#latex', 'a^2+1');
  await page.waitForFunction(() => /nothing to calculate/.test(document.querySelector('#result').textContent));
  // Algebra that does something is still exact.
  await page.fill('#latex', '(a+1)^2-a^2');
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

test('one version only: the page shows its version and replaces a stored older copy', async () => {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const page = await context.newPage();
  const url = `http://127.0.0.1:${pages.address().port}/`;
  await page.goto(url);
  await page.waitForFunction(() => self.crossOriginIsolated && navigator.serviceWorker.controller, null, { timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.dataset.versionCheck === 'current', null, { timeout: 30000 });
  const served = JSON.parse(fs.readFileSync(path.join(WEB, 'version.json'), 'utf8'));
  const shown = await page.evaluate(() => document.getElementById('app-version').textContent);
  assert.equal(shown, `v${served.version}`);
  const worker = await page.evaluate(() => window.__lic.versionCheck);
  assert.equal(worker.worker, served.build, 'the service worker runs the same build as the page');

  // The server now has a newer version than the code running here: the page
  // clears its stored copies and reloads once, and does not loop.
  await context.route('**/version.json', (route) => route.fulfill({ contentType: 'application/json', body: '{"version":"99.0.0","build":"99.0.0-test"}' }));
  let loads = 0;
  page.on('load', () => loads++);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.versionCheck === 'stale', null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  assert.equal(loads, 2, 'one reload by the app, then it stops');
  assert.match(await page.evaluate(() => document.getElementById('app-version').textContent), /v99\.0\.0 is out/);
  await context.close();
});

test('the recognizer shows its progress, becomes ready, and falls back to one thread if the threaded engine stalls', async () => {
  const { page, context, errors } = await openApp();
  await page.waitForFunction(() => window.__lic && self.crossOriginIsolated, null, { timeout: 30000 });
  // Normal start: the engine download is reported, then Ready.
  const seen = await page.evaluate(async () => {
    const status = document.getElementById('engine-status');
    const texts = [];
    new MutationObserver(() => texts.push(status.textContent)).observe(status, { childList: true, characterData: true, subtree: true });
    await window.__lic.ensureRecognizer();
    return texts;
  });
  assert.ok(seen.some((t) => /Loading recognition engine/.test(t)), seen.join(' | '));
  assert.match(seen.at(-1), /^Ready \(/);

  // The threaded engine never arrives: after the stall time the recognizer
  // starts single-threaded instead of waiting forever. On a deployed copy the
  // service worker serves the engine from its own copy, which a test route
  // cannot hold back, so this half runs on the local server only.
  if (process.env.BASE_URL) { assert.deepEqual(errors, []); await context.close(); return; }
  await context.route('**/engine/threads/crispembed_ocr.wasm', () => { /* never answer */ });
  const info = await page.evaluate(async () => {
    const { Recognizer } = await import('./js/recognition/recognizer.js');
    const rec = new Recognizer({ baseUrl: new URL('./', location.href).href, model: 'q4_k', threads: 4 });
    const i = await rec.load({ stallMs: 5000 });
    rec.dispose();
    return { variant: i.variant, threads: i.threads };
  });
  assert.deepEqual(info, { variant: 'single', threads: 1 });
  assert.deepEqual(errors, []);
  await context.close();
});
