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
null loader without reading Rust artifacts. Loader or kernel failures affect only
the experiment; TS keeps its original result and lifecycle.

After new-world start/settings or save hydration, Rust bootstraps once from the
normalized checkpoint and exact live revisions. That initial TS interval is
explicitly unobserved. Subsequent Rust state advances independently. There is no
rebootstrap, retry, fallback identity or state repair from later TS snapshots.

`RuntimeStoreObservationFx` is captured through the session's existing managed
runtime. Its attempt begins under the original write lock, after cancellation
admission. It delegates the original `RuntimeIdentityFx`, recording the opaque
tokens actually produced by TS, including failed drafts. Assignment and publication
precede synchronous replay in that same owner. Observers cannot veto, mutate or
revoke primary state, typed failure or interruption. The disabled store retains
its original direct update/assignment path.

Each supported attempt compares sequence, portable State, ordered events including
terminal snapshots, live revisions, movement holds, complete identity consumption
and the core success/error channel (domain tag or public error code). Successful
result values and outer command admission/results are not yet compared. Read-only
commands and commands rejected before the store are TS-only. Explicit Production
starts carry their already-resolved recipe; automatic successful Tick is recognized
only from a new transition's simulation budget, never stale metadata.

Unsupported or unlabelled mutations, unlabelled failed Tick, interruption, kernel
failure and any mismatch permanently stop coverage for that session. Movement-hold
and drag interaction replay is not implemented in this slice; its first mutation
stops coverage rather than silently ignoring runtime-only state. TS continues.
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
