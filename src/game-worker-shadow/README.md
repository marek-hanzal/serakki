# Rust Worker shadow

An opt-in experiment runs one Rust/WASM kernel beside the canonical TypeScript
session in the same dedicated Worker. The [client protocol](../game-worker/schema/GameWorkerProtocolSchema.ts),
client API, publication, admission, cancellation and host-save ownership stay unchanged.

| Concern | Owner |
| --- | --- |
| Bootstrap, comparison, terminal coverage and kernel disposal | [createGameWorkerShadowFx](fx/createGameWorkerShadowFx.ts) |
| Exact accepted child intent | [GameWorkerShadowIntentFx](context/GameWorkerShadowIntentFx.ts) |
| Parsed core reply and recorded identity receipt | [RustRecordedAppliedSchema](schema/RustRecordedAppliedSchema.ts) |
| Prepared browser binding and emitted WASM asset | [rustShadowPlugin](../application-build/plugin/rustShadowPlugin.ts) |
| Authoritative write lock and optional observer boundary | [makeRuntimeStoreFx](../game-runtime/fx/makeRuntimeStoreFx.ts) |

The Worker entry passes the build-owned loader to its server. Loading happens
during `session.open`, after message listeners exist. Disabled builds resolve a
null loader without reading Rust artifacts. The opted-in loader probes WASM
`simd128` inside the Worker and loads one kernel. It uses the scalar artifact when
the probe fails or SIMD initialization rejects. Loader or kernel failures affect
only the experiment. The canonical TS session owns the result and lifecycle.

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
tokens actually produced by TS, including failed drafts. Assignment and publication
precede synchronous replay in that same owner. Observers cannot veto, mutate or
revoke primary state, typed failure or interruption. The disabled store retains
its original direct update/assignment path.

Each supported attempt compares sequence, portable State, ordered events including
terminal snapshots, live revisions, Item holds, complete identity consumption
and the core success/error channel (domain tag or public error code). Successful
values come from the exact store tuple, separately from the resulting world: full
Jobs, hydrated Runtime/Item values, placement plans and drop actor receipts. A tagged void result remains distinct from a returned null. Neither
side reconstructs these receipts from the committed State or public response.
Read-only commands, pre-store admission and the outer activation/presentation result
remain TS-owned. Automatic successful Tick is recognized only from a new transition's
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
the first stopped reason and the final matched sequence/count. Close joins accepted
TS work before freeing the kernel; the server scope provides an idempotent fallback.

Enable with `argc dev --rust-shadow ...` or `argc dev-web --rust-shadow ...`, or
prepare `argc rust-build` and set `SERAKKI_RUST_SHADOW=1` for an application build.
No WASM, generated bindings or diagnostics are tracked. Dual execution, parsing,
full projection and comparison deliberately add overhead; this mode is a correctness
probe, not a measurement of Rust's standalone speed.

Likely impact: Worker/session construction, canonical write observation, Rust ABI,
browser asset loading and their focused lifecycle/cancellation tests. Explicit
non-impact: client wire schema, UI bindings, save format, publication policy,
ordinary Tick cadence and authored gameplay semantics.
