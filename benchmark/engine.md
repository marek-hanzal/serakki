# Engine benchmark — dense-world Rust optimization

Measured 2026-11-08 on Apple M3 Max, 16 CPUs, 48 GiB, macOS 27.0.0 arm64,
Node v26.13.0, en-US, on AC power.

In the qualified clean pairs, release Rust/WASM core latency is **0.80× TS in dense-64** and **0.77× TS in dense-192**.

The comparison is frozen at `aa860b29a37465dd81c32a054b0717f9e9786e5b`.
Concurrent Counter/Transfer changes are outside this snapshot. Earlier reports and
the ordinary-world matrix remain in Git history; their timings are not pooled here.

## Core timings

Milliseconds per 100 ms simulation step. Each scenario/backend has **1,400 actual
samples** from two fresh processes, in opposite TS→Rust and Rust→TS pair orders.
Each process first runs 350 warmup steps, then 700 measured steps in 14 blocks.
Percentiles use nearest rank over the raw pooled samples. Rust/TS is a latency ratio.

| Scenario | TS mean | Rust mean | Rust/TS | TS P95 | Rust P95 | TS P99 | Rust P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 27.236 | 21.921 | 0.80× | 61.824 | 42.259 | 97.493 | 71.388 |
| dense-192 | 142.591 | 109.464 | 0.77× | 333.446 | 227.683 | 502.871 | 327.747 |

| Scenario | TS max | Rust max | TS >100 ms | Rust >100 ms |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 157.107 | 108.192 | 0.86% | 0.07% |
| dense-192 | 1034.279 | 654.252 | 60.50% | 40.64% |

In dense-192, TS exceeds the 100 ms core step budget in **60.50%** of samples (847/1400); Rust in **40.64%** (569/1400).

Between these workloads (11,200 and 33,600 Items), mean core latency grows by **5.24× for TS** and **4.99× for Rust**. Selected-Space and executed-work cohorts also differ; this is an observed workload comparison, not isolated scaling by Item count.

## Complete snapshot timings

The adapter timer includes the same core operation plus complete State projection,
JSON serialization and JSON.parse. Subsequent schema reads/comparisons are outside
the timer, but their allocations can affect later GC/cache behavior.

| Scenario | TS mean | Rust mean | Rust/TS | TS P95 | Rust P95 | TS P99 | Rust P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 44.796 | 32.974 | 0.74× | 79.980 | 53.575 | 115.187 | 82.639 |
| dense-192 | 196.466 | 144.315 | 0.73× | 387.718 | 263.889 | 558.172 | 361.932 |

## Variation and previous Rust reference

| Scenario | Timer | TS repeat 1 | TS repeat 2 | Rust repeat 1 | Rust repeat 2 |
| --- | --- | ---: | ---: | ---: | ---: |
| dense-64 | Core | 27.866 | 26.606 | 22.770 | 21.072 |
| dense-64 | Snapshot | 45.836 | 43.756 | 34.040 | 31.908 |
| dense-192 | Core | 141.013 | 144.169 | 109.627 | 109.300 |
| dense-192 | Snapshot | 195.182 | 197.750 | 144.698 | 143.933 |

Two processes balance order, but do not establish a narrow confidence interval.
Periodic steps are correlated. These are empirical samples from these worlds and host.

The previous Rust package is frozen at `c64d0b4c207beb1c68c45aa9a9606c040b852976`.
Its qualified original timing processes are a **temporally unpaired reference**,
not members of the new TS/Rust pairs. The prepared inputs are byte-identical and
both packages use the same frozen final TS kernel. Only qualified reference rows
contribute below; the table states their actual sample count.

| Scenario | Qualified before N | Before mean | Before P95 | Before P99 | Before/new Rust, unpaired |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 1400 | 41.906 | 113.254 | 179.996 | 1.91× |
| dense-192 | 1400 | 449.781 | 987.297 | 1369.626 | 4.11× |

## Diagnosis and transferred TS principles

