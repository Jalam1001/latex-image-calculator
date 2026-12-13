// Root indices, on formulas typeset by KaTeX in Chromium at three text sizes
// and read by the real model in Node. The model alone often reads a cube or
// fourth root as a square root; the app finds the root sign and its small
// index in the picture and reads the index alone. A square root must never
// gain an index, an index that is read must be the right one, and the hit
// rate at each size is printed in the log.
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
  '\\sqrt[4]{625}+\\frac{3^{5}-2^{6}}{7}+\\log_{3}(81)',
  '\\sqrt[3]{x+1}-\\sqrt[n]{a}',
  '\\sqrt[4]{16}\\cdot\\sqrt[3]{27}',
  '\\sqrt[6]{64}+\\sqrt[7]{128}',
];
// Formulas the reported phone tests failed on: these must be read right at the usual size.
const MUST = [
  '\\frac{\\ln(25)}{\\ln(5)}+\\sqrt[3]{125}+\\frac{7!}{5!\\,2!}',
  '\\sqrt[4]{625}+\\frac{3^{5}-2^{6}}{7}+\\log_{3}(81)',
];
const SIZES = [20, 30, 44];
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

async function picture(latex, size = 30) {
  await page.evaluate(async ([src, px]) => {
    const el = document.getElementById('f');
    el.style.fontSize = `${px}px`;
    window.katexLib.render(src, el, { displayMode: false, throwOnError: true });
    await document.fonts.ready;
  }, [latex, size]);
  const png = PNG.sync.read(await page.locator('#f').screenshot());
  return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
}

async function readBoth(latex, size) {
  const pre = preprocess(await picture(latex, size));
  const recognize = async (img) => ctx.engine.recognizeGray(img.data, img.width, img.height);
  const once = cleanRecognized((await recognize(pre.image)).latex).latex;
  const r = await readFormula(pre.image, recognize);
  return { once, final: r.latex, looks: r.looks, roots: r.roots, size: `${pre.image.width}x${pre.image.height}` };
}

test('a square root never gains an index', async () => {
  for (const size of SIZES) {
    for (const latex of SQUARE) {
      const r = await readBoth(latex, size);
      console.log(`# square ${size}px ${r.size} looks ${r.looks}: ${r.final}`);
      assert.ok(rootIndices(r.final).every((i) => i === null || i === '2'), `${latex} at ${size}px -> ${r.final}`);
    }
  }
});

test('cube, fourth and other roots: indices the model misses are read from the picture', async () => {
  const lines = [];
  for (const size of SIZES) {
    let once = 0, final = 0, total = 0;
    for (const latex of WITH_INDEX) {
      const want = rootIndices(latex).filter(Boolean);
      const r = await readBoth(latex, size);
      const onceIdx = rootIndices(r.once).filter(Boolean), finalIdx = rootIndices(r.final).filter(Boolean);
      total += want.length; once += onceIdx.length; final += finalIdx.length;
      console.log(`# indexed ${size}px ${r.size} looks ${r.looks} roots ${JSON.stringify(r.roots)}: once ${r.once} | final ${r.final}`);
      // An index that is read must be the right one, in the right place.
      const got = rootIndices(r.final), all = rootIndices(latex);
      const right = got.length === all.length
        ? got.every((i, k) => i === null || i === all[k])
        : got.every((i) => i === null || want.includes(i));
      assert.ok(right, `${latex} at ${size}px -> ${r.final}`);
      assert.ok(finalIdx.length >= onceIdx.length, `an index was lost: ${latex} at ${size}px -> ${r.final}`);
      if (size === 30 && MUST.includes(latex)) assert.deepEqual(rootIndices(r.final), rootIndices(latex), `${latex} -> ${r.final}`);
    }
    lines.push(`# ${size}px: ${total} indices, ${once} read by the model alone, ${final} after reading them from the picture`);
  }
  for (const l of lines) console.log(l);
});
