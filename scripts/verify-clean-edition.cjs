const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const failures = [];

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function readJson(relativePath) {
  return JSON.parse(read(relativePath));
}

function expect(condition, message) {
  if (!condition) failures.push(message);
}

function expectIncludes(content, expected, file) {
  expect(content.includes(expected), `${file} is missing: ${expected}`);
}

function expectExcludes(content, forbidden, file) {
  expect(!content.includes(forbidden), `${file} contains forbidden value: ${forbidden}`);
}

const packageJson = readJson('package.json');
const tauriConfig = readJson('src-tauri/tauri.conf.json');
const announcements = readJson('announcements.json');
const license = read('LICENSE');
const notice = read('NOTICE');
const releaseWorkflow = read('.github/workflows/release.yml');
const syncWorkflow = read('.github/workflows/sync-upstream.yml');
const gitAttributes = read('.gitattributes');
const topLevelReadmes = [
  ['README.md', read('README.md')],
  ['README.en.md', read('README.en.md')],
  ['README.pt-br.md', read('README.pt-br.md')],
  ['README.ko.md', read('README.ko.md')],
];

expect(tauriConfig.productName === 'Cockpit Tools Clean', 'Clean product name changed');
expect(
  tauriConfig.identifier === 'com.taol20501.cockpit-tools-clean',
  'Clean application identifier changed',
);
expect(
  tauriConfig.version === packageJson.version,
  'package.json and tauri.conf.json versions differ',
);
expect(tauriConfig.bundle?.createUpdaterArtifacts === true, 'Updater artifacts are disabled');

const updater = tauriConfig.plugins?.updater;
const cleanReleaseBase =
  'https://github.com/taol20501-sudo/cockpit-tools-clean/releases/latest/download/';
const cleanUpdaterPublicKey =
  'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEJCQUVENkI0QzEyNEMwRUIKUldUcndDVEJ0TmF1dTZIVlNHdFBoWmdOU1MvTkxyOGgyQWFjdFRxQlNOOUZ5RGU2QVJlRlVXT2oK';
expect(updater?.pubkey === cleanUpdaterPublicKey, 'Clean updater public key changed');
expect(
  Array.isArray(updater?.endpoints) &&
    updater.endpoints.length === 2 &&
    updater.endpoints.every((url) => url.startsWith(cleanReleaseBase)),
  'Updater endpoints no longer point only to the Clean repository',
);

expect(announcements.apiRelayEnabled === false, 'API relay advertisement was re-enabled');
expect(announcements.topRightAdsEnabled === false, 'Top-right advertisements were re-enabled');
expect(announcements.topRightAd === null, 'Legacy top-right advertisement is not empty');
expect(Array.isArray(announcements.topRightAds) && announcements.topRightAds.length === 0, 'Advertisement list is not empty');
expect(announcements.sponsorModule === null, 'Sponsor module was re-enabled');
expect(Array.isArray(announcements.announcements) && announcements.announcements.length === 0, 'Bundled announcements are not empty');

expectIncludes(license, 'CC BY-NC-SA 4.0', 'LICENSE');
expectIncludes(license, 'https://github.com/jlcodes99/cockpit-tools', 'LICENSE');
expectIncludes(notice, 'unofficial modified edition', 'NOTICE');
expectIncludes(notice, 'https://github.com/taol20501-sudo/cockpit-tools-clean', 'NOTICE');
expectIncludes(releaseWorkflow, '项目来源与许可证 / Project Origin and License', '.github/workflows/release.yml');
expectIncludes(releaseWorkflow, '/blob/v${VERSION}/NOTICE', '.github/workflows/release.yml');
expectIncludes(gitAttributes, 'announcements.json merge=keep-clean', '.gitattributes');
expectIncludes(gitAttributes, '.github/workflows/release.yml merge=keep-clean', '.gitattributes');
expectIncludes(gitAttributes, 'src/stores/useSponsorStore.ts merge=keep-clean', '.gitattributes');
expectIncludes(gitAttributes, 'README.md merge=clean-text', '.gitattributes');
expectIncludes(gitAttributes, 'src/pages/SettingsPageView.tsx merge=clean-text', '.gitattributes');
expectIncludes(gitAttributes, 'src/stores/useTopRightAdStore.ts merge=keep-clean', '.gitattributes');
expectIncludes(syncWorkflow, 'git config merge.clean-text.driver', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, 'node scripts/verify-clean-edition.cjs', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, 'git push origin "HEAD:refs/heads/main"', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, 'gh workflow run release.yml --ref main', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, 'GH_REPO: ${{ github.repository }}', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, 'gh workflow run release.yml --ref main --repo "${GH_REPO}"', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, 'node scripts/release/check_clean_release.cjs', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, 'cron: "17 */3 * * *"', '.github/workflows/sync-upstream.yml');
expectIncludes(syncWorkflow, '--branch main', '.github/workflows/sync-upstream.yml');
expectExcludes(releaseWorkflow, 'build-linux', '.github/workflows/release.yml');
expectIncludes(releaseWorkflow, 'node scripts/release/build_clean_latest_json.cjs', '.github/workflows/release.yml');

for (const [file, content] of topLevelReadmes) {
  const guide = 'docs/' + file.replace('README', 'guide');
  expectIncludes(content, '[NOTICE](NOTICE)', file);
  for (const path of [file, guide]) {
    const text = read(path);
    expectIncludes(text, '_arm64-setup.exe', path);
    expectIncludes(text, 'x64-portable.zip', path);
    expectExcludes(text, '| Linux |', path);
    expectExcludes(text, 'jlcodes99/cockpit-tools/releases', path);
    expectExcludes(text, 'brew tap jlcodes99/cockpit-tools', path);
  }
  expectIncludes(content, 'taol20501-sudo/cockpit-tools-clean/releases', file);
  expectExcludes(content, 'jlcodes99/cockpit-tools/releases', file);
  expectExcludes(content, 'brew tap jlcodes99/cockpit-tools', file);
  expectExcludes(content, 'apikey.fun/register?aff=COCKPIT', file);
  expectExcludes(content, 'roxybrowser.cn?code=', file);
  expectExcludes(content, 'docs/DONATE', file);
  expect(!/register\?aff=/i.test(content), `${file} contains a referral link`);
}

