// Drives the real app screen for one audit case and returns what the screen
// shows. The same function runs inside headless Chromium (Playwright's
// page.evaluate) and inside the Android APK's WebView (DevTools protocol), so
// the web app and the APK are audited the same way: through the LaTeX box and
// the = key, exactly as a person would, and the answer is read back from the result area on the screen.
// Since 0.5.1 there is one box: LaTeX, plain text and English sentences are
// all typed in the LaTeX box and calculated with =. (Cases marked "words"
// are sentences, "box" plain text, "latex" LaTeX.)

/* eslint-disable no-undef */
export async function runCaseInPage(c) {
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const count = (node) => Number(node.dataset.shown || 0);
  const result = $('result');
  const message = $('message');
  const res0 = count(result);
  const msg0 = count(message);
  const t0 = performance.now();
  // Keys mode: in Graph mode the = key draws a graph instead.
  if ($('keys-panel').hidden) $('btn-keys').click();
  $('latex').value = c.input; // as if typed; = then calculates it
  $('btn-calc').click();
  const end = Date.now() + (c.timeoutMs || 60000);
  let gotMessage = false;
  for (;;) {
    gotMessage = count(message) > msg0 && !message.hidden && !!message.textContent;
    if (gotMessage) break;
    if (count(result) > res0 && !$('btn-calc').classList.contains('busy')) break;
    if (Date.now() > end) return { timeout: true, latexBox: $('latex').value };
    await sleep(40);
  }
  return {
    ms: Math.round(performance.now() - t0),
    tex: [...result.querySelectorAll('annotation')].map((a) => a.textContent),
    dataText: result.querySelector('.result-value')?.dataset.text ?? null,
    error: result.classList.contains('is-error') || result.classList.contains('is-function'),
    errorText: result.querySelector('.result-error, .result-fn')?.textContent ?? null,
    badge: result.querySelector('.badge')?.textContent ?? null,
    message: gotMessage ? message.textContent : null,
    latexBox: $('latex').value,
  };
}

// Picks a spread of cases: every area, `perArea` cases each (all when 0).
export function sample(cases, perArea = 0) {
  if (!perArea) return cases;
  const by = new Map();
  for (const c of cases) { if (!by.has(c.area)) by.set(c.area, []); by.get(c.area).push(c); }
  const out = [];
  for (const list of by.values()) {
    const step = Math.max(1, list.length / perArea);
    for (let i = 0; i < list.length && out.filter((x) => x.area === list[0].area).length < perArea; i += step) out.push(list[Math.floor(i)]);
  }
  return out;
}

// Per-area counts and failures, printed as AUDIT lines in the job log.
export function summarize(rows, label) {
  const areas = new Map();
  for (const r of rows) {
    const a = areas.get(r.area) ?? { pass: 0, total: 0 };
    a.total++; if (r.pass) a.pass++;
    areas.set(r.area, a);
  }
  const lines = [];
  for (const [area, a] of areas) lines.push(`AUDIT ${label} ${area}: ${a.pass}/${a.total}`);
  const pass = rows.filter((r) => r.pass).length;
  lines.push(`AUDIT ${label} total: ${pass}/${rows.length}`);
  for (const r of rows.filter((x) => !x.pass)) lines.push(`AUDIT ${label} FAIL ${r.id} [${r.how}] ${r.input} :: ${r.detail}`.slice(0, 600));
  return lines;
}
