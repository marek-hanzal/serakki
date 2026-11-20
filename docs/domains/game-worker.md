# Game Worker

One selected execution owner holds each playable Game's canonical world, simulation, gameplay decisions, Detail subject, interaction hold and save snapshot. Electron selects the native C++ binding in a dedicated utility process; browsers select the same core compiled to WASM in a dedicated Worker. The renderer owns static media, input pixels and presentation. Acquisition failure never changes the selected engine.

This map is the single owner of session lifecycle, pacing and pause-reason rules. The [protocol schema](../../@game/src/game-worker/schema/GameWorkerProtocolSchema.ts) is the exact wire contract; [GameWorkerLimits](../../@game/src/game-worker/constant/GameWorkerLimits.ts) owns the publication and admission budgets.

## Non-obvious owners

The `game-worker` domain owns the server, client, scheduler, publication and transport; these sit elsewhere:

| Concern | Owner |
| --- | --- |
| Canonical browser Worker entry and scoped execution root | [gameEngine.worker](../../@web/src/game-worker/worker/gameEngine.worker.ts) |
| Shared C++ execution and semantic projections for both bindings | [createEngineWorkerExecutionFx](../../@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts) ([engine-worker](engine-worker.md)) |
| Interaction source, Item hold, target validation and drop | [C++ presentation owner](../../@engine/src/session/service/presentation.hpp) |
| Host system pause source and retirement | [bindGameWorkerHostFx](../../@game/src/playable-game/fx/bindGameWorkerHostFx.ts), [RendererLifecycle](../../@game/src/application-runtime/service/RendererLifecycle.ts) |

Admission, projection credit, interaction identity and shutdown share one session lifetime. There is no second Runtime store, generic RPC registry or command hierarchy.

## Adding an operation

