// Copy the KaTeX distribution from node_modules into web/vendor/katex so the
// site has no CDN dependency (required for offline use and for the
// cross-origin isolation that the multithreaded engine needs).
import { cp, rm, mkdir, readFile } from 'node:fs/promises';

const src = 'node_modules/katex/dist';
const dst = 'web/vendor/katex';
await rm(dst, { recursive: true, force: true });
await mkdir(dst, { recursive: true });
for (const f of ['katex.mjs', 'katex.min.css', 'LICENSE']) {
  await cp(f === 'LICENSE' ? 'node_modules/katex/LICENSE' : `${src}/${f}`, `${dst}/${f}`);
}
await mkdir(`${dst}/fonts`);
await cp(`${src}/fonts`, `${dst}/fonts`, { recursive: true, filter: (p) => !/\.(ttf|woff)$/.test(p) });
const { version } = JSON.parse(await readFile('node_modules/katex/package.json', 'utf8'));
console.log(`vendored KaTeX ${version} into ${dst}`);
