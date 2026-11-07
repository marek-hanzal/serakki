# Experimental Rust engine

This is a standalone, partial backend beside the current TypeScript engine. The active
Game and Studio still use the existing Worker. No application entry imports this crate
or its replay utilities. It has no save writer, resource catalog or host authority.

The first executable slice imports one normalized, TS-admitted portable State checkpoint
and independently applies five existing core operations: `game.setSimpleMode`,
`game.acknowledgeEntry`, `cheat.setEnabled`, `cheat.setSpeedUp` and `cheat.setWorldTime`.
The JSON operation/result vocabulary follows
[`GameWorkerProtocolSchema`](../src/game-worker/schema/GameWorkerProtocolSchema.ts).
This is not yet an implementation of Worker envelopes, admission, views or lifecycle.

## Ownership and Rust grammar

Marek's 2026-11-07 decision authorizes an independent Rust experiment with the same flat
semantic ownership as the TS engine. Rust uses `src/<domain>/<kind>/<snake_case>.rs`;
domain paths use Rust's `snake_case` spelling. `schema`, `service`, `error` and the exact
WASM `worker` entry retain their concrete roles. `lib.rs` only declares these exact
modules through paths; there are no catch-all barrels or generic engine framework.
Rust structs, enums, methods and `Result` use native grammar rather than emulating
JS `Fn`/`Fx` names, classes or an Effect interpreter. Additional independent policies
belong to peer domains, never nested sub-engines or a shared utility pile.

| Domain | Exact owner | Contract |
| --- | --- | --- |
| `game_runtime` | [`Runtime`](src/game_runtime/service/runtime.rs) | One committed checkpoint, pinned reads, private candidate and atomic assignment |
| `game_runtime` | [`EngineError`](src/game_runtime/error/engine_error.rs) | Finite typed rejection codes |
| `game_persistence` | [`Checkpoint`](src/game_persistence/schema/checkpoint.rs) | Portable bootstrap/comparison values; unported fields deliberately remain opaque |
| `game_time` | [`GameTime`](src/game_time/schema/game_time.rs) | Four-decimal game minutes represented by integer units |
| `game_cheat` | [`CheatState`](src/game_cheat/schema/cheat_state.rs) | Persisted cheat switches |
| `game_random` | [`SeededRandom`](src/game_random/service/seeded_random.rs) | Explicit seed, deterministic draws; distinct from future identity entropy |
| `game_worker` | [`Engine`](src/game_worker/service/engine.rs) | Finite core dispatch and continuous-coverage admission |
| `game_worker` | [`WasmEngine`](src/game_worker/worker/wasm_engine.rs) | WASM ownership and JSON boundary only |

The whole checkpoint and random cursor are cloned into a private transaction candidate.
The closure gets the immutable predecessor separately from its mutable draft. Failure
discards both writes and draws. A changed successful candidate advances the commit
sequence once; an unchanged candidate does not. This is a correctness baseline, not a
memory-layout or performance experiment. Only ported fields have Rust value contracts;
opaque Items, Jobs, Spaces and other state do not acquire Rust gameplay validation by
passing through a checkpoint. Full Runtime admission and event publication remain unported.

## Shadow comparison

[`shadow-runner.ts`](shadow-runner.ts) fingerprints current source/dependencies, the
synthetic benchmark template and generated WASM before importing current TS operations.
[`shadow.ts`](shadow.ts) starts the real TS Runtime, exports one initial State checkpoint,
then sends the same deterministic operations to TS and Rust/WASM. Rust is never refreshed
from TS between operations. Every result, rejection code, state and commit sequence is
compared; successful scalar transitions must still carry no events. A source change
during replay rejects the evidence. Results and dirty/source identity stay under `.out/`.

An unsupported operation ends continuous coverage in that Rust Engine instance. Later
supported operations cannot silently resume passing against a stale world. An explicit
new checkpoint starts a new comparison interval; it does not prove the missing interval.
The current utility is headless and does not yet tap live Game traffic. Connecting live
traffic requires explicit ordering of commands, automatic Tick and commit checkpoints;
UI commands alone cannot replay a running world.

Seeded RNG need not match Effect's algorithm. Preserve reproducible attempts, rejection
rollback and stable retry streams as gameplay is ported; never derive gameplay outcomes
from fresh identity entropy. Exact state equality is only required for deterministic
traces or deliberately aligned random decisions. Randomized traces need named gameplay
property proofs; arbitrary normalization of differing worlds is not parity.

## Validation scope

[`test/engine-rust/transactions.rs`](../test/engine-rust/transactions.rs) protects two
critical risks not exercised by existing TS tests: a rejected Rust candidate leaking
writes/entropy/sequence, and a missing Rust operation falsely preserving continuous parity.
The executable WASM replay covers the supported scalar behavior across the actual binding,
including no-ops, monotonic entry, cheat history and rejected world-time assignment.

No Tick, Production, Conditions, placement, Reactions, projections, host saves, cancellation
or close parity is claimed. No engine-performance conclusion follows from this slice.
The next coherent gameplay slice is deterministic Production start with Counter payment,
disjoint material consumption, Job creation and complete rollback after a blocked tail.

Setup, build and validation commands live in
[`Argcfile.sh`](../Argcfile.sh); see [development](../wiki/_internal/engineering/development.md#experimental-rust-engine).
