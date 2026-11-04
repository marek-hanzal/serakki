# Engine benchmark

Current comparison: sparse structural index carry through Replace, while retaining every outbound claim check. The measured whole-Tick changes are modest; dense P95 improves in both run orders, while its mean improvement is not reproduced by the reversed pair. Earlier matrices and experiments remain in Git history.

Measured: 2026-11-04. Base HEAD: `69fc2734c02465d003185889e41e746e81d2537b`.

Executed-source/workload digest before: `ece51f3d4ccf8537d1dc38dbbd7af54f1b15a5425f82fecd6c4650de9a37515a`; after: `d0f92490f4e9629c829f6cc1a2677706e0d3bbd5acbe1b4a7cf3e229b827d6f9`. These bind the captured working-tree engine bytes, common lockfile, exact runner and process inputs; the base commit alone is not the executable identity. The 437-module graphs differ only in `RuntimeItemIndexFx`, its factory, identity removal, forced removal and delivery reconciliation. The common foreign Atmosphere schema description edit is present in both snapshots. The final source audit checks the complete candidate graph and lock against the measured bytes. A post-measurement lookup-comment clarification rebuilt to byte-identical engine and diagnostic bundles; its source binding was updated without repeating execution. The preserved manifests and `context-doc-rebind.json` record that proof.

Machine: Apple M3 Max, 16 logical CPUs, 48GiB RAM, darwin arm64. Runtime: Node 24.22.1. AC attached throughout. This is a fresh-process Node engine comparison, including canonical validation, atomic commit and public event projection; it does not measure browser/worker IPC, rendering or automatic wall-clock pacing.

## Workload and method

The same three exact 64-Space input JSONs and transaction runner from the previous comparison are used. All authored Item and Space timers/Reactions remain enabled. Background rotation: 5000ms; fixed quantum: 100ms; seed: 998. Each fresh process warms up for 350 steps and measures 700 more: seven warmup and fourteen measured rotations. Activity accounting, final portable State export and progress logging are outside the timed calls. Nothing is subtracted from each complete `advanceRuntimeElapsedFx` call.

| Scenario | World | Current Space |
| --- | --- | --- |
| dense-64 | 64 dense 17×13 boards; 11264 Items initially | Dense board, 176 Items |
| eight-hubs | 8 dense 17×13 hubs, 24 13×11 dungeons, 32 sparse 9×7 areas; 2704 Items | Dense hub, 176 Items |
| small-world-away | 4 17×15, 8 13×11, 12 11×9, 16 9×7 and 24 7×5 boards; 2192 Items | Sparse 7×5 board, 7 Items |

Two processes per stage/case run before→after and then after→before. Percentiles pool 1400 samples per stage/case; these are repeated deterministic workloads, not 1400 independent host trials. Before each pair, thirteen five-second samples establish a 60-second quiet window with aggregate foreign native JS/build-tool CPU ≤75% and no native compiler above 5%. Both adjacent stages are then monitored every five seconds, without an extra gate between them. The policy is declared before execution and selects no pair by latency.

All twelve executions/six pairs are included; none crosses the native contention thresholds. GUI/OS work remains a confound: dense round 1 after reaches 964.2% aggregate external CPU, dense round 2 before 468.0%, and eight-hubs round 1 after 614.5%. These observational shared-desktop measurements establish no isolated-host causal percentage, confidence interval or latency guarantee.

`argc benchmark` with no arguments owns the standard full matrix and replaces this single report. This task instead runs the exact three-case subset through frozen builds of that canonical child runner. The full matrix and its 192-Space extreme were not rerun. Raw manifests, inputs, bundles, samples, State snapshots and telemetry remain in `.out/replace-index/`.

## Whole atomic Tick results

All timings are milliseconds. Negative change means faster; >100ms is the fraction exceeding the fixed-step budget.

| Scenario | Before mean | After mean | Observed change | Before P95 | After P95 | Before P99 | After P99 | Before >100ms | After >100ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 55.696 | 54.763 | -1.67% | 136.09 | 125.77 | 200.24 | 195.35 | 11.1% | 10.5% |
| eight-hubs | 13.324 | 12.786 | -4.03% | 25.99 | 24.17 | 36.95 | 33.05 | 0.0% | 0.0% |
| small-world-away | 3.502 | 3.412 | -2.57% | 11.99 | 11.53 | 20.49 | 20.59 | 0.0% | 0.0% |

| Scenario | Before run means | After run means | Paired mean changes |
| --- | --- | --- | --- |
| dense-64 | 57.046, 54.346 | 55.077, 54.450 | -3.45%, +0.19% |
| eight-hubs | 13.302, 13.346 | 13.095, 12.478 | -1.56%, -6.50% |
| small-world-away | 3.353, 3.651 | 3.320, 3.503 | -0.96%, -4.06% |

Dense individual P95 values are 137.31→125.77ms and 135.74→125.51ms. Its observed maximum falls from 345.80 to 286.53ms, while its reversed mean pair is effectively flat. Both hub and sparse-room mean pairs improve, but by small absolute amounts. Dense P95 still exceeds 100ms; this change establishes no supported-world ceiling or hard timing budget.