1. Add the request and result variants to [`GameWorkerProtocolSchema`](../../@game/src/game-worker/schema/GameWorkerProtocolSchema.ts); its comment on the request union names what each existing operation means.
2. Implement it on [`GameWorkerExecution`](../../@game/src/game-worker/type/GameWorkerExecution.ts) in `createEngineWorkerExecutionFx`. A new engine operation also follows [engine-worker](engine-worker.md#changing-this-island).
3. In `createGameWorkerServerFx`, add a pinned read to `queryFn`; everything else is mutation work with a protected commit phase.
4. In `createGameWorkerClientFx`, choose the settlement class: `isControlFn` (lifecycle or coalesced control, outside the admission budget), the `needsObservationFn` exclusions (resolves on its canonical reply) or the default ordinary mutation (resolves after its applied view).
5. Prove it in [`test/game-worker`](../../@game/test/game-worker) over real MessageChannel cloning; in-process transport does not prove browser or Electron packaging.

## Changing this island

- **Frame shape:** `createGameViewFrameFn`, `applyGameViewFrameFn`, the client cache and [Game Scene](game-scene.md) consumers.
- **Pacing or pause:** `createEngineWorkerExecutionFx` and pause-reason callers.
- Not affected: gameplay rules (C++), authored config, save encoding (host-owned) and scene rendering.

## Process boundary

- Wire values are plain objects, arrays, scalar IDs and finite errors. No Effect, closure, class instance, hydrated Item or Runtime crosses.
- Electron's trusted main starts the fixed utility entry and transfers one private MessagePort; it never relays gameplay. Main terminates the utility on host retirement or renderer navigation.
- Only the chosen backend captures checkpoints or evaluates projections. The shared server sees scalar session facts and delivered DTOs.
- Resource bytes, URLs, textures and audio buffers stay in the renderer's static catalog. Config crosses once at `session.open`.

## Open, requests and commands

Every envelope has `protocol: 1` and an opaque `sessionId`; each load, restore or reset acquires a fresh ID. Replies repeat the request ID and operation discriminator; no result is inferred from arrival order.

- UI never evaluates Conditions, selects materials, plans production, validates a drop or reconstructs Job state.
- Board-origin intents carry exact Item ID, definition UID and cell. C++ rechecks them and the gameplay rules inside its World transaction. Counter changes do not retire the reference; transform, relocation, removal or replacement does.
- Tool-origin `interaction.execute` (`exact`) and `cheat.removeItem` carry revisions from a pinned `studio.instances` query, never from the UI projection. The Worker never refreshes a caller's expected revision.
- Direct `interaction.execute` variants (`semantic`, `exact`) cannot bypass another interaction's hold.
- An interaction owns its source and hold independently of input method, displayed Board and navigation. The host cancels it when its input flow retires. Close retires ownership even when a frozen session refuses release.
- Closing the originating watch or panel cannot revoke an accepted mutation.
- Ordinary requests share the admission budget, including successful mutations awaiting their applied projection. Excess requests reject before transport. Lifecycle, cancellation and coalesced view/playback control stay available when it is full.
- A successful mutation resolves once its `settledThroughSequence` is applied or its presentation retired. Retirement never turns an acknowledged commit into failure.
- `game.acknowledgeEntry` resolves on its canonical reply without the applied-view barrier, because installed close waits for entry settlement ([Player entry](game-onboarding.md)).
- Cancellation is a request, not rollback. An admitted atomic commit or host write finishes, and its result wins.
- No automatic mutation retry exists. A broken transport settles pending requests as `outcome-unknown` and keeps the transport failure as diagnostics.

## Projection and traffic

- Projection is dirty-driven and capped by `GameWorkerLimits`, independently of simulation cadence. At most one frame is unacknowledged; newer commits replace the pending endpoint.
- ACK follows application to the host cache, before display listeners and independently of React, Three.js or rAF. Missing display frames cannot stall the engine.
- The first frame is a snapshot. Later frames are semantic patches against the acknowledged base and Board epoch: actor additions/updates/removals, replaced Detail/interaction values, or a Board replacement when order changes.
- World time, simulation step and through-sequence come from one pinned commit. Control status has its own revision so a delayed frame cannot undo pause, failure or close.
- An invalid delta requests a fresh snapshot without ACKing corrupt data; a late ACK cannot revive the old baseline.
- Cosmetic hints are bounded and may be dropped or rebased. Board, terminal Detail, interaction invalidation and command results are not cosmetic.
- The Worker validates every incoming message against the full protocol; the renderer trusts frame contents on the private port.
- The navigation notice is one latest receipt that survives coalescing and resync. Board observation starts after the current commit, so offscreen history is never replayed. The shell admits a notice only from a frame whose `boardObservationRevision` covers its current observation.
- Assistance and cheat permission come from current host preferences and are never saved; changing them dirties projection without replacing an interaction.

## Time and lifecycle

```
prepared → active → closing → closed
    └──────────┴── fatal failure → frozen
```

- Prepared bootstrap is paused and cannot write a save. Real presentation readiness activates it; a Studio MCP batch activates its own prepared session explicitly.
- Frozen sessions reject gameplay but permit pinned diagnostic reads and close/recovery.

### Pacing

- Automatic time is local to the execution process. Each due wake advances at most one canonical 100 ms step and yields the event loop.
- Pause/resume rebases cadence. A late wake discards excess intervals, including under Speed up. There is no catch-up debt, enlarged `dt` or UI clock round-trip; slow hardware slows simulation.
- Manual `simulation.advance` executes a bounded number of whole steps in one atomic operation.

### Pause reasons

- The client combines the [`PauseReason`](../../@game/src/game-worker/type/GameWorkerClient.ts) values `board`, `menu`, `route`, `system` and `loading`. Clearing one reason never overrides another.
- Each reason keeps exact optional holder identities, so a retired scene's `loading` claim cannot release its successor's.
- Holders stay host-local. The wire carries one revisioned paused boolean, sent only on change.
- A `loading` pause joins the reply's applied view sequence, so scene preparation includes the last in-flight Tick.
- `system` comes from the host's [`RendererLifecycle`](../../@game/src/application-runtime/service/RendererLifecycle.ts): Electron suspend/lock state or browser document visibility. The Worker never derives pause from time gaps. A native resume does not close Game Menu.

### Close and saves

- Close stops admission and automatic work, cancels uncommitted queued work, joins protected work and performs the requested final flush or discard. It never waits for the final view ACK.
- Save requests carry one checkpoint from the backend's canonical read boundary, including RNG and the outside-rollback identity cursor. Durable saves and incident archives omit transient holds; exact diagnostic checkpoints keep them.
- Only an accepted host write advances the durable receipt. The host owns encoding and storage.
- A failed flush keeps the frozen session for retry or explicit discard. Discard releases the transport after accepted host work drains, and the caller still receives the close failure.
- The host joins accepted save and archive promises before releasing media, letting a successor reuse the save slot or terminating the transport.
- Replacement invalidates the old session ID, subscriptions, Detail watches, interaction IDs and media capability.
