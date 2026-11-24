# Serakki agent contract

Serakki is an offline, data-driven economy game (Game) with an authoring app (Studio). The repository is developed by LLM agents: optimize code and documentation for an agent to navigate cheaply and correctly. Work as a senior engineer: prefer the smallest explicit design and keep ownership visible. Engine code is the reference style.

## Where things are

| Need | Read |
| --- | --- |
| Domain maps and the concept → owner index | [`docs/README.md`](docs/README.md) |
| Before changing production code outside the C++ engine | [`docs/engineering/code-grammar.md`](docs/engineering/code-grammar.md): the rows of its routing table that match your change |
| Before adding, deleting or running tests | [`docs/engineering/testing.md`](docs/engineering/testing.md): Quick path; the rest only when adding/deleting tests or reporting delivery evidence |
| Adding a new Outcome, Rule, committed record, Worker op, persisted field, preference, Studio field, MCP tool or per-step behavior | [`docs/engineering/extending.md`](docs/engineering/extending.md) |
| Runtime, process and module boundaries | [`docs/engineering/architecture.md`](docs/engineering/architecture.md) |
| Gameplay rules | [`docs/game/game.md`](docs/game/game.md) |
| Player-facing Game UI behavior | [`docs/game/presentation.md`](docs/game/presentation.md) |
| Authoring contract, validation and pack format | [`docs/game/authoring.md`](docs/game/authoring.md) |
| Versions, saves, compatibility | [`docs/engineering/version.md`](docs/engineering/version.md) |
| Builds, previews, launch flags, CLI, packaging, Steam setup | [`docs/engineering/development.md`](docs/engineering/development.md) and the module README |
| Backlog | GitHub Issues |

Read only the documents the task touches. Current source and executable evidence decide actual behavior; if code and a contract disagree, resolve the contradiction in the same change.

## Working rules

- Questions and analysis are read-only. Edit only on explicit implementation intent.
- Other agents work in the same checkout without branches. Preserve unrelated changes and stage only the files of your own task.
- Tasks live in each module's `mise.toml`; `mise -C <module> tasks ls` is authoritative and a task absent there does not exist. Do not add shell scripts or custom shell orchestration without discussing the concrete need with Marek first.
- Generated diagnostics go under `.out/` (browser artifacts under `.out/playwright/`), overriding any tool or skill default. Never commit them.
- Docs and comments describe only the current state. No history, decision provenance, dates of approval or "was/is/will be" narration; Git owns history. Comments explain ownership, invariants, temporal boundaries or why a simpler-looking design is wrong, never syntax.
- The code is the primary documentation: a rule about one schema, function or constant lives at that owner (`.describe()`, JSDoc, clear names). Markdown holds only cross-cutting maps, invariants spanning owners, and setup or navigation.
- Each fact has one owner. Link to it instead of restating it. Documentation lives in `docs/`; root and module READMEs cover only introduction, setup and a link into `docs/`. A domain map in `docs/domains/` exists only for a dense island of peer owners; it links exact owners, distinguishes behavior, value-contract and type-only edges, and states likely impact and non-impact of changes.

## Product constraints

- Game and Studio use fixed desktop layouts: no responsive breakpoints or mobile reflow. The public website owns its own document layout.
- Accessibility is not a Serakki concern: add or keep no ARIA, screen-reader semantics, accessibility-only focus styling, keyboard-only paths, or tests or review for them. Pointer, keyboard and focus behavior exists only as deliberate product UX.
- Gameplay motion is intentional; no reduced-motion branches.
- **No production release exists yet.** Change schemas, gameplay, the Worker/SKB2 protocol, saves, project format or anything else without backward compatibility: no migrations, legacy readers, compatibility shims, obsolete-shape fixtures or minor/patch-conditional paths. Update the authored content in `project/` and any test fixtures to the new shape in the same change; local saves and personal projects are migrated by hand when needed. Readers gate on major version only ([version.md](docs/engineering/version.md)). This holds until Marek declares a stable baseline.
- TanStack Query is excluded. Do not add it or Query-shaped infrastructure; use existing Effect/Atom owners or a local fix. Even if Marek asks for it, first stop and ask about the exact problem, why Effect/Atom is insufficient, scope, cache ownership/invalidation and cancellation; a mention is not a decision. Router, Start, Form and other TanStack libraries are fine.

