# Engine benchmark — first paired TS / Rust-WASM results

Recorded 2026-11-08 on Apple M3 Max, 16 CPUs, 48 GiB, macOS 27.0.0 arm64,
Node v26.13.0, en-US, AC power throughout the run.

The current Rust release WASM is **12.77–21.62× slower in core time** and
**5.07–13.91× slower including complete snapshot serialization** across six completed
scenarios. This correctness-first port does not yet deliver the required performance gain.
These results describe this implementation and workload, not an intrinsic language limit.

## Core timings

All times are milliseconds per 100 ms fixed simulation step. Each engine/scenario has
1,400 measured samples pooled from two fresh-process runs: TS→Rust, then Rust→TS.
Each run first performs 350 warmup steps and then measures 700 steps. P95/P99 use
nearest rank over the actual pooled samples; they are not averages of run percentiles.
The Rust/TS column is a time ratio: higher means slower Rust.

| Scenario | TS mean | Rust mean | Rust/TS | TS P95 | Rust P95 | TS P99 | Rust P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| eight-hubs | 6.51 | 140.66 | 21.62× | 12.04 | 266.16 | 15.02 | 335.08 |
| eight-hubs-away | 1.81 | 29.06 | 16.06× | 7.29 | 142.65 | 10.33 | 184.16 |
| eight-hubs-colliding | 1.73 | 31.37 | 18.10× | 3.57 | 37.81 | 35.13 | 993.32 |
| five-hubs | 5.19 | 102.76 | 19.79× | 9.68 | 177.39 | 12.69 | 251.23 |
| small-world | 6.42 | 126.27 | 19.67× | 10.97 | 205.75 | 14.37 | 290.54 |
| small-world-away | 1.60 | 20.41 | 12.77× | 6.01 | 107.63 | 9.68 | 164.71 |

| Scenario | TS max | Rust max | TS steps >100 ms | Rust steps >100 ms |
| --- | ---: | ---: | ---: | ---: |
| eight-hubs | 19.51 | 382.45 | 0.00% | 77.14% |
| eight-hubs-away | 13.94 | 220.75 | 0.00% | 11.43% |
| eight-hubs-colliding | 73.08 | 1,516.29 | 0.00% | 2.00% |
| five-hubs | 18.56 | 274.15 | 0.00% | 43.29% |
| small-world | 18.02 | 334.60 | 0.00% | 72.43% |
| small-world-away | 12.37 | 190.41 | 0.00% | 5.57% |

The colliding case puts all eight background hubs in one cadence slot. Its low P95 hides
rare expensive visits: Rust P99 is 993.32 ms and the worst observed step is 1,516.29 ms.
TS also shows those bursts, with P99 35.13 ms and a 73.08 ms maximum.

## Complete snapshot timings

The snapshot timer additionally includes full State projection, JSON serialization and
JSON.parse on both engines. It excludes subsequent schema checks and comparisons.

| Scenario | TS mean | Rust mean | Rust/TS | TS P95 | Rust P95 | TS P99 | Rust P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| eight-hubs | 10.30 | 143.31 | 13.91× | 15.93 | 269.02 | 19.28 | 337.98 |
| eight-hubs-away | 5.27 | 31.50 | 5.97× | 10.98 | 145.21 | 14.20 | 186.78 |
| eight-hubs-colliding | 5.15 | 33.81 | 6.57× | 7.16 | 40.37 | 39.49 | 996.71 |
| five-hubs | 8.02 | 104.80 | 13.07× | 12.71 | 179.57 | 15.90 | 253.56 |
| small-world | 9.53 | 128.45 | 13.48× | 14.30 | 208.12 | 17.63 | 292.89 |
| small-world-away | 4.42 | 22.40 | 5.07× | 9.19 | 109.71 | 12.85 | 166.91 |

## Shared workloads and parity

The existing eight synthetic scenarios use the authored
[benchmark template](engine-template.json). All six measured worlds have 64 Spaces:

| Scenario | Items | Active owners | Items in current Space | Background hubs |
| --- | ---: | ---: | ---: | ---: |
| eight-hubs | 2,672 | 976 | 175 | 7 |
| eight-hubs-away | 2,672 | 976 | 9 | 8 |
| eight-hubs-colliding | 2,672 | 976 | 9 | 8 |
| five-hubs | 2,006 | 749 | 175 | 4 |
| small-world | 2,152 | 784 | 203 | 3 |
| small-world-away | 2,152 | 784 | 7 | 4 |

The TS batched paid setup produces one checkpoint. Both kernels resume its exact State
and revisions once, using a fresh common identity namespace and reset common gameplay
seed. Neither engine is refreshed from its counterpart between steps. The home/away
pairs retain the same authored world; the colliding variant deliberately changes hub IDs.

Before timing, each of the six scenarios passed 1,050 independent paired steps comparing
every complete State, sequence and ordered event stream: **6,300 compared steps**.
Raw JSON must equal the schema reader's result, preventing normalization from concealing
output differences. All 24 timing runs then matched their preflight final State/world
hashes, work totals and all 14 per-rotation work/population/cadence blocks. Both seven-rotation
cycles renew Moves, interactions, completed Jobs and Counter hits.

The full eight-case attempt failed before its timing stage:

