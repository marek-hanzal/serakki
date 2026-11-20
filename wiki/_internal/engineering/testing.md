# Serakki testing and validation

This is the canonical contract for test necessity, permanent scenarios, task validation, development validation authority and validation evidence. Read it before planning or performing validation, or adding or changing tests. [AGENTS.md](../../../AGENTS.md) owns general work and review; [code-grammar.md](code-grammar.md) owns implementation grammar and [architecture.md](architecture.md) owns runtime boundaries. Commands live in module-owned mise tasks; [development.md](development.md) owns their operation and delivery flow.

Tests are fast risk feedback, not a coverage project. The existing local suite remains in use. A small test kernel, E2E-only validation or a few selected scenarios do not replace that suite or its current closing gates. This contract does not authorize a broad audit, deletion, disabling or bypass of existing tests and gates.

## Decide whether a new permanent scenario is necessary

A new permanent scenario is not the default response to a code change. A request to test authorizes relevant validation, not automatic growth of the permanent suite. In the implementation plan, before adding a scenario, state:

- The concrete critical or substantial Serakki product failure and its impact.
- The specific proof missing from existing owning tests or other relevant evidence. Search those proofs first; a new feature, function, hook or component is not itself a proof gap.
- The smallest suitable authoritative owner and proof, with maintenance cost proportionate to the failure it protects.

This gate applies to another `it`, a parametrized case and a supporting fixture or harness as well as a new test file. Test count, coverage targets, implementation spelling or the ability to construct a scenario are not sufficient reasons. Reuse a relevant existing scenario or extend it minimally when that closes the actual gap; do not repeat lower-layer facts through a higher layer. A focused temporary investigation may provide the needed evidence without becoming a permanent scenario.

The independent reviewer checks necessity, the named failure, the proof gap and the chosen owner. This is an engineering/review decision under this contract, not a requirement for human confirmation of each test or assertion. Preserve targeted replacement of a genuinely subsumed scenario; it does not authorize a suite-wide cleanup.

## Permanent test ownership

- C++ owning scenarios and their fixtures live in [`@engine/test/`](../../../@engine/test). TypeScript product and host tests belong to their modules under `@game/test/`, `@studio/test/`, `@web/test/` and `@cli/test/`. Run the module-owned mise tasks. Each app owns its fixtures. Studio consumes Game production owners; CLI and Web may consume Game and Studio production domains. Game tests never consume Studio source or fixtures. Web's engine-backed tests run its WASM image; native addon fixtures stay with Game. Keep test support alongside its owning tests and mirror the production domain/type path where it improves navigation.
- Every test protects one named Serakki regression: a high-risk behavior, invariant, failure boundary, or lifecycle contract. If that regression cannot be stated, do not add the test.
- Repository-only tooling has no permanent test suites: build/bundler configuration, packaging, release/deployment/infra orchestration, offline publication and artifact generation, repository utilities. Validate a changed tool through its actual operation when needed. Shipped Game, Studio and CLI behavior, runtime boundaries and player/project data operations retain their product tests.
- Test the authoritative lower layer. A higher-layer test must prove a distinct boundary risk such as admission, exact identity wiring, cancellation, stale-result suppression, destructive navigation, or settlement—not repeat engine/schema/selector facts through React DOM.
- Prioritize engine transactions, Tick, jobs, output, placement, Apply/Receive ownership, persistence, compiler, and game-directory integrity and load; then renderer-process concurrency; UI presentation last.
- Do not test copy, CSS/token spelling, markup inventories, visual tuning, framework behavior, trivial passthroughs, schema mechanics, enum membership, defaults, or permutations without distinct risk.
- Symlinks and junctions are unsupported; do not add or retain test scenarios for them.
- Use the smallest representative synthetic fixture. Permanent tests must not depend on `project/serakki`, generated official snapshots, or platform packaging.
- Keep scenarios readable. Around 250 lines is a review signal; move non-trivial fixtures beside `Foo.test.ts` under `Foo.test/`, without a global fixture DSL.
- Search the owning suites first. Do not duplicate an existing proof; delete an older scenario when a new one subsumes it.
- Test private `*Fn` helpers through their owner's public behavior. Extract and test a standalone pure operation only when it owns an independent contract rather than to make an implementation detail importable.
- Do not add source-text or custom-AST policy tests for names, calls, copy, token spelling or topology; these are checked through the existing grammar, dependency tools and review. The layout, accessibility and motion exclusions in [AGENTS.md](../../../AGENTS.md) still apply to tests: accessibility-only behavior is not a new regression to cover.

