/*
 * engine-core.js — thin, platform-neutral wrapper around the CrispEmbed OCR
 * WebAssembly module (pix2tex / pix2text-mfr backend).
 *
 * Classic script with a CommonJS export, so it loads both in a Web Worker
 * (importScripts) and in Node (require) for the automated tests.
 *
 *   const engine = LicEngineCore.create(Module, modelBytes, { threads: 4 });
 *   const { latex, ms } = engine.recognizeGray(uint8Pixels, width, height);
 *   engine.dispose();
 */
(function (root) {
  'use strict';

  const MODEL_PATH = '/model.gguf';

  // Engine environment defaults, applied in the module's preRun (before the
  // engine reads them). The upstream decoder blocks repeated trigrams, which
  // corrupts LaTeX such as a^{2}+b^{2}; 0 turns that off (engine/patches/).
  const ENV_DEFAULTS = Object.freeze({ MATH_OCR_NO_REPEAT_NGRAM: '0', MATH_OCR_MAX_STEPS: '512' });

  function create(Module, modelBytes, options) {
    const threads = Math.max(1, (options && options.threads) | 0 || 1);
    if (!modelBytes || modelBytes.byteLength < 1024) {
      throw new Error('Model file is empty or truncated.');
    }
    const head = new Uint8Array(modelBytes.buffer || modelBytes, modelBytes.byteOffset || 0, 4);
    if (String.fromCharCode(head[0], head[1], head[2], head[3]) !== 'GGUF') {
      throw new Error('Model file is not a GGUF file (bad header).');
    }

    const t0 = now();
    try { Module.FS.unlink(MODEL_PATH); } catch (_) { /* not present */ }
    Module.FS.writeFile(MODEL_PATH, modelBytes instanceof Uint8Array ? modelBytes : new Uint8Array(modelBytes));
    const ctx = Module.ccall('wasm_ocr_init', 'number', ['string', 'number'], [MODEL_PATH, threads]);
    // The engine keeps its own copy of the weights; free the file copy.
    try { Module.FS.unlink(MODEL_PATH); } catch (_) { /* ignore */ }
    if (!ctx) throw new Error('The recognition engine could not load the model.');
    const initMs = now() - t0;

    let disposed = false;

    function recognizeGray(pixels, width, height) {
      if (disposed) throw new Error('Engine was disposed.');
      if (!(width > 0 && height > 0) || pixels.length !== width * height) {
        throw new Error('Invalid image size ' + width + 'x' + height);
      }
      const ptr = Module._malloc(pixels.length);
      const lenPtr = Module._malloc(4);
      try {
        Module.HEAPU8.set(pixels, ptr);
        const t = now();
        const out = Module.ccall('wasm_ocr_recognize_copy', 'number',
          ['number', 'number', 'number', 'number', 'number', 'number'],
          [ctx, ptr, width, height, 1, lenPtr]);
        const ms = now() - t;
        if (!out) return { latex: '', ms };
        const latex = readCString(Module, out);
        Module._free(out);
        return { latex, ms };
      } finally {
        Module._free(ptr);
        Module._free(lenPtr);
      }
    }

    function heapBytes() {
      return Module.HEAPU8 ? Module.HEAPU8.length : 0;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      Module.ccall('wasm_ocr_free', null, ['number'], [ctx]);
    }

    return { recognizeGray, dispose, heapBytes, initMs, threads };
  }

  // Copy a NUL-terminated UTF-8 string out of WASM memory. Not using
  // Module.UTF8ToString: Chrome rejects TextDecoder.decode() on views of a
  // resizable (growable) WebAssembly memory buffer.
  function readCString(Module, ptr) {
    const heap = Module.HEAPU8;
    let end = ptr;
    while (heap[end] !== 0) end++;
    return new TextDecoder('utf-8').decode(heap.slice(ptr, end));
  }

  function now() {
    return (typeof performance !== 'undefined' ? performance : Date).now();
  }

  const api = { create, ENV_DEFAULTS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LicEngineCore = api;
})(typeof self !== 'undefined' ? self : this);
