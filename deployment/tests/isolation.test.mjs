import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertArtifact, assertHostPreservation } from '../assert-isolation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const website = path.join(root, 'website/dist-production');
const crm = path.join(root, 'deployment/dist-crm');
function manifest(dir, prefix = '') {
  return Object.fromEntries(fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name), rel = prefix + e.name;
    return e.isDirectory() ? Object.entries(manifest(full, rel + '/')) : [[rel, crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')]];
  }).sort(([a], [b]) => a.localeCompare(b)));
}
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-isolation-'));
  // Only remove the exact directory created above, within the OS temp root.
  t.after(() => { assert(path.dirname(dir) === os.tmpdir()); fs.rmSync(dir, { recursive: true, force: true }); });
  return dir;
}
function assemble(dir) {
  fs.cpSync(website, dir, { recursive: true });
  fs.copyFileSync(path.join(root, 'deployment/website.htaccess'), path.join(dir, '.htaccess'));
  fs.copyFileSync(path.join(root, 'deployment/website-deploy.gitignore'), path.join(dir, '.gitignore'));
}

test('production artifacts have disjoint ownership and downloaded-tree guards reject contamination', t => {
  const site = path.join(temp(t), 'website'); assemble(site);
  assertArtifact('website', site); assertArtifact('crm', crm);
  for (const reserved of ['realtorcrm', 'RealtorCRM', 'realtoros']) {
    fs.mkdirSync(path.join(site, reserved));
    assert.throws(() => assertArtifact('website', site), /reserved root/);
    fs.rmdirSync(path.join(site, reserved));
  }
  fs.unlinkSync(path.join(site, '.gitignore'));
  assert.throws(() => assertArtifact('website', site));
  const badCrm = path.join(temp(t), 'crm'); fs.cpSync(crm, badCrm, { recursive: true });
  fs.mkdirSync(path.join(badCrm, 'real-estate-crm'));
  assert.throws(() => assertArtifact('crm', badCrm), /reserved root/);
});

for (const order of [['website', 'crm'], ['crm', 'website']]) test(`non-destructive deployment: ${order.join(' then ')}, updates and CRM extras preserved`, t => {
  const host = temp(t), site = path.join(temp(t), 'website'); assemble(site);
  const appRoot = path.join(host, 'realtorcrm'); fs.mkdirSync(appRoot);
  fs.writeFileSync(path.join(appRoot, 'host-only-sentinel'), 'preserve me');
  // Existing CRM is present before either deployment, as on production.
  fs.cpSync(crm, appRoot, { recursive: true });
  for (const kind of [...order, ...order]) {
    if (kind === 'crm') {
      const before = fs.existsSync(path.join(host, 'real-estate-crm')) ? manifest(path.join(host, 'real-estate-crm')) : null;
      fs.cpSync(crm, appRoot, { recursive: true });
      if (before) assert.deepEqual(manifest(path.join(host, 'real-estate-crm')), before);
    } else {
      const before = manifest(appRoot);
      fs.cpSync(site, host, { recursive: true });
      assert.deepEqual(manifest(appRoot), before);
    }
  }
  const deployed = manifest(appRoot); delete deployed['host-only-sentinel'];
  assert.deepEqual(deployed, manifest(crm));
  assert.equal(fs.readFileSync(path.join(appRoot, 'host-only-sentinel'), 'utf8'), 'preserve me');
  assert(fs.existsSync(path.join(host, 'real-estate-crm/index.html')));
});

