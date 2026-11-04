# Engine benchmark

Final follow-up in this optimization round: use already-prepared held membership to discover an owner's buffered Input roots. The round ends with this bounded change. Earlier matrices and comparisons remain in Git history.

Measured: 2026-11-04. Base HEAD: `5b92e5ff6175c059e9d0db6fd12689785b1e522a`.

Executed-source/workload digest before: `d0f92490f4e9629c829f6cc1a2677706e0d3bbd5acbe1b4a7cf3e229b827d6f9`; after: `b54873717e41cb4e8d7a27e903f369a20ae358d4a0cd0f8d955aca965710fd4b`. These bind captured working-tree engine bytes, common lockfile, exact runner and process inputs; the base commit alone is not the executable identity. The 437-module graphs differ only in `releaseOwnerInputsFx`; the common foreign Atmosphere schema description edit is present in both. Final source/lock audits bind the current candidate to the measured snapshot. A private-array type correction rebuilt to byte-identical engine and phase-profile bundles; source metadata was rebound without repeating throughput execution. `type-rebind.json` and preserved manifests retain the proof.

Machine: Apple M3 Max, 16 logical CPUs, 48GiB RAM, darwin arm64; Node 24.22.1. Power samples record AC at start and finish. This is a Node engine comparison including validation, atomic commit and public event projection, not browser/worker IPC, rendering or automatic wall-clock pacing.

## Scope

Release peeks at the optional existing Item index for its exact immutable Item array. Prepared full or sparse held ordinals provide candidate occurrences in Runtime order. Current scope must still be Input and current owner ID must match; Job/Reserved roots and other owners are excluded through the same predicates as before. An absent capability or unknown array scans every Item. No index is built merely to discover an empty buffer.

No cache, index API, Runtime/State/schema/transport field, scheduler or gameplay rule was added. Physical origin resolution, return placement, nested identities, revision entropy, error precedence and atomic publication remain unchanged. The enclosing placement and cleanup work remains complete.

## Workload and method

The same three exact 64-Space input JSONs and canonical transaction runner are retained: seed 998, 5000ms background rotation, 100ms quantum, 350 warmup and 700 measured steps per fresh process. All authored Item/Space timers and Reactions remain enabled. Seven warmup and fourteen measured rotations retain the repeating 700ms Lifetime workload. Accounting, State export and progress logging are outside timed calls; nothing is subtracted from `advanceRuntimeElapsedFx`.

| Scenario | World | Current Space |
| --- | --- | --- |
| dense-64 | 64 dense 17×13 boards; 11264 initial Items | Dense board, 176 Items |
| eight-hubs | 8 dense 17×13 hubs, 24 13×11 dungeons, 32 sparse 9×7 areas; 2704 Items | Dense hub, 176 Items |
| small-world-away | 4 17×15, 8 13×11, 12 11×9, 16 9×7 and 24 7×5 boards; 2192 Items | Sparse 7×5 board, 7 Items |

Two fresh processes per stage/case run before→after and after→before. Percentiles pool 1400 samples per stage/case; deterministic repeated steps are not 1400 independent host trials. Before each pair, thirteen five-second samples establish 60 seconds with aggregate foreign native JS/build tools ≤75% CPU and no native compiler above 5%. Both adjacent stages are monitored every five seconds, with no extra gate between them. A contended pair is retained, excluded in full and retried once; selection is never based on latency. GUI/OS load is recorded rather than excluded. These observational shared-desktop results provide no isolated-host causal percentage, confidence interval or hard latency guarantee.

All 14 completed executions are retained: 12 included and 2 excluded. The excluded small-world-away round-2 pair has before/after means 3.966/3.924ms; its before run records native-tool CPU at 83.5%, so both stages were excluded and repeated after the quiet gate. Included dense baseline runs still have GUI/OS aggregate external CPU up to 339.7% and 336.5%, a confound recorded without exclusion.

`argc benchmark` with no arguments still owns the standard full matrix and replaces this single report. This task runs only the exact three-case subset through frozen builds of that canonical child. The full matrix and its 192-Space extreme were not rerun. Inputs, manifests, raw/excluded runs, State snapshots and CPU telemetry stay under `.out/owner-input-release/`.

## Whole atomic Tick results

Milliseconds; negative change means faster. >100ms is the fraction exceeding the fixed-step budget.

