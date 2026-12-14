// Compute worker: runs the calculator off the main thread, so a very long
// calculation (a huge factorial, say) never freezes the page. The client
// stops and restarts this worker if a calculation takes too long.
import { Calculator } from './calculator.js';

const calc = new Calculator();

self.onmessage = (ev) => {
  const m = ev.data;
  if (m.cmd === 'eval') {
    calc.setOptions(m.options || {});
    const result = calc.evaluate(m.latex, m.options?.env);
    self.postMessage({ cmd: 'result', id: m.id, result });
  } else if (m.cmd === 'function') {
    let result;
    try { result = calc.functionOf(m.latex); } catch (e) { result = { ok: false, message: String(e?.message || e) }; }
    self.postMessage({ cmd: 'result', id: m.id, result });
  }
};

self.postMessage({ cmd: 'ready' });