The baseline profile showed repeated world-sized Item lookup/collection, cloning
and fact projection. Current TS source and optimization history supplied concrete
owners for the existing solutions: shared owner ordinals (`d67ff4d98`), indexed
queries, singleton Counter pulses (`e82bb60e9`), committed event endpoints
(`33b224324`) and snapshot preparation (`658b1ae13`). The Rust change ports those
bounded principles rather than Effect's execution machinery.

- A lazy immutable `Rc<ItemPopulation>` stores first-ID slots and ordered Space
  ordinals. It contains no gameplay payload or Condition result. Runtime shares it
  into drafts and frozen Job decisions; live lookups resolve current candidate
  Items. Structural mutation invalidates it at the owning mutation boundary.
- Tick skips the live ready-Job scan while captured remaining time exceeds one
  fixed step. Interval processing reuses verified invocation-local slots. Deterministic
  unconditional singleton Counter pulses avoid an unused full-world candidate/RNG
  path through the same atomic Counter owner.
- Committed facts reuse lazy endpoint membership and placement tuples; owned facts
  move into publication. Applied events and replacement geometry are borrowed
  instead of cloned at read-only boundaries.

Release WASM was sampled before and after, using the same prepared worlds, 1 ms V8
sampling and 1,050 steps including warmup. Weighted sampled seconds below use a
`Runtime::transact_settled` ancestor: this owner remains visible after the compiler
inlines `Engine.apply`. It excludes request decoding and the output/event-copy tail.

| Sampled transaction owner | dense-64 before | dense-64 after | dense-192 before | dense-192 after |
| --- | ---: | ---: | ---: | ---: |
| Transaction total | 44.82 | 24.88 | 451.13 | 133.97 |
| Move, inclusive | 11.35 | 2.92 | 124.51 | 11.78 |
| Committed fact projection, inclusive | 5.79 | 1.33 | 77.43 | 5.02 |
| Settled validation, inclusive | 7.34 | 8.89 | 31.86 | 35.08 |
| Named Checkpoint clone/drop union | 4.30 | 3.89 | 31.77 | 25.21 |

Inclusive categories overlap and must not be added. Samples are not invocation
counts or unprofiled latency. The validation bucket did **not** improve; it remains
a follow-up target, alongside remaining immutable authored preparation. TS already
reuses successful Item-local validation proofs (`edf6db6b2`) and Job validation
owners (`7d2a09b8e`); these are audited future ports, not speedups claimed here.
The JS profile includes Effect scheduler/generator stacks and is whole-process
attribution, not an exactly matching core denominator.

## Atomicity, workload and parity

The native candidate/savepoint boundary and complete settled validation remain.
Successful drafts adopt derived topology only after all admission/sequence checks;
failure and recorded rollback retain matching predecessor metadata. COW detaches
addressed Item payloads before writes. No mutable predecessor payload is shared.

| Scenario | Spaces | Items | Active owners | Current Items | Background hubs |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 64 | 11,200 | 5,696 | 175 | 63 |
| dense-192 | 192 | 33,600 | 17,088 | 175 | 191 |

The authored [template](engine-template.json) and
[scenario generator](../src/serakki-utils/fn/createEngineBenchmarkConfigFn.ts) at the
measured commit define the workload. TS paid setup produces one checkpoint; both
kernels resume its exact State and revisions once with a common fresh identity
namespace and reset gameplay seed. Neither is refreshed from the other between steps.
Both seven-rotation cycles renew Moves, interactions, completed Jobs and Counter
hits while population remains stable.

Both scenarios passed full coupled comparison of State, commit sequence and ordered
events after every step: **2,100 compared steps**, including warmup. Raw JSON also
equals its schema reader result. That proof is reused unchanged for the clean pairs.
Every timing process additionally matches world/final-State hashes, work totals and
all 14 work/population/batch/cadence blocks. The old Rust reference has this latter
end-state/work proof, not another coupled per-step preflight.

At the frozen optimization source, `argc rust-format` and `argc rust-check` passed
strict Clippy and **51 native scenarios**. `argc rust-shadow` passed **575 WASM
operations**, including late atomic rollback and retained predecessor checks.
These proofs cover their recorded source and scenarios, not all possible inputs or
the later Counter/Transfer rewrite.

