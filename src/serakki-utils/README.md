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
- `engineBenchmark.node.ts`: one fresh Node process compiles one WASM C++ module, owns an isolated engine, warmup, timed commands, per-block activity and teardown.
- `fx/prepareEngineBenchmarkFx.ts`: validates authored input with the selected C++ image and performs finite start/payment commands before freezing its complete checkpoint.
- `fx/runPreparedEngineBenchmarkFx.ts`: the common native/WASM public SKB2 sampler and complete per-step conformance preflight; startup and steady samples have separate fields.
- `constant/EngineBenchmarkScenarios.ts`: named shapes, density, active fraction, paired viewpoints, all-room cadence and seven homogeneous 8–192 Board sizes.
- `constant/UltraEngineBenchmarkScenario.ts` and `fn/createUltraEngineBenchmarkConfigFn.ts`: explicit C++ stress preset with its own material/lifecycle population contract; shared by the paired matrix and the separate finite profiler.
- `fn/createEngineBenchmarkConfigFn.ts`: repeatable movement lanes and repeating Jobs, couriers, conditional pulses and phase timers from the portable synthetic template.
- `fn/readEngineBenchmarkGameplayFn.ts`: requested budgets and actual post-setup Board populations and cadence histograms for the three gameplay profiles.
- `schema/EngineBenchmarkInputSchema.ts`, `schema/PreparedEngineBenchmarkSchema.ts` and `schema/EngineBenchmarkResultSchema.ts`: exact authored, post-setup and measured process value boundaries.
- `fn/renderEngineBenchmarkReportFn.ts`: one numeric results table; no commentary, history registry or application-facing API.

`benchmark/engine-template.json` owns numeric authored building blocks. Project UIDs are explicit positive u32 values; each detached Item clone gets fresh nested definition UIDs. The forward conversion preserves the stress and gameplay populations, authored board order, quantities, periods and rules. Numeric identity ordering and the shared world RNG define a new simulation baseline. Movements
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

`gameplay-30`, `gameplay-100` and `gameplay-192` are agreed synthetic gameplay
budgets, not captured Mini or Serakki worlds. Their mixed square Boards use
65%/45%, 65%/45% and 70%/50% authored fill/active proportions. They cap moving
beings at 4/4/12 and fast Interval owners at 4/8/20 per Board; the clock counts as
one fast owner despite its two timers. Courier Production owners have no Move
timer. Other active owners use 1–2 s Counter timers, 20 s replacement and a 15 s
local Atmosphere phase. Pulse gates keep the Counter check first, followed by a
Board-local Range and a neighboring-cell Pattern. Renderer Artwork Conditions
are excluded from these headless workloads.

The profiles cluster 30/100/150 Production owners into the first 3/10/15 Boards,
ten per Board: one real fuel courier and seven input-free Jobs at 30 s, plus two
input-free Jobs at 120 s. Couriers retain paid input, exact output placement and
self-Order renewal. Both 35 s measured halves must still contain Moves,
interactions, completed Jobs and hits; 120 s Jobs stay in flight through the
105 s simulation. Optional gameplay metadata reports requested ratios separately
from actual post-paid-setup counts, including per-Board fill/active fractions,
moving beings, fast owners, factories, couriers and period/duration histograms.
Rounding and the consumed fuel cell mean actual ratios differ from requested
ones. These budgets do not narrow the engine's admitted 1–64 Board dimensions.

The synthetic workload uses conditional periodic attempts with no observation-wave
closure. Existing `benchmark/engine.md` timings remain historical and are not a
measurement of this current workload. Run the benchmark explicitly before making
new performance claims.

The paired native/WASM benchmark freezes one complete post-paid-setup
`{ sequence, identityCursor, random, state }` checkpoint produced by finite C++
commands. Both hosts restore it exactly; no separate revision map, identity tape,
namespace or seed reset exists. Both bindings use owned `Uint8Array` SKB2 bytes
and the same functional Config projection. There is no TypeScript gameplay
implementation in setup or measurement. A separate 1,050-step preflight compares
each complete reply, checkpoint, RNG and identity cursor, with independent full
World inspection and checkpoint nonmutation checks on both hosts.

