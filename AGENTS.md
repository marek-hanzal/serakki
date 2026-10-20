# Serakki agent contract

Serakki is an offline, data-driven economy game and Editor. Work as a senior engineer and architect: prefer the smallest explicit design, keep ownership visible, and optimize code and documentation for future LLM comprehension. Engine code is the reference style.

## Operating rules

- Questions and analysis requests are read-only. Edit only on explicit implementation intent.
- TanStack Query is deliberately excluded from this project. Do not add it, its adapters, or Query-shaped infrastructure to remove async presentation boilerplate; use existing Effect/Atom owners, small domain caches, or a local fix. Before proposing TanStack Query or changing dependencies, code or configuration to introduce it, stop and ask concrete questions about the exact problem, why existing Effect/Atom capabilities are insufficient, the intended scope, cache ownership/invalidation and cancellation/settlement. Apply this brake even when the user explicitly mentions or requests TanStack Query again. A mention is not authorization to reintroduce it; obtain an explicit decision after those tradeoffs are answered. This restriction concerns TanStack Query, not the existing Router, Start, Form or other TanStack libraries.
- Use current source and tests as evidence. Active global contracts are [`README.md`](README.md), [`ARCHITECTURE.md`](ARCHITECTURE.md), [`GAME.MD`](GAME.MD), [`CONFIG.md`](CONFIG.md), and [`VERSION.md`](VERSION.md); GitHub Issues own backlog.
  Read the smallest applicable contract, not the whole set by default. [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) is the on-demand domain index. When a touched domain belongs to a mapped dense island, read that one local README; do not preload unrelated local maps. History is not current authority.
- Keep [`README.md`](README.md) small: project introduction, local setup, and navigation. Put development, preview, packaging, and release instructions in [`DEVELOPMENT.md`](DEVELOPMENT.md); keep semantic contracts in their existing owners.
- Domain Atlas and local READMEs navigate current source; they do not override an active global contract or executable evidence. Keep them short, link exact public owners, distinguish behavior, value-contract, and type-only edges, and record both likely impact and explicit non-impact. Add a local map only when several peer owners form a genuinely dense island.
- If code and an active contract disagree, stop and resolve the contradiction in the same change.
- Repository commands live only in [`Argcfile.sh`](Argcfile.sh). Run them through local `argc` (`argc typecheck`, `argc test [paths...]`, `argc check`); never infer npm scripts from history.
- Store generated diagnostics under `.out/`, using `.out/playwright/` for browser screenshots, traces and snapshots. Never commit these artifacts; this repository rule overrides external tool or skill output-directory defaults.
- To discover or use the current `serakki-cli`, run `argc build-cli` and `argc preview-cli -- --help` once, then drill down with `argc preview-cli -- <subcommand> --help` (for example, `editor import --help`). The `--` passes CLI flags through `argc`. Artwork and Image imports are available through this CLI; Music/SFX import is manual Editor only; find their exact required arguments in help. See [`CONFIG.md`](CONFIG.md) for the resource contract.
- Build current source explicitly before platform preview (for example, `argc build-macos --project game/serakki --project game/serakki-mini` followed by `argc preview-macos`). Preview only opens a prepared application; use `--app <path>` for Mini or an installed copy. `build-macos --install [DIR]` installs the selected mode without launching it.
- Serakki application surfaces use fixed desktop layouts, including the hosted Hub, Game and Studio. Below 1280 CSS pixels, the `/my` root covers its retained route with a width notice; Game and Editor stay mounted and the browser simulation clock excludes the narrow interval. Do not add responsive breakpoints or mobile/tablet reflow; the public site owns its separate document layout.
- Follow [`VERSION.md`](VERSION.md): readers gate on major only. Until the owner declares a stable baseline, add no migrations, legacy readers, obsolete-shape fixtures, or minor/patch-conditional paths unless explicitly requested.
- Accessibility is not a Serakki concern. Do not add or preserve ARIA, screen-reader semantics, accessibility-only focus presentation, keyboard-only paths, tests, or review. Pointer, keyboard, and focus behavior is valid only when it is deliberate product UX, never for accessibility compliance.
- Gameplay motion is intentional; do not add reduced-motion branches.
- Comments explain ownership, invariants, temporal boundaries, or why a simpler-looking design is wrong. Do not narrate syntax or preserve dead history.
- Keep types truthful: search for an existing type before defining one, and place a new shared type with the domain that owns its meaning. Prefer inference, narrowing, `satisfies`, or validation over assertions; suppress `noUnsafeTypeAssertion` only for a rare, concrete boundary with a written justification.

