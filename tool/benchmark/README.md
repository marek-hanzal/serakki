# Native engine benchmark

Repository-only native measurements, with module-owned source, dependencies and
mise tasks. It consumes the [`@napi` build](../../@napi/mise.toml) and Game's
configuration, SKB2 and checkpoint contracts directly. Application builds do not
depend on this tool.

```text
mise -C tool/benchmark install
mise -C tool/benchmark run install
mise -C tool/benchmark run check
mise -C tool/benchmark run run -- scale-008
mise -C tool/benchmark run run -- --prepare-only scale-008
```

`install` also installs [Game's dependencies](../../@game/README.md), because the
runner imports its production TypeScript sources. `run` builds Node-API first
and uses the `tsx` version pinned in this module's mise tools.
The npm backend uses npm's standard launcher, without injecting `NODE_PATH` into
the isolated benchmark process.
With no scenario arguments it measures the complete
19-case matrix and atomically replaces [`benchmark/engine.md`](../../benchmark/engine.md),
the single tracked engine performance report. Raw data, logs and runner builds stay under `.out/`.
Named scenarios publish only into this module's `.out/<timestamp>/`. The authored
[`benchmark/engine-template.json`](../../benchmark/engine-template.json) remains the
canonical synthetic input. Failed or interrupted runs preserve the tracked report.
Native profiler restoration is separate.

- [`src/runner.ts`](src/runner.ts) owns input fingerprints, the inline Vite kernel
  build, a frozen native image, sequential child processes and report publication.
- [`src/kernel.ts`](src/kernel.ts) is the isolated preparation/measurement entrypoint.
- [`prepareEngineBenchmarkFx`](src/fx/prepareEngineBenchmarkFx.ts) validates the
  authored world and freezes its complete post-start/payment checkpoint.
- [`runPreparedEngineBenchmarkFx`](src/fx/runPreparedEngineBenchmarkFx.ts) measures
  native commands and explicit snapshots, with schema and integrity checks outside
  timing.
- [`EngineBenchmarkScenarios`](src/constant/EngineBenchmarkScenarios.ts) owns the
  ordinary/gameplay/scaling matrix. The two `Ultra*Scenario` constants add the
  synchronized lifecycle and Condition stress worlds. Their config generators
  preserve exact authored identities, command order and vacant movement lanes.

Each timing process restores the same complete checkpoint, executes 350 warmup
and 700 measured steps, and checks real Moves, interactions, Jobs and Counter hits
in both measured halves. Command and explicit-snapshot boundaries each run twice.
Final checkpoint hashes, committed work and population must agree across repeats.
Every initialized Board participates; selecting a viewpoint never throttles the
other Boards. Sampling blocks contain 50 steps. Module load and instance restore
are reported separately from steady samples.

`gameplay-30`, `gameplay-100` and `gameplay-192` are agreed synthetic budgets,
not captured player worlds. The `scale-*` cases vary Board count with identical
per-Board workload. Ultra keeps its 64 synchronized 17×17 Boards and real material
Job lifecycle; its Condition variant adds gates without changing that lifecycle.

Likely impact: benchmark startup, workload generation and measurement reports.
Explicit non-impact: engine behavior, Game/CLI/Web builds and portable game data.
