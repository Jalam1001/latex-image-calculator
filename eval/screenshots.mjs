// Phone-width screenshots of the web app (412 x 915 CSS pixels, the size of
// a common Android phone) in headless Chromium. Used by CI to show each
// stage; these are not screenshots from a physical phone.
//   node eval/screenshots.mjs <output-dir> [--log]
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from '../scripts/serve.mjs';
import { launchBrowser } from './browser.mjs';

const WEB = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../web');
const out = path.resolve(process.argv[2] || 'screenshots');
fs.mkdirSync(out, { recursive: true });

const srv = await startServer({ port: 0, root: WEB, coi: true });
const browser = await launchBrowser();
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${srv.address().port}/`);

const shot = async (name, selector) => {
  if (selector) await page.locator(selector).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(`${name}.png`);
  if (process.argv.includes('--log')) {
    // A small JPEG copy in the log, for reviewers who cannot download artifacts.
    const jpg = await page.screenshot({ type: 'jpeg', quality: 70 });
    console.log(`SHOT ${name} ${jpg.toString('base64')}`);
  }
};
const waitResult = () => page.waitForSelector('#result .result-value, #result .result-error', { timeout: 30000 });

await shot('01-start');

await page.click('#btn-words');
await page.fill('#words', 'square root of 2 plus 3');
await page.click('#btn-words-go');
await waitResult();
await shot('02-words');
await shot('03-words-result', '#result-card');

await page.fill('#latex', '\\int_0^1 x^2\\,dx+\\frac{2}{3}');
await waitResult();
await page.click('#keys-details summary');
await shot('04-math-keys', '#keys-details');

await page.fill('#latex', '\\sqrt{8}+\\frac{1}{2}');
await page.waitForSelector('#result .result-exact');
await shot('05-exact-and-decimal', '#result-card');

await page.fill('#latex', 'e^{i\\pi/3}\\cdot(2+i)');
await waitResult();
await shot('06-complex', '#result-card');

await page.click('#angle-deg');
await page.fill('#latex', '\\sin(30)+\\cos(60)');
await page.click('#btn-calc');
await waitResult();
await shot('07-degrees', '#result-card');

await page.setInputFiles('#file-input', path.join(WEB, 'bench/data/printed/p08.png'));
await page.waitForSelector('#crop-panel:not([hidden])');
await page.waitForFunction(() => /ready/i.test(document.getElementById('engine-status').textContent), null, { timeout: 180000 });
await shot('08-image-crop', '#crop-panel');
await page.click('#btn-recognize');
await page.waitForFunction(() => document.getElementById('btn-recognize').textContent === 'Recognize' && document.getElementById('latex').value.includes('frac'), null, { timeout: 180000 });
await waitResult();
await shot('09-image-result', '#latex-card');
await shot('10-image-result-2', '#result-card');

await page.click('#history-details summary');
await shot('11-history', '#history-card');

await browser.close();
srv.close();
if (errors.length) { console.error('page errors:', errors); process.exit(1); }
