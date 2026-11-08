# Engine benchmark — Rust admission and immutable data

Measured 2026-11-08 on Apple M3 Max, 16 CPUs, 48 GiB, Darwin 27.0.0 arm64, Node v26.13.0, en-US, AC power.

The new Rust changes lower mean core latency by **22.2% in dense-64**, **20.8% in dense-192** and **25.1% in small-world** versus the newly timed common Rust baseline. Rust after is **0.63× / 0.60× / 0.47×** the frozen TS core latency respectively. The daily-Atmosphere change and subsequent TS A/B performance changes are outside this matrix; later standalone parity evidence does not make this a comparison against latest TS performance.

The common before package is `790ec204b4fac8f8d470a1187ad3061c56e09904`: final Counter/Transfer plus the saved-Counter intrinsic admission fix. The after source is `815f144ff5168690ef10435a42ea2d0b02ff5427` plus the exact eight-file Atmosphere COW delta committed as `1c50e73b78dc8a820a024cde68c012cc5a9b5b4e`. It is built in a detached 815 worktree, excluding the concurrent daily-Atmosphere semantic change and later TS refactoring. Both sides use identical prepared inputs and the frozen TS kernel.

## Source changes

Engine owns immutable Config and its private Runtime. Its first admission is complete; only a successfully admitted immediate predecessor under that same Config permits reusing Item-local Counter/Schedule proofs. Identical Rc Item payloads remain alive on both sides of the comparison. Global ID/Board/Inventory proofs additionally require actual ordered input and registry/navigation equality. Jobs, Atmosphere and scalar references are checked. Provenance adopts after all checks/sequence admission and rolls back with Runtime. Standalone Runtime and direct validation always retain the full fallback.

Rust-specific changes borrow Job owner/ID keys and authored schedule descriptors, allocate duplicate/collision collections only for actual duplicates, and reuse an available candidate population index. ISAAC state shares Rc storage until its first gameplay draw without changing the seed algorithm or draw order. Sparse Atmosphere maps remain shared across checkpoints until actual retarget/progress/cleanup; absent or settled work does not detach them. No interior mutable predecessor payload or address-history cache is introduced.

The Counter intrinsic fix rejects missing/inverted/out-of-range saved bounds after numeric normalization and before hydration identities. Unexpected catalogue identities still belong to later Runtime validation. This fix is already common to both measured Rust packages.

## Core and complete snapshot timing

Milliseconds per 100 ms simulation step. Each scenario/backend has 1400 raw measured samples from two fresh processes. Percentiles are nearest rank; lower latency ratios are better.

| Scenario | TS core mean | Rust before | Rust after | After/TS | Reduction vs before |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 27.396 | 22.152 | 17.240 | 0.629× | 22.2% |
| dense-192 | 149.814 | 113.818 | 90.118 | 0.602× | 20.8% |
| small-world | 6.421 | 4.022 | 3.014 | 0.469× | 25.1% |

| Scenario | Engine | Core P95 | Core P99 | Core max | Core >100 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| dense-64 | TS | 61.799 | 98.385 | 141.824 | 13/1400 (0.93%) |
| dense-64 | Rust before | 41.853 | 68.856 | 99.604 | 0/1400 (0.00%) |
| dense-64 | Rust after | 37.471 | 65.779 | 96.176 | 0/1400 (0.00%) |
| dense-192 | TS | 345.822 | 514.856 | 843.627 | 896/1400 (64.00%) |
| dense-192 | Rust before | 254.681 | 409.155 | 846.786 | 595/1400 (42.50%) |
| dense-192 | Rust after | 219.458 | 371.924 | 700.843 | 369/1400 (26.36%) |
| small-world | TS | 10.915 | 14.757 | 20.084 | 0/1400 (0.00%) |
| small-world | Rust before | 6.123 | 7.720 | 9.617 | 0/1400 (0.00%) |
| small-world | Rust after | 5.306 | 6.744 | 8.710 | 0/1400 (0.00%) |

In dense-192, the after mean is 90.118 ms, but **369/1400 steps (26.36%) still exceed 100 ms** and P95 is 219.458 ms. This extreme workload does not consistently meet the step budget.

The complete snapshot adapter includes the core operation, State projection/JSON serialization and JSON.parse. Zod reader validation and event/work accounting occur after the adapter timer; their allocations can affect subsequent samples.

