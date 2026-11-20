# Engine gameplay parity

Repository-only lockstep comparison of two engines while the C++ engine is
rewritten into `@engine-next`. Parity measures gameplay results, never engine
internals: wire format, sequences, publication epochs and concrete identity
values are not compared.

```text
mise -C tool/parity install
mise -C tool/parity run install
mise -C tool/parity run check
mise -C tool/parity run run -- [--only <prefix,…>] [--candidate <spec>] [--ticks N] [--seeds N] [--steps N] [--jobs N]
mise -C tool/parity run coverage -- [same options]
```

`run` builds the reference [Node-API addon](../../@napi/mise.toml) and compares it
with the candidate spec (`skb2:<addon path>`; the reference itself by default,
which proves the harness deterministic). Results, scenarios and reports stay under
`.out/<timestamp>/`; the process exits non-zero on any divergence or crash.
`coverage` repeats the run on an instrumented reference addon and writes the
llvm-cov summary and HTML under `.out/coverage/`.

- [`src/runner.ts`](src/runner.ts) assembles the scenarios (the
  [benchmark worlds](../benchmark/README.md), every built `project/*/build/pack.json`
  and seeded players), builds the kernel and runs each scenario in its own process,
  so an engine crash is reported instead of ending the run.
- [`src/kernel.ts`](src/kernel.ts) runs one scenario through
  [`runParityLockstepFn`](src/fn/runParityLockstepFn.ts).
- [`ParityIntent`](src/type/ParityIntent.ts) is the engine-neutral gameplay
  vocabulary; each adapter ([`createSkb2ParityEngineFn`](src/fn/createSkb2ParityEngineFn.ts))
  supplies its own protocol stamps.
- [`createParityIdentityFn`](src/fn/createParityIdentityFn.ts) pairs identities by
  first appearance and drops protocol counters before comparison.
- [`createPlayerParityScriptFn`](src/fn/createPlayerParityScriptFn.ts) chooses valid
  and deliberately invalid intents from the reference observation.

Likely impact: engine rewrite validation. Explicit non-impact: product builds,
engine behavior and authored content.
