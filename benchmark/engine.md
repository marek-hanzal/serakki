# Engine benchmark — profiled Rust optimization

Measured 2026-11-08 on Apple M3 Max, 16 CPUs, 48 GiB, macOS 27.0.0 arm64,
Node v26.13.0, en-US. AC power was recorded at the original and replacement run endpoints.

**The initial checkpoint-copy bottleneck is substantially reduced; Rust does not yet win across the workload matrix.**
At frozen source `24d32c60b`, Rust core means are 16–23% lower in the three ordinary
active-world cases. Away/colliding cases take 1.48–1.54× TS core time; dense worlds take
1.82–2.88×. Complete snapshot means are lower in all six ordinary cases, but higher in
both dense cases. These are initial measurements of this implementation and dataset.
Later main changes are outside this snapshot.

## Core timings

Milliseconds per 100 ms fixed simulation step. Each backend/scenario has **1,400 measured
samples**, pooled from two fresh processes: TS→Rust, then Rust→TS. Each process first
performs 350 warmup steps and then 700 measured steps. P95/P99 use nearest rank over
actual pooled samples, rather than averages of run percentiles. Rust/TS is a time ratio;
values above 1 mean higher Rust latency.

| Scenario | TS mean | Rust mean | Rust/TS | TS P95 | Rust P95 | TS P99 | Rust P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 28.64 | 52.08 | 1.82× | 64.01 | 145.63 | 100.91 | 234.52 |
| eight-hubs | 6.26 | 5.23 | 0.84× | 11.53 | 9.69 | 14.74 | 12.78 |
| eight-hubs-away | 1.85 | 2.86 | 1.54× | 7.36 | 7.24 | 10.83 | 10.32 |
| eight-hubs-colliding | 1.78 | 2.72 | 1.53× | 3.78 | 4.16 | 34.29 | 31.85 |
| five-hubs | 5.42 | 4.16 | 0.77× | 9.59 | 6.85 | 12.07 | 9.00 |
| small-world | 6.43 | 5.06 | 0.79× | 11.01 | 8.32 | 14.88 | 10.84 |
| small-world-away | 1.61 | 2.38 | 1.48× | 5.97 | 5.19 | 9.55 | 7.87 |
| dense-192 | 152.41 | 439.32 | 2.88× | 352.79 | 971.34 | 549.53 | 1298.76 |

| Scenario | TS max | Rust max | TS steps >100 ms | Rust steps >100 ms |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 142.72 | 442.81 | 1.21% | 12.50% |
| eight-hubs | 20.62 | 15.99 | 0.00% | 0.00% |
| eight-hubs-away | 17.95 | 13.87 | 0.00% | 0.00% |
| eight-hubs-colliding | 76.14 | 50.80 | 0.00% | 0.00% |
| five-hubs | 14.41 | 10.14 | 0.00% | 0.00% |
| small-world | 20.67 | 18.78 | 0.00% | 0.00% |
| small-world-away | 11.63 | 10.24 | 0.00% | 0.00% |
| dense-192 | 817.50 | 1661.55 | 63.21% | 93.79% |

The extreme is outside the 100 ms budget on 63.21% of TS steps and 93.79% of Rust steps.
Its Rust P99 is 1,298.76 ms and maximum is 1,661.55 ms. The colliding-hub case has much
lower mean work but concentrated visits; both P99 and maximum remain important.

## Complete snapshot timings

The adapter timer also includes complete State projection, JSON serialization and
JSON.parse. Subsequent schema checks and comparisons remain outside this timer.

| Scenario | TS mean | Rust mean | Rust/TS | TS P95 | Rust P95 | TS P99 | Rust P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 48.50 | 66.55 | 1.37× | 84.03 | 160.83 | 121.24 | 262.78 |
| eight-hubs | 10.27 | 7.80 | 0.76× | 15.73 | 12.46 | 19.09 | 15.58 |
| eight-hubs-away | 5.57 | 5.30 | 0.95× | 11.29 | 9.80 | 14.71 | 13.57 |
| eight-hubs-colliding | 5.51 | 5.14 | 0.93× | 7.66 | 6.62 | 38.96 | 35.18 |
| five-hubs | 8.53 | 6.17 | 0.72× | 12.84 | 8.99 | 15.42 | 11.38 |
| small-world | 9.75 | 7.21 | 0.74× | 14.53 | 10.68 | 18.55 | 13.35 |
| small-world-away | 4.64 | 4.45 | 0.96× | 9.04 | 7.37 | 13.13 | 10.20 |
| dense-192 | 214.78 | 479.54 | 2.23× | 413.81 | 1014.94 | 609.65 | 1342.28 |

## Variation between processes

| Scenario | TS repeat 1 | TS repeat 2 | Rust repeat 1 | Rust repeat 2 |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 28.77 | 28.51 | 61.29 | 42.87 |
| dense-192 | 149.19 | 155.62 | 442.57 | 436.06 |

