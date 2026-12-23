const fs = require('node:fs');

// gh run list returns the newest run first. Never revive an older run after
// a new attempt has taken ownership of a draft, even at the same commit.
function planRecovery({ runs, release, tag, head, now = Date.now() }) {
  if (runs.some((run) => run.status !== 'completed')) return 'busy';
  if (!release) return 'fresh';
  if (release.tagName !== tag || release.isDraft !== true) return 'review';
  const latest = runs[0];
  if (!latest || latest.headSha !== head || release.targetCommitish !== head ||
      latest.event !== 'workflow_dispatch' || latest.conclusion !== 'failure') return 'fresh';

  // Release metadata is kept for seven days. Leave time for the builds, and
  // fall back to a fresh build after two partial retries.
  const age = now - Date.parse(latest.createdAt);
  if (!(age >= 0 && age < 6 * 86400000) || ![1, 2].includes(latest.attempt)) return 'fresh';
  if (!Number.isSafeInteger(latest.databaseId) || latest.databaseId <= 0) throw Error('Bad release run ID');
  return String(latest.databaseId);
}

if (require.main === module) {
  const [runsFile, releaseFile, tag, head] = process.argv.slice(2);
  const runs = JSON.parse(fs.readFileSync(runsFile, 'utf8'));
  const release = fs.existsSync(releaseFile) ? JSON.parse(fs.readFileSync(releaseFile, 'utf8')) : null;
  console.log(planRecovery({ runs, release, tag, head }));
}
module.exports = { planRecovery };
