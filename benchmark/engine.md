# Engine benchmark

Recorded: 2026-11-03T12:28:08.244Z

Base HEAD: `1906af23b9b04ce6e257e08ca68bb98a5294808f`. Engine-source/executed-workload digest: `7598c2ab5445e4c6a568ee9f1d81c39b2aefe62d5721c25aae527ccc1f61281f`. Minified runner SHA-256: `97d054dc739b6af062a53be8c1172c2fd6bc3108f4ec5af7b0db285c5d76a906`.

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
| dense-64 | 64 | 11264 / 5632 | 17×13 / 176 | 422.1 | 84.3 | 64.9 | 198.3 | 322.1 | 548.2 | 24.9% | 86838.2 |
| eight-hubs | 64 | 2704 / 944 | 17×13 / 176 | 220.5 | 18.7 | 16.4 | 34.5 | 49.4 | 60.4 | 0.0% | 20026.7 |
| eight-hubs-away | 64 | 2704 / 944 | 9×7 / 9 | 228.4 | 8.9 | 6.5 | 20.4 | 34.6 | 41.5 | 0.0% | 9644.4 |
| eight-hubs-colliding | 64 | 2704 / 944 | 9×7 / 9 | 229.9 | 8.8 | 6.2 | 13.2 | 86.5 | 219.5 | 0.6% | 9624.5 |
| five-hubs | 64 | 2030 / 725 | 17×13 / 176 | 212.5 | 15.0 | 13.5 | 27.9 | 34.5 | 45.5 | 0.0% | 16222.7 |
| small-world | 64 | 2192 / 744 | 17×15 / 204 | 207.0 | 18.8 | 16.4 | 34.9 | 44.4 | 60.0 | 0.0% | 19968.9 |
| small-world-away | 64 | 2192 / 744 | 7×5 / 7 | 207.0 | 7.8 | 5.9 | 15.2 | 30.6 | 38.1 | 0.0% | 8472.0 |
| dense-192 | 192 | 33792 / 16896 | 17×13 / 176 | 1645.1 | 471.7 | 335.8 | 1304.9 | 2003.9 | 3170.5 | 100.0% | 486712.0 |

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
| dense-64 | 0 | 252 | 51.7 | 103.0 | 123.9 | 143.6 |
| dense-64 | 1 | 210 | 79.9 | 143.6 | 190.8 | 215.8 |
| dense-64 | 2 | 126 | 104.2 | 223.9 | 239.6 | 252.5 |
| dense-64 | 3 | 70 | 124.2 | 286.5 | 334.1 | 334.1 |
| dense-64 | 5 | 42 | 176.5 | 487.1 | 548.2 | 548.2 |
| eight-hubs | 0 | 602 | 17.1 | 31.1 | 35.8 | 37.5 |
| eight-hubs | 1 | 98 | 28.3 | 51.2 | 60.4 | 60.4 |
| eight-hubs-away | 0 | 588 | 7.1 | 12.0 | 15.0 | 16.5 |
| eight-hubs-away | 1 | 112 | 18.7 | 35.2 | 37.6 | 41.5 |
| eight-hubs-colliding | 0 | 686 | 7.0 | 12.2 | 15.2 | 18.0 |
| eight-hubs-colliding | 8 | 14 | 92.6 | 219.5 | 219.5 | 219.5 |
| five-hubs | 0 | 644 | 14.3 | 25.6 | 31.3 | 34.9 |
| five-hubs | 1 | 56 | 23.0 | 41.5 | 45.5 | 45.5 |
| small-world | 0 | 658 | 18.1 | 33.8 | 38.1 | 44.7 |
| small-world | 1 | 42 | 30.2 | 55.2 | 60.0 | 60.0 |
| small-world-away | 0 | 644 | 6.9 | 12.3 | 15.2 | 22.1 |
| small-world-away | 1 | 56 | 18.0 | 35.7 | 38.1 | 38.1 |
| dense-192 | 0 | 42 | 202.3 | 368.7 | 394.0 | 394.0 |
| dense-192 | 1 | 70 | 276.7 | 453.4 | 684.0 | 684.0 |
| dense-192 | 2 | 98 | 357.6 | 777.9 | 1065.4 | 1065.4 |
| dense-192 | 3 | 126 | 418.9 | 1015.8 | 1174.3 | 1304.9 |
| dense-192 | 4 | 154 | 491.0 | 1222.6 | 1508.3 | 1567.4 |
| dense-192 | 5 | 70 | 536.7 | 1466.5 | 1533.1 | 1533.1 |
| dense-192 | 6 | 42 | 633.5 | 1753.9 | 1980.3 | 1980.3 |
| dense-192 | 7 | 56 | 693.7 | 2003.9 | 2243.4 | 2243.4 |
| dense-192 | 8 | 14 | 700.5 | 2245.0 | 2245.0 | 2245.0 |
| dense-192 | 11 | 28 | 929.6 | 3136.2 | 3170.5 | 3170.5 |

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