Dense-64 Rust varies from 61.29 to 42.87 ms between processes. Both results are retained;
the cause is unresolved. The two-process design balances engine order but does not establish
a narrow confidence interval. Steps share periodic work and are not independent trials.
The tables describe empirical samples, not a guarantee for another machine or session.

## Shared workload and parity

The authored [template](engine-template.json) and [scenario generator](../src/serakki-utils/fn/createEngineBenchmarkConfigFn.ts)
at the measured commit define these synthetic worlds:

| Scenario | Spaces | Items | Active owners | Current Items | Background hubs |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 64 | 11200 | 5696 | 175 | 63 |
| eight-hubs | 64 | 2672 | 976 | 175 | 7 |
| eight-hubs-away | 64 | 2672 | 976 | 9 | 8 |
| eight-hubs-colliding | 64 | 2672 | 976 | 9 | 8 |
| five-hubs | 64 | 2006 | 749 | 175 | 4 |
| small-world | 64 | 2152 | 784 | 203 | 3 |
| small-world-away | 64 | 2152 | 784 | 7 | 4 |
| dense-192 | 192 | 33600 | 17088 | 175 | 191 |

TS batched paid setup produces one checkpoint. Both kernels resume its exact State and
revisions once, using a fresh common identity namespace and reset common gameplay seed.
Neither kernel is refreshed from the other between steps. Home/away pairs retain the same
authored world; the colliding variant deliberately changes hub IDs.

All eight scenarios passed 1,050 independent paired steps comparing every complete State,
commit sequence and ordered event stream: **8,400 compared steps**. Raw JSON must equal
the schema reader result, preventing normalization from hiding differences. Every selected
timing process matches its preflight world/final-State hashes, work totals and all 14
per-rotation work/population/cadence blocks. Both seven-rotation cycles renew Moves,
interactions, completed Jobs and Counter hits. Population remains stable.

The native gate passed formatting, strict Clippy and 50 regressions. Actual WASM shadow
runs passed 552 operations in each of en-US and cs-CZ, including retained snapshots and
late whole-budget rollback. Fixed Unicode Job/Interval traces produce identical State and
ordered facts across those locales under shared ordinal UTF-16 identity ordering.
These proofs are scoped to their recorded source and scenarios.

## Profiling and implemented changes

Release WASM was profiled before editing, then profiled after optimization stages, using
V8 sampling at a 1 ms interval on frozen benchmark artifacts. No debug rebuild or
instrumented replacement supplied the reported latencies.

The initial eight-hubs profile attributed **93.16%** of Engine.apply stack time to
CheckpointState clone/drop. Rust copied owned Item payloads, strings and maps repeatedly.
TS shares immutable predecessors; Effect itself does not make those Rust-style deep copies
cheap. The changes preserve private candidates and full final validation:

- [Item fields](../engine-rust/src/game_runtime/schema/runtime_item.rs) and
  [Job fields](../engine-rust/src/production_job/schema/job.rs) use single-threaded std Rc.
  [Space bindings](../engine-rust/src/game_persistence/schema/checkpoint.rs) share their map.
  Rc::make_mut detaches an addressed value before writing; Item/Job vectors still copy
  handles. No interior mutable gameplay payload is shared with a predecessor.
- [Prepared tables](../engine-rust/src/outcome/type/prepared_table.rs) borrow immutable
  Condition facts. Seven own-status Outcome variants skip an unused predecessor clone.
- [Tick](../engine-rust/src/game_tick/service/advance_runtime.rs) indexes first-occurrence
  owners only during frozen post-clock runnable decisions. That lookup ends before live
  completion writes. Ready zero-duration Jobs avoid an unnecessary zero→zero COW write.
- [Geometry decoding](../engine-rust/src/item_placement/service/read_geometry.rs) borrows
  source JSON; [Inventory validation](../engine-rust/src/space/fn/check_inventories.rs)
  allocates diagnostic paths only for actual issues. Every settled candidate is still checked.

A matched old-contract eight-hubs control measured Rust **140.66→9.46→7.12 ms** after
Item sharing and then lookup/validation allocation fixes: **19.75× lower Rust time**.
Prepared input bytes, final State, work and cadence matched in that control; TS was freshly
measured at every stage. This factor ends before the later shared contract changes.

The final common reference removes saved simpleMode/cheats.enabled and uses shared
ordinal ordering. All six previously measured authored Configs, world hashes, work totals
and 14 cadence blocks remain identical. Initial State differs only by those retired
preference fields, but prepared bytes and final-State hashes differ. The final table is
therefore a new common TS/Rust reference, not a claimed exact continuation of that factor.

Final clean profile shares are:

| Attributed Engine.apply cost | eight-hubs | dense-64 |
| --- | ---: | ---: |
| Checkpoint clone/drop union | 8.99% | 9.74% |
| Settled candidate validation, inclusive | 27.82% | 17.02% |
| Move, inclusive | 24.70% | 23.39% |
| Item Interval advancement, self | 5.82% | 13.42% |
| Committed fact projection, self | 4.00% | 10.05% |

