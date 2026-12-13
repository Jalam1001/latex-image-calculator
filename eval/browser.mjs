// Shared Chromium launcher for the evaluation and browser tests.
//
// Uses Playwright's own Chromium when installed (CI: `npx playwright install
// chromium`). Set CHROMIUM_PATH to use another binary. Sandbox-free
// environments can set CHROMIUM_NO_SANDBOX=1.
import { chromium } from 'playwright';

export async function launchBrowser({ args = [] } = {}) {
  const opts = { headless: true, args: [...args] };
  if (process.env.CHROMIUM_PATH) opts.executablePath = process.env.CHROMIUM_PATH;
  if (process.env.CHROMIUM_NO_SANDBOX) opts.args.push('--no-sandbox', '--no-zygote');
  return chromium.launch(opts);
}
