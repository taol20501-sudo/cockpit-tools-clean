const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Normalize only known promotional differences, then perform a real three-way
// merge. Unrelated overlapping edits still fail and require human review.
function normalize(text, file) {
  const value = text.replace(/\r\n/g, '\n');
  if (/^README(?:\.en|\.pt-br|\.ko)?\.md$/.test(file)) {
    const stripped = value.replace(/^## (?:Sponsors|赞助商|Patrocinadores|Sponsor|☕ 赞助项目|Patrocínio|스폰서|후원)[ \t]*\n[\s\S]*?(?=^## |^<a name="quick-start">|$(?![\s\S]))/gm, '');
    if (!stripped.startsWith('<h1 ')) return stripped;
    // v1.7 uses a compact HTML header and a common desktop package table.
    // Leave upstream credit links alone outside the header and downloads.
    return stripped.replace(' Cockpit Tools</h1>', ' Cockpit Tools Clean</h1>')
      .replace(/^[^\n]*alt="GitHub (?:stars|downloads|release|issues)"[^\n]*$/gm,
        line => line.replaceAll('jlcodes99/cockpit-tools', 'taol20501-sudo/cockpit-tools-clean'))
      .replaceAll('github.com/jlcodes99/cockpit-tools/releases', 'github.com/taol20501-sudo/cockpit-tools-clean/releases')
      .replace(/^\| Linux \| [^\n]*\.AppImage[^\n]*\n/gm, '')
      .replace(/^<details>\n<summary>[^\n]*Homebrew[^\n]*\n[^<]*?brew tap jlcodes99\/cockpit-tools[^<]*?<\/details>\n\n/gm, '');
  }
  if (file === 'src/utils/apikeyFunLinks.ts') {
    return value.replace(/(export const APIKEY_FUN_REGISTER_URL = 'https:\/\/apikey\.(?:fun|fan))\/register\?aff=[^']*(';)/g, '$1$2');
  }
  if (file === 'src/utils/apikeyFunLinks.test.ts') {
    return value.replace(/(['"]https:\/\/apikey\.(?:fun|fan))\/register\?aff=cockpit(['"])/gi, '$1$2');
  }
  if (file === 'src/pages/SettingsPageView.tsx') {
    // Only remove the known upstream about-page credit buttons that Clean
    // replaces with its own feedback link. Attribution remains in NOTICE.
    const cleaned = value.replace(/^[ \t]*<button className="credit-item" onClick=\{\(\) => openLink\('https:\/\/github\.com\/jlcodes99(?:\/cockpit-tools(?:\/blob\/main\/docs\/DONATE\.md)?)?'\)\}>\n[\s\S]*?^[ \t]*<\/button>\s*\n/gm, '')
      .replace('https://github.com/jlcodes99/cockpit-tools/issues', 'https://github.com/taol20501-sudo/cockpit-tools-clean/issues')
      .replace(/(<div className="credits-list">)\n(?:[ \t]*\n)+/g, '$1\n');
    // Clean previously stripped trailing spaces from JSX. Normalize all three
    // inputs so a later control replacement does not conflict with that trim.
    return cleaned.replace(/[ \t]+$/gm, '').replace(/^import \{ ([^\n]+) \} from 'lucide-react';$/m, (line, icons) => {
        const body = cleaned.replace(line, '');
        const names = icons.split(', ').filter((name) => !['Github', 'User', 'Heart'].includes(name) || new RegExp(`\\b${name}\\b`).test(body));
        return `import { ${names.join(', ')} } from 'lucide-react';`;
      });
  }
  throw new Error(`Unsupported Clean text merge path: ${file}`);
}

const readmeRegions = {
  'README.md': { intro: '一款**', install: '安装指南 (Installation)', license: '许可证' },
  'README.en.md': { intro: 'A **universal', install: 'Installation Guide', license: 'License' },
  'README.pt-br.md': { intro: 'Uma **', install: 'Guia de Instalação', license: 'Licença' },
};

function section(text, heading) {
  const start = text.indexOf(`## ${heading}\n`);
  if (start < 0) throw new Error(`Missing README section: ${heading}`);
  const next = text.indexOf('\n## ', start + 4);
  return [start, next < 0 ? text.length : next + 1];
}

// The introduction's branding, platform policy, installation and license
// sections describe this distribution and must remain fork-owned.
function projectReadme(text, template, file) {
  const region = readmeRegions[file];
  if (!region || !template.includes('# Cockpit Tools Clean')) return normalize(text, file);
  text = normalize(text, file);
  template = normalize(template, file);
  const intro = text.indexOf(region.intro);
  const cleanIntro = template.indexOf(region.intro);
  if (intro < 0 || cleanIntro < 0) throw new Error(`Missing README introduction: ${file}`);
  text = template.slice(0, cleanIntro) + text.slice(intro);
  for (const heading of [region.install, region.license]) {
    const [start, end] = section(text, heading);
    const [cleanStart, cleanEnd] = section(template, heading);
    text = text.slice(0, start) + template.slice(cleanStart, cleanEnd) + text.slice(end);
  }
  const platform = template.match(/^\*\*(?:Clean 版发布平台|Clean edition release platforms|Plataformas de lançamento da edição Clean)\*\*.*$/m)?.[0];
  if (platform) text = text.replace(/^\*\*(?:官方支持平台|Officially supported platforms|Plataformas oficialmente suportadas)\*\*.*$/m, platform);
  return text.replaceAll('com.jlcodes.cockpit-tools', 'com.taol20501.cockpit-tools-clean')
    .replaceAll('https://github.com/jlcodes99/cockpit-tools/releases', 'https://github.com/taol20501-sudo/cockpit-tools-clean/releases');
}

function mergeText(base, current, incoming, file) {
  const heading = file === 'README.ko.md' ? '라이선스' : readmeRegions[file]?.license;
  if (heading && (current.includes('# Cockpit Tools Clean') || current.includes(' Cockpit Tools Clean</h1>'))) {
    const upstreamLicense = (text) => {
      text = normalize(text, file);
      const [start, end] = section(text, heading);
      return text.slice(start, end).trim();
    };
    if (upstreamLicense(base) !== upstreamLicense(incoming)) {
      throw new Error(`Upstream license changed; review ${file} before merging`);
    }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-text-merge-'));
  try {
    const files = ['current', 'base', 'incoming'].map((name) => path.join(dir, name));
    [current, base, incoming].forEach((value, index) => fs.writeFileSync(files[index], readmeRegions[file] && current.includes('# Cockpit Tools Clean')
      ? projectReadme(value, current, file)
      : normalize(value, file)));
    const result = spawnSync('git', ['merge-file', '--stdout', ...files], { encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Unresolved Clean text conflict in ${file}`);
    return result.stdout;
  } finally {
    // Only the exact directory just created by mkdtemp is removed.
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    const [base, current, incoming, , file] = process.argv.slice(2);
    const merged = mergeText(...[base, current, incoming].map((name) => fs.readFileSync(name, 'utf8')), file);
    fs.writeFileSync(current, merged);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { normalize, mergeText, projectReadme };