## Architecture defaults

- One canonical runtime truth; React, Pixi, events, caches, and persistence never become mirrors.
- Domain-first ownership; no generic junk drawers or speculative frameworks. Root `shared/` is limited to immutable cross-process build metadata/limits, never domain behavior.
- Production modules default to `src/<domain>/<type>/<file>`, where `<type>` names the code grammar (`fn`, `fx`, `ui`, `schema`, `type`, `error`, `service`, `layer`, `atom`, `constant`). A deeper directory is a finer ownership boundary, not filing convenience: justify that independent policy, lifecycle, or capability in the owning contract. New ordinary kinds or deeper code ownership boundaries require a concrete human decision recorded in the owning contract; existing framework grammar, exact entrypoints and documented narrow exceptions remain valid. Repeated or deep nesting is evidence that the domain itself is too broad.
- Domain ownership names meaning and exact dependency direction; it is not access control and top-level domain names do not imply a DAG. Any owner may directly import a well-designed component, pure operation, schema, type, or capability when its contract fits and the concrete dependency points the right way. Prefer that exact reuse over duplication, forwarding APIs, adapters, or wrappers introduced only because the implementation lives in another domain. Split a broad owner into shallow semantic roots when that makes independently useful contracts visible.
- Engine decisions stay in engine/domain operations. UI binds controls and renders projections.
- Use Effect where it clarifies operations, dependencies, concurrency, or lifecycle. Follow the mandatory grammar below.
- Prefer a linear concrete flow over adapters, registries, synchronization, and forwarding introduced for hypothetical reuse.

## Code grammar

Before changing production code, read [`CODE_GRAMMAR.md`](CODE_GRAMMAR.md) completely. It owns the `Fn`/`Fx`, domain, Effect, schema, and UI composition rules; this entry point stays short so non-code tasks do not load those rules.

## Tests

Tests are fast risk feedback, not a coverage project.

