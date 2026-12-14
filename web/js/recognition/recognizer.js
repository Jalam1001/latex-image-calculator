// Main-thread client for the recognition worker. This is the only module
// the UI talks to for inference; it hides which backend variant runs.

export const MODELS = Object.freeze({
  q4_k: { file: 'models/pix2tex-mfr-q4_k.gguf', label: 'Q4_K (17.6 MB, smaller download, slightly less accurate)' },
  q8_0: { file: 'models/pix2tex-mfr-q8_0.gguf', label: 'Q8_0 (31.7 MB, most accurate, default)' },
});

/** Can this page run the multithreaded build? */
export function threadsSupported() {
  return typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated === true;
}

/** Default thread count: leave a core for the UI, cap at 4 (measured sweet spot). */
export function defaultThreads() {
  const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
  return Math.max(1, Math.min(4, hc - 1));
}

export class Recognizer {
  /**
   * @param {object} o
   * @param {string} o.baseUrl   app root URL (resolves worker and model paths)
   * @param {string} [o.model]   key of MODELS
   * @param {number} [o.threads] 0 or undefined = automatic
   * @param {object} [o.env]     engine environment variables
   */
  constructor({ baseUrl, model = 'q8_0', threads = 0, env = null } = {}) {
    this.baseUrl = baseUrl;
    this.modelKey = MODELS[model] ? model : 'q8_0';
    this.wantThreads = threads;
    this.env = env;
    this.worker = null;
    this.info = null;
    this.nextId = 1;
    this.pending = new Map();
    this.onProgress = null;
  }

  /**
   * Starts the worker and loads the model. If the worker goes silent (no
   * progress and no answer) for stallMs, it is stopped; the multithreaded
   * build is then retried once single-threaded, and otherwise load() fails
   * with a message, so the app never waits forever.
   */
  async load({ stallMs = 60000 } = {}) {
    try {
      return await this.#load(false, stallMs);
    } catch (err) {
      if (!err.stalled || !this.triedThreads) throw err;
      return this.#load(true, stallMs);
    }
  }

  async #load(forceSingle, stallMs) {
    const useThreads = !forceSingle && threadsSupported() && (this.wantThreads === 0 || this.wantThreads > 1);
    this.triedThreads = useThreads;
    const threads = useThreads ? (this.wantThreads || defaultThreads()) : 1;
    const variant = useThreads ? 'threads' : 'single';
    const url = new URL('js/recognition/worker.js', this.baseUrl);
    url.searchParams.set('variant', variant);
    if (this.env) url.searchParams.set('env', Object.entries(this.env).map(([k, v]) => `${k}=${v}`).join(','));
    const modelUrl = new URL(MODELS[this.modelKey].file, this.baseUrl).href;

    this.dispose();
    const worker = new Worker(url.href);
    this.worker = worker;
    const t0 = performance.now();
    let timer = null;
    try {
      this.info = await new Promise((resolve, reject) => {
        const arm = () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            const err = new Error('The recognizer did not start. Tap Recognize to try again.');
            err.stalled = true;
            reject(err);
          }, stallMs);
        };
        arm();
        worker.onmessage = (ev) => {
          const m = ev.data;
          if (m.cmd === 'progress') { arm(); this.onProgress?.(m.loaded, m.total, m.phase || 'model'); }
          else if (m.cmd === 'ready') resolve(m);
          else if (m.cmd === 'error') reject(friendlyError(m.message));
        };
        worker.onerror = (e) => reject(friendlyError(e.message || 'worker failed to start'));
        worker.postMessage({ cmd: 'load', modelUrl, threads });
      });
    } catch (err) {
      this.dispose();
      throw err;
    } finally {
      clearTimeout(timer);
    }
    this.info.loadMs = performance.now() - t0;
    this.info.model = this.modelKey;
    worker.onmessage = (ev) => this.#onMessage(ev.data);
    worker.onerror = (e) => this.#failAll(friendlyError(e.message || 'worker crashed'));
    return this.info;
  }

  #onMessage(m) {
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    if (m.cmd === 'result') {
      this.info.heapBytes = m.heapBytes;
      p.resolve({ latex: m.latex, ms: m.ms, roundTripMs: performance.now() - p.t0, heapBytes: m.heapBytes });
    } else {
      p.reject(friendlyError(m.message));
    }
  }

  #failAll(err) {
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
  }

  /** Recognize a preprocessed grayscale image { width, height, data: Uint8Array }. */
  recognize(gray) {
    if (!this.worker || !this.info) return Promise.reject(new Error('The recognizer is not loaded yet.'));
    const id = this.nextId++;
    const copy = new Uint8Array(gray.data); // transfer a copy, keep the caller's buffer
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, t0: performance.now() });
      this.worker.postMessage({ cmd: 'recognize', id, width: gray.width, height: gray.height, data: copy.buffer }, [copy.buffer]);
    });
  }

  dispose() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.info = null;
    this.#failAll(new Error('Recognizer was reset.'));
  }
}

function friendlyError(message) {
  const m = String(message || '');
  if (/memory|OOM|Aborted\(OOM\)|allocation/i.test(m)) {
    return new Error('The device ran out of memory while loading the recognizer. Close other tabs and try again, or choose the Q4_K model.');
  }
  if (/WebAssembly|wasm/i.test(m) && /compile|instantiate|SIMD/i.test(m)) {
    return new Error('This browser cannot run the recognizer (WebAssembly SIMD is required). Use a current Chrome, Edge, Firefox or Safari.');
  }
  return new Error(m || 'Unknown recognizer error.');
}