Every pair has byte-identical final portable State snapshots, equal world/work counts, and matching all fourteen per-rotation Item/Job/queue/activity/Space-batch/hub-batch censuses. Repeats of each case retain identical final State bytes. Complete intermediate State/event-payload equality was not recorded.

## What changes and what stays complete

- Exact single-deletion and unchanged-prefix append receipts carry sparse held/Delivery ordinals and positive first-ID hints into independent successor cells. The original prepared identity map is used only for membership proof, never for its stale ordinal values. Live introduced IDs detect append collisions; retired base-ID reuse conservatively declines carry. No parent-array chain or Item values are retained.
- Every claim still resolves its current owner/Line and current physical Input capacity, in Runtime order and at the same operation boundary. Missing target hints resolve against the exact current array. Input→Reserved and changed targets under legal same-topology receipts remain current. Aliases and unknown layouts retain ordinary preparation or sequential fallback.
- Structural Job owner/execution membership is prepared only for requested owners, weakly keyed by the exact immutable Jobs array. A missed cohort replaces prior preparation; a subset may reuse it. Historical negative IDs do not accumulate. This lookup is neither a gameplay decision nor evidence of Runtime validity.
- Runtime and State shapes, scheduling, revision entropy, return origins, cleanup/placement order, validation and atomic publication remain unchanged. The pure placement planner still performs no capability work; its executing Fx caller records the append receipt.

The change removes repeated reconciliation preparation, not every linear operation in Replace. Item-array filtering/copying, vacancy reads, ownership/material cleanup and checking every outbound claim still cost work. Other structural mutations without a proven receipt keep the safe fallback.

## Diagnostic scan and phase profiles

One dense profile per stage contains 700 samples and exact final State bytes/world/work/all-block parity with the matching uninstrumented control. Counts cover the Item timer phase, not the whole engine. Spans include their children and instrumentation overhead, in a separate time window; do not add them together or use these profile totals as throughput evidence.

| Work per measured Tick | Before | After |
| --- | ---: | ---: |
| Reconciliation lookup Item rows | 74673.69 | 2.43 |
| Job preparation rows | 9024.18 | 293.39 |
| Full Item-topology preparation rows | 4907.89 | 4907.89 |
| Sparse metadata source entries visited for removal carry | 0.00 | 908.00 |
| Sparse metadata source entries visited for append carry | 0.00 | 901.45 |
| Ordinary unprepared identity scans | 14.11 | 0.00 |
| Sparse hint-miss identity scans | 0.00 | 7.06 |
| Checked outbound claims | 313.62 | 313.62 |
| Identity-removal reconciliation calls | 6.78 | 6.78 |

| Inclusive phase span, ms per Tick | Before | After |
| --- | ---: | ---: |
| Item timers | 17.567 | 14.891 |
| Lifetime Replace | 7.087 | 4.154 |
| Identity-removal reconciliation | 3.024 | 0.563 |

The sparse-carry and topology/hint rows expose work needed to maintain/read the carried preparation, rather than counting only the vanished lookup loops. Input quantities remain freshly computed from current held occurrences. Claim and reconciliation counts must match; no check is dropped or deferred to obtain the result.

## Correctness and validation

Focused checks: 11 files / 36 tests PASS. Affected checks: 173 files / 567 tests PASS. Expanded closing checks: 194 files / 625 tests PASS, including query, location, Counter, Reaction, Condition and lighting consumers. Complete closing `argc typecheck` PASS.

The initial `argc dc` exits 1 on a foreign renderer cycle: `createAtmosphereFogFx → SceneApplication → createAtmosphereFogFx`, outside the owned diff and frozen engine graph. After concurrent changes to that renderer file, the justified closing rerun PASSes (4949 modules / 29758 dependencies). The initial failure and both logs remain in the evidence. No renderer change is included in this commit.

Lint exits successfully with four independently reviewed warnings: reconciliation complexity 46 and its six independent guards, the index's cohesive first-ID/UID guard, and same-topology cell-joining guards. These remain concrete ordered responsibilities; score-only splitting or variant machinery would not clarify them.

One new permanent real-Fx scenario protects replacement compaction/append plus abandoned-child, pinned-predecessor and sibling isolation while asserting actual claim winners. Existing suites retain full-Board placement, transaction rollback and save/load coverage. Temporary evidence compares 2592 direct executions and two 3456-sequence structural variants (24864 domain calls each) against the original engine. It checks exact Runtime/facts/revision order/reference behavior, unchanged inputs, native first-ID/UID lookup and fresh complete populations across absent/lazy/prepared/shared indexes, alias/collision/retired-ID cases, current Input/target changes and pinned branches. The second variant explicitly includes a later duplicate ID with a different definition UID.

Independent read-only review approves the bounded code, contract, permanent-test necessity and maintenance decisions without P1/P2; final report/evidence review is recorded at closure. No full permanent-suite, browser/Electron gameplay, platform, packaging, hosted or release validation is claimed. Foreign renderer/Mini/build work remains outside this commit. Temporary probe source files are archived then removed; frozen builds and raw evidence stay under `.out/replace-index/`.
