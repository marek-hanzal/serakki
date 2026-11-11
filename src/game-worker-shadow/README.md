# Rust Worker shadow

Desktop packages run a native Rust shadow beside the canonical TypeScript session.
TS stays in the same Web Worker on both desktop and browser. The optional Electron
utility process alone loads the Node-API addon. The renderer transfers a replay
MessagePort to the Worker and main brokers its other endpoint to Rust once. The
[client protocol](../game-worker/schema/GameWorkerProtocolSchema.ts), publication,
admission, cancellation and host-save ownership stay with TS.

| Concern | Owner |
| --- | --- |
| Bootstrap, ordered comparison and terminal coverage | [createGameWorkerShadowFx](fx/createGameWorkerShadowFx.ts) |
| Exact accepted child intent | [GameWorkerShadowIntentFx](context/GameWorkerShadowIntentFx.ts) |
| Parsed core reply and recorded identity receipt | [RustRecordedAppliedSchema](schema/RustRecordedAppliedSchema.ts) |
| Trusted port admission and child retirement | [registerRustShadowIpcFx](../../electron/main/registerRustShadowIpcFx.ts) |
| Native addon lifetime | [rust-shadow utility entry](../../electron/utility/rust-shadow.ts) |
| Authoritative write lock and optional observer boundary | [makeRuntimeStoreFx](../game-runtime/fx/makeRuntimeStoreFx.ts) |

The TS Worker owns a separate lifetime port to main so retiring the shadow kills
the utility process even during a stuck call. Navigation or renderer loss also
retires it.
Rust exit, addon loading failure and replay timeout close shadow coverage. TS open,
commands, durable writes and close proceed independently of the utility process.

Rust initializes independently from the same admitted Config and original requested
State, before any start or setting mutation. Fresh initialization builds an empty
sequence-zero world; restore preserves saved identities and receipts while issuing
one new session revision per saved Item in order. The host records the actual TS
hydration entropy around session construction, including work outside the store.
The initial checkpoint, metadata and complete tape must match before ordinary replay.
`game.start` and `session.preferences` then replay as separate store attempts. Preferences are explicit live session inputs, never checkpoint fields. Each preference observation records monotonic cheat provenance or an exact no-op; Simple mode itself changes no Runtime.
There is no post-start checkpoint import, retry, fallback identity or later rebase.
Full authored Config syntax/reference admission remains TS-owned; native runtime
admission composes the concrete Counter, Inventory, Schedule, Job and
Atmosphere checks from their own domains. Invalid saved receipts are never repaired.

`RuntimeStoreObservationFx` is captured through the session's existing managed
runtime. Its attempt begins under the original write lock, after cancellation
admission. It delegates the original `RuntimeIdentityFx`, recording the opaque
tokens actually produced by TS, including failed drafts. Assignment and publication precede enqueueing the immutable observation. The
shadow replays asynchronously in admission order, with at most one request on the
port and sixteen outstanding jobs including bootstrap. Overflow ends that session’s
coverage and releases the queue. The disabled store retains its direct update path.

Each supported attempt compares sequence, portable State, ordered events including
terminal snapshots, live revisions, Item holds, complete identity consumption
and the core success/error channel (domain tag or public error code). Successful
values come from the exact store tuple, separately from the resulting world: full
Jobs, hydrated Runtime/Item values, placement plans and drop actor receipts. A tagged void result remains distinct from a returned null. Neither
side reconstructs these receipts from the committed State or public response.
Read-only commands, pre-store admission and the outer activation/presentation result
remain TS-owned. Exact Studio fixture relocation (`studio.relocateItem`) replays through the native placement owner, including surviving identity, paid work, Inventory ownership, complete receipt and rejected-candidate errors. TS admits its Manual/ephemeral requirement before any store attempt. Accepted or refused fixture transfers retain ordinary continuous parity coverage. Automatic successful Tick is recognized only from a new transition's
simulation budget, never stale metadata.

Unsupported or unlabelled mutations, unlabelled failed Tick, interruption, kernel
failure and any mismatch permanently stop coverage for that session. Hold acquisition,
exact-token release and resolved semantic/exact drops each carry their own internal
intent on the actual managed child effect. Successful drops release the hold and apply
Move/Swap/Apply/Receive atomically; rejected or ignored owned drops release their token
while discarding attempted gameplay. Late cleanup cannot release a successor token.
No native pending-interaction registry mirrors the TS request lifecycle. TS continues
after shadow failure; only an independently matched initialization rejection is
reported as `bootstrap-rejected`.
`[serakki:rust-shadow]` console reports identify ready, periodic matched progress,
the first stopped reason and the final matched sequence/count. Close joins accepted TS work and retires the shadow immediately, reporting only the
prefix already compared. Run `argc dev --rust-shadow ...` to use the same path in
development. `argc rust-shadow` verifies the shared core in Node, independently
of the desktop application. Dual execution and full reply comparison add work to
live sessions. The standalone benchmark measures kernel continuation separately.
