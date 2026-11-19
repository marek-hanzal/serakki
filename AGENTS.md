# Serakki agent contract

Serakki is an offline, data-driven economy game and Studio. Work as a senior engineer and architect: prefer the smallest explicit design, keep ownership visible, and optimize code and documentation for future LLM comprehension. Engine code is the reference style.

## Operating rules

- Questions and analysis requests are read-only. Edit only on explicit implementation intent.
- TanStack Query is deliberately excluded from this project. Do not add it, its adapters, or Query-shaped infrastructure to remove async presentation boilerplate; use existing Effect/Atom owners, small domain caches, or a local fix. Before proposing TanStack Query or changing dependencies, code or configuration to introduce it, stop and ask concrete questions about the exact problem, why existing Effect/Atom capabilities are insufficient, the intended scope, cache ownership/invalidation and cancellation/settlement. Apply this brake even when the user explicitly mentions or requests TanStack Query again. A mention is not authorization to reintroduce it; obtain an explicit decision after those tradeoffs are answered. This restriction concerns TanStack Query, not the existing Router, Start, Form or other TanStack libraries.
- Use current source and tests as evidence. Active global contracts are [`README.md`](README.md), [`ARCHITECTURE.md`](wiki/_internal/engineering/architecture.md), [`GAME.MD`](wiki/_internal/engine/game.md), [`CONFIG.md`](wiki/_internal/engine/config.md), and [`VERSION.md`](wiki/_internal/engineering/version.md); GitHub Issues own backlog.
  Read the smallest applicable contract, not the whole set by default. [`DOMAIN_ATLAS.md`](wiki/_internal/engineering/domain-atlas.md) is the on-demand domain index. When a touched domain belongs to a mapped dense island, read that one local README; do not preload unrelated local maps. History is not current authority.
- Keep [`README.md`](README.md) small: project introduction, local setup, and navigation. Put development, preview, packaging, and release instructions in [`DEVELOPMENT.md`](wiki/_internal/engineering/development.md); keep semantic contracts in their existing owners.
- Domain Atlas and local READMEs navigate current source; they do not override an active global contract or executable evidence. Keep them short, link exact public owners, distinguish behavior, value-contract, and type-only edges, and record both likely impact and explicit non-impact. Add a local map only when several peer owners form a genuinely dense island.
- If code and an active contract disagree, stop and resolve the contradiction in the same change.
- Rebuild repository orchestration from scratch with module-owned `mise.toml` and the owning build tools, one module at a time. Argc, authored shell scripts and shell-based orchestration are retired; do not port the old orchestration. Stop and discuss the concrete need with the user before introducing any shell script or custom shell orchestration. During this reset, existing setup/build/test command examples elsewhere are obsolete until their owning module is rebuilt; do not work around the removed scripts.
- Store generated diagnostics under `.out/`, using `.out/playwright/` for browser screenshots, traces and snapshots. Never commit these artifacts; this repository rule overrides external tool or skill output-directory defaults.
- The explicitly requested `benchmark/engine.md` is the single tracked engine performance report; Git owns its history. `benchmark/engine-template.json` is authored synthetic benchmark content. Raw benchmark data, logs and the dedicated runner build still belong under `.out/`.
- After the CLI build task is restored, build the current `serakki-cli` and inspect its `--help`, then the relevant subcommand's help (for example, `studio import --help`). Artwork and Image imports are available through this CLI; Music/SFX import is manual Studio only; find their exact required arguments in help. See [`CONFIG.md`](wiki/_internal/engine/config.md) for the resource contract.
- After platform tasks are restored, build current source explicitly before preview. Preview only opens a prepared application; installation and launch remain separate operations.
- Serakki Game and Studio use fixed desktop layouts. Do not add responsive breakpoints or mobile/tablet reflow. The public website owns its separate document layout and its isolated examples.
- Follow [`VERSION.md`](wiki/_internal/engineering/version.md): readers gate on major only. Until the owner declares a stable baseline, add no migrations, legacy readers, obsolete-shape fixtures, or minor/patch-conditional paths unless explicitly requested.
- Accessibility is not a Serakki concern. Do not add or preserve ARIA, screen-reader semantics, accessibility-only focus presentation, keyboard-only paths, tests, or review. Pointer, keyboard, and focus behavior is valid only when it is deliberate product UX, never for accessibility compliance.
- Gameplay motion is intentional; do not add reduced-motion branches.
- Comments explain ownership, invariants, temporal boundaries, or why a simpler-looking design is wrong. Do not narrate syntax or preserve dead history.
- Keep types truthful: search for an existing type before defining one, and place a new shared type with the domain that owns its meaning. Prefer inference, narrowing, `satisfies`, or validation over assertions; suppress `noUnsafeTypeAssertion` only for a rare, concrete boundary with a written justification.

## Architecture defaults

