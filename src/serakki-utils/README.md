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
- `fn/createEngineBenchmarkConfigFn.ts`: repeatable movement lanes and repeating Jobs, couriers, Reactions, phase timers and Space consumers from the portable synthetic template.
- `schema/EngineBenchmarkInputSchema.ts` and `schema/EngineBenchmarkResultSchema.ts`: exact process value boundaries.
- `fn/renderEngineBenchmarkReportFn.ts`: one numeric results table; no commentary, history registry or application-facing API.

`benchmark/engine-template.json` owns the authored building blocks. Movements
retain a vacant lane cell and couriers an exact fuel/output cell at every board
size. Sparse rooms may be passive; hubs retain all mechanics. Each active room
has five Interval alternatives and five independent Reactions. The Interval swaps the phase marker and creates a ready marker every 400 local milliseconds. One Reaction consumes the ready marker and four read the active phase. The two bottom-row cells keep this cadence independent of movement and fuel placement. Fixed dimensions
and activity proportions vary by scenario without switching off engine features.
The collision fixture is checked through the real scheduler; changing the cadence
may require new hub identities. Per-step batch sizes and background hub counts
stay aligned with raw timings. Histograms and measurement metadata remain in raw
JSON; the compact report shows latency, budget overruns, startup and total time.

Use `argc benchmark` with no arguments. Only `benchmark/engine.md` is generated
and tracked by explicit user request; raw JSON, timings and logs stay in `.out/`.
This does not change engine gameplay, Tick policy, persistence or shipped bundles.
