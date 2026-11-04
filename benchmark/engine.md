# Engine benchmark

The latest focused 64-Space comparison is [the delivery reconciliation follow-up](#delivery-reconciliation-follow-up-referenced-owner-preparation). It reduces unused preparation allocations, with no demonstrated whole-Tick latency improvement. The committed validation indexes and Item timer cleanup remain in place, alongside the original queue implementation. The older full matrix below predates these optimizations; its 192-Space case was not rerun.

Recorded: 2026-11-03T13:53:27.357Z

Base HEAD: `ccbf968153eed5ccde0313835cf6705ca5f0ac38`. Engine-source/executed-workload digest: `2cb4d399ca63d9b61cc302281f6eaa1726ebd5f2e35bc58b5136b1cc6d78ae4f`. Minified runner SHA-256: `9533f8fa891c27e231e4c940c6bb4023f80afc42aac95dd3e6098510d2fee96d`.

Machine: Apple M3 Max; 16 CPUs; 48 GiB; darwin arm64 27.0.0. Now drawing from 'AC Power'  -InternalBattery-0 (id=26476643)	77%; AC attached; not charging present: true

Runtime: v24.22.1. Background rotation: 5000 ms. Fixed quantum: 100 ms. Seed: 998.

Run `argc benchmark` with no arguments. It replaces this report only after every scenario succeeds. Raw inputs, samples, blocks and logs stay in `.out/engine-benchmark/`.

## Method

Each scenario runs in a fresh Node process using the same minified current-source runner. It admits the authored Config, starts the canonical Runtime, seeds ordinary queue intents, warms up for seven complete background rotations, then measures fourteen more rotations. Seven visits cover the longest repeating Lifetime (700 ms at one 100 ms visit per rotation). Each timed sample calls the real serialized `advanceRuntimeElapsedFx` for exactly one quantum, including validation, atomic commit and public event projection. Nothing is subtracted from these calls. Census, activity accounting and progress logging occur outside the timed samples and remain in the total process time.

This is a Node engine benchmark, not a DedicatedWorker/client round-trip, Pixi, UI or automatic wall-clock pacing benchmark. Do not compare its absolute times with earlier browser measurements. Source hashes identify revisions; compare matching workload hashes and machine/toolchain conditions through Git. Startup includes process/module startup, Config validation, world creation and initial queue admission; total includes startup, warmup, measured calls, accounting and shutdown.

The digest binds engine bytes captured while bundling, the lockfile, synthetic template and exact process-input JSON hashes. It identifies the executed engine and admitted workload, including working-tree changes; it does not claim to fingerprint the already-loaded host/report implementation. Raw manifest and inputs retain the complete evidence.

## Timings

All timings are milliseconds. >100 ms is the fraction of measured calls exceeding the fixed-step budget.

| Scenario | Spaces | Items / active | Current board / Items | Startup | Mean | P50 | P95 | P99 | Max | >100 ms | Total |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 64 | 11264 / 5632 | 17×13 / 176 | 407.0 | 71.0 | 55.6 | 165.4 | 269.7 | 435.9 | 17.7% | 73608.0 |
| eight-hubs | 64 | 2704 / 944 | 17×13 / 176 | 216.1 | 17.4 | 15.4 | 31.2 | 44.9 | 51.7 | 0.0% | 18958.4 |
| eight-hubs-away | 64 | 2704 / 944 | 9×7 / 9 | 205.1 | 7.6 | 5.3 | 18.7 | 29.6 | 36.1 | 0.0% | 8266.3 |
| eight-hubs-colliding | 64 | 2704 / 944 | 9×7 / 9 | 210.3 | 7.4 | 4.9 | 11.2 | 77.7 | 201.4 | 0.6% | 8074.4 |
| five-hubs | 64 | 2030 / 725 | 17×13 / 176 | 184.3 | 14.2 | 12.7 | 25.4 | 34.9 | 43.8 | 0.0% | 15526.1 |
| small-world | 64 | 2192 / 744 | 17×15 / 204 | 217.9 | 18.0 | 15.9 | 33.0 | 42.2 | 76.3 | 0.0% | 19656.8 |
| small-world-away | 64 | 2192 / 744 | 7×5 / 7 | 209.2 | 7.9 | 6.0 | 17.1 | 31.9 | 38.5 | 0.0% | 8365.8 |
| dense-192 | 192 | 33792 / 16896 | 17×13 / 176 | 1625.7 | 438.2 | 316.0 | 1186.8 | 1852.0 | 2871.4 | 99.0% | 430929.2 |

## Batch distribution and hash collisions

The production scheduler keeps stable hash slots, so equal visit frequency does not imply equal batch sizes. Batch size includes the current Space exactly once. Histograms show background Spaces → steps in one complete rotation. A heavy hub means authored occupancy ≥75% and active fraction ≥50%; hub counts exclude the current Space. Selection is read with the real scheduler before each timed call, outside its measured duration.

| Scenario | Mean / max batch | Background Space histogram | Background hubs | Max hubs together | Hub histogram |
| --- | ---: | --- | ---: | ---: | --- |
| dense-64 | 2.3 / 6 | 0 → 18, 1 → 15, 2 → 9, 3 → 5, 5 → 3 | 63 | 5 | 0 → 18, 1 → 15, 2 → 9, 3 → 5, 5 → 3 |
| eight-hubs | 2.3 / 6 | 0 → 18, 1 → 15, 2 → 9, 3 → 5, 5 → 3 | 7 | 1 | 0 → 43, 1 → 7 |
| eight-hubs-away | 2.3 / 6 | 0 → 18, 1 → 15, 2 → 10, 3 → 3, 4 → 1, 5 → 3 | 8 | 1 | 0 → 42, 1 → 8 |
| eight-hubs-colliding | 2.3 / 11 | 0 → 20, 1 → 15, 2 → 9, 3 → 2, 4 → 1, 5 → 2, 10 → 1 | 8 | 8 | 0 → 49, 8 → 1 |
| five-hubs | 2.3 / 6 | 0 → 18, 1 → 15, 2 → 9, 3 → 5, 5 → 3 | 4 | 1 | 0 → 46, 1 → 4 |
| small-world | 2.3 / 6 | 0 → 18, 1 → 15, 2 → 9, 3 → 5, 5 → 3 | 3 | 1 | 0 → 47, 1 → 3 |
| small-world-away | 2.3 / 6 | 0 → 18, 1 → 15, 2 → 10, 3 → 3, 4 → 1, 5 → 3 | 4 | 1 | 0 → 46, 1 → 4 |
| dense-192 | 4.8 / 12 | 0 → 3, 1 → 5, 2 → 7, 3 → 9, 4 → 11, 5 → 5, 6 → 3, 7 → 4, 8 → 1, 11 → 2 | 191 | 11 | 0 → 3, 1 → 5, 2 → 7, 3 → 9, 4 → 11, 5 → 5, 6 → 3, 7 → 4, 8 → 1, 11 → 2 |

The colliding case retains the eight-hub layout and moves only the eight hub definition identities to names that collide at the 5000/100 policy. The runner verifies all eight really share one slot; a cadence change requires refreshing those fixture IDs. It is an adversarial scheduling case, not a bit-identical RNG/workload pair with the ordinary eight-hub case. P99 and the groups below expose spikes that P95 can miss when a heavy slot occurs only once per rotation.

| Scenario | Background hubs in step | Samples | Mean | P95 | P99 | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 0 | 252 | 41.9 | 83.9 | 101.2 | 108.2 |
| dense-64 | 1 | 210 | 67.0 | 118.9 | 157.0 | 170.7 |
| dense-64 | 2 | 126 | 87.7 | 174.2 | 201.6 | 213.8 |
| dense-64 | 3 | 70 | 107.9 | 261.2 | 270.7 | 270.7 |
| dense-64 | 5 | 42 | 153.1 | 401.1 | 435.9 | 435.9 |
| eight-hubs | 0 | 602 | 15.9 | 28.0 | 32.4 | 40.2 |
| eight-hubs | 1 | 98 | 26.9 | 47.4 | 51.7 | 51.7 |
| eight-hubs-away | 0 | 588 | 5.9 | 10.3 | 12.7 | 14.3 |
| eight-hubs-away | 1 | 112 | 16.5 | 31.3 | 32.0 | 36.1 |
| eight-hubs-colliding | 0 | 686 | 5.8 | 10.0 | 12.9 | 14.1 |
| eight-hubs-colliding | 8 | 14 | 84.7 | 201.4 | 201.4 | 201.4 |
| five-hubs | 0 | 644 | 13.5 | 23.2 | 28.3 | 36.3 |
| five-hubs | 1 | 56 | 22.0 | 38.1 | 43.8 | 43.8 |
| small-world | 0 | 658 | 17.3 | 31.3 | 39.4 | 76.3 |
| small-world | 1 | 42 | 29.2 | 50.6 | 56.1 | 56.1 |
| small-world-away | 0 | 644 | 6.9 | 12.5 | 16.6 | 21.5 |
| small-world-away | 1 | 56 | 19.0 | 35.2 | 38.5 | 38.5 |
| dense-192 | 0 | 42 | 166.3 | 303.8 | 383.7 | 383.7 |
| dense-192 | 1 | 70 | 241.5 | 560.7 | 674.5 | 674.5 |
| dense-192 | 2 | 98 | 318.0 | 667.8 | 987.2 | 987.2 |
| dense-192 | 3 | 126 | 380.1 | 935.8 | 1042.6 | 1170.4 |
| dense-192 | 4 | 154 | 455.5 | 1148.4 | 1235.6 | 1269.3 |
| dense-192 | 5 | 70 | 501.0 | 1276.2 | 1396.7 | 1396.7 |
| dense-192 | 6 | 42 | 615.2 | 1629.5 | 1657.0 | 1657.0 |
| dense-192 | 7 | 56 | 659.3 | 1748.6 | 1908.6 | 1908.6 |
| dense-192 | 8 | 14 | 735.1 | 2235.8 | 2235.8 | 2235.8 |
| dense-192 | 11 | 28 | 910.9 | 2728.8 | 2871.4 | 2871.4 |

## Workloads and activity

Hub/away pairs use identical initial worlds and deterministic identity streams; only the current Space differs. World hashes exclude that viewpoint. The sparse rooms intentionally have less activity; movement lanes keep one free cell and couriers retain an output/return cell. Every active room also has five Interval alternatives and five Reactions. Density is authored occupancy, not a promise that every occupied cell is active.

| Scenario | Geometry (rooms × width×height) | Warmup / measured steps | Moves | Completed Jobs | Autofill starts | Expiries | Reaction attempts | Space effects | World hash |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| dense-64 | 64 × 17×13 | 350 / 700 | 33222 | 11845 | 427 | 4746 | 19472 | 1279 | `0957c0684e4fa5ea` |
| eight-hubs | 8 × 17×13, 24 × 13×11, 32 × 9×7 | 350 / 700 | 17430 | 5797 | 299 | 2490 | 10576 | 895 | `646377b22e41e9af` |
| eight-hubs-away | 8 × 17×13, 24 × 13×11, 32 × 9×7 | 350 / 700 | 3024 | 1248 | 128 | 432 | 2176 | 384 | `646377b22e41e9af` |
| eight-hubs-colliding | 8 × 17×13, 24 × 13×11, 32 × 9×7 | 350 / 700 | 3024 | 1248 | 128 | 432 | 2176 | 384 | `1a9be3beea5b612b` |
| five-hubs | 5 × 17×13, 19 × 13×11, 40 × 7×5 | 350 / 700 | 16674 | 5575 | 267 | 2382 | 10025 | 799 | `1be8349ca04a37f9` |
| small-world | 4 × 17×15, 8 × 13×11, 12 × 11×9, 16 × 9×7, 24 × 7×5 | 350 / 700 | 19278 | 6206 | 331 | 2754 | 11449 | 991 | `79e37cbbbca71bae` |
| small-world-away | 4 × 17×15, 8 × 13×11, 12 × 11×9, 16 × 9×7, 24 × 7×5 | 350 / 700 | 2128 | 1060 | 160 | 304 | 2020 | 480 | `79e37cbbbca71bae` |
| dense-192 | 192 × 17×13 | 350 / 700 | 70854 | 26437 | 939 | 10122 | 41616 | 2815 | `fc010b14be17862d` |

- **dense-64:** 64 dense 17×13 rooms; current dense room. Block means: 81.9, 52.6, 58.9, 75.7, 65.5, 51.2, 128.3, 49.6, 61.4, 51.5, 73.6, 47.2, 63.1, 132.8 ms. Surviving Items: 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264.
- **eight-hubs:** 8 dense hubs, 24 dungeons, 32 sparse areas; current hub. Block means: 19.0, 17.3, 17.2, 17.6, 17.8, 15.9, 20.5, 15.5, 17.1, 15.4, 17.1, 15.7, 17.6, 19.8 ms. Surviving Items: 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704.
- **eight-hubs-away:** The same eight-hub world; current sparse area. Block means: 9.8, 6.4, 6.7, 7.3, 8.1, 6.4, 10.4, 5.8, 8.0, 6.0, 7.7, 5.6, 8.2, 9.6 ms. Surviving Items: 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704.
- **eight-hubs-colliding:** Eight heavy background hubs share one hash slot; current sparse area. Block means: 9.3, 6.1, 6.3, 7.2, 8.0, 6.1, 10.6, 5.7, 7.8, 6.0, 7.5, 5.6, 7.8, 9.6 ms. Surviving Items: 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704.
- **five-hubs:** 5 dense hubs, 19 medium areas, 40 small areas; current hub. Block means: 15.5, 13.3, 13.8, 14.2, 14.2, 13.2, 15.7, 13.1, 14.1, 13.1, 14.7, 13.7, 14.5, 15.5 ms. Surviving Items: 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030.
- **small-world:** 4×17×15, 8×13×11, 12×11×9, 16×9×7, 24×7×5; current large room. Block means: 23.1, 17.6, 17.1, 18.3, 18.8, 16.7, 19.4, 16.1, 17.6, 16.2, 17.8, 16.3, 18.2, 19.3 ms. Surviving Items: 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192.
- **small-world-away:** The same mixed-size world; current 7×5 room. Block means: 9.3, 7.3, 7.4, 8.0, 9.8, 7.0, 9.2, 5.5, 7.8, 5.9, 7.4, 6.1, 9.6, 10.0 ms. Surviving Items: 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192.
- **dense-192:** 192 dense 17×13 rooms; reference extreme. Block means: 566.8, 355.8, 223.5, 403.3, 345.4, 247.2, 1070.3, 189.7, 364.2, 297.6, 507.5, 196.5, 341.7, 1024.8 ms. Surviving Items: 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792.

A run fails on domain errors, Reaction cascade rejection, changed population or missing Move, interaction, Job completion, delivery, expiry, Counter, Reaction or Space activity in either seven-rotation measured renewal cycle. Individual blocks may legitimately have no action of one type. Per-rotation job/queue counts, activity and timings are retained in raw JSON; an unchanged Item count alone is not considered a healthy workload. The 192-room case is an explicit extreme, not a supported latency guarantee.

## Item timer follow-up: Lifetime replacement cleanup

**Keep the bounded optimization.** The shared validation indexes from `a08132338791acaffa67efc167cd8bd2ce366f7e` remain in place. The prior queue-lookup trial remains rejected; no queue implementation change is included. This follow-up changes only the shared removal/reconciliation work exercised by Item timers, with no scheduler or gameplay change.

The measured timer cost comes mainly from authored Outcomes. In the refined dense baseline, Item timers take about 25.205ms, including 2.807ms in Line selection and 18.229ms in Outcome application. Lifetime → Replace alone accounts for 13.457ms at 6.78 invocations per Tick. Clock arithmetic is only 0.020ms and clock snapshot copies about 1.021ms; their implementation is unchanged.

The two-module runtime patch:

- Skips consumed/reserved scans only when the exact union of current and captured owned Job IDs is empty, retaining an unchanged Jobs array.
- Checks the captured hard-replacement cell directly with the existing geometry/vacancy owners. The successor still occupies it before reservations and buffers return.
- Prepares reconciliation identity lookup only for outbound and target-owner IDs when no Item topology is prepared. Every occurrence across all scopes is checked for aliasing; referenced aliases retain sequential reads. All Input capacity and Job-closure facts remain complete.

Base HEAD: `a08132338791acaffa67efc167cd8bd2ce366f7e`. Executed-source/workload digest before: `79d485cac76678feab32f7580c1def5a1069939976deb5243f0c714f6bb51b7f`; after: `151a41c27394f27a3f7cef009589950ae9fecb31d6f459f0a151e2abf4d0d1c5`. The frozen 436-module engine graphs differ only in `forceRemoveRuntimeItemFx` and `reconcileOutboundDeliveriesRuntimeFx`. No new runtime module, cache, retained registry, schema or transport field was added.

### Whole atomic Tick comparison

The same three exact 64-Space input JSONs and canonical transaction harness are used: five-second background rotation, 100ms quantum, seed 998, 350 warmup and 700 measured steps per fresh process. Item and Space Interval/Reaction/Lifetime activity remains enabled. Two included processes per stage/case, first before→after and second reversed; percentiles pool 1400 measured samples per stage/case. Apple M3 Max, 16 logical CPUs, 48GiB RAM, Node 24.22.1, AC throughout. No 192-Space run.

These are **observational timings on a shared desktop**, not an isolated-host result or an exact causal percentage. Applications remained running. The CPU gate sampled named-node/bun/vitest load and native TypeScript, rather than every possible tool. Included dense runs still have total-system CPU >300% crossings: round 1 before 2, round 2 after 9 and before 1. The final after run also contains `npm` activity up to 111.2% CPU, outside that named-process classifier. No included process crossed the recorded named-node/native-TypeScript thresholds. System, application and package-manager load remain confounds; there is no confidence interval or latency guarantee.

All values are milliseconds; negative change means faster.

| Scenario | Before mean | After mean | Observed change | Before P95 | After P95 | Before P99 | After P99 | Before >100ms | After >100ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 65.012 | 57.643 | -11.33% | 170.05 | 144.56 | 276.82 | 218.93 | 15.8% | 12.4% |
| eight-hubs | 15.752 | 14.848 | -5.74% | 32.11 | 27.50 | 45.74 | 40.57 | 0.0% | 0.0% |
| small-world-away | 4.137 | 4.148 | +0.26% | 13.79 | 14.36 | 28.09 | 23.74 | 0.0% | 0.0% |

| Scenario | Included before run means | Included after run means |
| --- | --- | --- |
| dense-64 | 61.711, 68.313 | 53.005, 62.281 |
| eight-hubs | 15.757, 15.748 | 15.014, 14.683 |
| small-world-away | 4.161, 4.114 | 4.094, 4.202 |

Both included dense and hub pairs improve in the same direction. The small current room shows no demonstrated whole-Tick benefit. Dense P95 still exceeds the 100ms quantum; this experiment establishes no supported-world latency ceiling.

The final pool contains 12 of 18 completed comparison executions. Both original dense pairs were preselected for replacement under the initial stricter CPU flags. The second replacement pair was also excluded after raw telemetry proved native TypeScript up to 866.9% CPU and other Node work up to 634.3%. Repeatedly selecting chance-zero GUI activity was then rejected: the first replacement pair is retained with its ordinary GUI/OS caveat, and the last replacement pair waits a 60-second native-validation quiet stretch before each stage. This policy clarification is recorded explicitly, rather than presented as the original rule. No pair was selected by its measured speedup.

| Excluded dense pair | Before mean | After mean | Reason |
| --- | ---: | ---: | --- |
| Original round 1 | 68.616 | 59.615 | Initial CPU contention flags |
| Original round 2 | 63.546 | 58.498 | Initial CPU contention flags |
| Replacement round 2 | 61.738 | 54.878 | Native TypeScript / Node validation |

Two earlier interrupted launches are retained separately: one stopped after concurrent renderer dependency retirement changed the root lock, another after CPU saturation. Both frozen engines were rebuilt byte-for-byte identically under the new lock before the final comparison. Both stages therefore bind to the same new lock and unchanged engine dependency footprint; the manifests retain the original lock binding and rebind evidence.

All six included pairs have byte-identical final portable State snapshots, equal world/work counts and matching per-rotation Item/Job/queue/work/Space-batch/hub-batch summaries. Repeats also retain identical final State bytes. Full intermediate State/event payload equality was not recorded.

### Diagnostic phase profiles

Three initial profiles located the heavy path; the six refined before/after profiles each contain 700 samples and exact final State bytes/world/work/block parity with matching uninstrumented controls. Spans are inclusive and have instrumentation overhead, from a different time window than the comparison above. Do not add children to parents or use profile total-Tick timings as throughput proof.

| Scenario | Item timers before | Item timers after | Replace before | Replace after |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 25.205 | 17.951 | 13.457 | 7.285 |
| eight-hubs | 6.152 | 5.004 | 1.817 | 0.969 |
| small-world-away | 0.793 | 0.657 | 0.201 | 0.108 |

| Dense component (nested spans) | Before | After |
| --- | ---: | ---: |
| Replacement cleanup | 12.868 | 6.772 |
| Delivery reconciliation during identity removal | 6.658 | 3.369 |
| Vacancy query | 1.476 | 0.688 |
| Owner Input release | 0.759 | 0.676 |
| Line selection | 2.807 | 2.564 |
| Clock snapshot copies | 1.021 | 0.869 |
| Clock arithmetic | 0.020 | 0.017 |

Before, `replacement-placement` encloses the whole old placement function; after, exact-cell admission has separate geometry and singleton-vacancy reads. The enclosing Replace/cleanup comparisons include both paths. An absent old wrapper is not free moved work. Unchanged selection, clock and Move code may vary through load/heap effects; those differences are not separate code optimizations. The result belongs to the combined patch, not an isolated causal allocation of its three edits.

### Correctness and validation

Focused timer/removal/Replace/delivery checks: 14 files / 50 tests PASS. Affected closing engine checks: 232 files / 752 tests PASS. Complete `argc typecheck` and `argc dc` PASS on the closing tree. Lint has two reviewed reconciliation warnings: complexity 47 and six ordered guards; the function remains one cohesive ordered algorithm, and neither a score-only split nor variant matching clarifies those validations.

One new permanent delivery scenario proves that returning an identity aliased with a Board owner changes what the later claim observes. Existing proofs cover captured ownership, full-Board replacement, material return ordering, save/load, rollback and unexpected defects. Temporary differential evidence matches all 1296 reconciliation executions (including relevant/unrelated aliases, order, closure, capacity and absent/lazy/prepared indexes), checks lazy topology against a fresh index, and verifies 7200 old-search versus exact-cell admission cases. These probes are evidence, not new permanent tooling suites.

Independent read-only review found no P1/P2 and accepted the bounded patch and observational performance interpretation. No complete permanent-suite, browser/Electron gameplay, packaging, hosted or release validation is claimed. Foreign renderer/Mini/build changes remain outside this scope.

Frozen sources/bundles/manifests, accepted and excluded raw results, State snapshots, CPU gates/telemetry, profile samples, differential probes, dependency rebind, superseded policy and review are retained under `.out/item-timers/`. The earlier rejected local queue report is archived there as `initial-benchmark.md`; the prior accepted validation-index report remains in commit `a08132338`. The older full matrix above was not rerun.

## Delivery reconciliation follow-up: referenced-owner preparation

**Keep the bounded reduction in unused preparation allocations; no whole-Tick latency gain is demonstrated.** Each reconciliation still checks every outbound claim against the current draft. It now prepares physical Input counts and Job-closure Sets only for referenced identities, on both prepared and lazy topology paths. All occurrences still contribute to alias detection and relevant capacity; referenced aliases retain sequential reads and writes. One-claim behavior, current owner/Line resolution, claim winner order, revision entropy, return origin and atomic publication remain unchanged. No cross-draft cache, retained registry, deferred reconciliation, scheduler or transport change is included.

Measured: 2026-11-04. Base HEAD: `a6df0cc61692728847c310a65a81f25005f5f504`. Executed-source/workload digest before: `dc92ed332e082e707b163748800c09140f7664c2bfddcb777e9da5a96e7ec0f1`; after: `50c99e80b7fad10a74bc78ff1b2e781bfaefa3334ad23db7534573e20cf5a66f`. The frozen 436-module engine graphs differ only in `reconcileOutboundDeliveriesRuntimeFx`. The final candidate's complete graph and lockfile are rechecked against the measured snapshot at closure.

### Whole atomic Tick comparison

The same three exact 64-Space input JSONs and canonical transaction runner are retained from the Item timer comparison: 5000ms background rotation, 100ms quantum, seed 998, 350 warmup and 700 measured steps per fresh process. All authored Item/Space timers and Reactions remain enabled. Two included processes per stage/case run before→after and then after→before; percentiles pool 1400 samples per stage/case. Apple M3 Max, 16 logical CPUs, 48GiB RAM, Node 24.22.1, AC throughout. No 192-Space run.

All values are milliseconds; negative change means faster.

| Scenario | Before mean | After mean | Observed change | Before P95 | After P95 | Before P99 | After P99 | Before >100ms | After >100ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 58.026 | 58.484 | +0.79% | 143.85 | 140.52 | 214.88 | 212.69 | 12.1% | 11.9% |
| eight-hubs | 14.605 | 14.416 | -1.29% | 27.66 | 27.32 | 40.69 | 39.06 | 0.0% | 0.0% |
| small-world-away | 4.031 | 4.052 | +0.52% | 13.76 | 13.87 | 23.43 | 24.23 | 0.0% | 0.0% |

| Scenario | Included before run means | Included after run means | Paired mean changes |
| --- | --- | --- | --- |
| dense-64 | 62.113, 53.939 | 59.026, 57.943 | -4.97%, +7.42% |
| eight-hubs | 14.366, 14.844 | 14.081, 14.752 | -1.98%, -0.62% |
| small-world-away | 4.023, 4.039 | 4.058, 4.046 | +0.87%, +0.17% |

The reversed dense pair does not reproduce the first pair's improvement. The full-Tick result is effectively flat at this measurement resolution, and dense P95 remains above the 100ms quantum. The small shifts in controls and percentiles establish no general latency or stability improvement.

These are observational measurements on a shared desktop. Before each pair, a 60-second quiet window requires aggregate foreign native JS/build-tool CPU ≤75% and no native compiler above 5%; both adjacent stages are then sampled every five seconds, without an extra gate between them. GUI/OS load is recorded without excluding it: included dense runs still cross 300% aggregate external CPU. This is neither an isolated-host result nor an exact causal percentage or latency guarantee. The policy was declared before these runs; no pair was selected by its speedup.

The final pool contains 12 of 16 completed executions. Both stages of two dense pairs were excluded for native-tool contention, including the favorable first pair. All raw data remain available.

| Excluded dense pair | Before mean | After mean | Reason |
| --- | ---: | ---: | --- |
| Round 1, attempt 1 | 62.124 | 58.474 | Native tools reached 131.8% CPU |
| Round 2, attempt 1 | 61.111 | 108.916 | Native tools reached 245.4% before / 1067.2% after |

All eight completed pairs, including exclusions, have byte-identical final portable State snapshots, equal world/work counts and matching per-rotation Item/Job/queue/work/Space-batch/hub-batch summaries. Repeated runs of each case also retain identical final State bytes. Complete intermediate State/event-payload equality was not recorded.

### What the bounded change actually removes

Two diagnostic dense profiles contain 700 samples each and exact final State bytes/world/work/block parity with their matching uninstrumented controls. Counts below cover reconciliation during the Item timer phase; they are not whole-engine allocation or retained-heap measurements. Timed spans are inclusive, instrumented and from a separate window; they are diagnostic, not additional throughput evidence.

| Preparation or work, per measured Tick | Before | After |
| --- | ---: | ---: |
| Created Job-owner closure Sets | 9024.18 | 0 |
| Prepared physical Input-slot keys | 2.43 | 0 |
| Prepared identity references | 627.12 | 627.12 |
| Scanned Item rows in lookup preparation | 74673.69 | 74673.69 |
| Scanned Job rows in lookup preparation | 9024.18 | 9024.18 |
| Checked outbound claims | 313.62 | 313.62 |
| Identity-removal reconciliation calls | 6.78 | 6.78 |
| Lookup preparation, ms | 2.542 | 1.911 |
| Identity-removal reconciliation, ms | 3.985 | 3.337 |

The baseline creates 6,316,926 unused Job-owner Sets across these 700 Ticks, up to 160,776 in one Tick; the candidate creates none in this workload. Other workloads still prepare Sets and Input counts when referenced owners need them. This exact reduction justifies the small local guard despite the flat whole-Tick measurements. It does not remove the repeated global scans or reduce the number of claims checked. Avoiding those remaining scans safely would need a separate change with proof of structural-index or mutation ownership, rather than skipping checks on unrelated claims without establishing their validity.

A trial of call-local Line-use caching by exact definition object was removed together with its cache-specific test. The baseline profiles attribute only 0.400ms/Tick to all claim Line resolution, and this fixture has distinct courier definitions per Space. No performance comparison of that prototype is claimed. No UID normalization change is included.

### Correctness and validation

Closing focused checks: 10 files / 35 tests PASS. Closing affected checks: 172 files / 566 tests PASS. Complete closing `argc typecheck` and `argc dc` PASS. The initial whole-tree typecheck failed in foreign renderer work, and an auxiliary multi-program type-delta probe exhausted its heap. Both earlier failures remain in the evidence; neither is counted as successful validation. The closing canonical typecheck supersedes them.

Lint exits successfully with two reviewed warnings: reconciliation complexity 45 and six independent guards. The function still owns one ordered reconciliation algorithm; splitting it for the score or treating independent validations as variants would not clarify that flow.

Temporary differential evidence matches all 2592 reconciliation executions, including multiple referenced owners, unrelated Input/Job facts, relevant and unrelated aliases, capacity, closure, reordered Items and absent/lazy/prepared/shared-held-topology indexes. It checks unchanged inputs, result/revision order, reference behavior and resulting population against a fresh index. Existing permanent scenarios cover these boundaries plus Replace cleanup and atomic rejection, so no permanent test was added for a duplicate proof.

Independent read-only review found no P1/P2 in the bounded implementation or performance interpretation and separately verified the source binding, raw comparison results and allocation counters. No complete permanent-suite, browser/Electron gameplay, packaging, hosted or release validation is claimed.

Frozen graphs/bundles/manifests, all comparison results and State snapshots, CPU gates/telemetry, detailed profile counts, temporary differential evidence, discarded prototype and validation logs remain under `.out/delivery-reconcile/`. The older full matrix and the prior Item timer comparison above were not rerun in full. Foreign renderer/Mini/build work remains outside this change.