- Root directories prefixed with `@` are independently owned software modules. Each owns its build, dependencies, tests, tooling and lifecycle; cross-module dependencies remain explicit. Unprefixed root directories contain repository-level resources, authored content, documentation or supporting material.
- Check code liveness within its owning module. Consumption only by another module is an ownership finding, not a reason to add consumers as analysis entrypoints, suppress a finding, or retain an otherwise unused owner.
- Studio may import exact Game production owners; Game production source never imports Studio. Game build tooling may invoke the Studio CLI. Web may consume both. Each desktop app owns its UI, styles, data root, Start routes and Electron composition; Studio has no Steam or Game/Mini editions.
- One canonical runtime truth; React, Pixi, events, caches, and persistence never become mirrors.
- Domain-first ownership; no generic junk drawers or speculative frameworks. Application version, diagnostic limits and incident layouts belong to their Game domains. Other modules import those exact owners.
- Production modules default to `src/<domain>/<type>/<file>` inside the owning module, where `<type>` names the code grammar (`fn`, `fx`, `ui`, `schema`, `type`, `error`, `service`, `layer`, `atom`, `constant`). A deeper directory is a finer ownership boundary, not filing convenience: justify that independent policy, lifecycle, or capability in the owning contract. New ordinary kinds or deeper code ownership boundaries require a concrete human decision recorded in the owning contract; existing framework grammar, exact entrypoints and documented narrow exceptions remain valid. Repeated or deep nesting is evidence that the domain itself is too broad.
- Domain ownership names meaning and exact dependency direction; it is not access control and top-level domain names do not imply a DAG. Any owner may directly import a well-designed component, pure operation, schema, type, or capability when its contract fits and the concrete dependency points the right way. Prefer that exact reuse over duplication, forwarding APIs, adapters, or wrappers introduced only because the implementation lives in another domain. Split a broad owner into shallow semantic roots when that makes independently useful contracts visible.
- Engine decisions stay in engine/domain operations. UI binds controls and renders projections.
- Use Effect where it clarifies operations, dependencies, concurrency, or lifecycle. Follow the mandatory grammar below.
- Prefer a linear concrete flow over adapters, registries, synchronization, and forwarding introduced for hypothetical reuse.

## Code grammar

Before changing production code, read [`CODE_GRAMMAR.md`](wiki/_internal/engineering/code-grammar.md) completely. It owns the `Fn`/`Fx`, domain, Effect, schema, and UI composition rules; this entry point stays short so non-code tasks do not load those rules.

## Tests

Before planning or performing validation, or adding or changing tests, read [`TESTING.md`](wiki/_internal/engineering/testing.md) completely. It owns test necessity, permanent scenarios and fixtures, task validation and evidence, development validation authority, and hosted/platform/release validation policy.

## Independent review

For substantial work, use read-only agents when useful:

- **Reviewer:** checks the touched boundary against this contract and its owning domain document.
- **Clean head:** explains the resulting design from minimal context and flags hidden mental load.
- **Code bloat:** looks for avoidable files, machinery, duplication, and oversized diffs.
- **Worker:** implements one bounded, explicitly owned slice.

Run at least one standalone read-only reviewer for substantial code or architecture changes. An implementation worker does not approve its own work. Reviews may validly conclude that no further change is needed.

A review is read-only unless implementation or external tracking is explicitly requested. Record `.git`, HEAD/baseline/range, dirty state, and toolchain; review the diff plus complete touched ownership boundaries. Each finding states contract, exact location, actual behavior, impact, evidence type, required behavior, and focused proof. Distinguish reproduced, generated-output observation, deterministic test, direct structural inference, and speculation (not a finding). P1 means release/security/data/canonical-truth/core-lifecycle blocker; P2 means material recoverable contract or maintenance defect. Ignore taste and hypothetical extensibility.

When Biome reports `noExcessiveCognitiveComplexity` in touched code, review the flagged function's branching and responsibilities and state whether it actually needs maintenance. Refactor only when that review finds a clearer flow or a coherent responsibility to extract; do not split code solely to lower the score.

When Biome flags six or more `if` statements in one block, review whether they are variants of one decision better expressed with an exhaustive native switch in an engine hot path, `ts-pattern` elsewhere, or independent guards and validations. State the conclusion; keep the guards when they clarify the flow, and do not split code solely to reduce the count.

Validate focused → affected → broad as risk requires, using the restored owning tasks; report hangs, failures, skipped platforms, and generated/package smoke honestly. Preserve unrelated worktree changes and remove probes. If issue tracking is requested, search open/closed Issues before creating or duplicating anything.

## Product boundaries

The Game loads a portable game directory and runs the canonical gameplay engine. The Studio authors portable projects and provides Item editing, Artwork and Images, Music and SFX, a live Board, Connections, Chain, Notes, Build, and a project-scoped MCP server. The shared `graph` domain owns typed authored relationships and revision-scoped indexed queries consumed by Studio and MCP. Snapshot-local outgoing/incoming adjacency indexes reference canonical edge occurrences. It preserves exact operation, participant, alternative and source identities without evaluating runtime state or calculating acquisition estimates.
