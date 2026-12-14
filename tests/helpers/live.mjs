// When the browser tests run against a deployed copy (BASE_URL), a fresh
// browser installs the service worker and the page reloads once to become
// cross-origin isolated, exactly as it does for a first-time visitor. Wait
// for that reload to finish so the test works on the final page.
export async function settle(page) {
  if (!process.env.BASE_URL) return;
  const wantIsolated = !new URL(page.url()).searchParams.has('nocoi');
  for (let i = 0; i < 8; i++) {
    try {
      await page.waitForFunction((iso) => window.__lic && document.readyState === 'complete'
        && (!iso || self.crossOriginIsolated), wantIsolated, { timeout: 30000 });
      let navigated = false;
      const onNav = (f) => { if (f === page.mainFrame()) navigated = true; };
      page.on('framenavigated', onNav);
      await page.waitForTimeout(2000);
      page.off('framenavigated', onNav);
      if (!navigated) return;
    } catch (_) {
      await page.waitForTimeout(500);
    }
  }
  throw new Error(`the deployed page at ${page.url()} did not finish loading`);
}
