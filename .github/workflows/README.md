# GitHub Actions

This is the workflow map and the decision record for the 2026-10-05 simplification.
Start here before another CI optimization pass. The workflow YAML and
[`Argcfile.sh`](../../Argcfile.sh) describe executable behavior;
[`ARCHITECTURE.md`](../../ARCHITECTURE.md#hosted-validation-and-delivery) owns delivery
boundaries. [`DEVELOPMENT.md`](../../DEVELOPMENT.md) owns operator commands and retry
instructions; [`VERSION.md`](../../VERSION.md#release-commits) owns immutable release
commits and package compatibility. Keep current behavior separate from the dated measurements below.

## Current topology

| Workflow | Admission | Jobs and ownership |
| --- | --- | --- |
| [Checks](repository-checks.yml) | Development-branch pushes for source/test/build/workflow inputs; manual dispatch | 7: Linux App build/source gate, four complete-suite Linux shards, macOS and Windows native-boundary checks. App restores only the authored web project; native checks and shards retain no game tree. |
| [Game](game.yml) | Development-branch pushes for bundled project or compiler inputs; manual dispatch | 1 Linux job. Push validates Serakki then Mini sequentially. Dispatch validates exactly the selected project. Current config and typed resource references are checked; no game output is built. |
| [Dependencies](dependencies.yml) | Relevant dependency/toolchain changes on `main`; manual dispatch | 4 warmers: Linux x64/arm64, macOS arm64, Windows x64. Exact hits use lookup only. |
| [Media cache](media-cache.yml) | Relevant media/conversion/setup changes on `main`; manual dispatch | 3 Linux warmers: Serakki, Mini, Web. All seed original media and prepare the same Build Artwork cache. Custom projects populate original-media cache when used. |
| [Release](release.yml) | Explicit dispatch with an existing immutable tag, normally through `argc release` | 13: one plan, two compile/build prepare jobs, eight native packaging cells, source publication, public Mini publication. Development versions follow the complete release path. |

Development branches own source/test/platform validation. macOS and Windows select
the Vitest `platform` project through `argc test --project platform`; Linux shards
run every project once. `main` seeds caches;
Release verifies the immutable tag against package/lock versions and all tracked
`game/*/project.json` writer stamps before creating its draft. This metadata check
is read-only; hosted jobs never stamp or repair source versions. It then builds,
packages and publishes without rerunning or waiting for branch gates. Tag pushes alone do not start Release.
Web publication runs locally through `argc deploy dev|prod`, independently from
game releases. GitHub Pages and the Website deployment workflow are retired.

Release preparation restores the selected game and authored `game/serakki-web`
source through the same original-media cache action. It compiles each application
mode once and creates fresh canonical game directories. Native jobs consume exact compiled application and game directory handoffs from
that run's unpublished release draft. They stage the transferred game directories
through the repository utility and run `package-*` against the prepared inputs;
packaging verifies the bundle and never invokes application or game compilation.
Publication verifies the complete installer matrix,
deletes internal handoffs, then publishes 12 installers in the source repository.
Public Mini verifies and publishes the same six Mini installer bytes. Run ownership,
integrity checks and immutable published assets remain mandatory.
`build-desktop --mode <mode> --skip-game` compiles each application mode once;
`build-game --project <path>` builds each canonical game once. Native packaging
reuses these exact transferred trees, with an explicit runtime for staging and
compiled metadata for packaging admission.
Release uses no uploaded Actions artifacts; GitHub Releases own game delivery and
Bunny owns static web delivery. Draft assets still carry real storage and transfer work.

## Cache rules

There are no manual cache generations such as `v1`. Keys bind the cache family,
project or platform where relevant, and hashes of actual inputs. Artwork uses
only source identity; website conversion and dependency caches retain their own policies.
The exact formats live in the linked composite actions.

Toolchain setup disables mise hooks so the local postinstall setup cannot run
before dependency cache restore. Cache misses run `argc install`; source/build
gates do not install or run a separate Terraform validation pipeline.

| Cache | Identity and invalidation | Restore and save policy |
| --- | --- | --- |
| [Installed dependencies](../actions/dependencies/action.yml) | `node-modules-<OS>-<arch>-<fingerprint>`. Fingerprint includes normalized manifest/lock, `mise.toml`, the setup action and [normalizer](../actions/dependencies/fingerprint.mjs). Only `package.json.version`, lock root version and lock root-package version are ignored. Dependency versions, install scripts/policy, sorted dependency patch paths/bytes and vendored package archives remain inputs. | Exact restore only. Miss runs `argc install`. Warmers probe without downloading. Test shards and release jobs use `save: false`, avoiding duplicate dependency/toolchain uploads. |
| [Toolchain](../actions/dependencies/action.yml) | `mise-<OS>-<arch>-<hash>` binds root `mise.toml` and the setup action explicitly. | Consumers set up mise before restoring `node_modules`. A warm dependency warmer skips both. The explicit key and order prevent restored dependencies' mise files from affecting toolchain discovery/cache identity. |
| [Original media](../actions/game-source/action.yml) | `source-media-<project>-<hash>` binds Git path, mode and blob identities of flat Artwork/Images AVIF and Music/SFX Ogg bodies. Edit, rename or deletion invalidates the project snapshot. | Exact restore only. Small JSON, sidecars, Notes and other metadata always come from the selected Git checkout. Miss fetches/saves untouched bodies before generated output or version stamping. Warm lookup skips downloading cached bodies. |
| [Artwork](../actions/artwork-cache/action.yml) | Project and authored AVIF source identities. | Exact lookup for warmers; a source-set miss can restore a prior snapshot for the same project. Per-resource input SHA-256 decides reuse; missing derivatives are prepared and the new snapshot is saved. |

Default-branch cache entries are reusable across development branches and release
tags; sibling branch/tag entries are not a shared pool. Dependencies and Media cache
are independent warmers: their first concurrent cold runs can seed a cache consumed
by another job. Lookup hits still perform lightweight checkout/metadata work.

The transport unit for original media deliberately remains one project snapshot.
Derived visuals retain their existing per-resource correctness checks. Adding a
per-resource upload/download orchestration layer would require a measured benefit.

## Accepted tradeoffs

- Seven workflows became six; separate Source and Artwork warmers became one Media
  workflow with three jobs instead of six. Release became 13 jobs instead of 15 by
  combining compilation and canonical packing for each project.
- One Game job removes a second checkout/setup, but extends the critical path.
  Failure in Serakki stops Mini validation in that run. The hosted gate still fails.
- Editing one original media file creates a new whole-project snapshot. JSON/title/
  release-version edits reuse media. This balances invalidation against orchestration
  complexity; it does not minimize every transferred byte.
- Dependency identity is shared and intentionally broad enough to include install
  policy. Website conversion changes bind real owners. Artwork derivatives are a best-effort
  source-hash cache; a future conversion change can discard that cache.
- The repository gate builds the website through its internal build path without a
  second website TypeScript check. Standalone website commands retain their checks.
- The owner accepted balanced simplification rather than maximum tuning. The measured
  warm Website and summed Checks runner time increased. Fewer jobs alone do not prove
  a lower bill or a faster gate. Four test shards and concrete native proofs remain.

## Measurement record — 2026-10-05

Source baseline: `fb393212abda1fffb55e3ac6ace192f5d44f6140` for current Checks;
other available baseline runs are identified individually below. Final workflow
recipe: `e6875c496d9e966ee8da0294c52a6eba7290db90`; version-only release commit:
`a96a8ec0f2ff1cb69a219dc6ec409c28f593818f` (`v0.5.2-dev.2`).

These are individual hosted observations, not statistical benchmarks. Times are
workflow-attempt start to last job completion, including initial job scheduling;
`—` means a comparable measurement was unavailable. Links pin the exact attempt so
later retries do not replace the recorded evidence.

| Path | Before cold | Before warm | After cold | After warm |
| --- | --- | --- | --- | --- |
| Dependencies | [2:19](https://github.com/marek-hanzal/serakki/actions/runs/37227031878/attempts/1) | [0:45](https://github.com/marek-hanzal/serakki/actions/runs/37015871025/attempts/1) | [2:31](https://github.com/marek-hanzal/serakki/actions/runs/37318805648/attempts/1) | [0:44](https://github.com/marek-hanzal/serakki/actions/runs/37318805648/attempts/2) |
| Checks | — | [3:52](https://github.com/marek-hanzal/serakki/actions/runs/37305072097/attempts/1) | [4:01](https://github.com/marek-hanzal/serakki/actions/runs/37317351542/attempts/1) | [3:24](https://github.com/marek-hanzal/serakki/actions/runs/37317351542/attempts/2) |
| Game | — | [0:36](https://github.com/marek-hanzal/serakki/actions/runs/37301806904/attempts/1) | [1:32](https://github.com/marek-hanzal/serakki/actions/runs/37317351390/attempts/1) | [1:06](https://github.com/marek-hanzal/serakki/actions/runs/37317351390/attempts/2) |
| Media | — | — | [4:53](https://github.com/marek-hanzal/serakki/actions/runs/37318809652/attempts/1) | [0:21](https://github.com/marek-hanzal/serakki/actions/runs/37318809652/attempts/2) |
| Website | [2:28](https://github.com/marek-hanzal/serakki/actions/runs/37299722088/attempts/1) | [1:02](https://github.com/marek-hanzal/serakki/actions/runs/37300086889/attempts/1) | [2:25](https://github.com/marek-hanzal/serakki/actions/runs/37317997187/attempts/1) | [1:14](https://github.com/marek-hanzal/serakki/actions/runs/37317997187/attempts/2) |
| Release | — | — | [17:15](https://github.com/marek-hanzal/serakki/actions/runs/37316723814/attempts/1) | [9:36](https://github.com/marek-hanzal/serakki/actions/runs/37319701583/attempts/1) |

Interpretation limits:

- Before Dependencies warm is historical with a different dependency key. Before
  Website cold had warm dependencies and a fallback media snapshot: it was only
  partially cold. The old separate warmers have no joint baseline: available Source
  was [0:57, mixed hits/misses](https://github.com/marek-hanzal/serakki/actions/runs/37290136843/attempts/1),
  Artwork was [5:04, derived cold](https://github.com/marek-hanzal/serakki/actions/runs/37301819274/attempts/1)
  and [0:13 warm](https://github.com/marek-hanzal/serakki/actions/runs/37302441981/attempts/1).
- Before Release has no clean current cold/warm pair. An older
  [10:42 success](https://github.com/marek-hanzal/serakki/actions/runs/36923059472/attempts/1)
  used an older Actions-artifact design. The newer
  [12:43 attempt](https://github.com/marek-hanzal/serakki/actions/runs/37229198027/attempts/1)
  failed source publication with HTTP 404; its [0:26 retry](https://github.com/marek-hanzal/serakki/actions/runs/37229198027/attempts/2)
  reused completed work. Neither is an equivalent baseline.
- Release cold is `v0.5.2-dev.1` at `97391d49cb0f54169dd5e6f3f59b1e4f7b72ea42`,
  before the final mise-before-`node_modules` ordering. On misses the same setup,
  restore and installation operations run, with saving disabled. Warm `dev.2` uses
  the final ordering. The normalized dependency identity survives version stamping;
  the two releases are not identical-code observations.
- Cold scope was controlled by temporarily disabling default-branch warmers and
  clearing the relevant cache scopes. Cache-hit logs determine each job's actual
  warmth; concurrent jobs can seed caches during a cold workflow. Both warmers were
  restored to active state. Lab branch/tag caches were removed after measurement.
- Sum of runner seconds, before warm → after cold / warm: Dependencies
  `103 → 303 / 65`, Checks `903 → 1203 / 1035`, Game `58 → 90 / 61`,
  Website `58 → 140 / 70`. After Media: `354 / 37`; Release: `1998 / 1444`.
  These sums exclude billing rounding and platform multipliers and are not costs.
- A further [warm Game repeat](https://github.com/marek-hanzal/serakki/actions/runs/37317351390/attempts/3)
  took 0:48. The table retains the first warm result rather than selecting the best.

The lab also verified selected-project [Mini dispatch](https://github.com/marek-hanzal/serakki/actions/runs/37320505944/attempts/1)
without a second project validation, and both published releases
[dev.1](https://github.com/marek-hanzal/serakki/releases/tag/v0.5.2-dev.1) /
[dev.2](https://github.com/marek-hanzal/serakki/releases/tag/v0.5.2-dev.2): all eight
native combinations passed; each source release had exactly 12 fully uploaded,
nonempty installers and each public Mini release had six matching SHA-256 digests.
Internal handoffs were absent from published assets. The metadata/digest proof
does not represent a local GUI smoke of every downloaded installer.

[Final Website publication](https://github.com/marek-hanzal/serakki/actions/runs/37319756360/attempts/1)
from `a96a8ec0f` was checked live: `/`, `/license/`, `/privacy/`, `/editor-demo/`
returned exact published HTML, native legal links worked, an unknown route returned
404, and referenced AVIF/social PNG media were served. This additional delivery run
was partly cold for visuals and is not the warm benchmark above.

The closing GitHub inventory snapshot had **14 main cache entries / 3,335,188,222
bytes and 0 Actions artifacts**. This is a dated inventory, not a storage quota or
bill. Focused source-cache regressions (5/5), hosted Checks/Game, workflow lint and
standalone read-only reviews passed. Optional local details are under ignored
`.out/measurements/gha-simplification-20261005/`; this README retains the essential
evidence without requiring that local directory or archived worktree.

## When revisiting

Read current YAML, composite actions and `Argcfile.sh`, then compare actual runs and
cache inventory against this dated record. Reopen a decision when current evidence
shows a correctness gap, material transfer/storage waste, or changed product inputs.
Measure the affected cold and warm paths before changing topology; record the commit,
attempt, exact hits/misses, wall time and runner sum. Preserve immutable published
tags and unrelated cache scopes. Keep accepted tradeoffs explicit when recording a
new measurement; prefer the smallest change with a demonstrated benefit.