| Additional scenario | Spaces | Items | Parity status | Timing status |
| --- | ---: | ---: | --- | --- |
| dense-64 | 64 | 11,200 | All 1,050 paired steps passed | Not measured |
| dense-192 | 192 | 33,600 | 30-minute preflight timeout; at least 200 warmup steps reached | Not measured |

That failed attempt retained seven completed preflights, totaling 7,350 compared steps.
A subsequent independent audit verified their source/artifact binding, work and cadence;
the failed controller never reached its final checks. This is not an eight-case benchmark
success. No latency values from coupled parity validation are presented as timing results.

The template starts a new benchmark series. Its renewable 300 ms Job uses a Counter
Condition and ordinary Counter Outcomes under the current engine model: energy moves
5→4→5 at completion, alongside hits and the next paid Order. Earlier TS-only numbers used
the retired Counter-input shape and are not directly comparable historical timings.

## Measurement boundary

- The [paired runner](../engine-rust/benchmark-runner.ts) freezes a minified Node bundle
  and release Node WASM package. Exact compiled TS/JS/JSON inputs, dependencies, Rust
  source, generator/configuration, fixture and artifacts are checked before and after.
  No build, test or other benchmark runs alongside the timing loop.
- TS core time wraps `advanceRuntimeElapsedFx` with its production MessageChannel
  scheduler. Rust time wraps ordinary `Engine.apply`, including request decoding, its
  clones, candidate validation, event projection and copying, before full snapshot
  serialization. It does not use recorded identity replay or its rollback backup.
- These are core intervals within a complete snapshot-processing loop. Serialization,
  schema validation and diagnostics outside the core interval still allocate and can
  affect subsequent GC/cache behavior. This does not isolate the Tick algorithm.
- Both process types also acquire the common TS hydration. Process totals and setup
  therefore do not compare backend startup, memory use or capacity.
- This measures release WASM in headless Node. Browser/Electron Worker execution,
  client queries and projections, rendering, host saves and native-Rust speed are excluded.

## Likely implementation costs

These are direct source observations and performance hypotheses, not CPU-profile attribution:

- Rust deep-clones the owned world for the outer
  [transaction](../engine-rust/src/game_runtime/service/runtime.rs), each
  [fixed step](../engine-rust/src/game_tick/service/advance_runtime.rs), admitted
  [Interval attempt](../engine-rust/src/outcome/service/attempt_outcome_plan.rs),
  [completion candidate](../engine-rust/src/production_job/service/complete_job.rs) and
  [prepared Condition table](../engine-rust/src/outcome/service/apply_outcome_plan.rs).
  These owned Vec/String/map copies scale with the whole world and repeated attempts.
  TS shares immutable predecessors and copies changed records through its domain owners.
- Rust repeatedly scans global Item/Job collections to find owners and selected work.
  TS uses its Item/Space indexes and Job map. Owner lookup across Jobs can approach
  O(Jobs × Items) before useful local work.
- Rust [validates the entire settled candidate](../engine-rust/src/game_runtime/service/assert_valid.rs)
  on each transaction, including occupancy and Space geometry decoding. The TS
  [commit check](../src/game-runtime/fx/checkRuntimeFx.ts) reuses predecessor receipts
  and immutable Item proofs where valid.

These are the first optimization targets. The measurements do not establish how much time
each consumes or promise that changing them will make Rust faster than TS.

## Correctness limits

The covered core and its native/differential proofs are described in the
[Rust owner contract](../engine-rust/README.md). Full authored Config validation remains
TS-owned. A separate known transport gap remains: a lone UTF-16 surrogate passes TS
strings/JSON but cannot be represented by Rust String, so the adapter rejects it as
`invalid-message`. This can affect Config, identities, saves and identity tapes. It is not
an invalid TS input, and these runs do not establish universal 100% input parity.
Client API and canonical Worker authority remain unchanged.

## Evidence and reproduction

- Successful selected run: `.out/engine-rust/benchmark/2026-11-08T06-06-48.659Z/`.
  Its `manifest.json` retains 24 timing results, six preflights, machine/power/source
  metadata and prepared input hashes. `pooled-summary.json` retains the pooled statistics;
  raw sample JSON, logs, inputs, bundle and WASM package remain alongside it.
- Failed full attempt: `.out/engine-rust/benchmark/2026-11-08T05-03-03.877Z/`.
  It contains seven completed preflights and the timeout evidence, with no timing runs.
- Measured HEAD: `df87d2b6efc98e56441236951f183a6f794f044c`.
  Core/benchmark changes are in `5b16ad9ec` and `6e8cff55e`; Atmosphere duration alignment
  is in `28652c561`. Concurrent unrelated Studio edits are outside the compiled input closure.
- Bound input hash (787 files): `37fb9749d3989fcf8e7fe0e4d616d2349a0645f2e46c51dbb3ffd1d36695e599`.
- Frozen bundle hash: `a0dc7696915d5fc56975b0afb06573969c89929324bbc50f7aa3d7a09a77574b`.
- Frozen WASM hash: `a69cd3b4465897c7e07e18ba1b3f4a96bc1549b30199b239dedcba458ee2a427`.

Reproduce the selected matrix with:

```sh
argc rust-benchmark eight-hubs eight-hubs-away eight-hubs-colliding five-hubs small-world small-world-away
```

Selected runs write under `.out/`. `argc rust-benchmark` attempts all eight scenarios and
automatically replaces this report only after complete success. The recorded hashes above
belong to the measured snapshot, before the subsequent report/README documentation update.
