/*
 * worker.js — runs the WebAssembly recognizer off the main thread.
 *
 * Loaded as a classic worker: worker.js?variant=threads|single[&env=K=V,...]
 *
 * Protocol
 *   -> { cmd: 'load', modelUrl, threads }
 *   <- { cmd: 'progress', loaded, total }
 *   <- { cmd: 'ready', variant, threads, initMs, modelBytes, heapBytes }
 *   -> { cmd: 'recognize', id, width, height, data }   data: ArrayBuffer (gray)
 *   <- { cmd: 'result', id, latex, ms, heapBytes }
 *   <- { cmd: 'error', id, message }
 */
'use strict';

const params = new URLSearchParams(self.location.search);
const VARIANT = params.get('variant') === 'threads' ? 'threads' : 'single';
const BASE = new URL('../../engine/' + VARIANT + '/', self.location.href).href;
const LOADER = BASE + 'crispembed_ocr.js';

if (self.name === 'em-pthread') {
  // Emscripten spawns its pthread workers from this script's URL. Hand them
  // straight to the Emscripten loader, which runs its own pthread bootstrap.
  importScripts(LOADER);
} else {
  main();
}

function main() {
  const post = (msg) => self.postMessage(msg);
  const logTail = [];
  const keepLog = (line) => { logTail.push(String(line)); if (logTail.length > 20) logTail.shift(); };
  // Engine environment variables (e.g. MATH_OCR_PAD=1) must be set before
  // the module starts, so they come in the worker URL: ?env=K=V,K2=V2
  const pendingEnv = {};
  for (const kv of (params.get('env') || '').split(',')) {
    const i = kv.indexOf('=');
    if (i > 0) pendingEnv[kv.slice(0, i)] = kv.slice(i + 1);
  }

  // Report the engine download (about 3 MB of WebAssembly) as progress. On
  // a first visit, or after an update, nothing else is shown while it loads.
  const realFetch = self.fetch.bind(self);
  self.fetch = async (input, init) => {
    const resp = await realFetch(input, init);
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!/\.wasm(\?|$)/.test(url) || !resp.ok || !resp.body || typeof TransformStream === 'undefined') return resp;
    const total = Number(resp.headers.get('Content-Length')) || 0;
    let loaded = 0;
    let last = 0;
    post({ cmd: 'progress', phase: 'engine', loaded, total });
    const counted = resp.body.pipeThrough(new TransformStream({
      transform(chunk, ctl) {
        loaded += chunk.length;
        if (loaded - last > 128 * 1024) { post({ cmd: 'progress', phase: 'engine', loaded, total }); last = loaded; }
        ctl.enqueue(chunk);
      },
      flush() { post({ cmd: 'progress', phase: 'engine', loaded, total: loaded }); },
    }));
    return new Response(counted, { status: resp.status, statusText: resp.statusText, headers: resp.headers });
  };

  importScripts(LOADER, 'engine-core.js');
  // Instantiate at top level, not inside onmessage: the Emscripten pthread
  // bootstrap can deadlock when first started from a message handler.
  const modulePromise = CrispEmbedOCR({
    print: keepLog,
    printErr: keepLog,
    locateFile: (f) => BASE + f,
    preRun: [(mod) => { Object.assign(mod.ENV, LicEngineCore.ENV_DEFAULTS, pendingEnv); }],
  });

  let engine = null;
  let modelBytes = 0;

  // The model is saved in its own cache after the first download so the
  // installed web app can recognize offline. Not in the Android app, where
  // the model is already a local file.
  const MODEL_CACHE = 'lic-models-v1';
  const canCache = typeof caches !== 'undefined' && self.location.hostname !== 'appassets.androidplatform.net';

  async function fetchModel(url) {
    if (canCache) {
      try {
        const cache = await caches.open(MODEL_CACHE);
        const hit = await cache.match(url);
        if (hit) {
          const buf = new Uint8Array(await hit.arrayBuffer());
          post({ cmd: 'progress', loaded: buf.length, total: buf.length, cached: true });
          return buf;
        }
      } catch (_) { /* no cache: download */ }
    }
    const bytes = await downloadModel(url);
    if (canCache) {
      try {
        const cache = await caches.open(MODEL_CACHE);
        // Keep only the model in use: each one is 18-32 MB.
        for (const key of await cache.keys()) if (key.url !== url) await cache.delete(key);
        await cache.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length) } }));
      } catch (_) { /* storage full: it still works online */ }
    }
    return bytes;
  }

  async function downloadModel(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Could not download the model (' + resp.status + ' ' + resp.statusText + ').');
    const total = Number(resp.headers.get('Content-Length')) || 0;
    if (!resp.body || !resp.body.getReader) {
      const buf = new Uint8Array(await resp.arrayBuffer());
      post({ cmd: 'progress', loaded: buf.length, total: buf.length });
      return buf;
    }
    const reader = resp.body.getReader();
    const chunks = [];
    let loaded = 0;
    let lastPost = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      if (loaded - lastPost > 256 * 1024) { post({ cmd: 'progress', loaded, total }); lastPost = loaded; }
    }
    post({ cmd: 'progress', loaded, total: total || loaded });
    const out = new Uint8Array(loaded);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return out;
  }

  self.onmessage = async (ev) => {
    const msg = ev.data;
    try {
      if (msg.cmd === 'load') {
        const Module = await modulePromise;
        const bytes = await fetchModel(msg.modelUrl);
        modelBytes = bytes.length;
        if (engine) { engine.dispose(); engine = null; }
        engine = LicEngineCore.create(Module, bytes, { threads: msg.threads });
        post({
          cmd: 'ready', variant: VARIANT, threads: engine.threads, initMs: engine.initMs,
          modelBytes, heapBytes: engine.heapBytes(),
        });
      } else if (msg.cmd === 'recognize') {
        if (!engine) throw new Error('The recognizer is not loaded yet.');
        const px = new Uint8Array(msg.data);
        const { latex, ms } = engine.recognizeGray(px, msg.width, msg.height);
        post({ cmd: 'result', id: msg.id, latex, ms, heapBytes: engine.heapBytes() });
      }
    } catch (e) {
      const message = (e && e.message) || String(e);
      post({ cmd: 'error', id: msg && msg.id, message, log: logTail.slice(-5) });
    }
  };
  modulePromise.catch((e) => post({ cmd: 'error', message: 'Engine failed to start: ' + e, log: logTail.slice(-5) }));
}