## Validate the task at the actual boundary

- Run the narrowest useful focused suite while implementing. Module `check` tasks, build, hosted/platform delivery, and packaging are deliberate closing gates, not substitutes for focused feedback.

Reuse existing focused tests first, then select affected checks and broader closing gates according to the changed risk. Choose actual product, integration, hosted E2E or native validation when it proves a boundary that the local deterministic or mocked proof cannot establish. Hosted success does not establish offline, Electron or native-filesystem behavior; when that boundary changes, select the matching native execution or artifact proof. Neither automatic E2E for every task nor permanent test creation is required. Do not demand a new run solely to repeat traceable evidence for unchanged relevant inputs; recheck where the source, dependency, build input or concrete doubt changes what the evidence establishes.

For a stateful change, observe the expected product state and the actual state at its owner, including save/reload when persistence is relevant. A green unit test, build, prepared artifact and deployed runtime establish different things. A fixture or mock does not establish a native, provider or hosted result.

## Development validation authority

For an authorized implementation or validation task, the agent may deploy the version under test to the development website with `mise run web:deploy-dev` (see [infra](../../../infra/README.md)) when that is needed for valid evidence. Verify the actual target first. Production deployment, release publication, and provider/account, DNS or state-backend changes require separate authorization. A read-only review may establish the need for a deployment but never performs it.

## Bind and report evidence

Record the target source SHA and relevant frozen inputs; include build/artifact identity and seed or fixture identity when they affect the result. Check the relevant inputs before and after execution. If concurrent input changes break that binding, do not report the run as proof of the final state.

Report the expected and actual product state and distinguish source inference, deterministic/synthetic or mocked proof, native execution, generated output and hosted/live observation. State the scope and limits rather than promoting one evidence type into another. Report failures, hangs, skips and unavailable platforms honestly; separate an environment, fixture, collection or infrastructure failure from a demonstrated product regression. An empty log alone is not exit evidence.

Keep generated diagnostics and temporary probes under repository `.out/`, with browser screenshots, traces and snapshots under `.out/playwright/`, as required by [AGENTS.md](../../../AGENTS.md). Never commit those artifacts; remove probes when their work is done.

## Local, platform and release validation

Validation and delivery use these local boundaries:

- Module-owned `check` tasks own the existing source, type, lint, dependency and test gates. Use focused tests while implementing, then affected and broader checks according to risk. Root `check` runs Engine release tests and sanitizers, then the complete Game, Studio, Web, CLI and benchmark checks sequentially; integration through those consumers covers the bindings. It adds no separate validation policy or tool configuration. Authored config and typed resource-reference validation belong to the CLI. Build/package validation and release orchestration remain separate from `check`. The complete local test suite is authoritative.
- A regression selected by the Vitest `platform` project must exercise a concrete native filesystem/path, subprocess, portable artifact I/O or real Electron-runtime boundary. Select exact test files in the canonical Vitest configuration; a folder name, mock of Electron or temporary fixture alone is not a portability reason. `mise -C @game run test -- --project platform` (or the corresponding Studio task) establishes native behavior only on the executing operating system. Build tasks run on a macOS arm64 host and cross-compile Windows outputs; Windows runtime and packaged-app evidence must be obtained separately on Windows. Report unavailable platforms; a platform subset does not replace focused tests or the complete closing gate.
- There is no hosted CI; validation and delivery are local. Desktop `build-macos` and `build-win` tasks compile and package in order; `build` completes both sequentially under a shared output lock. Low-level `package-*` tasks consume already prepared files and do not verify their source or edition coherence. Signed release, version/tag automation and Steam upload/activation have no tasks. Packaging, Steam upload/branch readback, installation, launch and gameplay validation establish separate evidence.

Neither edition has a native Linux build. Linux gameplay validation
uses the Windows build through Proton, with the exact game BuildID, distribution,
Proton version and graphics environment recorded. Exercise launch, interaction,
overlay, audio, save/reload and cross-device Cloud where advertised; a native
Linux packaging or Windows cross-build is not Proton runtime proof.