These are timeDelta-weighted shares of samples with an attributed Engine.apply ancestor.
Inclusive categories overlap and must not be added. Parentless/unattributed samples are
not assigned to that denominator. Profiles include setup, warmup and snapshot processing;
profile timings are not benchmark latency samples. The first historical profile inherited
NODE_ENV; later profiles explicitly use production.

The large-world profile now spends substantial self time in Item schedules, Move, fact
projection and memcmp. Measured source in those owners still performs repeated global Item
searches; TS uses domain indexes and immutable validation receipts. This source correlation
identifies the next profiling targets; it does not quantify a future index optimization.
Full settled validation remains another visible cost.

A later accepted/noop cleanup removes six direct Outcome status-only copies and world
equality, including Atmosphere pulses exercised here. That later source is not in 24d;
no speedup is attributed to it in these tables. Transaction/savepoint snapshots remain.

## Timing selection and measurement boundary

The full controller completed all 32 runs and source/work checks. A later coordination
audit found unrelated validation overlapped dense-192 repeat 2 for both engines. Those two
latency series are excluded. Exact frozen artifacts replayed only that reverse-order pair,
with the same Node binary, checkpoint, 350 warmup and 700 measured steps. Final statistics
select **30 original + 2 replacement runs: 34 executions, 32 retained**. Original raw data
and manifest were preserved; selection and derived analysis have separate receipts.
Both final profiles were also resampled after the repair CPU acknowledgements.

Validation overlap was qualified from recorded tool exits, existing file-time proxies and
ordered-read evidence. These are not OS scheduler traces or a causal explanation of a
particular spike. Replacement/profile windows were coordinated after explicit CPU-done
acknowledgements; new active repository chats were checked during the repair.

- The [runner](../engine-rust/benchmark-runner.ts) freezes a minified Node bundle and release
  WASM package. The isolated snapshot binds 444 source/build inputs; 343 shared dependency
  files are checked separately. Their combined 787-file map, prepared inputs and artifacts
  match before/after. Concurrent main source edits are outside this measured snapshot.
- TS core wraps advanceRuntimeElapsedFx with its production MessageChannel scheduler.
  Rust core wraps ordinary Engine.apply, including request decoding, candidate validation
  and event projection/copying, before full snapshot serialization. It uses no identity
  replay backup or benchmark gameplay shortcut.
- Serialization, schema validation and diagnostics outside core still allocate and affect
  later GC/cache behavior. This is a core interval inside a complete snapshot-processing
  loop, not an isolated Tick microbenchmark.
- Both process types also acquire common TS hydration. Startup, memory capacity, native-Rust
  speed, browser/Electron Worker execution, client queries/projections, rendering and host
  saves are outside these results. TS retains canonical Worker authority.

Full authored Config validation remains TS-owned. A known transport gap also remains:
a lone UTF-16 surrogate passes TS strings/JSON but cannot be represented by Rust String,
so the adapter rejects it as invalid-message. Covered parity is not universal input parity.

## Evidence and reproduction

- Measured clean source: `24d32c60b2c847ffb0df9137227181602ba9b002`.
  Optimization commits: `b921f7405`, `9abee84c6`, `24d32c60b`.
- Original full run and immutable manifest:
  `.out/engine-rust/optimization-reference/.out/engine-rust/benchmark/2026-11-08T13-41-49.288Z/`.
- Final selected data, exact replay receipts, derived analysis-manifest and pooled-summary:
  `.out/engine-rust/timing-repair/2026-11-08T15-08-35.010Z/`.
- Final clean profiles: `.out/engine-rust/optimization-reference/.out/engine-rust/profile/`
  `2026-11-08T15-23-02Z-eight-hubs/` and `2026-11-08T15-23-58Z-dense-64/`.
- Historical byte-identical control: `.out/engine-rust/benchmark/2026-11-08T06-06-48.659Z/`
  and `2026-11-08T12-03-45.974Z/`; initial profile
  `.out/engine-rust/profile/2026-11-08T11-39-02Z-eight-hubs/`.
- Isolated input hash: `9b810d9e73cda78b9c0847b284559d778b2278fb5e2e9cac7ded5932e0949a9d`.
- Combined 787-file hash: `dc0ab381190e26e896e1229c06978031ba658e556581732bf725c7d630c9eded`.
- Frozen bundle hash: `a378fde8b7fbb1a36a83ad9a27bde817e50346df0e24a8b6e9bc88d81cf1d634`.
- Frozen WASM hash: `013fe558d9c4bd2d39ed7fa02f4e0e8628947cf731e96e836f4e2c196df348ad`.

From a checkout of the measured commit, run `argc rust-benchmark`. Profile a completed
frozen run with `argc rust-profile <completed-run-directory> eight-hubs` or `dense-64`.
Raw diagnostics and the isolated runner remain under .out; only this performance report
is tracked. Earlier timeout/interrupted attempts are retained there as failed diagnostics
and supply no latency rows in this report.
