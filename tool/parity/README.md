# Engine gameplay parity

Repository-only lockstep comparison of two engines while the C++ engine is
rewritten into `@engine-next`. Parity measures gameplay results, never engine
internals: wire format, sequences, publication epochs and concrete identity
values are not compared.

```text
mise -C tool/parity install
mise -C tool/parity run install
mise -C tool/parity run check
mise -C tool/parity run run -- [--only <prefix,…>] [--candidate <spec>] [--ticks N] [--seeds N] [--steps N] [--jobs N] [--create] [--skip-views]
mise -C tool/parity run checked -- [same options]
mise -C tool/parity run coverage -- [same options]
mise -C tool/parity run harvest
mise -C tool/parity run ab -- [--only <prefix,…>] [--repeats <even N>] [--workloads tick,snapshot,session] [--warmup N] [--measured N] [--facts]
```

`run` builds the reference [Node-API addon](../../@napi/mise.toml), the
[`@engine-next`](../../@engine-next/README.md) addon and its generated SKB3 codec
(`next`, into `.out/protocol`), then compares the reference with the candidate spec:
`skb2:<addon path>` (the reference itself by default, which proves the harness
deterministic) or `skb3:<addon path>`, or `--candidate next` for the `@engine-next` addon. Results, scenarios and reports stay under
`.out/<timestamp>/`; the process exits non-zero on any divergence or crash.
`checked` runs the `@engine-next` addon built with internal invariant checks
(`--candidate next-checked`). `--create` replaces every script with world admission, one save and restore
round trip and a start; `--skip-views` leaves the player's views out of the comparison.
`coverage` repeats the run on an instrumented reference addon and writes the
llvm-cov summary and HTML under `.out/coverage/`.
`ab` times the reference against the `@engine-next` addon on the
[benchmark worlds](../benchmark/README.md): [`src/ab.ts`](src/ab.ts) copies both
addons into its output, prepares each world's checkpoint once with the reference,
then runs every timing in a fresh [`src/abKernel.ts`](src/abKernel.ts) process,
alternating the engines' order over an even number of pairs, and refuses battery
power. Both engines must end every run in the same canonical gameplay state, and
the frozen addons and kernel bundle must hash alike at the end. The report
(`.out/ab/<timestamp>/ab-report.md`, with `ab.json`), rewritten after every finished
row so a long run can be followed, records HEAD, changed paths
and those hashes, and gives milliseconds per tick from request encode to decoded
reply, startup and RSS; it never touches [`benchmark/engine.md`](../../benchmark/engine.md).
The candidate replies without facts, as the Game does without diagnostics, while
the reference always encodes them; `--facts` makes the candidate reply with them too.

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

## Accepted divergences

The candidate differs from the reference where parity deliberately does not
compare:

- Item `ui`, `trigger` and `artwork` operands. The reference keeps a malformed
  operand as a deferred fault and fails the Board or Detail read that reaches it.
  The candidate's SKB3 codec cannot encode an unknown `ui` or `trigger` name, so
  such a world is refused at construction, and the candidate reads `artwork` as
  authored: a material UID 0 renders as 0 and an alternative with Condition UID 0
  is always active. Only a
  configuration that bypasses `readCoreGameConfigFn` reaches this, and no
  scenario builds one, so no step masks it.

Likely impact: engine rewrite validation. Explicit non-impact: product builds,
engine behavior and authored content.
