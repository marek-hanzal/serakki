# Serakki testing and validation

This is the canonical contract for test necessity, permanent scenarios, task validation, development validation authority and validation evidence. Read it before planning or performing validation, or adding or changing tests. [AGENTS.md](../../../AGENTS.md) owns general work and review; [CODE_GRAMMAR.md](code-grammar.md) owns implementation grammar and [ARCHITECTURE.md](architecture.md) owns runtime boundaries. Actual commands remain in [Argcfile.sh](../../../Argcfile.sh); [DEVELOPMENT.md](development.md) owns their operation and delivery flow.

Tests are fast risk feedback, not a coverage project. The existing local suite remains in use. A small test kernel, E2E-only validation or a few selected scenarios do not replace that suite or its current closing gates. This contract does not authorize a broad audit, deletion, disabling or bypass of existing tests and gates.

## Decide whether a new permanent scenario is necessary

A new permanent scenario is not the default response to a code change. A request to test authorizes relevant validation, not automatic growth of the permanent suite. In the implementation plan, before adding a scenario, state:

- The concrete critical or substantial Serakki product failure and its impact.
- The specific proof missing from existing owning tests or other relevant evidence. Search those proofs first; a new feature, function, hook or component is not itself a proof gap.
- The smallest suitable authoritative owner and proof, with maintenance cost proportionate to the failure it protects.

This gate applies to another `it`, a parametrized case and a supporting fixture or harness as well as a new test file. Test count, coverage targets, implementation spelling or the ability to construct a scenario are not sufficient reasons. Reuse a relevant existing scenario or extend it minimally when that closes the actual gap; do not repeat lower-layer facts through a higher layer. A focused temporary investigation may provide the needed evidence without becoming a permanent scenario.

The independent reviewer checks necessity, the named failure, the proof gap and the chosen owner. This is an engineering/review decision under this contract, not a requirement for human confirmation of each test or assertion. Preserve targeted replacement of a genuinely subsumed scenario; it does not authorize a suite-wide cleanup.

## Permanent test ownership

- All tests and test-only support live under the top-level `test/` tree beside `src/`, never inside `src/`. Mirror the production domain/type path where it makes ownership easier to locate; do not invent deeper test-only topology for a single fixture.
- Every test protects one named Serakki regression: a high-risk behavior, invariant, failure boundary, or lifecycle contract. If that regression cannot be stated, do not add the test.
- Repository-only tooling has no permanent test suites: build/bundler configuration, packaging, release/deployment/infra orchestration, offline publication and artifact generation, repository utilities. Validate a changed tool through its actual operation when needed. Shipped Game, Studio and CLI behavior, runtime boundaries and player/project data operations retain their product tests.
- Test the authoritative lower layer. A higher-layer test must prove a distinct boundary risk such as admission, exact identity wiring, cancellation, stale-result suppression, destructive navigation, or settlement—not repeat engine/schema/selector facts through React DOM.
- Prioritize engine transactions, Tick, jobs, output, placement, Apply/Receive ownership, persistence, compiler, and game-directory integrity and load; then renderer-process concurrency; UI presentation last.
- Do not test copy, CSS/token spelling, markup inventories, visual tuning, framework behavior, trivial passthroughs, schema mechanics, enum membership, defaults, or permutations without distinct risk.
- Symlinks and junctions are unsupported; do not add or retain test scenarios for them.
- Use the smallest representative synthetic fixture. Permanent tests must not depend on `game/serakki`, generated official snapshots, or platform packaging.
- Keep scenarios readable. Around 250 lines is a review signal; move non-trivial fixtures beside `Foo.test.ts` under `Foo.test/`, without a global fixture DSL.
- Search the owning suites first. Do not duplicate an existing proof; delete an older scenario when a new one subsumes it.
- Test private `*Fn` helpers through their owner's public behavior. Extract and test a standalone pure operation only when it owns an independent contract rather than to make an implementation detail importable.
- Do not add source-text or custom-AST policy tests for names, calls, copy, token spelling or topology; these are checked through the existing grammar, dependency tools and review. The layout, accessibility and motion exclusions in [AGENTS.md](../../../AGENTS.md) still apply to tests: accessibility-only behavior is not a new regression to cover.

## Validate the task at the actual boundary

- Run the narrowest useful focused suite while implementing. `argc check`, build, hosted/platform delivery, and packaging are deliberate closing gates, not substitutes for focused feedback.

Reuse existing focused tests first, then select affected checks and broader closing gates according to the changed risk. Choose actual product, integration, hosted E2E or native validation when it proves a boundary that the local deterministic or mocked proof cannot establish. Hosted success does not establish offline, Electron or native-filesystem behavior; when that boundary changes, select the matching native execution or artifact proof. Neither automatic E2E for every task nor permanent test creation is required. Do not demand a new run solely to repeat traceable evidence for unchanged relevant inputs; recheck where the source, dependency, build input or concrete doubt changes what the evidence establishes.

For a stateful change, observe the expected product state and the actual state at its owner, including save/reload when persistence is relevant. A green unit test, build, prepared artifact and deployed runtime establish different things. A fixture or mock does not establish a native, provider or hosted result.

## Development validation authority

