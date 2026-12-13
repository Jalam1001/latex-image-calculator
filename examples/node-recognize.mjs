// Recognize one image file with the image-to-LaTeX engine in Node.
//
//   node examples/node-recognize.mjs path/to/formula.png [q8_0|q4_k]
//
// Uses only files from web/: the single-threaded WebAssembly engine,
// engine-core.js, the preprocessing module, the output tidy-up and a model.
// PNG and JPEG decoding uses the pngjs and jpeg-js dev dependencies.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { preprocess } from '../web/js/preprocess/image-ops.js';
import { toEditable } from '../web/js/latex/normalize.js';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web');
const [file, modelKey = 'q8_0'] = process.argv.slice(2);
if (!file) { console.error('usage: node examples/node-recognize.mjs <image.png|jpg> [q8_0|q4_k]'); process.exit(2); }

// engine-core.js and the Emscripten loader are classic scripts with a
// CommonJS export; load them without the package's ESM setting getting in the way.
function loadClassic(f) {
  const module = { exports: {} };
  const wrapped = `(function (module, exports, require, __filename, __dirname) {${fs.readFileSync(f, 'utf8')}\n})`;
  vm.runInThisContext(wrapped, { filename: f })(module, module.exports, createRequire(f), f, path.dirname(f));
  return module.exports;
}

function decode(f) {
  const buf = fs.readFileSync(f);
  if (/\.png$/i.test(f)) { const p = PNG.sync.read(buf); return { width: p.width, height: p.height, data: new Uint8ClampedArray(p.data) }; }
  const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  return { width: j.width, height: j.height, data: new Uint8ClampedArray(j.data) };
}

const dir = path.join(WEB, 'engine', 'single');
const factory = loadClassic(path.join(dir, 'crispembed_ocr.js'));
const core = loadClassic(path.join(WEB, 'js', 'recognition', 'engine-core.js'));
const Module = await factory({
  wasmBinary: fs.readFileSync(path.join(dir, 'crispembed_ocr.wasm')),
  preRun: [(m) => { Object.assign(m.ENV, core.ENV_DEFAULTS); }],
  print: () => {}, printErr: () => {},
});
const model = new Uint8Array(fs.readFileSync(path.join(WEB, 'models', `pix2tex-mfr-${modelKey}.gguf`)));
const engine = core.create(Module, model, { threads: 1 });

const { image } = preprocess(decode(file));            // RGBA -> clean grayscale
const { latex, ms } = engine.recognizeGray(image.data, image.width, image.height);
engine.dispose();
console.log(toEditable(latex));
console.error(`(${Math.round(ms)} ms, model ${modelKey})`);
