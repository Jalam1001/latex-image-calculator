// Checks every link in the repository, and that the live site serves the
// files that are in the repository.
//
// 1. Every relative link in Markdown and HTML files points to a file that
//    exists in the repository.
// 2. Every absolute https link in tracked text files answers (status < 400).
// 3. Every file the web app's service worker lists, plus version.json, the
//    APK and its checksum, is fetched from the live site and compared byte
//    for byte with the repository (the APK with its published checksum).
// 4. Every asset of every GitHub release downloads, and the APK in each
//    matches the SHA256SUMS published beside it.
//
// Usage: node scripts/check-links.mjs [--live <site address>] [--releases owner/repo]
// Prints one line per link (LINK ok|FAIL ...) and exits 1 if any failed.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const LIVE = opt('--live');
const REPO = opt('--releases');
const root = path.resolve(new URL('..', import.meta.url).pathname);
const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const tracked = new Set(files);
const textFiles = files.filter((f) => !f.startsWith('web/vendor/') && !f.startsWith('android/gradle')
  && /\.(md|html|js|mjs|json|yml|yaml|java|xml|txt|py|css|webmanifest|gradle)$/.test(f) && f !== 'package-lock.json');

let failures = 0;
const report = (ok, kind, what, detail = '') => {
  if (!ok) failures++;
  console.log(`LINK ${ok ? 'ok  ' : 'FAIL'} ${kind} ${what}${detail ? `  (${detail})` : ''}`);
};

// ---- 1. relative links
for (const f of files.filter((x) => /\.(md|html)$/.test(x) && !x.startsWith('web/vendor/') && !x.includes('node_modules'))) {
  const text = fs.readFileSync(path.join(root, f), 'utf8');
  const links = new Set();
  if (f.endsWith('.md')) for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) links.add(m[1]);
  for (const m of text.matchAll(/\s(?:href|src)="([^"]+)"/g)) links.add(m[1]);
  for (const l of links) {
    if (/^(https?:|mailto:|data:|#|javascript:|\$\{)/.test(l) || l.includes('${')) continue;
    const clean = decodeURIComponent(l.split('#')[0].split('?')[0]);
    if (!clean) continue;
    const target = path.normalize(path.join(path.dirname(f), clean)).replace(/\\/g, '/').replace(/\/$/, '');
    const ok = tracked.has(target) || files.some((x) => x.startsWith(target + '/'));
    report(ok, 'relative', `${f} -> ${l}`, ok ? '' : `no file ${target}`);
  }
}

// ---- 2. absolute links
const skip = /127\.0\.0\.1|localhost|^http:\/\/x$|schemas\.android\.com|www\.w3\.org|androidplatform\.net|\$\{|\/resolve\/main$|datasets-server\.huggingface\.co$|download\.pytorch\.org\/whl\/cpu$/;
const abs = new Map();
for (const f of textFiles) {
  const text = fs.readFileSync(path.join(root, f), 'utf8');
  for (const m of text.matchAll(/https?:\/\/[^\s)"'<>`\]]+/g)) {
    const u = m[0].replace(/[.,;:]+$/, '');
    if (skip.test(u)) continue;
    if (!abs.has(u)) abs.set(u, f);
  }
}
async function fetchOk(u, { method = 'GET' } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(u, { method, redirect: 'follow', signal: AbortSignal.timeout(60000),
        headers: { 'user-agent': 'Mozilla/5.0 (link check)' } });
      if (r.status < 400 || attempt === 2) return r;
    } catch (e) { if (attempt === 2) return { status: 0, statusText: e.message }; }
    await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
  }
}
for (const [u, f] of abs) {
  const r = await fetchOk(u);
  if (r.body) await r.arrayBuffer().catch(() => {});
  report(r.status > 0 && r.status < 400, 'absolute', u, `${r.status} ${r.statusText || ''}, in ${f}`.trim());
}

// ---- 3. live site == repository
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
if (LIVE) {
  const sw = fs.readFileSync(path.join(root, 'web/coi-sw.js'), 'utf8');
  const list = JSON.parse(sw.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
  const paths = [...list.filter((p) => p !== './'), 'coi-sw.js', 'version.json', 'bench.html'];
  for (const p of paths) {
    const r = await fetchOk(new URL(p, LIVE).href);
    const buf = Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0)));
    const local = fs.readFileSync(path.join(root, 'web', p));
    report(r.status === 200 && sha(buf) === sha(local), 'live', p, r.status !== 200 ? `${r.status}` : sha(buf) === sha(local) ? '' : 'differs from the repository');
  }
  for (const p of ['', 'bench.html', 'models/pix2tex-mfr-q8_0.gguf', 'models/pix2tex-mfr-q4_k.gguf', 'models/SHA256SUMS']) {
    const r = await fetchOk(new URL(p, LIVE).href);
    const buf = Buffer.from(await r.arrayBuffer());
    const same = p.startsWith('models/') ? sha(buf) === sha(fs.readFileSync(path.join(root, 'web', p))) : true;
    report(r.status === 200 && same, 'live', p || '(home page)', `${r.status}, ${buf.length} bytes${same ? '' : ', differs from the repository'}`);
  }
  const apk = Buffer.from(await (await fetchOk(new URL('latex-image-calculator.apk', LIVE).href)).arrayBuffer());
  const sum = (await (await fetchOk(new URL('latex-image-calculator.apk.sha256', LIVE).href)).text()).split(/\s+/)[0];
  fs.writeFileSync('pages.apk', apk);
  report(sha(apk) === sum, 'live', 'latex-image-calculator.apk', `${apk.length} bytes, sha256 ${sha(apk)}, published ${sum}`);
}

// ---- 4. every release asset
if (REPO) {
  const rels = JSON.parse(execFileSync('gh', ['api', `repos/${REPO}/releases?per_page=100`], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  fs.mkdirSync('releases', { recursive: true });
  for (const rel of rels) {
    const got = {};
    for (const a of rel.assets) {
      const r = await fetchOk(a.browser_download_url);
      const buf = Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0)));
      got[a.name] = buf;
      report(r.status === 200 && buf.length === a.size, 'release', `${rel.tag_name}/${a.name}`, `${r.status}, ${buf.length} bytes`);
    }
    const apkName = Object.keys(got).find((n) => n.endsWith('.apk'));
    report(Boolean(apkName), 'release', `${rel.tag_name} has an APK`);
    if (apkName) {
      fs.writeFileSync(path.join('releases', `${rel.tag_name}.apk`), got[apkName]);
      const sums = got.SHA256SUMS?.toString() || '';
      const listed = sums.split('\n').find((l) => l.trim().endsWith(apkName))?.split(/\s+/)[0];
      report(listed === sha(got[apkName]), 'release', `${rel.tag_name}/${apkName} checksum`, `sha256 ${sha(got[apkName])}${listed ? '' : ', not in SHA256SUMS'}`);
    }
  }
}

console.log(`LINK total: ${failures ? `${failures} failed` : 'all ok'}`);
process.exit(failures ? 1 : 0);
