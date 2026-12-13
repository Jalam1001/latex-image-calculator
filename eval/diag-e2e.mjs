// Temporary diagnostic: replays the invalid-LaTeX check step by step with
// timestamps and free memory, and stops the browser before memory runs out.
import os from 'node:os';
import { startServer } from '../scripts/serve.mjs';
import { launchBrowser } from './browser.mjs';
import { WEB } from '../tests/helpers/load.mjs';

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s free ${Math.round(os.freemem() / 1e6)}MB]`, ...a);
const srv = await startServer({ port: 0, root: WEB, coi: true });
const browser = await launchBrowser({});
const guard = setInterval(async () => {
  log('tick');
  if (os.freemem() < 1.2e9) { log('LOW MEMORY: closing browser'); await browser.close().catch(() => {}); process.exit(3); }
}, 1000);
const context = await browser.newContext();
const page = await context.newPage();
page.on('console', (m) => log('console', m.type(), m.text().slice(0, 300)));
page.on('pageerror', (e) => log('pageerror', e.message));
page.on('crash', () => log('CRASH'));
await page.goto(`http://127.0.0.1:${srv.address().port}/`);
log('loaded');
const state = () => page.evaluate(() => ({
  rendered: document.getElementById('rendered').innerHTML.slice(0, 120),
  result: document.getElementById('result').innerHTML.slice(0, 300),
})).catch((e) => e.message);
for (const latex of ['\\int_0^1 x^2\\,dx=\\frac{1}{3}', '\\frac{1}{', 'x+1']) {
  log('fill', latex);
  await page.fill('#latex', latex);
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 500));
    log('state', JSON.stringify(await Promise.race([state(), new Promise((r) => setTimeout(() => r('(no answer)'), 2000))])));
  }
}
log('done');
clearInterval(guard);
await browser.close();
srv.close();
process.exit(0);
