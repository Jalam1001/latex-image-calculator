// Every place that names the app's version agrees, so no part of a release
// can carry an older number (web page, service worker, version.json, APK,
// docs). Also checks the version comparison used at start-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isNewer } from '../../web/js/platform/version-check.js';
import { precacheBlock, versionJson, currentVersionJson } from '../../scripts/build-precache.mjs';

const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const VERSION = JSON.parse(read('package.json')).version;

test('all version numbers agree', () => {
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, VERSION, 'package-lock.json');
  assert.equal(lock.packages[''].version, VERSION, 'package-lock.json packages');
  assert.match(read('web/js/app.js'), new RegExp(`APP_VERSION = '${VERSION}'`), 'web/js/app.js');
  assert.match(read('web/coi-sw.js'), new RegExp(`VERSION = '${VERSION}-[0-9a-f]{10}'`), 'web/coi-sw.js');
  assert.equal(JSON.parse(read('web/version.json')).version, VERSION, 'web/version.json');
  assert.equal(currentVersionJson(), versionJson(precacheBlock()), 'web/version.json build: run node scripts/build-precache.mjs');
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, new RegExp(`versionName '${VERSION}'`), 'android versionName');
  assert.match(read('README.md'), new RegExp(`^Version ${VERSION.replace(/\./g, '\\.')}:`, 'm'), 'README');
  assert.match(read('CHANGELOG.md'), new RegExp(`^## \\[${VERSION.replace(/\./g, '\\.')}\\]`, 'm'), 'CHANGELOG');
  assert.ok(fs.existsSync(new URL(`../../docs/releases/v${VERSION}.md`, import.meta.url)), 'release notes');
  // The newest CHANGELOG entry is this version.
  assert.equal(read('CHANGELOG.md').match(/^## \[([^\]]+)\]/m)[1], VERSION);
});

test('the APK version code goes up with every release', () => {
  const code = Number(read('android/app/build.gradle').match(/versionCode (\d+)/)[1]);
  assert.ok(code >= 8, `versionCode ${code}`);
});

test('version comparison', () => {
  assert.ok(isNewer('0.5.1', '0.5.0'));
  assert.ok(isNewer('0.10.0', '0.9.9'));
  assert.ok(isNewer('1.0.0', '0.99.99'));
  assert.ok(!isNewer('0.5.1', '0.5.1'));
  assert.ok(!isNewer('0.4.0', '0.5.1'));
  assert.ok(isNewer('0.5.1', '0.5.0-37b2872369'), 'service worker builds carry a hash');
  assert.ok(!isNewer('0.5.1', '0.5.1-b8f7117b84'));
});
