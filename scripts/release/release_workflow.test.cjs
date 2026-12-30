const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const workflowPath = path.join(__dirname, "..", "..", ".github", "workflows", "release.yml");
const workflow = fs.readFileSync(workflowPath, "utf8");
const bash = process.platform === "win32"
  ? path.join(process.env.ProgramFiles, "Git", "bin", "bash.exe")
  : "bash";

function jobBody(name, nextName) {
  const startMarker = `  ${name}:`;
  const start = workflow.indexOf(startMarker);
  assert.notEqual(start, -1, `missing ${name} job`);
  const end = nextName ? workflow.indexOf(`  ${nextName}:`, start + startMarker.length) : workflow.length;
  assert.notEqual(end, -1, `missing ${nextName} job`);
  return workflow.slice(start, end);
}

function shellScripts(job) {
  return [...job.matchAll(/        run: \|\r?\n((?:          .*\r?\n|\r?\n)+)/g)]
    .map((match) => match[1].replace(/^          /gm, "").replace(/\r/g, ""));
}

test("release remains draft until all assets, manifests, and checksums are ready", () => {
  const prepare = jobBody("prepare-release", "build-windows");
  const finalize = jobBody("finalize-legacy-latest", "publish-release");
  const publish = jobBody("publish-release", "update-homebrew-cask");

  assert.match(prepare, /gh release create "\$\{TAG\}" --draft/);
  assert.doesNotMatch(prepare, /--draft=false/);
  assert.doesNotMatch(finalize, /--draft=false/);
  assert.match(publish, /needs:[\s\S]*finalize-legacy-latest[\s\S]*upload-checksums/);
  assert.match(publish, /gh release edit "\$\{TAG\}" --draft=false --prerelease=false --latest/);
});

test("public updater verification and Homebrew run only after publication", () => {
  const publish = jobBody("publish-release", "update-homebrew-cask");
  const homebrew = jobBody("update-homebrew-cask");

  assert.match(publish, /Verify complete published updater state/);
  assert.match(publish, /verify_published_updater_manifests\.cjs/);
  assert.match(homebrew, /needs:[\s\S]*publish-release/);
});

test("every release upload uses the draft-safe retry helper", () => {
  assert.doesNotMatch(workflow, /gh release upload/);
  for (const [job, next] of [
    ["build-windows", "build-macos-aarch64"],
    ["build-macos-aarch64", "build-macos-x86_64"],
    ["build-macos-x86_64", "finalize-legacy-latest"],
    ["finalize-legacy-latest", "upload-checksums"],
    ["upload-checksums", "publish-release"],
  ]) {
    const body = jobBody(job, next);
    assert.match(body, /actions\/checkout@v4/);
    assert.match(body, /actions\/setup-node@v4/);
    assert.match(body, /node scripts\/release\/upload_release_assets\.cjs/);
  }
});

test("Clean builds only Windows and macOS and stages all supported installers", () => {
  assert.match(jobBody("build-macos-aarch64", "build-macos-x86_64"), /runs-on: macos-latest/);
  assert.doesNotMatch(workflow, /build-linux|setup-go/);
  assert.match(jobBody("build-windows", "build-macos-aarch64"), /windows-x86_64-msi,windows-x86_64-nsis/);
  const windows = jobBody("build-windows", "build-macos-aarch64");
  assert.match(windows, /platform: windows-11-arm[\s\S]*target: aarch64-pc-windows-msvc[\s\S]*bundles: nsis[\s\S]*updater_targets: windows-aarch64-nsis/);
  assert.match(windows, /if: matrix.arch == 'x64'[\s\S]*build_windows_portable\.cjs[\s\S]*signer sign --app-version/);
  assert.ok(windows.includes('node scripts/tauri.cjs build --ci --target'));
  assert.ok(jobBody("finalize-legacy-latest", "upload-checksums").includes('verify_reused_windows.cjs release-assets'));
  assert.ok(jobBody("publish-release", "update-homebrew-cask").includes('windows-aarch64-nsis'));
  for (const [job, next, target] of [
    ["build-macos-aarch64", "build-macos-x86_64", "aarch64-apple-darwin"],
    ["build-macos-x86_64", "finalize-legacy-latest", "x86_64-apple-darwin"],
  ]) {
    assert.ok(jobBody(job, next).includes(`node scripts/tauri.cjs build --ci --target ${target}`));
  }
});