| Scenario | TS snapshot mean | Rust before | Rust after | After/TS | TS P95 | After P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 47.109 | 34.504 | 29.968 | 0.636× | 81.985 | 51.038 |
| dense-192 | 210.070 | 152.821 | 129.721 | 0.618× | 405.218 | 261.093 |
| small-world | 9.625 | 6.185 | 5.191 | 0.539× | 14.578 | 7.585 |

| Scenario | Engine | Core repeat 1 | Core repeat 2 | Snapshot repeat 1 | Snapshot repeat 2 |
| --- | --- | ---: | ---: | ---: | ---: |
| dense-64 | TS | 27.185 | 27.607 | 46.663 | 47.556 |
| dense-64 | Rust before | 21.749 | 22.554 | 33.953 | 35.054 |
| dense-64 | Rust after | 16.939 | 17.541 | 29.484 | 30.453 |
| dense-192 | TS | 151.114 | 148.515 | 210.896 | 209.243 |
| dense-192 | Rust before | 109.132 | 118.505 | 147.781 | 157.861 |
| dense-192 | Rust after | 89.244 | 90.991 | 128.348 | 131.093 |
| small-world | TS | 6.409 | 6.433 | 9.619 | 9.632 |
| small-world | Rust before | 4.022 | 4.022 | 6.188 | 6.181 |
| small-world | Rust after | 3.007 | 3.020 | 5.191 | 5.191 |

Two processes balance order but do not establish a narrow confidence interval. Periodic steps are correlated. The dense-192 before repeats 109.132/118.505 ms show material variation; no significance claim for small differences follows.

## Profiling evidence

All six release-WASM profiles use the same input, work, final State and fourteen cohorts per scenario. Values below are weighted sampled seconds under `Runtime::transact_settled`, over 1050 steps including 350 warmup; request decode and output-copy tails are outside this ancestor. Inclusive owners overlap and cannot be added. Profiles diagnose code, not unprofiled latency or a causal speedup for an individual change.

| Profile stage | dense-64 transaction | dense-64 validation | dense-192 transaction | dense-192 validation |
| --- | ---: | ---: | ---: | ---: |
| Common before 790 | 22.977053 | 8.024337 | 146.894407 | 38.984150 |
| Intermediate 815 | 19.405039 | 3.133160 | 132.023833 | 17.613303 |
| Final 815+COW | 18.501030 | 3.055662 | 110.603373 | 14.243895 |

The remaining named clone/drop loops and string hashing remain visible. Atmosphere COW removes map copies by construction but does not remove Item-vector handle copying. Direct `Rc<Vec<RuntimeItem>>` was reviewed as a possible later step; it has not been implemented or credited here.

## Atomicity and parity

Strict Clippy and 53 native scenarios passed on live 13881+COW and isolated 815+COW. Each also passed 581 standalone WASM operations and 11 raw restore cases with full 3545 input rebinding. After the TS A refactor landed as `ecd1783e9861a21c878fbfc25c2a18f03b7b6c53`, a new 581+11 shadow run passed again (source hash `603966d4df6a25623839d63ca58822e983e31c71699d2638c600fb444737e968`); all native inputs remained identical to the selected native proof. Retained snapshots are independently serialized before later writes; rejected paid candidates and late admission failures retain State, facts, sequence and gameplay entropy while issued identities remain consumed.

All three scenarios passed exact coupled State/sequence/ordered-event comparison after every step: **3150 compared steps**, including warmup. Every timing process also matches world/final-State hashes, work totals and all 14 work/population/batch/cadence cohorts. Raw JSON equals its schema reader result. The common before package has its standalone native/WASM proofs and this end-state/work check; the per-step coupled preflight is the final Rust package against TS.

| Scenario | Spaces | Items | Active owners | Current Items | Background hubs |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 64 | 11200 | 5696 | 175 | 63 |
| dense-192 | 192 | 33600 | 17088 | 175 | 191 |
| small-world | 64 | 2152 | 784 | 203 | 3 |

The authored [template](engine-template.json) and [generator](../src/serakki-utils/fn/createEngineBenchmarkConfigFn.ts) at the measured source define the synthetic workloads. TS paid setup creates one checkpoint. Both engines independently resume exact State/revisions with the shared fresh identity namespace and reset gameplay seed; neither is refreshed from the other between steps. These bounded scenarios do not establish parity for all possible inputs. Full authored Config admission is still TS-owned; a lone UTF-16 surrogate remains a known transport mismatch.

## Measurement method and source binding