- All tests and test-only support live under the top-level `test/` tree beside `src/`, never inside `src/`. Mirror the production domain/type path where it makes ownership easier to locate; do not invent deeper test-only topology for a single fixture.
- Every test protects one named Serakki regression: a high-risk behavior, invariant, failure boundary, or lifecycle contract. If that regression cannot be stated, do not add the test.
- Test the authoritative lower layer. A higher-layer test must prove a distinct boundary risk such as admission, exact identity wiring, cancellation, stale-result suppression, destructive navigation, or settlement—not repeat engine/schema/selector facts through React DOM.
- Prioritize engine transactions, Tick, jobs, output, placement, merge ownership, persistence, compiler, and game-directory integrity and load; then renderer-process concurrency; UI presentation last.
- Do not test copy, CSS/token spelling, markup inventories, visual tuning, framework behavior, trivial passthroughs, schema mechanics, enum membership, defaults, or permutations without distinct risk.
- Symlinks and junctions are unsupported; do not add or retain test scenarios for them.
- Use the smallest representative synthetic fixture. Permanent tests must not depend on `game/serakki`, generated official snapshots, or platform packaging.
- Keep scenarios readable. Around 250 lines is a review signal; move non-trivial fixtures beside `Foo.test.ts` under `Foo.test/`, without a global fixture DSL.
- Search the owning suites first. Do not duplicate an existing proof; delete an older scenario when a new one subsumes it.
- Test private `*Fn` helpers through their owner's public behavior. Extract and test a standalone pure operation only when it owns an independent contract rather than to make an implementation detail importable.
- Run the narrowest useful focused suite while implementing. `argc check`, build, hosted/platform delivery, and packaging are deliberate closing gates, not substitutes for focused feedback.
- Hosted validation runs on development branches, not `main`: `argc check --skip-game --skip-tests` and the complete test suite in four Linux shards. The separate Linux Game workflow validates source config and typed resource references for both bundled projects, Serakki and Mini, on development-branch input changes; it does not prepare a built game directory. Manual dispatch validates one explicitly selected project. The original-media cache restores exact Git media snapshots; small authored files come from the current checkout, and cache hits never replace current-code validation. The release operator supplies a version without `v`; local release updates package/lock and all tracked project writer stamps before committing/tagging. GHA verifies the tagged version metadata without rewriting it, then builds, packages, and publishes without rerunning or waiting for source and platform tests. macOS and Windows run `argc test --project platform`: only explicitly selected native filesystem/path, subprocess, archive and real Electron-runtime regressions. Linux owns the production build, source checks and complete suite, including mocked Electron, IPC, renderer lifecycle and ordinary domain behavior; platform jobs do not build the app or repeat these gates.
- A regression selected by the Vitest `platform` project must exercise a concrete native filesystem/path, subprocess, portable artifact I/O or real Electron-runtime boundary. Select exact test files in the canonical Vitest configuration; a folder name, mock of Electron or temporary fixture alone is not a portability reason. The `platform` project is hosted portability evidence, not a local substitute for focused tests or the complete closing gate.

## Independent review

For substantial work, use read-only agents when useful:

- **Reviewer:** checks the touched boundary against this contract and its owning domain document.
- **Clean head:** explains the resulting design from minimal context and flags hidden mental load.
- **Code bloat:** looks for avoidable files, machinery, duplication, and oversized diffs.
- **Worker:** implements one bounded, explicitly owned slice.

Run at least one standalone read-only reviewer for substantial code or architecture changes. An implementation worker does not approve its own work. Reviews may validly conclude that no further change is needed.

A review is read-only unless implementation or external tracking is explicitly requested. Record `.git`, HEAD/baseline/range, dirty state, and toolchain; review the diff plus complete touched ownership boundaries. Each finding states contract, exact location, actual behavior, impact, evidence type, required behavior, and focused proof. Distinguish reproduced, generated-output observation, deterministic test, direct structural inference, and speculation (not a finding). P1 means release/security/data/canonical-truth/core-lifecycle blocker; P2 means material recoverable contract or maintenance defect. Ignore taste and hypothetical extensibility.

When Biome reports `noExcessiveCognitiveComplexity` in touched code, review the flagged function's branching and responsibilities and state whether it actually needs maintenance. Refactor only when that review finds a clearer flow or a coherent responsibility to extract; do not split code solely to lower the score.

When Biome flags six or more `if` statements in one block, review whether they are variants of one decision better expressed with `ts-pattern` or independent guards and validations. State the conclusion; keep the guards when they clarify the flow, and do not split code solely to reduce the count.

Validate focused → affected → broad as risk requires, using `argc`; report hangs, failures, skipped platforms, and generated/package smoke honestly. Preserve unrelated worktree changes and remove probes. If issue tracking is requested, search open/closed Issues before creating or duplicating anything.

## Product boundaries

The Game loads a portable game directory and runs the canonical gameplay engine. The Editor authors portable projects and provides Item editing, Artwork and Images, Music and SFX, a live Board, Connections, Chain, Notes, Build, and a project-scoped MCP server. The shared `graph` domain owns typed authored relationships and revision-scoped DataScript queries consumed by Editor and MCP. It preserves exact operation, participant, alternative and source identities without evaluating runtime state or calculating acquisition estimates.
