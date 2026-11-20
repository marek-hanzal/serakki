# Serakki testing and validation

This contract owns test necessity, permanent test ownership, task validation and evidence. [AGENTS.md](../../../AGENTS.md) owns general work and review; [code-grammar.md](code-grammar.md) owns implementation grammar.

Tests are fast risk feedback, not a coverage project. Every permanent test costs every future change; keep only tests that protect a named regression.

## Run tests

| Module | Focused | Note |
| --- | --- | --- |
| `@engine` | `mise -C @engine run test` | xmake builds and runs all native tests; `test-sanitize` adds ASan/UBSan. |
| `@game` | `mise -C @game run test -- <test files>` | Builds the native engine addon first (incremental). Add `--project platform` for native boundary tests. |
| `@studio` | `mise -C @studio run test -- <test files>` | Builds Electron output and the native addon first (incremental). Add `--project platform` for native boundary tests. |
| `@web` | `mise -C @web run test -- <test files>` | Builds the WASM engine first. |
| `@cli` | `mise -C @cli run test -- <test files>` | Compiles the CLI and native addon first. |

Arguments after `--` go to Vitest. Each TypeScript module's `check` runs its full tests plus `typecheck`, `lint`, `deps`, `jscpd` and `knip`. The engine has no `check`; its closing gate is `test` plus `test-sanitize`. Root `mise run check` runs the engine tests and sanitizers, then every TypeScript module and `tool/benchmark`. Use focused tests while implementing, then affected checks, then the module `check` as the closing gate, according to risk.

## Add a test only for a missing proof

A new permanent scenario is not the default response to a code change. Before adding one, state in the plan:

- the concrete Serakki failure and its impact,
- the proof missing from existing owning tests (search them first; a new function or component is not itself a gap),
- the smallest authoritative owner for the proof.

This applies to a new `it`, a parametrized case and a supporting fixture as well as a new file. Test count, coverage or the ability to construct a scenario are not reasons. Reuse or minimally extend an existing scenario when that closes the gap. A temporary probe under `.out/` may provide the evidence without becoming permanent. The reviewer checks the named failure, the gap and the owner; no human confirmation per test is needed.

## Delete tests that do not earn their cost

Deleting a test is welcome when it protects no named regression, repeats a lower-layer proof through a higher layer, is subsumed by another scenario, or tests something this contract excludes. Name the scenario that keeps the real proof, if any; the deletion is reviewed like any other change.

Never disable, skip or bypass a test or gate (`.skip`, `.only`, narrowed includes, removed `check` steps). Fix it or delete it under the rule above.

## What permanent tests cover

- Each test protects one named regression: a high-risk behavior, invariant, failure boundary or lifecycle contract.
- Test the authoritative lower layer. A higher-layer test must prove a distinct boundary risk (admission, exact identity wiring, cancellation, stale-result suppression, destructive navigation, settlement), not repeat engine, schema or selector facts through React DOM.
- Priority: engine transactions, Tick, Jobs, output, placement, Apply/Receive ownership, persistence, compiler, game-directory integrity and load; then renderer concurrency; UI presentation last.
- Do not test copy, CSS or token spelling, markup inventories, visual tuning, framework behavior, trivial passthroughs, schema mechanics, enum membership, defaults, or permutations without distinct risk.
- Do not add source-text or custom-AST policy tests for names, calls, copy, tokens or topology; grammar, Dependency Cruiser and review cover those.
- Test private `*Fn` helpers through their owner's public behavior. Extract a pure operation for testing only when it owns an independent contract.
- Symlinks and junctions are unsupported; no scenarios for them. Accessibility-only behavior is not a regression ([AGENTS.md](../../../AGENTS.md)).
- Repository-only tooling (build/bundler configuration, packaging, release, infra, publication, artifact generation, repository utilities) has no permanent tests; validate a changed tool by running it.

## Test ownership and fixtures

- C++ scenarios and fixtures live in [`@engine/test/`](../../../@engine/test). TypeScript tests live in their module's `test/` (`@game`, `@studio`, `@web`, `@cli`), mirroring the production domain path where that helps navigation.
- Each app owns its fixtures. Studio tests may consume Game production owners; CLI and Web may consume Game and Studio. Game tests never consume Studio source or fixtures. Web engine tests run its WASM image; native addon fixtures stay with Game.
- Use the smallest representative synthetic fixture. Permanent tests never depend on `project/serakki`, generated official snapshots or packaging.
- Test files follow the long-file rule in [AGENTS.md](../../../AGENTS.md); move non-trivial fixtures beside `Foo.test.ts` under `Foo.test/`, without a global fixture DSL.
- A Vitest `platform` project test must exercise a concrete native filesystem/path, subprocess, portable artifact I/O or real Electron-runtime boundary, selected by exact file in the module's Vitest configuration. A folder name, an Electron mock or a temporary fixture alone is not a reason to put a test there, and the platform subset never replaces focused tests or the closing gate.

## Validate at the actual boundary

- Reuse existing focused tests first, then choose affected checks by risk. Use real product, native or artifact validation when it proves a boundary that deterministic or mocked tests cannot.
- For a stateful change, observe the expected and actual state at its owner, including save/reload when persistence is involved.
- A green unit test, a build, a prepared artifact and a running app establish different things. A mock does not establish native or live behavior, and a hosted website run does not establish offline, Electron or native-filesystem behavior.
- Do not rerun only to repeat traceable evidence for unchanged inputs.

## Platforms and delivery

- Build tasks run on a macOS arm64 host and cross-compile Windows x64. A test run proves behavior only on the executing OS; Windows runtime and packaged-app evidence comes from Windows.
- Linux has no native build. Linux gameplay validation runs the Windows build through Proton, recording the BuildID, distribution, Proton version and graphics environment, and exercises launch, interaction, overlay, audio, save/reload and Cloud where advertised.
- `build-macos` / `build-win` compile and package; `package-*` only assembles prepared files without verifying them. Signing, version/tag automation and Steam upload have no tasks. Packaging, upload, installation, launch and gameplay are separate evidence.
- For an authorized implementation or validation task, the agent may deploy the version under test to the development website with `mise run web:deploy-dev` ([infra](../../../infra/README.md)) after verifying the target. Production deployment, release publication, and provider, DNS or state-backend changes need separate authorization. A read-only review never deploys.

## Report evidence

- Record the source SHA and relevant inputs (build, fixture, seed). If inputs changed during the run, it is not proof of the final state.
- Label evidence with one of: **reproduced** (native or live execution observed), **deterministic test** (including mocked), **generated output**, **structural inference** (from source), **hypothesis** (not evidence). Do not promote one into another.
- Report failures, hangs, skips and unavailable platforms honestly, and separate environment or fixture failures from product regressions. An empty log is not exit evidence.
- Diagnostics and probes go under `.out/` (browser artifacts under `.out/playwright/`), are never committed, and probes are removed when done.
