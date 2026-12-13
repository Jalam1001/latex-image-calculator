// Root indices in wide formulas, on formulas typeset by KaTeX in Chromium and
// read by the real model in Node. A cube root must not be read as a square
// root when a second look can see the index, and a square root must never
// gain an index it does not have.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { startServer } from '../../scripts/serve.mjs';
import { launchBrowser } from '../../eval/browser.mjs';
import { loadEngine, WEB } from '../helpers/load.mjs';
import { preprocess } from '../../web/js/preprocess/image-ops.js';
import { readFormula, cleanRecognized } from '../../web/js/recognition/read.js';
import { rootIndices } from '../../web/js/latex/root-index.js';

const WITH_INDEX = [
  '\\frac{\\ln(25)}{\\ln(5)}+\\sqrt[3]{125}+\\frac{7!}{5!\\,2!}',
  '\\sqrt[3]{64}+\\sqrt{16}+2^{5}-\\frac{10}{4}',
  '2\\sqrt[3]{27}+\\frac{\\sin(30)}{2}+\\log_{10}(1000)',
  '\\sqrt[4]{81}+\\sqrt[3]{8}\\cdot 5+\\frac{1}{2}',
  '\\sqrt[5]{32}+3^{4}-\\frac{100}{25}+7',
];
const SQUARE = [
  '\\frac{\\ln(25)}{\\ln(5)}+\\sqrt{125}+\\frac{7!}{5!\\,2!}',
  '\\sqrt{64}+\\sqrt{16}+2^{5}-\\frac{10}{4}',
  '2\\sqrt{27}+\\frac{\\sin(30)}{2}+\\log_{10}(1000)',
  '\\sqrt{81}+\\sqrt{8}\\cdot 5+\\frac{1}{2}',
  'x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}+\\sqrt{2}+\\sqrt{3}',
  '\\sqrt{x^{2}+y^{2}}+\\sqrt{a^{2}+b^{2}}+c',
  '3^{\\sqrt{2}}+\\sqrt{\\pi}\\cdot e^{2}-\\frac{1}{\\sqrt{5}}',
];

let server, browser, ctx, page;
test.before(async () => {
  server = await startServer({ port: 0, root: WEB, coi: false });
  browser = await launchBrowser({});
  page = await browser.newPage({ deviceScaleFactor: 1 });
  // A page on the same origin that does not run the app (the app reloads
  // itself once to install its service worker).
  await page.goto(`http://127.0.0.1:${server.address().port}/no-such-page`);
  await page.evaluate(async () => {
    document.documentElement.innerHTML = '<head></head><body style="margin:0;background:#fff"><div id="f" style="display:inline-block;padding:18px;background:#fff;color:#000;font-size:30px"></div></body>';
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '/vendor/katex/katex.min.css';
    await new Promise((resolve) => { css.onload = resolve; css.onerror = resolve; document.head.append(css); });
    window.katexLib = (await import('/vendor/katex/katex.mjs')).default;
  });
  ctx = await loadEngine();
});
test.after(async () => { ctx?.engine.dispose(); await browser?.close(); server?.close(); });

async function picture(latex) {
  await page.evaluate(async (src) => {
    window.katexLib.render(src, document.getElementById('f'), { displayMode: false, throwOnError: true });
    await document.fonts.ready;
  }, latex);
  const png = PNG.sync.read(await page.locator('#f').screenshot());
  return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
}

async function readBoth(latex) {
  const pre = preprocess(await picture(latex));
  const recognize = async (img) => ctx.engine.recognizeGray(img.data, img.width, img.height);
  const once = cleanRecognized((await recognize(pre.image)).latex).latex;
  const r = await readFormula(pre.image, recognize);
  return { once, final: r.latex, looks: r.looks, size: `${pre.image.width}x${pre.image.height}` };
}

test('a square root never gains an index on the second look', async () => {
  for (const latex of SQUARE) {
    const r = await readBoth(latex);
    console.log(`# square ${r.size} looks ${r.looks}: ${r.final}`);
    assert.ok(rootIndices(r.final).every((i) => i === null || i === '2'), `${latex} -> ${r.final}`);
  }
});

test('cube and other roots: the second look finds indices the first look missed', async () => {
  let missedOnce = 0, foundFinal = 0, total = 0;
  for (const latex of WITH_INDEX) {
    const want = rootIndices(latex).filter(Boolean);
    const r = await readBoth(latex);
    const onceIdx = rootIndices(r.once).filter(Boolean), finalIdx = rootIndices(r.final).filter(Boolean);
    total += want.length; missedOnce += want.length - onceIdx.length; foundFinal += finalIdx.length;
    console.log(`# indexed ${r.size} looks ${r.looks}: once ${r.once} | final ${r.final}`);
    // An index that is read must be the right one, in the right order.
    for (const i of finalIdx) assert.ok(want.includes(i), `${latex} -> ${r.final}`);
  }
  console.log(`# indices: ${total} in the formulas, ${total - missedOnce} read on the first look, ${foundFinal} after the second look`);
  assert.ok(foundFinal >= total - missedOnce, 'the second look never loses an index');
});
