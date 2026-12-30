const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { normalize, mergeText } = require('./merge-clean-text.cjs');

test('drops only the sponsor section while accepting new features and keeping attribution', () => {
  const base = '# App\n\n## Sponsors\nold promotion\n\n---\n\n## Features\nold\n\n## License\noriginal author\n';
  const current = normalize(base, 'README.md');
  const incoming = base.replace('old promotion', 'new promotion').replace('Features\nold', 'Features\nnew');
  const merged = mergeText(base, current, incoming, 'README.md');
  assert.ok(!merged.includes('promotion'));
  assert.ok(merged.includes('Features\nnew'));
  assert.ok(merged.includes('original author'));
});
test('accepts API domain migration without restoring referral links', () => {
  const base = "export const APIKEY_FUN_REGISTER_URL = 'https://apikey.fun/register?aff=cockpit';\n";
  const current = normalize(base, 'src/utils/apikeyFunLinks.ts');
  const merged = mergeText(base, current, base.replace('.fun', '.fan'), 'src/utils/apikeyFunLinks.ts');
  assert.equal(merged, "export const APIKEY_FUN_REGISTER_URL = 'https://apikey.fan';\n");
});
test('does not discard unrelated conflicts', () => {
  assert.throws(() => mergeText('## Features\nbase\n', '## Features\nclean\n', '## Features\nupstream\n', 'README.md'), /Unresolved/);
});
test('rejects unapproved merge paths', () => {
  assert.throws(() => normalize('text', 'src/App.tsx'), /Unsupported/);
});
test('v1.7 README updates keep the new guide, Clean downloads, footer and license review', () => {
  const file = 'README.en.md';
  const base = execFileSync('git', ['show', '1398996c2:' + file], { encoding: 'utf8' });
  const clean = normalize(base, file) + '\n[NOTICE](NOTICE)\n';
  const next = base.replace('## Feature tour', '## New features');
  const merged = mergeText(base, clean, next, file);
  assert.match(merged, /Cockpit Tools Clean<\/h1>/);
  assert.match(merged, /taol20501-sudo\/cockpit-tools-clean\/releases\/latest/);
  assert.match(merged, /name="quick-start"/);
  assert.match(merged, /## New features/);
  assert.match(merged, /\[NOTICE\]\(NOTICE\)/);
  assert.doesNotMatch(merged, /register\?aff=|docs\/DONATE|brew tap jlcodes99|jlcodes99\/cockpit-tools\/releases|\| Linux \|/);
  assert.throws(() => mergeText(base, clean, next.replace('CC BY-NC-SA 4.0', 'changed'), file), /Upstream license changed/);
});
test('replays December release conflicts with Clean branding and settings preserved', () => {
  const read = (ref, file) => execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8' });
  for (const file of ['README.md', 'README.en.md', 'src/pages/SettingsPageView.tsx']) {
    const merged = mergeText(read('b5190aed', file), read('fffa5928', file), read('bb68502ad', file), file);
    assert.ok(!/register\?aff=|docs\/DONATE/.test(merged));
    if (file.startsWith('README')) {
      assert.ok(merged.includes('taol20501-sudo/cockpit-tools-clean/releases'));
      assert.ok(!merged.includes('jlcodes99/cockpit-tools/releases'));
    } else {
      assert.ok(merged.includes('taol20501-sudo/cockpit-tools-clean/issues'));
      assert.ok(!merged.includes("t('settings.about.sponsor"));
      assert.ok(merged.includes('webdavAllowedDomains'));
    }
  }
});
test('normalizes the upstream referral assertion without removing new provider tests', () => {
  const input = "assert.equal(APIKEY_FUN_REGISTER_URL,'https://apikey.fan/register?aff=cockpit');\nassert.equal(applyRelayRoutes(next),true);\n";
  assert.equal(normalize(input, 'src/utils/apikeyFunLinks.test.ts'), "assert.equal(APIKEY_FUN_REGISTER_URL,'https://apikey.fan');\nassert.equal(applyRelayRoutes(next),true);\n");
});
test('requires review for changed upstream license terms', () => {
  const base = '# Cockpit Tools\n\nA **universal app**\n\n## Installation Guide\nOriginal download\n\n## License\nOriginal license\n';
  const current = base.replace('# Cockpit Tools', '# Cockpit Tools Clean');
  assert.throws(() => mergeText(base, current, base.replace('Original license', 'Changed license'), 'README.en.md'), /Upstream license changed/);
});
test('replays the 1.6.9 settings switch refactor without restoring promotional credits', () => {
  const file = 'src/pages/SettingsPageView.tsx';
  const read = ref => execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8' });
  const merged = mergeText(read('9a54ea1c7'), read('85fd31a53'), read('115445824'), file);
  assert.match(merged, /<ReleaseMarkdown markdown=\{item.markdown\}/);
  assert.match(merged, /<Switch/);
  assert.ok(merged.includes('taol20501-sudo/cockpit-tools-clean/issues'));
  assert.doesNotMatch(merged, /docs\/DONATE|settings\.about\.sponsor/);
});
test('replays the real September upstream conflicts without losing Clean changes', () => {
  const read = (ref, file) => execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8' });
  for (const file of ['README.md', 'README.en.md', 'src/utils/apikeyFunLinks.ts']) {
    const merged = mergeText(read('95725f2ca', file), read('423dad983', file), read('7a8cab188', file), file);
    assert.ok(!/register\?aff=/i.test(merged));
    if (file.startsWith('README')) {
      assert.ok(merged.includes('taol20501-sudo/cockpit-tools-clean/releases'));
      assert.ok(!merged.includes('jlcodes99/cockpit-tools/releases'));
    } else {
      assert.ok(merged.includes('https://api.apikey.fan'));
    }
  }
});
