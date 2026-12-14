/**
 * coi-sw.js — the web app's service worker.
 *
 * 1. Cross-origin isolation: adds COOP/COEP headers to same-origin pages,
 *    scripts and WebAssembly so the multithreaded recognizer can use
 *    SharedArrayBuffer on static hosts that cannot set headers (GitHub
 *    Pages). The page registers this and reloads once after first install.
 * 2. Offline use: keeps a copy of the app files (the list below) so the
 *    installed app opens and calculates without a connection. Code and pages
 *    are fetched from the network first so updates arrive at once; larger
 *    fixed files (WebAssembly, fonts, the math engine) come from the copy.
 *    The page asks for the full copy with a 'precache' message after it has
 *    loaded, so the first visit is not slowed down. Network-first requests
 *    always revalidate with the server, so the browser's HTTP cache cannot
 *    serve a file from an older version. version.json is never touched here:
 *    the page reads it from the network to find out whether its stored copy
 *    is out of date.
 *
 * Recognition models (.gguf) are never proxied here: WebKit terminates
 * service workers mid-stream ("Service Worker context closed"), killing the
 * download. The recognizer saves the model in its own cache instead.
 *
 * The block between the GENERATED markers is written by
 * scripts/build-precache.mjs; a unit test fails when it is out of date.
 */
'use strict';

// GENERATED-PRECACHE-START
const VERSION = '0.5.1-7569006c42';
const PRECACHE = [
  './',
  'css/app.css',
  'engine/single/crispembed_ocr.js',
  'engine/single/crispembed_ocr.wasm',
  'engine/threads/crispembed_ocr.js',
  'engine/threads/crispembed_ocr.wasm',
  'icon.svg',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'index.html',
  'js/app.js',
  'js/cas/cas.js',
  'js/cas/examples.js',
  'js/cas/linalg.js',
  'js/cas/rational.js',
  'js/compute/calculator.js',
  'js/compute/ce-util.js',
  'js/compute/client.js',
  'js/compute/format.js',
  'js/compute/plain.js',
  'js/compute/worker.js',
  'js/crop/crop-math.js',
  'js/crop/cropper.js',
  'js/english/english.js',
  'js/graph/analyze.js',
  'js/graph/compile.js',
  'js/graph/examples.js',
  'js/graph/graph-ui.js',
  'js/graph/plotter.js',
  'js/graph/sampler.js',
  'js/graph/view.js',
  'js/input/sources.js',
  'js/latex/normalize.js',
  'js/latex/render.js',
  'js/latex/root-index.js',
  'js/numeric/args.js',
  'js/numeric/commands.js',
  'js/numeric/contour.js',
  'js/numeric/examples.js',
  'js/numeric/interp.js',
  'js/numeric/la.js',
  'js/numeric/lp.js',
  'js/numeric/ode.js',
  'js/numeric/optimize.js',
  'js/numeric/quad.js',
  'js/numeric/roots.js',
  'js/numeric/special.js',
  'js/numeric/stats.js',
  'js/platform/isolation.js',
  'js/platform/version-check.js',
  'js/preprocess/image-ops.js',
  'js/preprocess/radicals.js',
  'js/recognition/engine-core.js',
  'js/recognition/read.js',
  'js/recognition/recognizer.js',
  'js/recognition/worker.js',
  'js/ui/chart.js',
  'js/ui/history.js',
  'js/ui/keypad.js',
  'js/ui/memory.js',
  'js/ui/plot3d.js',
  'manifest.webmanifest',
  'vendor/compute-engine/chunks/chunk-2MRNAVLY.js',
  'vendor/compute-engine/chunks/chunk-3JGZX6MW.js',
  'vendor/compute-engine/chunks/chunk-3ML7YZCG.js',
  'vendor/compute-engine/chunks/chunk-7RXELTTJ.js',
  'vendor/compute-engine/chunks/chunk-7SGWDGIK.js',
  'vendor/compute-engine/chunks/chunk-AGSIJVQK.js',
  'vendor/compute-engine/chunks/chunk-BCGEJGKH.js',
  'vendor/compute-engine/chunks/chunk-CGXGRCJ3.js',
  'vendor/compute-engine/chunks/chunk-EPQBOIX4.js',
  'vendor/compute-engine/chunks/chunk-GRCAVB6X.js',
  'vendor/compute-engine/chunks/chunk-GWH7EXMQ.js',
  'vendor/compute-engine/chunks/chunk-I76A53ED.js',
  'vendor/compute-engine/chunks/chunk-JG47AS37.js',
  'vendor/compute-engine/chunks/chunk-LKYVSFSX.js',
  'vendor/compute-engine/chunks/chunk-MZ7EMIZ4.js',
  'vendor/compute-engine/chunks/chunk-PPOL2WZK.js',
  'vendor/compute-engine/chunks/chunk-PSQZ3JCG.js',
  'vendor/compute-engine/chunks/chunk-PYWK5YJO.js',
  'vendor/compute-engine/chunks/chunk-SIXUCDAL.js',
  'vendor/compute-engine/chunks/chunk-TGOAI6Z6.js',
  'vendor/compute-engine/chunks/chunk-UMF7DJYD.js',
  'vendor/compute-engine/chunks/chunk-XTSBQGVZ.js',
  'vendor/compute-engine/compute-engine.js',
  'vendor/katex/fonts/KaTeX_AMS-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Main-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2',
  'vendor/katex/fonts/KaTeX_Main-Italic.woff2',
  'vendor/katex/fonts/KaTeX_Main-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2',
  'vendor/katex/fonts/KaTeX_Math-Italic.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Script-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size1-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size2-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size4-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2',
  'vendor/katex/katex.min.css',
  'vendor/katex/katex.mjs',
];
// GENERATED-PRECACHE-END

