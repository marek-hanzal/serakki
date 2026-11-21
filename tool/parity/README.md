# Engine gameplay parity

Repository-only lockstep comparison of gameplay outcomes, committed facts,
session state and player views across native `@engine` builds. Both Sessions use
the [Game's native SKB3 binding](../../docs/domains/engine-worker.md).

```text
mise -C tool/parity install
mise -C tool/benchmark run install
mise -C tool/parity run install
mise -C tool/parity run check
mise -C tool/parity run run -- [--candidate <addon path>] [--only <prefix,…>] [--ticks N] [--seeds N] [--steps N] [--jobs N] [--create] [--skip-views]
mise -C tool/parity run harvest
mise -C tool/parity run coverage -- --only benchmark/scale-008
```

`run` builds the [Node-API addon](../../@napi/mise.toml) and uses it for the
reference. The candidate defaults to the reference addon in a separate Session.
`--candidate` accepts an absolute path or a path relative to `tool/parity`.
To compare two custom builds, run the same runner with
`mise -C tool/parity exec -- env SERAKKI_PARITY_REFERENCE=/path/to/reference.node tsx src/runner.ts --candidate /path/to/candidate.node`.
Results, scenarios and reports stay under `.out/<timestamp>/`.
The process exits nonzero on a divergence, crash or unreadable harvest in a full run.
`--create` checks world admission, a save and restore round trip and a start.
`--skip-views` omits view comparisons.
`coverage` repeats the run on an instrumented reference addon and writes the
llvm-cov summary and HTML under `.out/coverage/`.

- [`src/runner.ts`](src/runner.ts) builds the kernel and runs each scenario in its
  own process, so an engine crash is reported instead of ending the run.
- [`createParityScenariosFx`](src/fx/createParityScenariosFx.ts) assembles the
  scenarios: the [benchmark worlds](../benchmark/README.md), every built
  `project/*/build/pack.json`, seeded players, and the worlds `harvest` collects
  from the Game engine tests with their faulty mutants and identity-shifted twins.
- [`src/kernel.ts`](src/kernel.ts) runs one scenario through
  [`runParityLockstepFx`](src/fx/runParityLockstepFx.ts), which also tallies the
  gameplay coverage (outcomes, facts, refusals, results, observed views and hints).
- [`ParityIntent`](src/type/ParityIntent.ts) is the engine-neutral gameplay
  vocabulary. [`createParityEngineFn`](src/fn/createParityEngineFn.ts) drives
  either engine exactly as the Game Worker does, including Board observation,
  publication witnesses and origin admission.
- [`createParityIdentityFn`](src/fn/createParityIdentityFn.ts) pairs identities by
  first appearance ([`ParityIdentityKeys`](src/constant/ParityIdentityKeys.ts)) and
  drops protocol counters; `shifted/*` scenarios prove that renumbering is invisible.
- [`createPlayerParityScriptFn`](src/fn/createPlayerParityScriptFn.ts) chooses valid
  and deliberately invalid intents from the reference observation.
