# Repository utilities

The source-only Effect CLI is entered through `serakki-utils.ts`. Commands compose
existing domain operations; application code never imports these utilities.
[Development](../../wiki/_internal/engineering/development.md) owns commands and
[architecture](../../wiki/_internal/engineering/architecture.md#validation-and-delivery)
owns the unshipped boundary.

- `command/RepositoryCommand.ts`: route generation, version stamping, engine benchmarks and advisory dead code analysis.
- `fx/readRepositoryUsageProgramFx.ts`: TypeScript source admission and production entrypoint reachability.
- `fx/analyzeRepositoryUsageFx.ts`: symbol and property usage from production and test code.
- `fx/writeRepositoryUsageReportFx.ts`: agent-readable Markdown publication under `.out/dead-code/`.
- `fx/runEngineBenchmarkFx.ts`: minified runner build, fixed sequential cases, child cleanup, source binding and atomic report publication.
- `engineBenchmark.node.ts`: one fresh Node process owns one canonical Runtime, warmup, timed commits, per-block activity and teardown.
- `constant/EngineBenchmarkScenarios.ts`: named shapes, density, active fraction, paired viewpoints and all-room cadence.
- `fn/createEngineBenchmarkConfigFn.ts`: repeatable movement lanes and repeating Jobs, couriers, conditional pulses and phase timers from the portable synthetic template.
- `schema/EngineBenchmarkInputSchema.ts` and `schema/EngineBenchmarkResultSchema.ts`: exact process value boundaries.
- `fn/renderEngineBenchmarkReportFn.ts`: one numeric results table; no commentary, history registry or application-facing API.

`benchmark/engine-template.json` owns the authored building blocks. Movements
retain a vacant lane cell and couriers an exact fuel/output cell at every board
size. Sparse rooms may be passive; hubs retain all mechanics. Each active room
has a phase-marker Item whose 400 ms direct Intervals replace it and switch the
Atmosphere. The marker's bottom-row cell keeps this cadence independent of
movement and fuel placement. Independent
Item timer UIDs, periods and Available gates remain authored in their Interval arrays. Pulses update hit Counters only when their ordinary Condition passes.
Fixed dimensions and activity proportions vary by scenario without switching off
the retained mechanics.
Every initialized room participates in each step. Per-step batch sizes and
non-current hub counts stay aligned with raw timings. Histograms and measurement
metadata remain in raw JSON; the compact report shows latency, budget overruns,
startup and total time. Sampling blocks contain 50 steps and do not select or
throttle simulation owners.

The synthetic workload uses conditional periodic attempts with no observation-wave
closure. Existing `benchmark/engine.md` timings remain historical and are not a
measurement of this current workload. Run the benchmark explicitly before making
new performance claims.

Use `argc benchmark` with no arguments. Only `benchmark/engine.md` is generated
and tracked by explicit user request; raw JSON, timings and logs stay in `.out/`.
This does not change engine gameplay, Tick policy, persistence or shipped bundles.
