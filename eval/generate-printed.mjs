// Generate the printed evaluation images from eval/expressions.json.
//
//   node eval/generate-printed.mjs
//
// Writes two sets into web/bench/data/:
//   printed/        clean renders, like a screenshot of a document (PNG)
//   printed-photo/  the same renders degraded like a phone photo: paper
//                   tint, uneven lighting, small rotation, blur, sensor noise
//                   and JPEG compression (deterministic, seeded per id)
// Rendering uses the KaTeX build vendored in web/vendor/katex in headless
// Chromium, so ground truth and image come from the same LaTeX source.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from '../scripts/serve.mjs';
import { launchBrowser } from './browser.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'web/bench/data');
const exprs = JSON.parse(await readFile(join(ROOT, 'eval/expressions.json'), 'utf8'));
const SIZES = [30, 38, 46]; // CSS px font sizes, cycled for scale variety

const port = 8093;
const server = await startServer({ port, root: join(ROOT, 'web'), coi: false });
const browser = await launchBrowser();
const page = await browser.newPage({ deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${port}/bench/blank.html`);
await page.addStyleTag({ url: '/vendor/katex/katex.min.css' });
await page.addScriptTag({ type: 'module', content: "import katex from '/vendor/katex/katex.mjs'; window.katex = katex;" });
await page.waitForFunction(() => window.katex);

await mkdir(join(OUT, 'printed'), { recursive: true });
await mkdir(join(OUT, 'printed-photo'), { recursive: true });
const clean = [];
const photo = [];

for (const [i, e] of exprs.entries()) {
  const size = SIZES[i % SIZES.length];
  await page.evaluate(({ latex, size }) => {
    document.body.innerHTML = '';
    const d = document.createElement('div');
    d.id = 'eq';
    d.style.cssText = `display:inline-block;padding:16px 22px;background:#fff;color:#000;font-size:${size}px`;
    window.katex.render(latex, d, { displayMode: false, throwOnError: true });
    document.body.appendChild(d);
  }, { latex: e.latex, size });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.locator('#eq').screenshot({ type: 'png' });
  const file = `${e.id}.png`;
  await writeFile(join(OUT, 'printed', file), png);
  clean.push({ id: e.id, file, latex: e.latex, category: e.category, fontPx: size });

  // Phone-photo simulation, done with canvas in the page.
  const jpegB64 = await page.evaluate(async ({ b64, seed }) => {
    let s = seed >>> 0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const scale = 1.4 + rnd() * 0.8;       // photo resolution relative to render
    const W = Math.round(img.width * scale * 1.5);
    const H = Math.round(img.height * scale * 2.2);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    // Paper with a warm tint and a lighting gradient (shadow from one side).
    const tint = 225 + Math.round(rnd() * 20);
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, `rgb(${tint},${tint - 4},${tint - 14})`);
    grad.addColorStop(1, `rgb(${tint - 70},${tint - 72},${tint - 80})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, H / 2);
    g.rotate(((rnd() - 0.5) * 5 * Math.PI) / 180); // up to +-2.5 degrees
    g.filter = `blur(${(0.4 + rnd() * 0.6).toFixed(2)}px)`;
    g.globalCompositeOperation = 'multiply';
    g.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
    g.restore();
    // Sensor noise.
    const id = g.getImageData(0, 0, W, H);
    for (let p = 0; p < id.data.length; p += 4) {
      const n = (rnd() + rnd() + rnd() - 1.5) * 18;
      id.data[p] += n; id.data[p + 1] += n; id.data[p + 2] += n;
    }
    g.putImageData(id, 0, 0);
    const url = c.toDataURL('image/jpeg', 0.7);
    return url.slice(url.indexOf(',') + 1);
  }, { b64: png.toString('base64'), seed: 1000 + i * 7919 });
  const pfile = `${e.id}.jpg`;
  await writeFile(join(OUT, 'printed-photo', pfile), Buffer.from(jpegB64, 'base64'));
  photo.push({ id: e.id + 'p', file: pfile, latex: e.latex, category: e.category, note: 'simulated phone photo' });
}

await writeFile(join(OUT, 'printed', 'manifest.json'), JSON.stringify(clean, null, 2) + '\n');
await writeFile(join(OUT, 'printed-photo', 'manifest.json'), JSON.stringify(photo, null, 2) + '\n');
await browser.close();
server.close();
console.log(`wrote ${clean.length} clean and ${photo.length} photo-style printed samples`);
