// Resume a draft only after verifying its Windows packages with the Clean updater key.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../../src-tauri/tauri.conf.json');

function verifySignature(publicKey, signature, digest) {
  const key = Buffer.from(Buffer.from(publicKey, 'base64').toString().trim().split(/\r?\n/)[1], 'base64');
  const lines = Buffer.from(signature, 'base64').toString().trim().split(/\r?\n/);
  const signed = Buffer.from(lines[1], 'base64');
  assert.equal(key.length, 42);
  assert.equal(signed.length, 74);
  assert.equal(signed.subarray(0, 2).toString(), 'ED');
  assert.ok(key.subarray(2, 10).equals(signed.subarray(2, 10)), 'Wrong Clean key');
  const publicKeyObject = crypto.createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key.subarray(10)]),
    format: 'der', type: 'spki',
  });
  assert.ok(crypto.verify(null, digest, publicKeyObject, signed.subarray(10)), 'Installer signature invalid');
  assert.ok(lines[2].startsWith('trusted comment: '));
  const comment = Buffer.concat([signed.subarray(10), Buffer.from(lines[2].slice(17))]);
  assert.ok(crypto.verify(null, comment, publicKeyObject, Buffer.from(lines[3], 'base64')), 'Trusted comment invalid');
}

if (require.main === module) {
  const [dir, version] = process.argv.slice(2);
  assert.equal(config.version, version);
  for (const [target, suffix] of [
    ['windows-x86_64-nsis', 'x64-setup.exe'],
    ['windows-x86_64-msi', 'x64_en-US.msi'],
    ['windows-aarch64-nsis', 'arm64-setup.exe'],
    [null, 'x64-portable.zip'],
  ]) {
    const name = `Cockpit.Tools.Clean_${version}_${suffix}`;
    const signature = fs.readFileSync(path.join(dir, name + '.sig'), 'utf8').trim();
    if (target) {
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, `latest-${target}.json`), 'utf8'));
      assert.equal(manifest.version, version);
      assert.equal(manifest.url, `https://github.com/taol20501-sudo/cockpit-tools-clean/releases/download/v${version}/${name}`);
      assert.equal(manifest.signature.trim(), signature);
    }
    const digest = crypto.createHash('blake2b512').update(fs.readFileSync(path.join(dir, name))).digest();
    verifySignature(config.plugins.updater.pubkey, signature, digest);
    console.log(`Verified reusable signed Windows asset: ${name}`);
  }
}
module.exports = { verifySignature };
