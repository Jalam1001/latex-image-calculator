// Main-thread client for the compute worker. The UI calls evaluate(); the
// worker loads the Compute Engine once and keeps it. A calculation that
// runs longer than the time limit is stopped by restarting the worker.

export const TIME_LIMIT_MS = 10000;

export class ComputeClient {
  constructor(baseUrl) {
    this.url = new URL('js/compute/worker.js', baseUrl).href;
    this.worker = null;
    this.ready = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  /** Start the worker (and load the engine) ahead of the first calculation. */
  start() {
    if (this.ready) return this.ready;
    const w = new Worker(this.url, { type: 'module' });
    this.worker = w;
    this.ready = new Promise((resolve, reject) => {
      const fail = (e) => { reject(new Error(`The calculator could not start: ${e?.message || 'worker error'}`)); this.#reset(); };
      w.onerror = fail;
      w.onmessage = (ev) => {
        if (ev.data?.cmd === 'ready') {
          w.onmessage = (e2) => this.#onMessage(e2.data);
          w.onerror = (e) => this.#failAll(new Error(`The calculator stopped: ${e?.message || 'worker error'}`));
          resolve();
        }
      };
    });
    return this.ready;
  }

  #onMessage(m) {
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    clearTimeout(p.timer);
    p.resolve(m.result);
  }

  #failAll(err) {
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); }
    this.pending.clear();
    this.#reset();
  }

  #reset() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }

  /** Evaluate LaTeX with { angle, digits }. Resolves with the calculator's result object. */
  evaluate(latex, options) {
    return this.#send({ cmd: 'eval', latex, options });
  }

  /** Read a function of x for the graph. Resolves with { ok, json, latex } or { ok: false, message }. */
  functionOf(latex) {
    return this.#send({ cmd: 'function', latex });
  }

  async #send(msg) {
    await this.start();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.#failAll(new Error('The calculator was restarted after a calculation took too long.'));
        reject(new Error(`The calculation took longer than ${TIME_LIMIT_MS / 1000} seconds and was stopped. Try smaller numbers.`));
      }, TIME_LIMIT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ ...msg, id });
    });
  }
}
