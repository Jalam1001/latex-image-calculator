// Writes the list of files the service worker keeps for offline use into
// web/coi-sw.js, with a version that changes whenever any of them changes,
// and the same version into web/version.json. The app reads version.json
// from the network at start-up and clears stored copies of an older version.
//   node scripts/build-precache.mjs          update web/coi-sw.js
//   node scripts/build-precache.mjs --check  exit 1 if it is out of date
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'web');
const SW = path.join(WEB, 'coi-sw.js');

// Not kept offline: recognition models (the recognizer saves the one in
// use), the benchmark page and its images, the APK and checksum files.
const SKIP = [/\.gguf$/, /^bench(\/|\.html$)/, /^js\/(bench|compute-bench|bench-check)\.js$/, /\.apk$/, /\.sha256$/, /SHA256SUMS$/, /\.md$/, /^coi-sw\.js$/, /^version\.json$/, /LICENSE/];

function list(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? list(p) : [path.relative(WEB, p).split(path.sep).join('/')];
  });
}

export function precacheBlock() {
  const files = list(WEB).filter((f) => !SKIP.some((re) => re.test(f))).sort();
  const hash = crypto.createHash('sha256');
  for (const f of files) hash.update(f).update('\0').update(fs.readFileSync(path.join(WEB, f)));
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const entries = ['./', ...files];
  return [
    '// GENERATED-PRECACHE-START',
    `const VERSION = '${version}-${hash.digest('hex').slice(0, 10)}';`,
    'const PRECACHE = [',
    ...entries.map((f) => `  '${f}',`),
    '];',
    '// GENERATED-PRECACHE-END',
  ].join('\n');
}

export function versionJson(block = precacheBlock()) {
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const build = block.match(/VERSION = '([^']+)'/)[1];
  return `${JSON.stringify({ version, build })}\n`;
}

export function currentVersionJson() {
  const p = path.join(WEB, 'version.json');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
}

export function currentBlock() {
  const src = fs.readFileSync(SW, 'utf8');
  return src.slice(src.indexOf('// GENERATED-PRECACHE-START'), src.indexOf('// GENERATED-PRECACHE-END') + '// GENERATED-PRECACHE-END'.length);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = precacheBlock();
  if (process.argv.includes('--check')) {
    if (currentBlock() !== want || currentVersionJson() !== versionJson(want)) { console.error('web/coi-sw.js precache list or web/version.json is out of date: run node scripts/build-precache.mjs'); process.exit(1); }
    console.log('precache list is current');
  } else {
    const src = fs.readFileSync(SW, 'utf8');
    fs.writeFileSync(SW, src.replace(currentBlock(), want));
    fs.writeFileSync(path.join(WEB, 'version.json'), versionJson(want));
    const n = want.split('\n').length - 5;
    console.log(`web/coi-sw.js: ${n} files, ${want.match(/VERSION = '([^']+)'/)[1]}`);
  }
}
