# Deployment, rollback & git-history rules — Chirag's Toolbox

## The one rule

**GitHub Pages serves `main` directly, so every push to `main` IS a deployment.**
There is no staging step. Nothing reaches `main` without a green CI run on the
branch first, and the release checklist below is followed every time.

## Release checklist (every release)

1. Branch work (`feature/v1.x.y` / `fix/...`) is complete; `npm test` and
   `npm run test:browser` pass locally; `node tools/benchmark.mjs` re-run and
   compared with the previous baseline in `benchmarks/`.
2. `node tools/generate-manifest.mjs` re-run; `git diff` shows only intended
   files; offline pack verifies in Settings → Offline.
3. Push the branch in **small batches** (the integration 403s on large
   batches; a 17-file batch failed in v1.3.1). Verify every pushed file
   byte-for-byte via `raw.githubusercontent.com` SHA-256.
4. Open a PR to `main`. Wait for CI green (see below). Merge **on GitHub**
   (merge commit, never squash, never force-push). Never merge a PR whose CI
   did not run.
5. After Pages propagates (~30–45 s; deletions can take a couple of minutes):
   `node tools/verify-live.mjs --expect <version>` — must print OK before the
   release is announced as live.
6. Tag the release (`v1.x.y`) only after step 5 passes.

## CI (GitHub Actions)

Workflow: `.github/workflows/toolbox-tests.yml`. Triggers: push to `main`,
`feature/**`, `fix/**`, tags `v*`; PRs to `main`; manual dispatch.
Concurrency cancels a superseded run on the same ref. The job runs the
manifest check, the fake-merge guard, the payload-budget gate
(`tools/check-payload.mjs`, < 550,000 B), the regression suite and the
Playwright browser tests.

**The workflow file itself cannot be pushed by the GitHub integration**
(403 "Resource not accessible by integration" — confirmed v1.1.1 and v1.3.1,
and re-confirmed 6 Dec 2026: the integration exposes 46 MCP tools and none
of them is a git-data tool — no create-commit-with-parents, no create-tree,
no update-ref, no create-blob — so there is no supported path to write a
`.github/workflows/*` file or to fabricate a merge commit. `push_files` and
`create_or_update_file` share the same app token and the same permission
boundary, so the 403 applies to both. A `gh` CLI login with a personal
access token would be another path, but no token is available to the agent
and none is requested here.) The branch carries the exact new content
(SHA-256 `65fe0f9f39bf6110a71fa72bf7e01ef78ae2223764f0c58076f40010c09ae93d`,
70 lines, commit `5446b6d`); it must be applied by hand, in one of two ways:

**Path A (preferred) — apply it to the feature branch, so CI runs on the PR:**
1. On GitHub, switch to the `feature/v1.3.5` branch and open
   `.github/workflows/toolbox-tests.yml` (it still shows the OLD content
   there, because the integration could not push the new file).
2. Edit (pencil icon), select-all + delete, paste the exact content from
   the branch's local copy (`feature/v1.3.5`, same path — or the raw file
   after the branch is pushed, excluding this one file).
3. Commit with message `ci: run tests on main, feature/fix branches, tags`
   and choose **"Commit directly to the `feature/v1.3.5` branch"**.
   GitHub creates a real commit on the branch.
4. Open the PR's Checks tab: a workflow run must appear and go green.
   Until then, do NOT claim CI covers the new triggers, and do NOT merge.

**Path B (fallback) — apply it directly to `main` after the PR merges:**
only if Path A is not possible. Same paste, commit directly to `main`
with the same message, then open Actions and confirm a run appears and
goes green. Until then, do NOT claim CI covers the new triggers.

**Merge rule:** the v1.3.5 PR must NOT be merged before EITHER Path A has
run green on the PR, OR the release is explicitly accepted without CI
(Chirag's call, recorded in the PR). A merge with no CI run repeats the
v1.3.4 failure mode, where six direct-push release commits never ran CI.

The same 403 applies to repo creation — never try to create a repo through
the integration.

## Real git history — what went wrong in v1.3.4 and the rules since

The v1.3.4 PR #8 showed a phantom conflict. Audit #1 proved it genuine with
`git merge-tree`: snapshot-push history had produced commits named
"merge main" that recorded **no second parent**, so GitHub computed
merge-base `d839651` while the local base was `9b693da`. The earlier claim
that "GitHub's flag is wrong" was incorrect.

The GitHub integration exposes 46 MCP tools (checked 6 Dec 2026). It has
`push_files`, `create_or_update_file`, `create_branch`, `create_pull_request`,
`merge_pull_request`, `update_pull_request_branch`, `delete_file` — and **no
git-data tool** (no create-commit-with-parents, no create-tree, no
update-ref). Consequences:

- `push_files` creates one linear commit on the branch head. That is fine
  for ordinary work.
- **Never push a commit whose message says "merge" unless it really is a
  merge.** A snapshot commit cannot be a merge. CI enforces this
  (`tools/check-git-history.mjs`): any commit matching /merge/i with fewer
  than two parents fails the build.
- **To bring a feature branch up to date with `main`, use GitHub itself:**
  `update_pull_request_branch` (GitHub creates a real merge commit) or merge
  the PR with `merge_pull_request`. Never simulate the merge locally and push
  the result.
- **To merge a PR, use `merge_pull_request` on GitHub** (merge commit, all
  branch commits preserved, no squash, no force-push). Never "merge" by
  pushing main's content onto the branch or vice versa.
- Branches are never deleted without Chirag's explicit say-so.

## Rollback

- Each release records its rollback point in its report
  (`docs/reports/V1.x.y_REPORT.md` §15): the pre-merge `main` commit.
- **v1.3.5 rollback point (if merged):** pre-merge main `5624c66` (v1.3.4).
  To roll back a merged PR, revert its merge commit on GitHub (or
  `git revert -m 1 <merge-sha>` on a branch + PR). To roll back a direct push
  to `main`, open a PR that restores the pre-push tree — never force-push
  `main`.
- After any rollback, re-run `node tools/verify-live.mjs --expect <version>`
  and confirm the live site reports the rolled-back version before announcing.

## Post-deployment verification

`node tools/verify-live.mjs [--expect <version>]` checks the live site:
`index.html` 200 + readable `APP_VERSION`, `sw.js` VERSION matching it,
manifest valid, and every offline-pack file reachable (200). A failure means
"do not announce the release as live" — investigate first (usually Pages
propagation lag; wait and re-run).

## Version / cache consistency

`APP_VERSION` in `index.html` is the single source of truth: it drives the
cache name (`chirags-toolbox-v<version>`), every versioned asset URL, the
Settings version display and the Check-for-Updates comparison. Bump it in
exactly one place per release, then run `tools/generate-manifest.mjs` so
`sw.js` `VERSION`/`CACHE`/`ASSET_HASHES` and `index.html` `OFFLINE_HASHES`
match. CI fails the build if the manifest step produces a diff.