## Architecture

- Root directories prefixed with `@` are independently owned modules (build, dependencies, tests, tooling). Unprefixed root directories hold repository resources, authored content and documentation.
- Studio may import exact Game production owners; Game never imports Studio. Game build tooling may invoke the CLI. Web may consume Game and Studio. Each desktop app owns its UI composition, data root, routes and Electron composition over the shared Game primitives and tokens ([G21](docs/engineering/code-grammar.md)); Studio has no Steam or editions.
- One canonical runtime truth: gameplay is decided in the C++ engine; React, scene objects, events, caches and persistence never become mirrors. UI binds controls and renders projections.
- Production code lives at `src/<domain>/<type>/<file>` in its module, where `<type>` is `fn`, `fx`, `ui`, `schema`, `type`, `error`, `service`, `layer`, `atom` or `constant`. Routes, Electron process code, CLI/worker entrypoints and static assets keep their framework layout. A deeper directory is an ownership boundary that its owning contract must justify; new kinds or deeper boundaries need Marek's decision. Deep nesting means the domain is too broad.
- Domain names state meaning, not access control. Import a well-designed owner directly when the dependency points the right way; never add forwarding APIs, adapters, wrappers, registries or duplication to route around a domain. No junk drawers or speculative frameworks; prefer a linear concrete flow.
- Application version and diagnostic limits belong to their Game domains; other modules import those exact owners.
- **Long files.** Every hand-written source or test file (C++, TypeScript, CSS; not generated files) over 250 lines must be examined: split it along real responsibilities if it mixes them. If it is genuinely one cohesive owner, put a stamp comment at its top: `long-file: <N> lines; <why it stays one file>`, where `<N>` is its line count at review. A change that makes a stamped file longer than `<N>` voids the stamp: remove it, re-examine the file, and add a new stamp only if the reason still holds. The reviewer checks every unstamped long file and every voided stamp in the diff.
- Check liveness inside the owning module. Code consumed only by another module is an ownership finding: never add analysis entrypoints or suppressions to keep it alive. The one exception is a generic extension hook of a Game core owner (no Studio or Web meaning in Game): Studio or Web, which build on Game, may be its only consumer.
- Keep types truthful: reuse an existing type before defining one, place shared types with the domain that owns their meaning, and prefer inference, narrowing, `satisfies` or validation over assertions. Suppress `noUnsafeTypeAssertion` only at a rare, concrete boundary with a written justification.

## Agents and review

Project agents live in [`.claude/agents/`](.claude/agents). The main session is the engineer; the others are specialists:

| Agent | Use for |
| --- | --- |
| `reviewer` (Plumb) | Independent review of code, architecture or docs; owns the report format |
| `pruner` (Whittle) | Evidence-backed removal candidates in one area |
| `newcomer` (Rookie) | Measuring how navigable the repo is for a fresh agent |
| `challenger` (Gadfly) | Questioning a feature's value against its cost, with Marek |
| `designer` (Tinker) | Gameplay design, content authoring and playtesting |
| `product` (Steward) | Product scope, promises, store copy, pricing and marketing |
| `legal` (Notary) | Licenses, notices, EULA/PRIVACY and data-purpose checks |
| `security` (Sentry) | Defensive review of trust boundaries and dependencies |
| `composer` (Bard) | Music direction and Suno generation |

- Run at least one `reviewer` for substantial code, architecture or documentation changes. An implementer never approves its own work, and "no findings" is a valid review result.
- Validate focused → affected → broad by risk with the owning module tasks ([testing.md](docs/engineering/testing.md)), report failures and skipped platforms honestly, and remove probes.
- Before creating a GitHub Issue, search open and closed issues for an existing one.