const APP_CACHE = `lic-app-${VERSION}`;
const NETWORK_FIRST = /\.(html|js|mjs|css|json|webmanifest)$/;
const NEVER = /\.(gguf|apk|sha256)$|\/bench(\/|\.html)|SHA256SUMS$|\/version\.json$/;
const scope = () => self.registration.scope;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  let replaced = false;
  for (const name of await caches.keys()) {
    if (name.startsWith('lic-app-') && name !== APP_CACHE) {
      await caches.delete(name);
      // Another version number, not just another build of this one.
      if (!name.startsWith(`lic-app-${VERSION.split('-')[0]}-`)) replaced = true;
    }
  }
  await self.clients.claim();
  // This worker replaced an older version: pages that are open still run the
  // older version's files, so load them again now rather than on the next
  // visit. A new build of the same version takes effect on the next visit,
  // so a page in use is not reloaded under the user.
  if (replaced) {
    for (const client of await self.clients.matchAll({ type: 'window' })) {
      try { await client.navigate(client.url); } catch (_) { /* the page reloads on its next visit */ }
    }
  }
})()));

async function precache(port) {
  const cache = await caches.open(APP_CACHE);
  let done = 0;
  let failed = 0;
  const queue = PRECACHE.slice();
  const worker = async () => {
    while (queue.length) {
      const path = queue.shift();
      const url = new URL(path, scope()).href;
      try {
        if (!(await cache.match(url))) {
          const resp = await fetch(url, { cache: 'no-cache' });
          if (!resp.ok) throw new Error(String(resp.status));
          await cache.put(url, resp);
        }
      } catch (_) { failed++; }
      done++;
      if (port && (done % 10 === 0 || done === PRECACHE.length)) port.postMessage({ cmd: 'precache-progress', done, total: PRECACHE.length });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (port) port.postMessage({ cmd: 'precache-done', ok: failed === 0, failed, total: PRECACHE.length, version: VERSION });
}

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  const port = event.ports && event.ports[0];
  if (msg.cmd === 'precache') event.waitUntil(precache(port));
  else if (msg.cmd === 'version' && port) port.postMessage({ cmd: 'version', version: VERSION });
});

function isolate(resp, url) {
  if (resp.status === 0 || resp.type === 'opaque') return resp;
  if (!/\.(html|js|mjs|wasm)$/.test(url.pathname) && !url.pathname.endsWith('/')) return resp;
  const headers = new Headers(resp.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers });
}

async function fromCache(req, url) {
  const cache = await caches.open(APP_CACHE);
  let hit = await cache.match(req, { ignoreSearch: true });
  if (!hit && (req.mode === 'navigate' || url.pathname.endsWith('/'))) hit = await cache.match(new URL('index.html', scope()).href);
  return hit;
}

async function store(req, resp) {
  if (!resp.ok || resp.type !== 'basic' || req.method !== 'GET') return;
  try {
    const cache = await caches.open(APP_CACHE);
    await cache.put(req.mode === 'navigate' ? new URL('index.html', scope()).href : req, resp);
  } catch (_) { /* storage full: the app still works online */ }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || NEVER.test(url.pathname)) return;
  const networkFirst = req.mode === 'navigate' || url.pathname.endsWith('/') || NETWORK_FIRST.test(url.pathname);

  event.respondWith((async () => {
    if (!networkFirst) {
      const hit = await fromCache(req, url);
      if (hit) return isolate(hit, url);
    }
    try {
      // Always ask the server whether the file changed ('no-cache'), so a
      // copy in the browser's own cache can never mix an older version in.
      const resp = req.mode === 'navigate'
        ? await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        : await fetch(networkFirst ? new Request(req, { cache: 'no-cache' }) : req);
      event.waitUntil(store(req, resp.clone()));
      return isolate(resp, url);
    } catch (err) {
      const hit = await fromCache(req, url);
      if (hit) return isolate(hit, url);
      throw err;
    }
  })());
});
