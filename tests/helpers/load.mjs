// Helpers for tests that run the real WebAssembly engine in Node.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const WEB = path.join(ROOT, 'web');

// The browser files are classic scripts with a CommonJS export. The package
// is "type": "module", so load them through vm instead of require().
export function loadClassicScript(file) {
  const src = fs.readFileSync(file, 'utf8');
  const module = { exports: {} };
  const fn = vm.runInThisContext(`(function (module, exports, require, __filename, __dirname) {${src}\n})`, { filename: file });
  fn(module, module.exports, createRequire(file), file, path.dirname(file));
  return module.exports;
}

export async function loadEngine({ model = 'pix2tex-mfr-q8_0.gguf', threads = 1, env = {} } = {}) {
  const dir = path.join(WEB, 'engine', 'single');
  const factory = loadClassicScript(path.join(dir, 'crispembed_ocr.js'));
  const core = loadClassicScript(path.join(WEB, 'js', 'recognition', 'engine-core.js'));
  const Module = await factory({
    preRun: [(mod) => { Object.assign(mod.ENV, core.ENV_DEFAULTS, env); }],
    wasmBinary: fs.readFileSync(path.join(dir, 'crispembed_ocr.wasm')),
    print: () => {},
    printErr: () => {},
  });
  const modelBytes = new Uint8Array(fs.readFileSync(path.join(WEB, 'models', model)));
  return { Module, core, engine: core.create(Module, modelBytes, { threads }) };
}

/** Decode a PNG or JPEG file into { width, height, data: RGBA }. */
export function decodeImageFile(file) {
  const buf = fs.readFileSync(file);
  if (file.endsWith('.png')) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
  }
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
}

export function readManifest(set) {
  return JSON.parse(fs.readFileSync(path.join(WEB, 'bench', 'data', set, 'manifest.json'), 'utf8'));
}
