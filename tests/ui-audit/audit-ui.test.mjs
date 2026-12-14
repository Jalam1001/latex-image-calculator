// The 0.5.1 audit through the real app screen, in headless Chromium.
//
// Every case in tests/audit/cases.json (problems generated apart from the
// built-in examples, with values from SciPy, NumPy, SymPy and mpmath) is typed
// into the app as a person would: LaTeX or plain text in the LaTeX box and =,
// or a sentence in the Words tab and Go. The answer is read back from the
// screen and judged by tests/audit/screen.mjs.
//
// BASE_URL=https://jalam1001.github.io/latex-image-calculator/ audits the
// deployed site instead of a local server. AUDIT_PER_AREA=n audits n cases
// per area. AUDIT_OUT=file writes every case with what the screen showed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { startServer } from '../../scripts/serve.mjs';
import { launchBrowser } from '../../eval/browser.mjs';
import { WEB } from '../helpers/load.mjs';
import { judgeScreen } from '../audit/screen.mjs';
import { runCaseInPage, sample, summarize } from '../audit/ui-driver.mjs';

const { cases: all } = JSON.parse(readFileSync(new URL('../audit/cases.json', import.meta.url), 'utf8'));
const cases = sample(all, Number(process.env.AUDIT_PER_AREA || 0));
const label = process.env.BASE_URL ? 'live-web' : 'web';

let browser, srv, base;
test.before(async () => {
  if (process.env.BASE_URL) base = process.env.BASE_URL;
  else {
    srv = await startServer({ port: 0, root: WEB, coi: true });
    base = `http://127.0.0.1:${srv.address().port}/`;
  }
  browser = await launchBrowser();
});
test.after(async () => { await browser?.close(); srv?.close(); });

async function openApp() {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  // The page may reload once to become cross-origin isolated.
  await page.waitForFunction(() => self.crossOriginIsolated && window.__lic && document.readyState === 'complete', null, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => window.__lic && document.readyState === 'complete', null, { timeout: 60000 });
  const version = await page.evaluate(() => document.querySelector('#version, .version')?.textContent ?? null).catch(() => null);
  return { page, context, errors, version };
}

test(`audit cases through the app screen (${cases.length} cases, ${label})`, { timeout: 60 * 60 * 1000 }, async () => {
  let app = await openApp();
  console.log(`AUDIT ${label} app at ${base} ${app.version ?? ''}`);
  const rows = [];
  for (const c of cases) {
    let screen;
    try {
      screen = await app.page.evaluate(runCaseInPage, c);
    } catch (e) {
      screen = { timeout: true, crash: String(e.message || e) };
    }
    if (screen.timeout) {
      // Start a fresh page so one stuck case does not sink the rest.
      await app.context.close();
      app = await openApp();
    }
    const j = screen.timeout ? { pass: false, detail: `no result on the screen${screen.crash ? `: ${screen.crash}` : ''}` } : judgeScreen(screen, c);
    rows.push({ id: c.id, area: c.area, how: c.how, input: c.input, expect: c.expect, pass: j.pass, detail: j.detail, screen });
  }
  const errors = app.errors;
  await app.context.close();
  for (const line of summarize(rows, label)) console.log(line);
  if (process.env.AUDIT_OUT) writeFileSync(process.env.AUDIT_OUT, JSON.stringify({ base, date: new Date().toISOString(), rows }, null, 1));
  // A control: the screen check must catch wrong answers. Move every expected
  // number by 1 part in 100,000 and judge the same screens again; nearly all
  // cases with a tight tolerance must then fail.
  let tight = 0, caught = 0;
  for (const r of rows) {
    const c = cases.find((x) => x.id === r.id);
    if (!r.pass || c.expect !== 'ok' || !(c.tol < 1e-6)) continue;
    const bump = (v) => (typeof v === 'number' ? v + 1e-5 * Math.max(1, Math.abs(v)) : v);
    const check = Object.fromEntries(Object.entries(c.check ?? {}).map(([k, v]) => [k,
      k === 'kind' || k === 'latexHas' ? v : Array.isArray(v) ? v.map(bump) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, bump(x)])) : bump(v)]));
    if (Object.keys(check).every((k) => k === 'kind' || k === 'latexHas')) continue;
    tight++;
    if (!judgeScreen(r.screen, { ...c, check }).pass) caught++;
  }
  console.log(`AUDIT ${label} control: wrong answers caught on ${caught} of ${tight} screens`);
  for (const id of ['worded-001', 'optimization-001', 'roots-001']) {
    const r = rows.find((x) => x.id === id);
    if (r) console.log(`AUDIT ${label} sample ${id} ${r.input} => ${JSON.stringify({ tex: r.screen.tex, value: r.screen.dataText, badge: r.screen.badge, box: r.screen.latexBox })}`.slice(0, 700));
  }
  const failed = rows.filter((r) => !r.pass);
  assert.ok(caught >= 0.95 * tight, `the screen check caught only ${caught} of ${tight} wrong answers`);
  assert.deepEqual(errors, [], 'page errors');
  assert.equal(failed.length, 0, `${failed.length} of ${rows.length} cases failed on the screen: ${failed.slice(0, 10).map((r) => `${r.id} ${r.input}`).join('; ')}`);
});
