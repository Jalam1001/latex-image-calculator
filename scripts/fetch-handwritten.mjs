#!/usr/bin/env node
// Fetch a small, fixed sample of real handwritten math images with their
// ground-truth LaTeX from the Hugging Face datasets-server API, for the
// handwritten half of the v0.1 recognition evaluation.
//
// Usage: node scripts/fetch-handwritten.mjs <dataset> <count> <outdir>
// Example: node scripts/fetch-handwritten.mjs deepcopy/MathWriting-human 16 eval/handwritten
//
// Rows are taken at evenly spaced offsets of the first split the server
// lists, so the sample is deterministic and spread across the split.
// Runs in CI (GitHub Actions), where huggingface.co is reachable.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [dataset, countArg, outdir] = process.argv.slice(2);
if (!dataset || !countArg || !outdir) {
  console.error('usage: fetch-handwritten.mjs <dataset> <count> <outdir>');
  process.exit(2);
}
const count = parseInt(countArg, 10);
const API = 'https://datasets-server.huggingface.co';

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText} for ${url}`);
  return r.json();
}

const splits = await getJSON(`${API}/splits?dataset=${encodeURIComponent(dataset)}`);
console.log('splits:', JSON.stringify(splits.splits));
// Prefer a test/validation split so we never evaluate on training data.
const pref = ['test', 'val', 'validation'];
const split = splits.splits.find((s) => pref.includes(s.split)) || splits.splits[0];
console.log('using', split);

const info = await getJSON(
  `${API}/info?dataset=${encodeURIComponent(dataset)}&config=${encodeURIComponent(split.config)}`,
);
const nrows = info.dataset_info.splits[split.split].num_examples;
console.log('rows in split:', nrows);

await mkdir(outdir, { recursive: true });
const manifest = [];
const stride = Math.max(1, Math.floor(nrows / count));
for (let i = 0; i < count; i++) {
  const offset = i * stride;
  const page = await getJSON(
    `${API}/rows?dataset=${encodeURIComponent(dataset)}&config=${encodeURIComponent(split.config)}` +
      `&split=${encodeURIComponent(split.split)}&offset=${offset}&length=1`,
  );
  if (i === 0) console.log('features:', JSON.stringify(page.features));
  const row = page.rows[0].row;
  const imgKey = Object.keys(row).find((k) => row[k] && typeof row[k] === 'object' && row[k].src);
  const texKey = Object.keys(row).find((k) => typeof row[k] === 'string' && /latex|text|label|formula/i.test(k))
    || Object.keys(row).find((k) => typeof row[k] === 'string');
  if (!imgKey || !texKey) throw new Error('could not find image/latex columns: ' + Object.keys(row));
  const img = await fetch(row[imgKey].src);
  if (!img.ok) throw new Error(`image ${img.status}`);
  const buf = Buffer.from(await img.arrayBuffer());
  const ext = (img.headers.get('content-type') || '').includes('png') ? 'png' : 'jpg';
  const id = `hw-${String(i + 1).padStart(2, '0')}`;
  await writeFile(join(outdir, `${id}.${ext}`), buf);
  manifest.push({ id, file: `${id}.${ext}`, latex: row[texKey], source: { dataset, ...split, offset } });
  console.log(id, offset, row[texKey]);
}
await writeFile(join(outdir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('wrote', manifest.length, 'samples');