Each fresh timing process admits one image, then creates one engine from the
common checkpoint. Image read, WASM module compilation/admission, native module
load and instance creation/restore are separate startup observations. Steady
samples use 350 warmup and 700 measured steps. Whole SKB2 command cost is primary;
request encoding and reply decoding are included on both hosts. Schema checks,
population capture and full inspection stay outside the timer. `coreMs` is
secondary: native uses its C++ monotonic clock and WASM uses the host's WASI
monotonic-clock import, without subtracting their different clock overhead.
Command and explicit-snapshot runs report distinct boundaries. Two fresh-process
repeats retain both host orders; per-run percentiles remain separate.

`argc engine-benchmark` runs 19 named cases: ten ordinary/mixed/gameplay cases,
seven identical-Board sizes (8, 16, 32, 64, 96, 128, 192), and the two Ultra
work/Condition cases. Population, actual committed work, every per-run sample and
both 35 s renewal-cycle witnesses remain in raw data. The homogeneous sizes vary
Space/Item population with fixed per-Board workload; they are not a density axis.
Ultra's Items plus in-flight material Jobs remain constant, while actual Item
counts may fluctuate. Neither curve establishes a universal complexity bound.
`argc benchmark` remains the single-host WASM convenience runner for the 17
ordinary and homogeneous cases.

Use `argc benchmark` with no arguments. Only `benchmark/engine.md` is generated
and tracked by explicit user request; raw JSON, timings and logs stay in `.out/`.
This does not change engine gameplay, Tick policy, persistence or shipped bundles.

`ultra-64` initializes 64 global 17×17 Boards, each with 246 Items (85.12% fill):
115 A, 115 B and 16 resource C. All three roles run 100 ms Counter updates,
200/300 ms wandering/targeted Move, 400 ms Range/Any/typed Pattern gates
and a 3 s spawn/remove-or-Replace lifecycle. A supplies Apply and all roles
supply Receive rules; every role participates in movement-triggered interactions.
A/B also attempt free 700 ms or material 100 ms Jobs every 500 ms;
consumed C returns on material completion. C is active but owns no Job.
The lifecycle runs before Order, so a paid material Job finishes before its
owner can be retired. Committed Items plus active material Jobs remain 15,744;
transient occupancy is recorded rather than advertised as an exact constant.
Rare Time/Atmosphere rolls are authored too; renderer, navigation, resets and
owned Inventory growth are intentionally outside this bounded stress world.
Full-Board Range counts and synchronized timers exaggerate pressure deliberately.

`ultra-64-conditions` keeps that workload and adds four independent 100 ms
Available gates per Item, each leading to an empty Sequence. Full and
short-circuit AND/OR groups combine Counter, nested groups, Range and Pattern
Rules. A false gate skips only its own empty plan. This exercises Condition work
while retaining the ordinary movement, interaction, Job and lifecycle load.
Use `argc engine-profile-prepare --scenario ultra-64-conditions [addon]`; plain
preparation still selects the original Ultra. Both freezes remain separate and
native A/B comparisons use identical input/kernel bytes within each variant.

`argc engine-profile-prepare [addon]` freezes this input, the existing C++ image,
matching dSYM/LTO files and the minified `engine/benchmark-kernel.ts` runner.
It does not build or time TypeScript. `argc engine-profile <run> --mode
timing|witness|aggregate|time|counters --steps 100` advances 20 warmup and 100
measured steps, sequentially across every Board. Timing measures native `coreMs`
and the command plus its selected binary decode separately; assertions and event census
stay outside both timers. Witness snapshots every step, aggregate enables
command-only aggregate clocks, time records native Time Profiler stacks, and
counters requests the installed CPU Counters template. Availability and actual
hardware-counter coverage must be checked from the recording.
All observations and symbolization stay in `.out/`; only `benchmark/engine.md`
receives the performance findings. Normal gameplay and legacy cases stay as
regression controls for later engine changes, with P50/P95/P99/MAX and AVG.
