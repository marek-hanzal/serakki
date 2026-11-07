# Experimental Rust engine

This standalone partial backend runs beside the TypeScript reference. Game and Studio
still use their existing Worker. This crate has no application import, save writer,
resource catalog or presentation authority.

The core supports the five saved scalar controls, Production start and fixed-step replay:
Self Counter payments, complete disjoint Board material allocation, recursive Inventory
destruction, paid Job creation, immediate zero-duration completion and ordered committed
events. Completion supports empty output, Self Counter, Time and passive Item Drop at the
captured origin through sequences, Chance rolls and weighted alternatives. Available supports Item-local
AND/OR/NOT trees over Self Counter and world-time Rules. Bootstrap requires one normalized,
TS-validated State, the same immutable Config, exact live Item revisions and an independent
identity namespace. This is not yet standalone Rust Config/State admission.

## Ownership and Rust grammar

Marek's 2026-11-07 decision authorizes the same flat semantic ownership as the TS engine.
Rust uses src/<domain>/<kind>/<snake_case>.rs; domains use Rust's snake_case spelling.
lib.rs only declares exact module owners through paths. Structs, enums, methods and
Result retain native grammar; there is no Effect interpreter, catch-all barrel or
generic backend framework. New independent policies belong to peer semantic domains.

| Domain | Exact entrypoint | Owns |
| --- | --- | --- |
| game_runtime | [Runtime](src/game_runtime/service/runtime.rs), [RuntimeItem](src/game_runtime/schema/runtime_item.rs) | One checkpoint, unpublished draft, transient revisions and atomic state/event assignment |
| game_persistence | [Checkpoint](src/game_persistence/schema/checkpoint.rs) | Portable codec; unported saved fields remain opaque |
| game_config | [GameConfig](src/game_config/schema/game_config.rs) | Immutable Config source and prepared Item fields |
| counter | [CounterNumber/State](src/counter/schema/counter.rs) | Exact hundredths and fixed technical bounds |
| condition | [evaluate_condition](src/condition/service/evaluate_condition.rs) | Local boolean admission, ordered preflight and supported Rule evaluation |
| item_location, item_query | [BoardLocation/Distance](src/item_location/schema/board_location.rs), [Query](src/item_query/schema/query.rs) | Board coordinates, reach and authored selectors |
| production | [Production](src/production/schema/production.rs) | Owned recipe and input contracts |
| production_input | [resolve/apply inputs](src/production_input/service/line_inputs.rs), [allocator](src/production_input/fn/allocate_materials.rs) | Shared Counter budget, narrow-first alternating paths and Counter-first payment |
| production_job | [start_line](src/production_job/service/start_line.rs), [attempt_completion](src/production_job/service/complete_job.rs), [Job](src/production_job/schema/job.rs) | Paid start, captured work, inner atomic completion and ready blocked retry |
| outcome | [apply_outcome_plan](src/outcome/service/apply_outcome_plan.rs), [apply_drop](src/outcome/service/apply_drop.rs) | Pinned table resolution, ordered supported effects and complete local Drop placement |
| game_tick | [replay](src/game_tick/service/advance_runtime.rs) | Fixed clock quantum, current/background cadence, frozen continuation, work credit and per-step navigation |
| space | [remove_item](src/space/service/remove_item.rs) | Destructive Inventory lifetime, interior work/default cleanup and evacuation |
| game_event | [GameEvent](src/game_event/schema/game_event.rs) | Calculation facts and final ordered publication |
| runtime_identity | [RuntimeIdentity](src/runtime_identity/service/runtime_identity.rs) | Host-supplied unique namespace and monotonic identity allocation outside rollback |
| game_random, game_time, game_cheat | [seeded RNG](src/game_random/service/seeded_random.rs), [clock](src/game_time/schema/game_time.rs), [cheats](src/game_cheat/schema/cheat_state.rs) | Gameplay entropy, four-decimal game minutes and saved switches |
| game_worker | [Engine](src/game_worker/service/engine.rs), [WasmEngine](src/game_worker/worker/wasm_engine.rs) | Finite core dispatch, coverage admission and JSON/WASM lifetime |

## Transactions and paid starts

Runtime clones one private state/gameplay-random candidate and buffers its facts. Reads
receive the immutable predecessor separately. A rejected parent discards all payments,
destruction, provisional Jobs, navigation, facts and gameplay draws. Issued identities
remain consumed: a rejected attempt cannot recycle a Job or revision token. Successful
publication coalesces navigation and filters transient work/removal facts against the
final state, then advances the sequence once. Event-free unchanged work publishes nothing.

Production resolves Available and every input before busy-owner admission. Repeated Self
costs share an integer-hundredths budget above the authored minimum. Material reach is
Chebyshev; ordering is Manhattan, y, x and ID. One stable narrow-first matching uses
alternating paths across overlapping selectors. Busy producers, Self and other Spaces
cannot supply material. A provisional Job precedes payment, every Counter pays before
material destruction, and nested Inventories lose contents, work, Defaults and Atmospheres
without lifecycle output or refunds. Independent rooms survive. No consumed cohort,
input buffer, reservation or payment journal enters State.

