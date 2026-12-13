// Minimal static file server for local development and the browser tests.
//
//   node scripts/serve.mjs [--port 8080] [--root web] [--no-coi]
//
// By default it sends COOP/COEP headers, so the page is crossOriginIsolated
// without the service worker (GitHub Pages relies on web/coi-sw.js instead).
// --no-coi serves plain files, like GitHub Pages before the service worker
// takes over, which exercises the single-threaded fallback.

import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.gguf': 'application/octet-stream', '.txt': 'text/plain', '.md': 'text/plain',
  '.webmanifest': 'application/manifest+json',
};

export function startServer({ port = 8080, root = 'web', coi = true, prefix = '/' } = {}) {
  const base = resolve(root);
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (!path.startsWith(prefix)) { res.writeHead(404).end(); return; }
      path = path.slice(prefix.length - 1);
      let file = normalize(join(base, path));
      if (!file.startsWith(base)) { res.writeHead(403).end(); return; }
      let st = await stat(file).catch(() => null);
      if (st?.isDirectory()) { file = join(file, 'index.html'); st = await stat(file).catch(() => null); }
      if (!st) { res.writeHead(404).end('not found'); return; }
      const headers = {
        'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
      };
      if (coi) {
        headers['Cross-Origin-Opener-Policy'] = 'same-origin';
        headers['Cross-Origin-Embedder-Policy'] = 'require-corp';
      }
      res.writeHead(200, headers);
      createReadStream(file).pipe(res);
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const port = Number(get('--port', 8080));
  const root = get('--root', 'web');
  const coi = !args.includes('--no-coi');
  const prefix = get('--prefix', '/');
  await startServer({ port, root, coi, prefix });
  console.log(`serving ${root} at http://127.0.0.1:${port}${prefix} (COOP/COEP ${coi ? 'on' : 'off'})`);
}
