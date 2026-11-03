# Engine benchmark

The latest focused 64-Space comparison is [the shared-validation-index follow-up](#shared-validation-item-indexes-64-space-follow-up). The older full matrix below predates this optimization; its 192-Space case was not rerun.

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

## Shared validation Item indexes: 64-Space follow-up

Base HEAD: `7cc87e6741a26c8cbae465493f0f5301720be773`; before/after engine snapshots include working-tree changes. Before executed-source/workload digest: `e649602b8e94d61a1433ed4469feb18ae72c0e1ec63bd132a5b1561fbc2051aa`. After digest: `93505620e637baeec882ac34e264d55748e5f81debe587d879d0f81c7d25ba5c`.

One fresh exact-candidate preparation now supplies first-ID lookup and ordered Input, outbound-Delivery and Job-material cohorts to all three production checkers. Owner lookup is omitted when no check needs it; empty cohorts return without preparing their former local maps. Job validation keeps actual Item references instead of allocating one indexed occurrence bucket per world Item. Malformed consumed-tree diagnostics still prepare a complete occurrence index once, only when needed, retaining duplicate identities and Runtime order.

Preparation is not retained across passes and does not trust execution-topology receipts to certify their own mutations. Standalone checkers prepare their own metadata; supplied metadata for another exact Runtime is replaced. Gameplay, save format, entropy, scheduler, Space behavior and the existing atomic publication boundary are unchanged.

Two fresh processes per stage/case; first order before→after, then reversed. Each has 350 warmup and 700 measured real atomic Ticks, five-second rotation, 100ms quantum and seed 998. Both stages run byte-identical input JSONs and the same benchmark harness. The worlds retain Item mechanics and the five Space Interval alternatives/five Reactions plus the previously added one-shot Lifetime. No 192-Space case was executed.

Machine: Apple M3 Max, Node 24.22.1, Effect 4.0.5, AC throughout. Ordinary desktop applications remained running. These are observed two-round timings, not confidence intervals or a latency guarantee. All values below are milliseconds; percentiles pool 1400 measured Ticks per stage/case.

| Scenario | Before mean | After mean | Change | Before P95 | After P95 | Before P99 | After P99 | Before >100ms | After >100ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 63.038 | 61.948 | -1.73% | 160.08 | 161.70 | 260.17 | 251.00 | 14.4% | 14.6% |
| eight-hubs | 16.190 | 15.186 | -6.20% | 33.01 | 30.76 | 46.60 | 45.34 | 0.0% | 0.0% |
| small-world-away | 4.249 | 3.935 | -7.38% | 13.62 | 13.31 | 26.14 | 26.12 | 0.0% | 0.0% |

| Scenario | Before run means | After run means |
| --- | --- | --- |
| dense-64 | 61.976, 64.101 | 60.668, 63.228 |
| eight-hubs | 16.588, 15.792 | 14.947, 15.425 |
| small-world-away | 4.283, 4.215 | 4.089, 3.782 |

All six before/after pairs retained exact world and final portable State hashes, all work counts and all 14 per-rotation Item/Job/queue/work/Space-batch/hub-batch summaries. Repeats also retain identical final State hashes. Full intermediate State/event payload equality was not recorded.

### Separate diagnostic validation profiles

Each instrumented profile has 700 samples and exact State/world/work/block parity with its matching uninstrumented control. These profile timings are not a throughput comparison. Production-check totals include the new shared preparation, rather than treating moved cost as removed cost. Child checker spans are inside validation; do not add them to that parent.

| Scenario | Validation before | Validation after | Three checks before | Preparation + three checks after |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 10.906 | 9.494 | 4.831 | 3.219 |
| small-world-away | 1.269 | 1.048 | 0.690 | 0.458 |

The after profile observes 700 calls at the canonical preparation callsite per case. The source wiring and exact-Runtime guards establish reuse by the three checkers; this counter is not an instrumentation census of every standalone factory import. In these benchmark worlds the Input cohorts are empty, so Input-only time becomes nearly zero while the shared preparation still pays for owner lookup needed elsewhere.

Validation: 179 affected test files / 581 tests PASS, including existing duplicate/cycle/ordered-diagnostic/collection-read proofs and one added stale-candidate regression. Selected source and test graphs compile with the actual repository tsconfig options and unused checks: 215 and 529 transitive source files, zero diagnostics. Independent read-only review found no P1/P2; native location dispatch and guard/complexity warnings were reviewed.

The complete repository gate is not green: at validation time the concurrent Three renderer rewrite produced 305 TypeScript diagnostics outside this change and two unresolved renderer-test imports in Dependency Cruiser. Those files were not repaired or included in this scope. No full-suite, application packaging, hosted/UI or release validation is claimed.

Frozen before/after and profile bundles, shared runner, exact input JSONs, raw samples, source hashes, before/after State snapshots, supplementary profile input/world checks, CPU telemetry and review remain under `.out/validation-index/`. The older full matrix above predates this optimization and retains its original source attribution.