Completion clones only its private output candidate, detaches the ready Job there and
resolves every selected gate and roll against the pre-detachment snapshot. A placement
block discards all candidate outputs and retains paid ready work; errors reject the whole
parent transaction. Neither path charges inputs again. Completion randomness derives from
the Job identity, owner and recipe, independent of retry count, Tick grouping and gameplay
Random. Minted identities remain outside rollback.

Explicit `simulation.advance` replays 1–6000 ordinary 100 ms steps under one transaction.
Each step earns 0.0375 game minutes, freezes all selected Job continuation decisions, credits
the complete cohort, then attempts ready outputs by stable ID. The current room runs every
step; background rooms earn one step per 50-slot rotation using UTF-16 FNV hashing. The
saved cursor survives hydration. Each step settles navigation before the next one, while
only the final State and coalesced events publish. No Default automatically restarts work.

Whole-world cloning and per-call Condition preparation are correctness baselines, not
performance results. Ported fields have Rust contracts; opaque fields gain no additional
gameplay validation merely by crossing the checkpoint codec.

## Continuous comparison

[shadow-runner.ts](shadow-runner.ts) hashes current source, dependencies, fixtures and
generated WASM before importing TS owners and rejects evidence if those inputs change.
[shadow.ts](shadow.ts) exercises saved scalar controls.
[production-shadow.ts](production-shadow.ts) hydrates the shared synthetic world, then
independently advances TS and Rust/WASM through start/refusal/retry operations. It compares
complete State, commit sequences, result/error tags and the entire ordered event stream,
including exact removed Runtime snapshots. Identity entropy is aligned explicitly;
no Job IDs, revisions or terminal snapshots are erased to manufacture equality. Rust's
paid State also passes the current TS save hydration boundary.
[completion-shadow.ts](completion-shadow.ts) compares continuous instant/timed completion,
post-clock continuation, pause/resume and background work, grouped and separately published
steps, and a blocked Drop followed by material cleanup and successful retry. It also passes
the resulting saved State through current TS hydration.

Rust is never refreshed from TS between operations. Unsupported work permanently ends
continuous coverage in that Engine instance. An explicit new checkpoint opens another
interval and proves nothing about the missing interval. Gameplay RNG may use a different
algorithm from Effect; randomized traces require aligned decisions or named property
proofs, including retry determinism and independence from Tick grouping.

The utility is headless. The Production request uses the shared operation vocabulary
and a tool-shaped explicit selection to exercise the core; Worker UI-origin/default
admission, envelopes and lifecycle are not implemented. Connecting real Game traffic
later requires ordered automatic Tick as well as commands and committed checkpoints.
The dispatcher exercises the manual simulation core; playback-mode admission, automatic
host pacing and the real Worker publication envelope still belong to the unported bridge.

## Validation scope

Existing TS proofs remain authoritative for the reference. They cannot establish the new
Rust transaction, allocator or evaluator behavior, so the smallest native counterparts live
under [test/engine-rust](../test/engine-rust):

- transactions.rs: rejected draft/entropy/sequence and lost unsupported coverage.
- production_start.rs: full late rejection after payment, nested destructive cleanup,
  provisional work and evacuation, preserving earlier receipts and issuing a fresh retry
  identity; disjoint stock, insufficient funds/materials and busy-owner refusal.
- conditions.rs: local scope, nested negation, exact Counter/clock boundaries and ordered
  admission errors that boolean short-circuiting must not hide.
- job_completion.rs: complete blocked output rollback, paid retry/restore randomness,
  synchronous zero-duration payment and pinned table gates.
- tick.rs: post-clock frozen continuation, UTF-16 background rotation across save/load and
  complete budget rollback when a later step reaches an unported phase.

The shared [production-start.json](../test/engine-rust/production-start.json) is synthetic
current-format content used by native tests and actual WASM comparison. No fixture depends
on official projects. [job-completion.json](../test/engine-rust/job-completion.json) owns the
masked blocked-output world; [completion-tick.json](../test/engine-rust/completion-tick.json)
owns the independent clock/continuation traces. Spatial/lighting Conditions, Item intervals,
Reactions, active Atmosphere transitions, other Outcome operations and Drop destinations,
views, host saves, cancellation and session close remain explicitly unported. Tick refuses
selected unported autonomous phases atomically. Its partial sorter admits only Job cohorts
whose lowercase ASCII/digit ordering (with shared `:`/`-` portions) is provably equivalent to
TS `localeCompare`; other cohorts end coverage explicitly, without restricting canonical IDs.
No performance or browser/Electron Worker execution conclusion follows from this slice.

The current JSON adapter has a 127-container nesting budget. Deeper TS-admitted Config
ends coverage with a typed unsupported-operation error before the parser can classify it
as invalid data. This is an explicit unported transport boundary, not a gameplay/authoring
limit. The WASM comparison proves that TS accepts an 80-group time Condition while this
adapter reports unsupported; its evaluator itself remains iterative.

Commands live in [Argcfile.sh](../Argcfile.sh); see
[development](../wiki/_internal/engineering/development.md#experimental-rust-engine).
