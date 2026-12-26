const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { checkCleanRelease } = require('./check_clean_release.cjs');
const { planRecovery } = require('./plan_clean_recovery.cjs');

function fixture() {
  const repo = 'taol20501-sudo/cockpit-tools-clean';
  const version = '1.3.49';
  const names = {
    'darwin-aarch64-app': 'Cockpit.Tools.Clean_aarch64.app.tar.gz',
    'darwin-x86_64-app': 'Cockpit.Tools.Clean_x64.app.tar.gz',
    'windows-x86_64-msi': 'Cockpit.Tools.Clean_1.3.49_x64_en-US.msi',
    'windows-x86_64-nsis': 'Cockpit.Tools.Clean_1.3.49_x64-setup.exe',
    'windows-aarch64-nsis': 'Cockpit.Tools.Clean_1.3.49_arm64-setup.exe',
  };
  const manifest = { version, platforms: {} };
  const assetNames = ['latest.json', 'SHA256SUMS.txt'];
  for (const suffix of ['x64-portable.zip','x64-portable.zip.sig','aarch64.dmg','x64.dmg']) {
    assetNames.push(`Cockpit.Tools.Clean_${version}_${suffix}`);
  }
  for (const [target, name] of Object.entries(names)) {
    manifest.platforms[target] = {
      signature: 'test-signature',
      url: `https://github.com/${repo}/releases/download/v${version}/${name}`,
    };
    assetNames.push(name, `${name}.sig`, `latest-${target}.json`);
  }
  return { repo, version, manifest, release: {
    tagName: `v${version}`, isDraft: false, isPrerelease: false,
    assets: assetNames.map((name) => ({ name, state: 'uploaded', size: 1 })),
  } };
}

test('accepts a complete Clean release', () => assert.equal(checkCleanRelease(fixture()), true));
for (const [label, mutate] of [
  ['upstream repository', (f) => { f.repo = 'jlcodes99/cockpit-tools'; }],
  ['previous updater', (f) => { f.manifest.version = '1.3.16'; }],
  ['empty bootstrap', (f) => { f.manifest.platforms = {}; }],
  ['missing Windows installer', (f) => { f.release.assets = f.release.assets.filter((a) => !a.name.endsWith('.exe')); }],
  ['missing signature', (f) => { f.release.assets = f.release.assets.filter((a) => !a.name.endsWith('.exe.sig')); }],
  ['missing checksums', (f) => { f.release.assets = f.release.assets.filter((a) => a.name !== 'SHA256SUMS.txt'); }],
  ['draft', (f) => { f.release.isDraft = true; }],
  ...['arm64-setup.exe', 'x64-portable.zip', 'x64-portable.zip.sig', 'aarch64.dmg'].map((suffix) =>
    ['missing ' + suffix, (f) => { f.release.assets = f.release.assets.filter(a => !a.name.endsWith(suffix)); }]),
  ['Linux attachment', (f) => { f.release.assets.push({ name: 'latest-linux-x86_64-deb.json', state: 'uploaded', size: 1 }); }],
  ['Linux platform', (f) => { f.manifest.platforms['linux-x86_64'] = {}; }],
  ['upstream installer URL', (f) => { f.manifest.platforms['windows-x86_64-nsis'].url = f.manifest.platforms['windows-x86_64-nsis'].url.replace(f.repo, 'jlcodes99/cockpit-tools'); }],
]) {
  test(`rejects ${label}`, () => {
    const f = fixture();
    mutate(f);
    assert.throws(() => checkCleanRelease(f));
  });
}
test('sync pins gh operations to the Clean workflow repository', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../.github/workflows/sync-upstream.yml'), 'utf8');
  assert.ok(source.includes('GH_REPO: ${{ github.repository }}'));
  assert.ok(source.includes('gh workflow run release.yml --ref main --repo "${GH_REPO}"'));
  assert.ok(source.includes('node scripts/release/check_clean_release.cjs'));
  assert.ok(source.includes('gh run rerun "${plan}" --failed --repo "${GH_REPO}"'));
});

function failedDraft() {
  const tag = 'v1.6.6';
  const head = '73a06583040722612ee7415b4c90d72da11537a2';
  const release = { tagName: tag, isDraft: true, targetCommitish: head };
  const runs = [{
    status: 'completed', conclusion: 'failure', event: 'workflow_dispatch',
    databaseId: 51253118506, headSha: head, createdAt: '2026-12-23T05:07:05Z', attempt: 1,
  }];
  return { tag, head, release, runs, now: Date.parse('2026-12-23T08:17:00Z') };
}
test('retries failed jobs on the same draft, never an active or published release', () => {
  const f = failedDraft();
  assert.equal(planRecovery(f), '51253118506');
  f.runs[0].attempt = 2;
  assert.equal(planRecovery(f), '51253118506');
  f.runs.push({ status: 'queued' });
  assert.equal(planRecovery(f), 'busy');
  f.runs.pop();
  f.release.isDraft = false;
  assert.equal(planRecovery(f), 'review');
});
test('falls back to a fresh build if an interrupted draft is no longer reusable', () => {
  for (const mutate of [
    (f) => { f.head = 'changed'; },
    (f) => { f.release.targetCommitish = 'other'; },
    (f) => { f.release = null; },
    (f) => { f.runs = []; },
    (f) => { f.runs[0].attempt = 3; },
    (f) => { f.runs[0].event = 'push'; },
    (f) => { f.now += 7 * 86400000; },
    (f) => { f.runs.unshift({ status: 'completed', conclusion: 'success' }); },
  ]) {
    const f = failedDraft();
    mutate(f);
    assert.equal(planRecovery(f), 'fresh');
  }
});
