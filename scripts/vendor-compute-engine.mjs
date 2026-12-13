// Copy the Cortex Compute Engine browser build (ES modules) from
// node_modules into web/vendor/compute-engine, so the calculator works
// offline with no CDN. Only the core entry point and its chunks are copied:
// the optional rule packs (symbolic integration, identities) and the CLI are
// not used in 0.2.
import { cp, rm, mkdir, readFile, readdir } from 'node:fs/promises';

const pkg = 'node_modules/@cortex-js/compute-engine';
const src = `${pkg}/dist/esm-min`;
const dst = 'web/vendor/compute-engine';
await rm(dst, { recursive: true, force: true });
await mkdir(`${dst}/chunks`, { recursive: true });
await cp(`${src}/compute-engine.js`, `${dst}/compute-engine.js`);
for (const f of await readdir(`${src}/chunks`)) await cp(`${src}/chunks/${f}`, `${dst}/chunks/${f}`);
await cp(`${pkg}/LICENSE`, `${dst}/LICENSE`);
const { version } = JSON.parse(await readFile(`${pkg}/package.json`, 'utf8'));
console.log(`vendored Compute Engine ${version} into ${dst}`);
