# Serakki offline agent workspace

This permanent **transport-only** branch is `agent/workspace-export`.
**Never merge it into main.** Its tree deliberately contains no game code and no
release/check workflows. It exports the real `main`, not this helper branch.

## Contract

A push to this branch starts **Agent workspace export**. Each run fetches main
once, then pins that exact commit for both source and dependencies. A later push
to main does not change the in-flight export. Re-running a job takes a new main
snapshot; artifact names and `identity.txt` disclose the actual source commit.

There is no schedule and no main-push trigger. Reuse a successful, unexpired
artifact for the required main SHA before requesting another export. Artifacts
expire after seven days; the workflow remains available and can regenerate them.

The two separate artifacts contain:

- **Source:** a `.tgz` with the exact shallow/partial `.git` and worktree, complete
  tree manifest, commit/tree identity, sparse rules, lockfile, toolchain and
  SHA-256 checksums. `game/serakki/{artwork,music,image,sfx}` is omitted; all other
  tracked source is retained. No `node_modules` is accepted or archived.
- **Cache:** only npm `_cacache`, plus lockfile, identity, toolchain and checksums.
  Its name is keyed by the complete lockfile SHA-256 and Linux x64. It contains
  neither `node_modules` nor npm config/logs. A second clean `npm ci --offline`
  must succeed before this artifact is published. A dependency failure does not
  hide the already published source artifact.

The runner uses Node 22 and its bundled npm, matching the offline agent's
supported install path. This is a **cache transport**, not Serakki's release
or prescribed validation toolchain. Package versions come from the captured
lockfile; no dependency or lockfile update is performed. Package install scripts,
Electron downloads, game builds, tests, signing and release actions do not run.
The source uses anonymous HTTPS to this public repository; no token or checkout
credential is stored in the archived `.git`. Workflow permission is contents:read.
A future private repository needs an explicitly credential-safe transport change.

## Request through the GitHub connector

The connector currently has no workflow-dispatch action. Use an **empty commit**
to the existing helper branch; never recreate workflows or modify main:

1. `GitHub.fetch` the current `git/ref/heads/main`. Record the desired SHA.
2. Inspect workflow runs with `GitHub.fetch` at
   `https://api.github.com/repos/marek-hanzal/serakki/actions/runs?branch=agent%2Fworkspace-export&event=push&per_page=20`.
   Select `.github/workflows/agent-workspace-export.yml` and inspect its artifacts.
   Reuse a successful matching source export when present.
   Follow pagination when needed; do not use `fetch_commit_workflow_runs`, which
   filters to pull-request runs and misses these push runs.
3. If export is needed, fetch `git/ref/heads/agent/workspace-export`, then fetch
   `git/commits/<helper-head>` to get its tree SHA.
4. Call `GitHub.create_commit` with that **unchanged tree**, the current helper
   head as `parent_sha`, and message `chore(agent): request current main export`.
5. Call `GitHub.update_ref` with `branch_name: agent/workspace-export`, the new commit SHA,
   and `force: false`. On a non-fast-forward conflict, reread the helper ref and
   create a new child; never force-push over another request.
6. Find the exact run via `GitHub.fetch`:
   `https://api.github.com/repos/marek-hanzal/serakki/actions/runs?head_sha=<request-commit>&event=push`.
   The run head SHA is the **helper request**, not the exported source SHA.
7. Use `fetch_workflow_run_jobs`, `fetch_workflow_run_artifacts`, then
   `download_workflow_artifact` for both artifact IDs. Choose a matching attempt;
   a source-only run is not proof that a cache was produced. The download tool
   returns real attachable bytes, not just an unreachable download URL.

If main advanced before the runner fetched it, compare the actual source SHA
with the requested baseline. Record the new baseline or request another export;
never relabel an artifact with a SHA it does not contain. No user upload is needed
while the connector retains repository write and artifact-download access.

## Consume without losing existing work

Verify each artifact ZIP's digest against the GitHub artifact metadata, then its
internal `SHA256SUMS`. Verify source/cache lockfiles are byte-identical and match
the cache name. Extract only to a safe staging location; preserve `.git`, modes,
symlinks and sparse rules from the inner tar. Keep source media exclusions intact.

For a new workspace, use this exact git checkout. For an existing workspace,
inspect dirty state first, preserve local refs/commits, import Git objects and the
new shallow/promisor checkpoint, then advance the clean local main. Do not delete
or replace the workspace or its `.git`, and never overwrite unrelated edits.
Verify HEAD, the full tree SHA, every non-excluded tracked blob/mode, clean status
and `git fsck --full`. Missing excluded media are intentional promisor objects,
not evidence that an unchanged file has been deleted upstream.

Extract `_cacache` into an npm cache directory and run from the captured source:

```sh
npm ci --offline --ignore-scripts --omit=peer --include=dev --include=optional \
  --no-audit --no-fund --cache /absolute/path/to/cache
```

Recheck `package.json` and the lockfile against HEAD. The cache is Linux x64 only
and contains no downloaded Electron executable. Use current `AGENTS.md` and
`Argcfile.sh` for source work and tests; successful export/install is not a green
repository gate. The main source tree does not contain this helper workflow.