For an authorized implementation or validation task, the agent has standing authority to perform task-relevant E2E and prepare or mutate the development database, schema, test data, storage and services when needed to obtain valid evidence. This includes deploying the version under test to development and necessary development-only infrastructure operations through the current `argc` flow and concrete plan review. It also includes the necessary restart, reset or recreation; it is not limited to a personal fixture prefix. Development data are disposable, and an entire development database or schema may be reset when that is the smallest sufficient way to validate the task. No repeated human confirmation is required for each necessary step within this authority.

Before a mutation, verify the actual development resource identity, the planned changes and their required scope. Coordinate concurrent development runs and other agents so a reset does not invalidate an active run without coordination. Choose the smallest justified intervention from the actual failure boundary; no fixed UI/database/storage reset matrix decides it in advance. An old development account alone is not a reason to block a necessary development reset.

Workspace names are neither permission nor security isolation. Verify the actual targets and impact; shared state or full-account credentials do not establish an already fenced development environment. This authority excludes production, other workspaces, data outside the actual development validation scope and uncoordinated interference with another active run. It does not authorize broad provider/account mutation, shared DNS or state-backend changes, or a Stripe account reset.

Use the current [Argcfile.sh](../../../Argcfile.sh) operations and review the concrete source/infrastructure operation plan against those verified targets. After that review, the agent may confirm a necessary interactive plan prompt within the standing development mandate; no new human permission or separate review checkpoint is added for each step. This contract introduces no guard bypass or auto-approval mechanism. Development access grants no unrelated product/source/backlog work or operations outside the development validation scope above. Publishing a release or any non-development rollout requires separate authorization. Beta, additional test hosts and new workspaces remain outside this decision.

Role assignments still apply. A read-only reviewer may establish the need for a development operation; the implementation or validation role performs the mutation. Standing development access does not turn a read-only review into an implementation or infrastructure task.

## Bind and report evidence

Record the target source SHA and relevant frozen inputs; include build/artifact identity and seed or fixture identity when they affect the result. Check the relevant inputs before and after execution. If concurrent input changes break that binding, do not report the run as proof of the final state.

Report the expected and actual product state and distinguish source inference, deterministic/synthetic or mocked proof, native execution, generated output and hosted/live observation. State the scope and limits rather than promoting one evidence type into another. Report failures, hangs, skips and unavailable platforms honestly; separate an environment, fixture, collection or infrastructure failure from a demonstrated product regression. An empty log alone is not exit evidence.

Keep generated diagnostics and temporary probes under repository `.out/`, with browser screenshots, traces and snapshots under `.out/playwright/`, as required by [AGENTS.md](../../../AGENTS.md). Never commit those artifacts; remove probes when their work is done.

## Local, platform and release validation

Validation and delivery use these local boundaries:

Before releasing content with Counter-bound Influences, establish valid effective bounds for every relevant active/inactive combination used by that content, including Counter-dependent feedback. A conservative envelope is sufficient when it proves all covered combinations safe. Bind the proof to exact project/content hashes, owning Item and Counter identities, selected Influence definitions and the bounds-calculation source inputs. Shape/reference validation and non-blocking authoring advisories do not supply this proof. An unverified combination is an explicit release-validation gap, never an implicit pass. [CONFIG.md](../engine/config.md#item-counters) owns the runtime fail-stop policy for invalid effective bounds.

- `argc check --project game/serakki --project game/serakki-mini` owns the complete local source/build, authored-game and test gate. Run it explicitly as part of the local workflow before release or deployment; `release` and `deploy` prepare and deliver artifacts but do not invoke this complete gate automatically. Use focused tests while implementing, then affected and broader checks according to risk. `argc game-validate --project <path>` validates authored config and typed resource references without preparing output. The existing complete test suite remains authoritative; removing hosted execution does not replace it with a subset.
- A regression selected by the Vitest `platform` project must exercise a concrete native filesystem/path, subprocess, portable artifact I/O or real Electron-runtime boundary. Select exact test files in the canonical Vitest configuration; a folder name, mock of Electron or temporary fixture alone is not a portability reason. `argc test --project platform` establishes native behavior only on the executing operating system. Run it on other supported hosts when available and report unavailable platforms; it does not replace focused tests or the complete closing gate.
- GitHub Actions are retired. Local validation, release and deployment consume no Actions cache or artifact, and there is no hosted branch-validation requirement. `argc release <version>` prepares the local version/commit/tag and produces both application modes for macOS arm64 and Windows x64 after local validation, without rerunning it. After the complete matrix and unchanged-source check, it previews/uploads the same Mini payloads to Steam `test` by default. `--live` instead uploads without changing `test`, activates exactly the fresh BuildID on `default` through Publisher Web API, and waits for verified branch readback. Missing publisher credentials, provider failure or pending mobile confirmation that times out fails live release. Full Serakki Steam delivery remains outside this command. Packaging verifies prepared and bundled bytes; Steam upload/branch activation, installation, launch and gameplay validation establish separate evidence.

Native Linux game builds are retired for both editions. Linux gameplay validation
uses the Windows build through Proton, with the exact game BuildID, distribution,
Proton version and graphics environment recorded. Exercise launch, interaction,
overlay, audio, save/reload and cross-device Cloud where advertised; a native
Linux or Docker/Wine packaging pass is not Proton runtime proof.
