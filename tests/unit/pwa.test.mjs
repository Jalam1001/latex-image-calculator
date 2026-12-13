import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PNG } from 'pngjs';
import { precacheBlock, currentBlock } from '../../scripts/build-precache.mjs';

const web = (f) => new URL(`../../web/${f}`, import.meta.url);

test('the offline file list in the service worker is current', () => {
  assert.equal(currentBlock(), precacheBlock(), 'run: node scripts/build-precache.mjs');
});

test('every file in the offline list exists and models are not in it', () => {
  const list = [...precacheBlock().matchAll(/^ {2}'([^']+)',$/gm)].map((m) => m[1]);
  assert.ok(list.includes('index.html') && list.includes('js/app.js') && list.includes('vendor/compute-engine/compute-engine.js'));
  for (const f of list) if (f !== './') assert.ok(fs.existsSync(web(f)), f);
  assert.ok(!list.some((f) => f.endsWith('.gguf')));
});

test('the web app manifest is installable', () => {
  const m = JSON.parse(fs.readFileSync(web('manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name && m.start_url);
  const sizes = m.icons.filter((i) => i.type === 'image/png').map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const icon of m.icons) {
    assert.ok(fs.existsSync(web(icon.src)), icon.src);
    if (icon.type === 'image/png') {
      const png = PNG.sync.read(fs.readFileSync(web(icon.src)));
      assert.equal(`${png.width}x${png.height}`, icon.sizes, icon.src);
    }
  }
  const html = fs.readFileSync(web('index.html'), 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest">/);
});