test("draft resumption verifies matching source and signed Windows assets before skipping their rebuild", () => {
  const prepare = jobBody("prepare-release", "build-windows");
  assert.match(prepare, /git diff --exit-code "\$\{RESUME_FROM\}" HEAD/);
  assert.match(prepare, /\.isDraft and \.targetCommitish == \$source/);
  assert.match(prepare, /node scripts\/release\/verify_reused_windows\.cjs resume-assets/);
  assert.match(jobBody("build-windows", "build-macos-aarch64"), /reuse_windows != 'true'/);
  const finalize = jobBody("finalize-legacy-latest", "upload-checksums");
  assert.match(finalize, /needs\.build-windows\.result == 'skipped' && needs\.prepare-release\.outputs\.reuse_windows == 'true'/);
  assert.doesNotMatch(workflow, /build-macos-universal/);
});

test("a verified Windows skip cannot silently skip checksums or publication", () => {
  for (const [job, next] of [["upload-checksums", "publish-release"], ["publish-release", "update-homebrew-cask"]]) {
    const body = jobBody(job, next);
    const condition = body.match(/^    if: (.+)$/m)?.[1];
    assert.ok(condition?.includes("!cancelled()"), job);
    const dependencies = ["prepare-release", "finalize-legacy-latest"];
    if (job === "publish-release") dependencies.push("upload-checksums");
    for (const dependency of dependencies) {
      assert.ok(condition.includes(`needs.${dependency}.result == 'success'`), dependency);
    }
    assert.doesNotMatch(condition, /\|\||always\(\)/);
  }
});

function runPublishJob(overrides = {}) {
  const scripts = shellScripts(jobBody("publish-release", "update-homebrew-cask"));
  assert.equal(scripts.length, 2, "expected publication and verification shell steps");
  const result = spawnSync(bash, ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", `
    gh() {
      case "$1 $2" in
        "release view") printf '%s\\n' "$TEST_DRAFT"; return "$TEST_VIEW_STATUS" ;;
        "release edit") echo "EDIT $*"; return "$TEST_EDIT_STATUS" ;;
        *) echo "Unexpected gh command: $*" >&2; return 99 ;;
      esac
    }
    node() { echo "VERIFY $*"; return "$TEST_VERIFY_STATUS"; }
    ${scripts.join("\n")}
  `], {
    encoding: "utf8",
    env: {
      ...process.env,
      VERSION: "1.2.3",
      GITHUB_REPOSITORY: "example/cockpit-tools",
      TEST_DRAFT: "true",
      TEST_VIEW_STATUS: "0",
      TEST_EDIT_STATUS: "0",
      TEST_VERIFY_STATUS: "0",
      ...overrides,
    },
  });
  assert.ifError(result.error);
  return result;
}

test("failed public verification can be retried without republishing the release", () => {
  const first = runPublishJob({ TEST_VERIFY_STATUS: "1" });
  assert.equal(first.status, 1, first.stderr);
  assert.match(first.stdout, /EDIT release edit v1\.2\.3 --draft=false --prerelease=false --latest/);
  assert.match(first.stdout, /VERIFY scripts\/release\/verify_published_updater_manifests\.cjs/);

  const retry = runPublishJob({ TEST_DRAFT: "false" });
  assert.equal(retry.status, 0, retry.stderr);
  assert.doesNotMatch(retry.stdout, /EDIT /);
  assert.match(retry.stdout, /VERIFY scripts\/release\/verify_published_updater_manifests\.cjs --version 1\.2\.3 --repo example\/cockpit-tools/);
  assert.match(retry.stdout, /--legacy/);
});

test("verification failure still fails a retry of an already public release", () => {
  const result = runPublishJob({ TEST_DRAFT: "false", TEST_VERIFY_STATUS: "1" });
  assert.equal(result.status, 1, result.stderr);
  assert.doesNotMatch(result.stdout, /EDIT /);
  assert.match(result.stdout, /VERIFY /);
});

test("release lookup and publication failures stop before public verification", () => {
  for (const overrides of [
    { TEST_VIEW_STATUS: "1" },
    { TEST_EDIT_STATUS: "1" },
    { TEST_DRAFT: "null" },
  ]) {
    const result = runPublishJob(overrides);
    assert.equal(result.status, 1, result.stderr);
    assert.doesNotMatch(result.stdout, /VERIFY /);
  }
});