The completed matrix uses two opposite complete triplets per scenario: TS/before/after and after/before/TS. Each fresh plain production Node process runs 350 warmup and 700 measured 100 ms steps. Nearest-rank percentiles and strict >100 ms counts are pooled from raw accepted samples, never from averages of percentile summaries. Both before and after are newly timed members of this matrix, not historical unpaired references.

All 6 triplets were accepted from 6 attempts; rejected attempts: 0. No historical timing rows are pooled.

Every triplet requires two quiet observations at least 15 seconds apart. A 15 second ps observer rejects all three rows upon observed foreign listed code >=50% CPU, independently of latency. All attempts remain recorded. This is observed qualification, not machine exclusivity; activity between observations and other host interference remain possible.

The timer distinguishes core from complete State projection/JSON serialization/JSON.parse. Snapshot processing and schema readers outside the core timer still allocate and can affect following steps. This is headless release WASM in Node; Worker/browser/Electron execution, rendering, startup, native-Rust speed and memory capacity are not measured. Canonical TS Worker authority and client API are unchanged.

The original prepared 448 entry map omits shared dependencies resolving outside the isolated root. Independent supplementary binding verifies 396 embedded sources and rebinds 343 loaded dependency inputs, yielding 791 entries. The standalone TS bundle and all three prepared inputs match the common before bytes; the final frozen WASM is exactly the isolated shadow artifact. Do not present 448 entries alone as a complete dependency-source closure.

## Evidence

- Common before prepared: `.out/engine-rust/benchmark/2026-11-08T19-11-07.037Z/`.
- Intermediate profile cut: `.out/engine-rust/benchmark/2026-11-08T19-30-39.488Z/`.
- Final prepared: `.out/engine-rust/final-source-815/.out/engine-rust/benchmark/2026-11-08T19-57-17.265Z/`.
- Source/isolation/commit/gate evidence: `.out/engine-rust/validation-work/`. The first isolated-native receipt is explicitly retired due shared-Cargo freshness uncertainty; native-2 recompiles in a fresh independent target and is selected.
- Supplementary compiled-input closure: `.out/rust-review/prepared-cow-1957-binding.json` and `prepared-cow-1957-compiled-inputs.json`.
- Before profiles: `.out/engine-rust/profile/2026-11-08T19-12-34Z-dense-64-rust/` and `2026-11-08T19-14-29Z-dense-192-rust/`.
- Intermediate profiles: `.out/engine-rust/profile/2026-11-08T19-32-53Z-dense-64-rust/` and `2026-11-08T19-33-49Z-dense-192-rust/`.
- Final profiles: `.out/engine-rust/profile/2026-11-08T20-04-05Z-dense-64-rust/` and `2026-11-08T20-05-48Z-dense-192-rust/`; `transaction-summary.json` owns the sampled table.
- Completed profile audit: `.out/rust-review/validation-cow-profile-review.json`.
- Current raw matrix: `.out/engine-rust/validation-matched/2026-11-08T20-10-37.206Z/` (completed 2026-11-08T20:55:36.177Z).
- Pooled raw/source-reference hash: `340bf24b9b07bde78050c7b9bc972dd3efe4e05da9513ac22359775bd0afbbfd`.
- Independent raw-data review: `.out/rust-review/validation-matched-data-independent.json`.
- Source, execution and method reviews: `.out/rust-review/validation-*.json`, `atmosphere-cow-*.json`; final report review: `.out/rust-review/validation-matched-data-report-review.json`.
- Final source/build input hash: `e7710a47d2dd0b92195a7f799c60c2d2713cf1bc1325c151baba6f8e25bc6ead`; final WASM: `b79ccdd69024672f36e7ca0dbb9a50c1ccab1262de0b5c68aadd304f55bb947b`.

`argc rust-benchmark --prepare-only dense-64 dense-192 small-world` freezes inputs/artifacts from an explicitly prepared source. `argc rust-profile <prepared-directory> dense-192` samples that immutable package. The qualified triplet launcher and pooling helper are retained under `.out/engine-rust/launch-validation-matched.ts`, `validation-matched-timings.mjs` and `pool-validation-matched.py`, hash-bound in the raw matrix. The single tracked report keeps its history in Git.

## Finished-WASM post-processing experiment

A separate Binaryen 133 artifact/parity/timing experiment is prepared and has not run yet. Fixed primary O3 selected before results; O4/Os/Oz are only artifact-size controls unless separately measured. No runtime claim or production integration yet.
