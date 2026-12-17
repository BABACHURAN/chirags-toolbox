// Dev-only: reject commits whose message claims a merge but which have a
// single parent (a snapshot "merge", not a real merge). The v1.3.4 stuck PR
// (audit #1 Issue 9) was caused exactly by this: snapshot-push commits named
// "merge main" recorded no second parent, so GitHub computed merge-base
// d839651 while the local base was 9b693da and the PR showed a phantom
// conflict. Real merges must come from GitHub itself
// (update_pull_request_branch / merge_pull_request).
//
// Usage: node tools/check-git-history.mjs <range>   (e.g. HEAD~20..HEAD)
// Exits non-zero and names the offending commit(s) when the rule is broken.
// No production dependencies; shells out to git (present in CI runners).
import { execFileSync } from 'node:child_process';

const range = process.argv[2];
if (!range) {
  console.error('usage: node tools/check-git-history.mjs <git-range>');
  process.exit(2);
}
let log;
try {
  log = execFileSync('git', ['log', '--format=%H %P %s', range], { encoding: 'utf8' });
} catch (e) {
  console.error('check-git-history: could not read range', range, '-', (e.message || e).split('\n')[0]);
  process.exit(2);
}
const bad = [];
for (const line of log.split('\n').filter(Boolean)) {
  const [hash, ...rest] = line.split(' ');
  // parents are the tokens after the hash up to the start of the subject;
  // subjects may contain spaces, so count parents as: all tokens that look
  // like a full 40-hex sha before the first non-sha token.
  const parents = [];
  for (const tok of rest) {
    if (/^[0-9a-f]{40}$/.test(tok)) parents.push(tok);
    else break;
  }
  const subject = rest.slice(parents.length).join(' ');
  if (/merge/i.test(subject) && parents.length < 2) bad.push({ hash, parents: parents.length, subject });
}
if (bad.length) {
  console.error('FAKE MERGE COMMIT(S): message claims a merge but the commit has a single parent:');
  for (const b of bad) console.error(`  ${b.hash} (${b.parents} parent) — ${b.subject}`);
  console.error('Use GitHub update_pull_request_branch / merge_pull_request for real merges; never push a snapshot named "merge ...".');
  process.exit(1);
}
console.log(`check-git-history: OK (${log.split('\n').filter(Boolean).length} commit(s) in ${range}, no fake merges)`);
