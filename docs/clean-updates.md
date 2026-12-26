# Clean edition updates

This document describes the fork-specific automation; upstream release instructions
do not override these Clean safeguards.

- `Sync Upstream` checks the upstream latest stable release tag every three hours
  (GitHub schedules may be delayed). Unreleased changes on upstream main are
  picked up when upstream publishes a stable release.
- It merges upstream code, preserves the Clean application identity and updater
  public key, and runs `scripts/verify-clean-edition.cjs` before pushing.
- The scheduled merge preserves Clean's GitHub workflows, composite actions and
  release workflow tests. Review upstream CI changes separately before porting them.
- Known sponsor sections in the top-level READMEs and referral parameters in
  the APIKEY registration constant are normalized before a three-way merge.
  Upstream domain changes and ordinary documentation changes still merge.
  Clean branding, supported platforms, installation and license sections are
  preserved. The settings credit-button block and referral test assertions are
  normalized while retaining new settings and provider routing behavior.
  Disabled sponsor/advertisement stores remain Clean-owned. These rules replay
  the September 2026 conflicts in regression tests; unrelated conflicts still stop.
- All `gh` operations in the sync job use `GH_REPO: ${{ github.repository }}`.
  The release dispatch also explicitly passes that repository. Without this,
  GitHub CLI may resolve a fork to its parent, incorrectly inspect the original
  project's releases or try to dispatch its workflow.
- A release is complete only when its current manifest points to this Clean tag
  and all updater installers, signatures, target manifests and checksums exist.
  A matching version number alone is insufficient.
- The release stays in draft while packages and checksums are built. After
  publication, the workflow verifies the same public URLs used by the app.
- A missing release triggers `Release` on Clean main unless main already
  has an active release run. For a failed draft on exactly the same commit,
  scheduled sync retries failed jobs only (up to twice within six days).
  It starts a fresh build after that or when the commit changes. A published
  release that fails validation requires review and is never overwritten.
  The workflow builds and uploads installers;
  maintainers do not need to download, extract or re-upload upstream installers.
- Starting with v1.3.61, only Windows EXE/MSI and macOS packages are published.
  Starting with v1.6.6, the two architecture-specific macOS builds replace the
  redundant universal archive. Both macOS update targets remain supported.
  From v1.6.9 Windows ARM64 receives its own NSIS installer and updater
  manifest. The signed x64 portable ZIP is for manual extraction only. It
  must never be used as the update payload for an installed application.
  Linux packages and Linux updater entries are omitted; historical releases remain intact.
  Retain signatures, target manifests and checksums: they support secure automatic updates.
  Packages are built from Clean source using the existing repository signing secrets.
  Never commit or print the private signing key.
- Each Release ends with the original project attribution, unofficial modified
  edition notice and license information. Keep LICENSE and NOTICE intact.
- If macOS runners are unavailable after Windows packages have been uploaded,
  a manual release can resume the existing draft with `resume_windows_from`
  set to its source commit. The workflow checks the source diff and verifies
  the Windows installer signatures before allowing reuse.

## Recovery

1. Inspect the failed step under Actions → Sync Upstream or Release.
2. For a merge conflict, resolve it locally; port Clean changes when upstream moves
   a component to a new file. Never automatically accept all upstream changes.
3. Run the Clean guard, merge/release regression tests, frontend tests and build.
4. Push the validated merge to Clean main, then manually run Sync Upstream.
5. Wait for Publish verified Clean release in the Release workflow to succeed.
   Expand all assets to
   find Windows `*_x64-setup.exe` (the `.exe.sig` file is not an installer).

The automation deliberately stops on conflicts or failed Clean safeguards.
That protects the no-ad edition; it cannot guarantee unattended merges after
every future upstream refactor.