## Measurement selection and boundary

The original matrix completed two exact parity processes and twelve timing
processes. Recorded unrelated tests/typechecks overlapped several TS/final Rust
timings, so **none of those original TS/final Rust latency rows are selected**.
Raw results remain intact. The new experiment runs four complete opposite-order
pairs from the exact frozen kernel/input/package, without rebuilding or rerunning
parity against changing live source.

The CPU window was explicitly coordinated with the active validation owners.
Each pair requires two quiet observations at least 15 seconds apart. During the
pair, a 15-second `ps` observer rejects both rows if it sees a foreign listed code
process at ≥50% CPU; rejection is independent of latency. All attempts are retained.
This is observed qualification, not machine exclusivity or a scheduler trace;
activity between samples and other host interference remain possible.

The clean run accepted **4 pairs (8 timing processes)** from **4 pair attempts**. Rejected attempts: **0**. Only accepted pairs contribute to the primary TS/new Rust timings.

Frozen source, prepared inputs, Node binary, package, bundle, source map, raw results
and receipts are hash-bound before/after. The final source map embeds 395 sources
matching the compiled inputs. The minified TS kernel body is byte-identical to the
baseline apart from source-map framing. Timed children are plain production Node,
without profiler, TSX loader, coverage or NODE_OPTIONS.

TS core wraps `advanceRuntimeElapsedFx` with the production MessageChannel
scheduler. Rust core wraps ordinary `Engine.apply`, including decoding, candidate
validation and event projection before full snapshot serialization. No gameplay
shortcut, record-replay backup or validation bypass supplies these timings.

This is release WASM in Node inside a complete snapshot-processing loop. Browser/
Electron Worker execution, rendering, startup, memory capacity, native-Rust speed,
client queries and saves are not measured. TS retains canonical Worker authority;
client API/integration has not been switched. Full authored Config validation
remains TS-owned. A lone UTF-16 surrogate is still a known transport parity gap:
TS accepts it, while Rust String cannot represent it.

## Evidence and reproduction

- Optimization source: `aa860b29a37465dd81c32a054b0717f9e9786e5b`.
- Frozen source/build input hash: `0f48ed6998e50c597f1184781ae53e7a7e5eb718a523e8f9e101dcec6fc9a87e`.
- Final WASM hash: `02647dceeb9490ffc53eaeca08344db433c89dbcc68e4ea6d9481eb9c296190d`.
- Prepared baseline: `.out/engine-rust/benchmark/2026-11-08T15-52-07.403Z/`.
- Prepared final: `.out/engine-rust/benchmark/2026-11-08T16-42-55.625Z/`.
- Original completed matrix and reused exact parity:
  `.out/engine-rust/dense-matched/2026-11-08T16-51-17.645Z/`.
- Clean paired raw results, quiet/ambient records, receipts, bindings and pooled analysis:
  `.out/engine-rust/dense-clean-pairs/2026-11-08T17-48-42.560Z/`.
- Pooled source-reference hash: `58e61e2375a43e01c401a354e73dd3ba15e596cf89a76b53680dcad24ad8d388`.
- Before profiles: `.out/engine-rust/profile/2026-11-08T15-52-26Z-dense-64-rust/`
  and `2026-11-08T15-54-13Z-dense-192-rust/`.
- Final profiles: `.out/engine-rust/profile/2026-11-08T16-43-58Z-dense-64-rust/`
  and `2026-11-08T16-46-48Z-dense-192-rust/`; `transaction-summary.json` owns the table.
- TS profiles: `.out/engine-rust/profile/2026-11-08T16-08-39Z-dense-64-ts/`
  and `2026-11-08T16-10-06Z-dense-192-ts/`.
- Source, profile, method and data reviews: `.out/rust-review/dense-*.json`.

From the measured commit, `argc rust-benchmark` builds and measures the ordinary
matrix; `argc rust-profile <prepared-run-directory> dense-64` or `dense-192` samples
its frozen artifact. The diagnostic clean-pair launcher, pooling helper and their
hashes are retained under `.out/engine-rust/`; only this report is tracked.