- **dense-64:** 64 dense 17×13 rooms; current dense room. Block means: 94.3, 64.9, 69.9, 88.0, 80.4, 64.4, 156.4, 58.5, 71.6, 62.4, 84.5, 56.3, 72.3, 156.9 ms. Surviving Items: 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264, 11264.
- **eight-hubs:** 8 dense hubs, 24 dungeons, 32 sparse areas; current hub. Block means: 20.0, 17.2, 17.2, 18.1, 18.8, 16.6, 21.8, 17.0, 19.1, 18.1, 19.1, 16.4, 20.1, 22.4 ms. Surviving Items: 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704.
- **eight-hubs-away:** The same eight-hub world; current sparse area. Block means: 10.9, 7.3, 7.8, 8.6, 9.4, 7.6, 11.9, 6.7, 9.7, 7.6, 9.3, 7.3, 9.7, 11.2 ms. Surviving Items: 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704.
- **eight-hubs-colliding:** Eight heavy background hubs share one hash slot; current sparse area. Block means: 11.9, 8.1, 7.1, 8.1, 9.9, 7.5, 11.8, 6.8, 9.1, 7.0, 8.6, 6.5, 9.1, 11.0 ms. Surviving Items: 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704, 2704.
- **five-hubs:** 5 dense hubs, 19 medium areas, 40 small areas; current hub. Block means: 17.2, 14.1, 14.5, 14.6, 15.7, 14.0, 17.0, 13.6, 14.9, 13.5, 15.1, 14.1, 15.0, 16.3 ms. Surviving Items: 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030, 2030.
- **small-world:** 4×17×15, 8×13×11, 12×11×9, 16×9×7, 24×7×5; current large room. Block means: 20.0, 17.4, 18.5, 21.0, 21.0, 17.0, 20.6, 17.0, 18.5, 17.1, 18.9, 17.5, 19.6, 19.9 ms. Surviving Items: 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192.
- **small-world-away:** The same mixed-size world; current 7×5 room. Block means: 9.7, 6.6, 7.0, 7.2, 8.8, 6.6, 10.0, 6.1, 8.3, 6.5, 8.0, 6.0, 8.7, 9.1 ms. Surviving Items: 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192, 2192.
- **dense-192:** 192 dense 17×13 rooms; reference extreme. Block means: 563.7, 287.5, 266.7, 439.1, 392.4, 277.5, 1212.0, 244.7, 372.0, 295.4, 454.2, 230.9, 382.7, 1184.4 ms. Surviving Items: 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792, 33792.

A run fails on domain errors, Reaction cascade rejection, changed population or missing Move, interaction, Job completion, delivery, expiry, Counter, Reaction or Space activity in either seven-rotation measured renewal cycle. Individual blocks may legitimately have no action of one type. Per-rotation job/queue counts, activity and timings are retained in raw JSON; an unchanged Item count alone is not considered a healthy workload. The 192-room case is an explicit extreme, not a supported latency guarantee.
