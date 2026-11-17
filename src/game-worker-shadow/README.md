# Rust Worker shadow

The optional desktop shadow compares the canonical TS Worker with an independent
native engine in an Electron utility process. Main brokers its private MessagePort
once. Native failure, timeout or lost coverage never rejects or rebases TS work.
The renderer, client protocol, admission, persistence and presentation remain TS-owned.

| Concern | Owner |
| --- | --- |
| Independent initialization, ordered comparison and terminal coverage | [createGameWorkerShadowFx](fx/createGameWorkerShadowFx.ts) |
| Exact accepted child intent | [GameWorkerShadowIntentFx](context/GameWorkerShadowIntentFx.ts) |
| Numeric functional Config without authored text or resources | [readCoreGameConfigFn](../game-config/fn/readCoreGameConfigFn.ts) |
| Strict hot reply envelope | [NativeCommandReplySchema](schema/NativeCommandReplySchema.ts) |
| C++ numeric error identities and flat references | [CppErrorCode](constant/CppErrorCode.ts), [CppErrorSchema](schema/CppErrorSchema.ts) |
| Captured terminal Item and command receipt projections | [fromRuntimeItemFn](../game-persistence/fn/fromRuntimeItemFn.ts), [readNativeMutationResultFn](fn/readNativeMutationResultFn.ts) |
| Ordered byte exchange and timeout | [createNativeRustShadowTransportFx](fx/createNativeRustShadowTransportFx.ts) |
| Exact staged Node-API and once-selected wire capability | [loadNativeGameEngineFx](fx/loadNativeGameEngineFx.ts) |
| Native process and addon lifetime | [rust-shadow utility](../../electron/utility/rust-shadow.ts), [registerRustShadowIpcFx](../../electron/main/registerRustShadowIpcFx.ts) |
| Original write lock and optional observer | [makeRuntimeStoreFx](../game-runtime/fx/makeRuntimeStoreFx.ts) |

Both native modules expose `NativeEngine(Uint8Array)`, `command(bytes)`,
`snapshot()`, `diagnostics()` and `free()`. Rust payloads are UTF-8 JSON; C++ declares `serakki-binary-2` and uses SKB2 for
all inputs, replies, snapshots and diagnostics. C++ errors carry a stable uint32
code and flat references, without human messages or domain wrappers. Rust retains
its independent JSON error contract. The loaded capability chooses
exactly one codec; malformed bytes fail without sniffing or fallback. Both retain
numeric project UIDs and session identities. The native callback borrows its input during
the synchronous call; every returned byte view owns an independent JS copy.
The diagnostic MessagePort exchange uses structured cloning; it makes no
zero-copy claim. Its command receipt and explicit checkpoint remain separate
native calls. Normal core commands never serialize full State.

Initialization happens before `game.start` and preference observations. A new
native world receives the original functional Config, preferences and the same
four RNG words as TS, then builds its own empty world. Restore receives the
original complete checkpoint, preserving its sequence, cursor, RNG, revisions
and optional holds. The first independently constructed checkpoint must match.
A primary initialization rejection ends coverage without claiming a matched
native rejection. There is no identity tape, UUID interception, namespace,
revision mirror, fallback generator, retry or later checkpoint import.

The existing Runtime store captures optional observations under its write lock.
It passes the outside-rollback issuance cursor before the attempt and after
success or failure. A failed candidate rolls back world and RNG while retaining
consumed identities. Observation callbacks enqueue immutable receipts after
assignment and cannot revoke a primary commit or replace its exact Cause.
The disabled store keeps its direct update path and does no diagnostic cursor
reads or serialization.

At most sixteen jobs, including bootstrap, may wait for one outstanding port
request. Replay compares the complete explicit checkpoint, hot sequence/cursor,
ordered portable events and the exact normalized core result. Native facts and
result values remain untrusted diagnostic data until that comparison; they are
never published as a gameplay or UI projection. Error comparison checks the
exact typed domain tag or public error channel, independently of human copy.
Interaction rejection also compares the complete deciding witness: active, numeric Condition/group/index and explicit hasHint:boolean (including false), while the authored hint text stays in the host. The standalone corpus additionally checks every supported domain error data field.

The shared core channel returns `null` for initialization/start, Space reset,
Tick, preference observation, world-time mutation and hold release. Spawn returns
one portable Item; removal returns its captured terminal Item. Jobs, booleans,
holds, exact relocation and drop receipts retain their direct domain values.
Terminal events and contact receipts project the captured Item itself through
its persistence owner; they never reconstruct it from a newer world.

Player Production control and outer activation UI behavior remain TS-owned.
An admitted child start replays the native domain command. A stale or refused
player control is excluded only while it consumed no identity. Hold acquisition,
exact-token release and semantic/exact drop each carry their own actual child
intent; no native pending-interaction registry mirrors the UI lifecycle.
Automatic Tick is inferred only from a new transition's exact simulation budget.

Unsupported or unlabelled work, mixed defects/interruption, queue overflow,
malformed wire values, kernel failure or any mismatch permanently ends coverage.
Admission must not silently normalize native numbers. Close retires the shadow
immediately and reports only the prefix already compared. Its separate lifetime
port lets main terminate a stuck native process even while that process cannot
service its gameplay port. One session never resumes a stopped shadow.

`argc dev --rust-shadow ...` enables this diagnostic path. Standalone shadow and
benchmark commands use the same byte core surface; they do not prove packaged
browser Worker, Electron lifecycle or GPU behavior. Actual source/artifact-bound
proofs and current limits belong to the quest evidence and `benchmark/engine.md`.
