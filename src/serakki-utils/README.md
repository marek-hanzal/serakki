# Repository utilities

The source-only Effect CLI is entered through `serakki-utils.ts`. Commands compose
existing domain operations; application code never imports these utilities.
[Development](../../wiki/_internal/engineering/development.md) owns commands and
[architecture](../../wiki/_internal/engineering/architecture.md#validation-and-delivery)
owns the unshipped boundary.

- `command/RepositoryCommand.ts`: route generation, version stamping and engine benchmark admission.
- `fx/runEngineBenchmarkFx.ts`: minified runner build, fixed sequential cases, child cleanup, source binding and atomic report publication.
- `engineBenchmark.node.ts`: one fresh Node process owns one canonical Runtime, warmup, timed commits, per-rotation activity and teardown.
- `constant/EngineBenchmarkScenarios.ts`: named shapes, density, active fraction, paired viewpoints and an eight-hub collision fixture.
- `fn/createEngineBenchmarkConfigFn.ts`: repeatable movement lanes and repeating Jobs, couriers, Item Reactions, phase timers from the portable synthetic template.
- `schema/EngineBenchmarkInputSchema.ts` and `schema/EngineBenchmarkResultSchema.ts`: exact process value boundaries.
- `fn/renderEngineBenchmarkReportFn.ts`: one numeric results table; no commentary, history registry or application-facing API.

`benchmark/engine-template.json` owns the authored building blocks. Movements
retain a vacant lane cell and couriers an exact fuel/output cell at every board
size. Sparse rooms may be passive; hubs retain all mechanics. Each active room
has a phase-marker Item whose 400 ms direct Intervals replace it and switch the
Atmosphere. The marker's bottom-row cell keeps this cadence independent of
movement and fuel placement. This template has no Space Intervals. Independent
Item timer UIDs and periods remain authored in their Interval arrays. Item Reactions retain their own timers, gates and hit counters.
Fixed dimensions and activity proportions vary by scenario without switching off
the retained mechanics.
The collision fixture is checked through the real scheduler; changing the cadence
may require new hub identities. Per-step batch sizes and background hub counts
stay aligned with raw timings. Histograms and measurement metadata remain in raw
JSON; the compact report shows latency, budget overruns, startup and total time.

Removing Space Reactions also retires their ready marker, producer Outcomes and
`spaceHits` metric; no replacement workload is introduced. This changes the
synthetic workload, so existing `benchmark/engine.md` timings are not directly
comparable. The historical report stays unchanged until an explicitly requested
benchmark run; this removal makes no new performance claim.

Use `argc benchmark` with no arguments. Only `benchmark/engine.md` is generated
and tracked by explicit user request; raw JSON, timings and logs stay in `.out/`.
This does not change engine gameplay, Tick policy, persistence or shipped bundles.