| Scenario | Before mean | After mean | Observed change | Before P95 | After P95 | Before P99 | After P99 | Before >100ms | After >100ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 53.780 | 51.707 | -3.85% | 119.48 | 116.55 | 192.64 | 179.74 | 10.2% | 9.0% |
| eight-hubs | 12.365 | 12.318 | -0.38% | 23.46 | 23.38 | 31.95 | 31.63 | 0.0% | 0.0% |
| small-world-away | 3.813 | 3.766 | -1.23% | 13.42 | 12.93 | 22.78 | 22.07 | 0.0% | 0.0% |

| Scenario | Before run means | After run means | Paired mean changes |
| --- | --- | --- | --- |
| dense-64 | 53.942, 53.618 | 50.183, 53.231 | -6.97%, -0.72% |
| eight-hubs | 12.396, 12.334 | 12.345, 12.292 | -0.41%, -0.34% |
| small-world-away | 3.599, 4.026 | 3.551, 3.980 | -1.32%, -1.15% |

Dense means improve in both orders, with very different paired magnitudes; the hub control is effectively flat. The process pairs and recorded host load bound the interpretation: small absolute shifts are not a universal speedup. Dense P95 still exceeds 100ms, so this change does not establish a supported-world ceiling. Every included and excluded pair retains byte-identical final portable State, equal world/work counts and all fourteen per-rotation Item/Job/queue/activity/Space-batch/hub-batch censuses. Repeated runs of each case retain identical final State bytes. Complete intermediate State/event-payload equality was not recorded.

## Diagnostic work and phase profiles

One dense profile per stage contains 700 samples with exact final State bytes/world/work/all-block parity against the matching uninstrumented control. Counts concern the Item timer phase, not the whole engine. Spans are inclusive, instrumented and from a separate time window; do not add nested spans or treat these times as extra throughput evidence.

| Work per measured Tick | Before | After |
| --- | ---: | ---: |
| Buffer-discovery candidate rows | 76369.92 | 2.43 |
| Release calls using prepared held membership | 0.00 | 6.78 |
| Matching direct Input occurrences | 0.00 | 0.00 |
| Owner-buffer release calls | 6.78 | 6.78 |
| Full Item-topology preparation rows | 4907.89 | 4907.89 |
| Checked outbound claims | 313.62 | 313.62 |

| Inclusive phase span, ms per Tick | Before | After |
| --- | ---: | ---: |
| Owner-buffer release | 0.789 | 0.010 |
| Lifetime Replace | 4.783 | 3.844 |
| Item timers | 16.346 | 15.154 |

Both dense profiles find zero direct Input matches for these release calls: this measures avoiding empty-buffer discovery scans. The matching-Input counter identifies that scope explicitly. Nonempty return behavior is additionally covered by existing identity/subtree/rollback scenarios and the temporary equivalence matrix; this report makes no separate performance claim for a world dominated by held material. The measured optimization removes repeated discovery work, while return placement and every outbound claim check remain complete.

## Correctness and validation

Focused checks: 4 files / 11 tests PASS. Affected checks: 173 files / 567 tests PASS. Closing commands: `argc typecheck` PASS; `argc dc` PASS; Touched-file lint PASS. No new permanent scenario or fixture was added. The existing identity suite now prepares its actual base index before removal; its current assertions exercise nonempty carried-held release, nested identity preservation and transaction rollback. Existing forceRemove and Replace checks retain return ordering, full-Board rejection, defect handling and save/load proof.

Temporary equivalence covers 6048 variants / 13104 domain calls per stage: absent/lazy/full/sparse/shared/unknown index states, reordered arrays, current Input→Reserved/Job or owner changes, expiry, empty/foreign buffers, aliases, explicit/implicit/missing origins and pinned predecessor reuse. Exact outputs, typed failures, defects, event/revision order and reference behavior match the original engine; source inputs remain unchanged and resulting populations match a fresh index.

The initial canonical typecheck rejected an unnecessarily narrow private Input-array annotation. The selected cohort is now typed as ordinary Runtime Items (only IDs are consumed later), with no assertion or changed predicate; the final canonical typecheck passes.

The first auxiliary baseline probe stopped on an existing placement defect from deliberately malformed duplicate-ID data because it initially recorded only typed failures. The harness was corrected to record thrown defects separately; production error handling was untouched. Equivalence was rerun against the final type-corrected source. The failed probe/source/log and final matching evidence remain available.

Independent read-only review approves the small code/contract/existing-test extension without P1/P2; final report/evidence review is recorded at closure. No full permanent-suite, browser/Electron gameplay, platform, packaging, hosted or release validation is claimed. Foreign renderer/Mini/build work remains outside this commit. Temporary probe sources are archived then removed; frozen builds and raw evidence remain in `.out/owner-input-release/`.