test('first migration refuses publishing without host preservation evidence; Git ignore cannot protect tracked deletions', t => {
  const repo = temp(t);
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q'); git('config', 'user.name', 'Isolation test'); git('config', 'user.email', 'test@example.invalid');
  fs.mkdirSync(path.join(repo, 'realtorcrm'));
  fs.writeFileSync(path.join(repo, 'realtorcrm/index.html'), 'old marketing');
  git('add', 'realtorcrm/index.html'); git('commit', '-qm', 'legacy');
  const legacy = git('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(repo, '.gitignore'), '/realtorcrm/\n');
  git('rm', 'realtorcrm/index.html'); git('add', '.gitignore'); git('commit', '-qm', 'migrate');
  const migrated = git('rev-parse', 'HEAD').trim();
  git('checkout', '-q', legacy);
  fs.writeFileSync(path.join(repo, 'realtorcrm/index.html'), 'live CRM index');
  fs.writeFileSync(path.join(repo, 'realtorcrm/sw.js'), 'untracked CRM worker');
  assert.throws(() => assertHostPreservation(undefined, repo), /Publishing blocked/);
  assert.throws(() => assertHostPreservation('false', repo), /Publishing blocked/);
  assertHostPreservation('true', repo);
  const beforeHandoff = manifest(path.join(repo, 'realtorcrm'));
  git('reset', '--mixed', migrated);
  git('restore', '--source=' + migrated, '--worktree', '--', '.', ':(top,exclude)realtorcrm');
  assert.deepEqual(manifest(path.join(repo, 'realtorcrm')), beforeHandoff, 'documented mixed-reset/restore handoff preserves every CRM byte');
  assert.equal(git('ls-files', '--', 'realtorcrm').trim(), '', 'parent index no longer owns CRM');
  git('clean', '-fd');
  assert.deepEqual(manifest(path.join(repo, 'realtorcrm')), beforeHandoff, 'ordinary post-handoff cleanup is safe');
  git('checkout', '-qf', legacy);
  fs.writeFileSync(path.join(repo, 'realtorcrm/index.html'), 'live CRM index');
  git('checkout', '-qf', migrated); // Demonstrates unsafe Hostinger reset/checkout behavior.
  assert(!fs.existsSync(path.join(repo, 'realtorcrm/index.html')), 'tracked app entry can be deleted despite ignore');
  assert(fs.existsSync(path.join(repo, 'realtorcrm/sw.js')));
  git('clean', '-fd'); assert(fs.existsSync(path.join(repo, 'realtorcrm/sw.js')), 'normal clean respects ignored root');
  git('clean', '-fdx'); assert(!fs.existsSync(path.join(repo, 'realtorcrm')), '-x ignores ignore rules; hosting dependency remains');
});

test('CRM artifact is the Vite bundle plus the packager\'s declared static copies and headers; auth/PWA paths stay on app origin', () => {
  const app = path.join(root, 'Realtor main CRM/RealtorOS_Project/app');
  const actual = manifest(crm);
  const hash = data => crypto.createHash('sha256').update(data).digest('hex');
  const accounted = new Set();
  const take = rel => { assert(rel in actual, `packaged artifact is missing ${rel}`); accounted.add(rel); };

  // Static copies: byte-identical to their sources, with the one declared
  // production transform (config.js websiteUrl) applied.
  const statics = {
    'assets/js/config.js': hash(fs.readFileSync(path.join(app, 'assets/js/config.js'), 'utf8').replace('websiteUrl: "http://localhost:5501"', 'websiteUrl: "https://everyrealestatecalculator.com"')),
    'assets/js/core/preferences.js': hash(fs.readFileSync(path.join(app, 'assets/js/core/preferences.js'))),
    'manifest.webmanifest': hash(fs.readFileSync(path.join(app, 'manifest.webmanifest'))),
    'unsubscribe.html': hash(fs.readFileSync(path.join(app, 'unsubscribe.html'))),
    '.htaccess': hash(fs.readFileSync(path.join(root, 'deployment/crm.htaccess'))),
  };
  for (const dirName of ['icons', 'images', 'i18n']) {
    Object.assign(statics, manifest(path.join(app, 'assets', dirName), `assets/${dirName}/`));
  }
  for (const [rel, h] of Object.entries(statics)) {
    take(rel);
    assert.equal(actual[rel], h, `${rel} is not the byte-identical copy the packager declares`);
  }
  // Fonts reach the artifact through the Vite build; each one must still be
  // byte-identical to the same-named source font.
  const srcFonts = manifest(path.join(app, 'assets/fonts'), 'assets/fonts/');
  for (const rel of Object.keys(actual).filter(r => r.startsWith('assets/fonts/'))) {
    take(rel);
    assert.equal(actual[rel], srcFonts[rel], `${rel} does not match its source font`);
  }

  // sw.js carries the packager's declared transforms: a unique per-build
  // VERSION stamp (crm-<date>-<sha>) so every deploy invalidates the previous
  // shell cache, and — since the Vite bundling — a SHELL list regenerated
  // from the exact files the packager ships, replacing the hand-maintained
  // source list. Verify the SHELL separately against the artifact, then
  // compare the worker with VERSION and SHELL normalized; every other byte
  // must match the source worker.
  take('sw.js');
  const distSw = fs.readFileSync(path.join(crm, 'sw.js'), 'utf8');
  const srcSw = fs.readFileSync(path.join(app, 'sw.js'), 'utf8');
  const stamp = /const VERSION = "(crm-\d{8}-[^"]+)";/.exec(distSw);
  assert(stamp, 'packaged sw.js carries a per-build VERSION stamp');
  const shellMatch = /const SHELL = \[([\s\S]*?)\];/.exec(distSw);
  assert(shellMatch, 'packaged sw.js carries a SHELL list');
  const shellEntries = [...shellMatch[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const shellExpected = ['./'].concat(Object.keys(actual)
    .filter(rel => !['sw.js', '.htaccess', 'unsubscribe.html'].includes(rel))
    .map(rel => './' + rel));
  assert.deepEqual([...shellEntries].sort(), shellExpected.sort(), 'packaged SHELL names "./" plus exactly the shipped files');
  const normalizeSw = text => text
    .replace(/const VERSION = "[^"]+";/, 'const VERSION = "<stamp>";')
    .replace(/const SHELL = \[[\s\S]*?\];/, 'const SHELL = [ "<shell>" ];');
  assert.equal(normalizeSw(distSw), normalizeSw(srcSw), 'packaged sw.js differs from the source worker only in its VERSION stamp and regenerated SHELL list');

  // Everything else in the artifact must be Vite build output: the entry
  // page and hashed JS/CSS assets. Anything unaccounted for — an unbundled
  // page script, a source file, an env file — fails here; that accounting
  // is the isolation property this test exists to protect.
  const buildOutput = /^index\.html$|^assets\/(main|chunk)-.+\.js$|^assets\/.+\.css$/;
  for (const rel of Object.keys(actual)) {
    if (accounted.has(rel)) continue;
    assert(buildOutput.test(rel), `unaccounted file in CRM artifact: ${rel}`);
    accounted.add(rel);
  }
  assert.equal(accounted.size, Object.keys(actual).length, 'every packaged file is accounted for');
  assert(!Object.keys(actual).some(rel => rel.startsWith('assets/js/pages/')), 'unbundled page scripts must never ship');
  const mainBundle = Object.keys(actual).find(rel => /^assets\/main-.+\.js$/.test(rel));
  assert(mainBundle, 'artifact carries a built main bundle');
  assert(fs.readFileSync(path.join(crm, 'index.html'), 'utf8').includes(mainBundle), 'entry page loads the built main bundle');

  const auth = fs.readFileSync(path.join(app, 'assets/js/data/supabase-client.js'), 'utf8');
  assert(auth.includes('redirectTo: window.location.origin + window.location.pathname'));
  const pwa = JSON.parse(fs.readFileSync(path.join(crm, 'manifest.webmanifest')));
  assert.equal(pwa.scope, './'); assert.equal(pwa.start_url, './#/daily');
});