const desktopAnnouncement = read('src-tauri/src/modules/announcement.rs');
const announcementCenter = read('src/components/AnnouncementCenter.tsx');
const announcementStore = read('src/stores/useAnnouncementStore.ts');
expect(!/\bautoPopup(?!\s*=\{false\})(?=[\s=>])/.test(announcementCenter.match(/<AnnouncementSurface\b[\s\S]*?\/>/g)?.join('\n') ?? ''), 'Automatic announcement popup enabled');
expectIncludes(announcementStore, '...snapshot, popupAnnouncement: null', 'src/stores/useAnnouncementStore.ts');
expectExcludes(announcementStore, 'item.popup', 'src/stores/useAnnouncementStore.ts');
expectExcludes(desktopAnnouncement, 'read_top_right_ad_state(', 'src-tauri/src/modules/announcement.rs');
expectExcludes(desktopAnnouncement, 'read_sponsor_module_state(', 'src-tauri/src/modules/announcement.rs');
const coreAnnouncement = read('crates/cockpit-core/src/modules/announcement.rs');
const remoteConfig = read('src-tauri/src/modules/remote_config.rs');
const settingsPage = read('src/pages/SettingsPage.tsx');
const settingsView = read('src/pages/settings/SettingsAboutPanel.tsx');
const updaterNotes = read('src/utils/updaterReleaseNotes.ts');
const topRightStore = read('src/stores/useTopRightAdStore.ts');
const sponsorStore = read('src/stores/useSponsorStore.ts');
const apiKeyLinks = read('src/utils/apikeyFunLinks.ts');
const apiKeyCampaign = read('src/utils/apiKeyFunCampaign.ts');

for (const [file, content] of [
  ['src-tauri/src/modules/announcement.rs', desktopAnnouncement],
  ['crates/cockpit-core/src/modules/announcement.rs', coreAnnouncement],
]) {
  expectIncludes(
    content,
    'raw.githubusercontent.com/taol20501-sudo/cockpit-tools-clean/main/announcements.json',
    file,
  );
  expectIncludes(content, 'popup_announcement: None', file);
  expectIncludes(content, 'ad: None', file);
  expectIncludes(content, 'ads: Vec::new()', file);
}

expectIncludes(
  remoteConfig,
  'raw.githubusercontent.com/taol20501-sudo/cockpit-tools-clean/main/remote-config.json',
  'src-tauri/src/modules/remote_config.rs',
);
expectIncludes(
  settingsView,
  'https://github.com/taol20501-sudo/cockpit-tools-clean/issues',
  'src/pages/settings/SettingsAboutPanel.tsx',
);
for (const file of ['src/pages/settings/SettingsAboutPanel.tsx', 'src/pages/SettingsPageView.tsx']) {
  expectExcludes(read(file), 'docs/DONATE', file);
  expectExcludes(read(file), "t('settings.about.sponsor", file);
}
expectExcludes(settingsPage, 'jlcodes99/cockpit-tools/blob/main/docs/DONATE', 'src/pages/SettingsPage.tsx');
expectExcludes(updaterNotes, 'jlcodes99/cockpit-tools/releases', 'src/utils/updaterReleaseNotes.ts');
expectIncludes(updaterNotes, 'taol20501-sudo/cockpit-tools-clean/releases', 'src/utils/updaterReleaseNotes.ts');
expectIncludes(updaterNotes, 'Cockpit.Tools.Clean_${tag}_x64-portable.zip', 'src/utils/updaterReleaseNotes.ts');
expectIncludes(releaseWorkflow, 'windows-aarch64-nsis', '.github/workflows/release.yml');
expectIncludes(releaseWorkflow, 'build_windows_portable.cjs', '.github/workflows/release.yml');
expectIncludes(desktopAnnouncement, 'sponsor_module: None', 'src-tauri/src/modules/announcement.rs');
expectIncludes(topRightStore, 'ads: []', 'src/stores/useTopRightAdStore.ts');
expectIncludes(sponsorStore, 'sponsorModule: null', 'src/stores/useSponsorStore.ts');
expectExcludes(topRightStore, 'topRightAdService', 'src/stores/useTopRightAdStore.ts');
expectIncludes(topRightStore, 'localStorage.removeItem', 'src/stores/useTopRightAdStore.ts');
expectExcludes(sponsorStore, 'sponsorService', 'src/stores/useSponsorStore.ts');
expectExcludes(desktopAnnouncement, 'sponsor_route_sync::sync_sponsor_routes(&sponsors)', 'src-tauri/src/modules/announcement.rs');
expectExcludes(apiKeyLinks, 'register?aff=cockpit', 'src/utils/apikeyFunLinks.ts');
expect(/function isApiKeyFunCampaignActive\(\): boolean \{\s*\/\/[^\n]*\n\s*return false;\s*\}/.test(apiKeyCampaign), 'APIKEY.FUN promotion was re-enabled');
expect(!/\?aff=/i.test(apiKeyCampaign), 'APIKEY.FUN campaign contains a referral link');

if (failures.length > 0) {
  console.error('Clean edition guard failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Clean edition guard passed for v${packageJson.version}.`);
